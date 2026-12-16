import { AlertCircle, ExternalLink, RefreshCw, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  YOUTUBE_IFRAME_API_SRC,
  classifyYouTubePlayerError,
  resolveOfficialEmbedSource,
  type MediaPlayerErrorInfo,
} from '../../services/mediaPlayer';

interface YouTubePlayerInstance {
  destroy: () => void;
  stopVideo?: () => void;
}

interface YouTubePlayerOptions {
  host?: string;
  width?: string | number;
  height?: string | number;
  videoId: string;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: () => void;
    onError?: (event: { data: number }) => void;
  };
}

interface YouTubeNamespace {
  Player: new (
    element: HTMLElement,
    options: YouTubePlayerOptions
  ) => YouTubePlayerInstance;
}

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiLoadPromise: Promise<YouTubeNamespace> | null = null;

function loadYouTubeIframeApi(timeoutMs = 9000): Promise<YouTubeNamespace> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Ambiente sem navegador disponível.'));
  }

  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return Promise.reject(new Error('Dispositivo sem conexão com a internet.'));
  }

  if (ytApiLoadPromise) {
    return ytApiLoadPromise;
  }

  ytApiLoadPromise = new Promise<YouTubeNamespace>((resolve, reject) => {
    let settled = false;

    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      ytApiLoadPromise = null;
      reject(err);
    };

    const finishResolve = (yt: YouTubeNamespace) => {
      if (settled) return;
      settled = true;
      resolve(yt);
    };

    const timer = window.setTimeout(() => {
      finishReject(new Error('Tempo limite excedido ao carregar a YouTube IFrame API.'));
    }, timeoutMs);

    const previousCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previousCallback === 'function') {
        try {
          previousCallback();
        } catch {
          // Ignore unrelated callback failure
        }
      }
      window.clearTimeout(timer);
      if (window.YT?.Player) {
        finishResolve(window.YT);
      } else {
        finishReject(new Error('YouTube IFrame API indisponível após inicialização.'));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${YOUTUBE_IFRAME_API_SRC}"]`
    );

    if (existingScript) {
      existingScript.addEventListener(
        'error',
        () => {
          window.clearTimeout(timer);
          finishReject(new Error('Falha ao carregar script da YouTube IFrame API.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = YOUTUBE_IFRAME_API_SRC;
    script.async = true;
    script.onerror = () => {
      window.clearTimeout(timer);
      script.remove();
      finishReject(new Error('Falha de rede ao carregar a YouTube IFrame API.'));
    };
    document.head.appendChild(script);
  });

  return ytApiLoadPromise;
}

export interface IntegratedVideoPlayerProps {
  title: string;
  subtitle?: string;
  sourceLabel?: string;
  publishedLabel?: string;
  url: string;
  embedUrl?: string | null;
  videoId?: string | null;
  externalButtonLabel?: string;
  contextBadge?: string;
  onClose?: () => void;
  /** Optional hook for observing YouTube / embed errors */
  onPlayerError?: (error: MediaPlayerErrorInfo) => void;
}

export function IntegratedVideoPlayer({
  title,
  subtitle,
  sourceLabel,
  publishedLabel,
  url,
  embedUrl,
  videoId,
  externalButtonLabel = 'Abrir no YouTube',
  contextBadge = 'Player oficial incorporado · sem reprodução automática',
  onClose,
  onPlayerError,
}: IntegratedVideoPlayerProps) {
  const playerHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YouTubePlayerInstance | null>(null);
  const [reloadCounter, setReloadCounter] = useState(0);
  const [playerStatus, setPlayerStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [playerError, setPlayerError] = useState<MediaPlayerErrorInfo | null>(null);

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : null;

  const resolved = useMemo(
    () =>
      resolveOfficialEmbedSource({
        url,
        embedUrl,
        videoId,
        origin,
      }),
    [url, embedUrl, videoId, origin]
  );

  const reportError = useCallback(
    (info: MediaPlayerErrorInfo) => {
      setPlayerError(info);
      setPlayerStatus('error');
      onPlayerError?.(info);
    },
    [onPlayerError]
  );

  useEffect(() => {
    setPlayerError(null);

    if (!resolved.ok) {
      reportError({
        kind: 'embed_blocked',
        code: null,
        title: 'Reprodução incorporada indisponível',
        description: resolved.message,
        canRetry: false,
      });
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      reportError(classifyYouTubePlayerError(null));
      return;
    }

    if (resolved.provider === 'official-embed') {
      setPlayerStatus('loading');
      return;
    }

    // Official YouTube IFrame Player API flow (never autoplays, destroys cleanly on switch/unmount)
    let cancelled = false;
    setPlayerStatus('loading');

    const cleanupPlayer = () => {
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignore cleanup errors if DOM already detached
        }
        ytPlayerRef.current = null;
      }
      if (playerHostRef.current) {
        playerHostRef.current.innerHTML = '';
      }
    };

    cleanupPlayer();

    void loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !playerHostRef.current) {
          return;
        }
        const mountTarget = document.createElement('div');
        mountTarget.className = 'h-full w-full';
        playerHostRef.current.innerHTML = '';
        playerHostRef.current.appendChild(mountTarget);

        const playerVars: Record<string, string | number> = {
          autoplay: 0,
          rel: 0,
          playsinline: 1,
          modestbranding: 1,
          enablejsapi: 1,
        };
        if (origin && (origin.startsWith('https://') || origin.startsWith('http://'))) {
          playerVars.origin = origin;
        }

        const instance = new YT.Player(mountTarget, {
          host: 'https://www.youtube.com',
          width: '100%',
          height: '100%',
          videoId: resolved.videoId,
          playerVars,
          events: {
            onReady: () => {
              if (cancelled) return;
              // Ensure iframe carries descriptive accessible title and mobile-friendly sizing
              const iframe = playerHostRef.current?.querySelector('iframe');
              if (iframe) {
                iframe.title = title;
                iframe.className = 'h-full w-full border-0';
                iframe.setAttribute('allowfullscreen', 'true');
                iframe.setAttribute(
                  'allow',
                  'accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen'
                );
                iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
              }
              setPlayerStatus('ready');
            },
            onError: (event) => {
              if (cancelled) return;
              cleanupPlayer();
              reportError(classifyYouTubePlayerError(event?.data ?? null));
            },
          },
        });

        ytPlayerRef.current = instance;
      })
      .catch(() => {
        if (cancelled) return;
        cleanupPlayer();
        reportError(classifyYouTubePlayerError(null));
      });

    return () => {
      cancelled = true;
      cleanupPlayer();
    };
  }, [resolved, origin, title, reloadCounter, reportError]);

  const externalHref = resolved.ok ? resolved.externalUrl : resolved.externalUrl;

  return (
    <section
      aria-label={`Player integrado: ${title}`}
      data-testid="integrated-video-player"
      data-player-state={playerStatus}
      data-player-provider={resolved.ok ? resolved.provider : 'blocked'}
      className="scroll-mt-20 overflow-hidden rounded-2xl border border-white/15 bg-[#121216] shadow-2xl"
    >
      {/* Top Bar: Metadata + Close Control */}
      <div className="flex items-start justify-between gap-3 border-b border-white/8 px-4 py-3.5 sm:px-5">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400">
            {sourceLabel && <span className="font-semibold text-[#E10600]">{sourceLabel}</span>}
            {sourceLabel && publishedLabel && <span aria-hidden="true">·</span>}
            {publishedLabel && (
              <span className="font-mono tabular-nums text-zinc-400">{publishedLabel}</span>
            )}
          </div>
          <h3 className="text-base font-semibold leading-snug text-white sm:text-lg">
            {title}
          </h3>
          {subtitle && <p className="text-xs text-zinc-400">{subtitle}</p>}
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar player"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#0D0D10] text-zinc-300 transition-colors hover:border-white/25 hover:text-white focus-visible:outline-2 focus-visible:outline-[#E10600]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Responsive 16:9 Stage (Android-safe inline container, zero autoplay) */}
      <div
        className={`relative w-full bg-black ${
          playerStatus === 'error'
            ? 'min-h-[248px] sm:aspect-video'
            : 'aspect-video'
        }`}
      >
        {playerStatus === 'error' && playerError ? (
          <div
            role="alert"
            data-testid="integrated-player-error"
            className="flex h-full min-h-[248px] w-full flex-col items-center justify-center gap-3 px-5 py-6 text-center sm:min-h-0 sm:p-8"
          >
            <AlertCircle className="h-7 w-7 shrink-0 text-[#E10600]" aria-hidden="true" />
            <div className="max-w-md space-y-1.5">
              <p className="text-sm font-semibold text-white sm:text-base">
                {playerError.title}
              </p>
              <p className="text-xs leading-relaxed text-zinc-400">
                {playerError.description}
              </p>
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2.5">
              {playerError.canRetry && (
                <button
                  type="button"
                  onClick={() => setReloadCounter((c) => c + 1)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#18181F] px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-white/30 hover:bg-[#22222B]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tentar novamente</span>
                </button>
              )}
              {externalHref && (
                <a
                  href={externalHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="integrated-player-external-link"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#E10600] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#C40500]"
                >
                  <span>{externalButtonLabel}</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        ) : resolved.ok && resolved.provider === 'official-embed' ? (
          <>
            <iframe
              key={`${resolved.embedUrl}-${reloadCounter}`}
              src={resolved.embedUrl}
              title={title}
              className="h-full w-full border-0"
              allow="encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              onLoad={() => setPlayerStatus('ready')}
              onError={() => reportError(classifyYouTubePlayerError(null))}
            />
            {playerStatus === 'loading' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/75 text-xs text-zinc-300">
                Carregando player oficial...
              </div>
            )}
          </>
        ) : (
          <>
            <div
              ref={playerHostRef}
              className="h-full w-full"
              data-testid="youtube-player-mount"
            />
            {playerStatus === 'loading' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/75 text-xs text-zinc-300">
                Preparando player oficial do YouTube (toque para reproduzir)...
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Action Bar: Always preserves official external opening */}
      <div className="flex flex-col gap-3 border-t border-white/8 bg-[#0D0D10] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <p className="text-[11px] leading-relaxed text-zinc-400">{contextBadge}</p>

        {playerStatus !== 'error' && externalHref && (
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={externalHref}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="integrated-player-external-link"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#16161C] px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-white/30 hover:bg-[#1E1E26] whitespace-nowrap"
            >
              <span>{externalButtonLabel}</span>
              <ExternalLink className="h-3.5 w-3.5 text-zinc-300" aria-hidden="true" />
            </a>
          </div>
        )}
      </div>
    </section>
  );
}
