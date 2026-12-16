/**
 * Pure media player utilities for CENTRAL TRICOLOR.
 * Validates YouTube IDs and official HTTPS embed URLs without external secrets,
 * prevents autoplay, and classifies official YouTube IFrame API errors cleanly.
 */

export const YOUTUBE_IFRAME_API_SRC = 'https://www.youtube.com/iframe_api';

const YOUTUBE_VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'www.youtube-nocookie.com',
  'youtube-nocookie.com',
]);

/**
 * Strict allowlist of official, free-to-embed HTTPS player hosts supported for
 * authorized sports broadcasts in Onde Assistir (in addition to YouTube).
 */
const OFFICIAL_NON_YOUTUBE_EMBED_HOSTS = new Set([
  'player.twitch.tv',
  'player.vimeo.com',
  'geo.dailymotion.com',
  'www.dailymotion.com',
]);

export type MediaPlayerErrorKind =
  | 'embed_blocked'
  | 'video_unavailable'
  | 'invalid_parameter'
  | 'html5_error'
  | 'connection_error';

export interface MediaPlayerErrorInfo {
  kind: MediaPlayerErrorKind;
  code: number | null;
  title: string;
  description: string;
  canRetry: boolean;
}

export type ResolvedEmbedSource =
  | {
      ok: true;
      provider: 'youtube';
      videoId: string;
      embedUrl: string;
      externalUrl: string;
    }
  | {
      ok: true;
      provider: 'official-embed';
      embedUrl: string;
      externalUrl: string;
    }
  | {
      ok: false;
      reason: 'invalid_url' | 'untrusted_host' | 'not_embeddable';
      message: string;
      externalUrl: string | null;
    };

export function isValidYouTubeVideoId(videoId: string | null | undefined): videoId is string {
  return typeof videoId === 'string' && YOUTUBE_VIDEO_ID_PATTERN.test(videoId.trim());
}

/**
 * Accepts only safe http/https URLs and upgrades http YouTube/embed links or rejects
 * unsafe schemes (javascript:, data:, vbscript:, file:).
 */
export function sanitizeExternalHttpsUrl(rawUrl: string | null | undefined): string | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return null;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Extracts a validated 11-character YouTube video ID from standard watch, live,
 * shorts, embed, or youtu.be URLs.
 */
export function extractYouTubeVideoId(rawInput: string | null | undefined): string | null {
  if (typeof rawInput !== 'string') {
    return null;
  }
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return null;
  }
  if (isValidYouTubeVideoId(trimmed)) {
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) {
    return null;
  }

  if (host === 'youtu.be') {
    const candidate = parsed.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
    return isValidYouTubeVideoId(candidate) ? candidate : null;
  }

  const watchParam = parsed.searchParams.get('v');
  if (isValidYouTubeVideoId(watchParam)) {
    return watchParam;
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (
    segments.length >= 2 &&
    (segments[0] === 'embed' || segments[0] === 'live' || segments[0] === 'shorts')
  ) {
    const candidate = segments[1];
    return isValidYouTubeVideoId(candidate) ? candidate : null;
  }

  return null;
}

export function buildYouTubeWatchUrl(videoId: string): string | null {
  if (!isValidYouTubeVideoId(videoId)) {
    return null;
  }
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId.trim())}`;
}

/**
 * Official YouTube embed URL configured for mobile/Android WebView:
 * - autoplay=0 (never autoplays)
 * - playsinline=1 (inline playback inside 16:9 container on mobile)
 * - rel=0 (limits end-screen recommendations to the same channel)
 * - modestbranding=1
 * - enablejsapi=1 (compatible with YouTube IFrame Player API)
 */
export function buildYouTubeEmbedUrl(
  videoId: string,
  origin?: string | null
): string | null {
  if (!isValidYouTubeVideoId(videoId)) {
    return null;
  }

  const params = new URLSearchParams({
    autoplay: '0',
    rel: '0',
    playsinline: '1',
    modestbranding: '1',
    enablejsapi: '1',
  });

  if (origin) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.protocol === 'https:' || parsedOrigin.protocol === 'http:') {
        params.set('origin', parsedOrigin.origin);
      }
    } catch {
      // Omit invalid origin rather than rejecting valid video playback
    }
  }

  return `https://www.youtube.com/embed/${encodeURIComponent(videoId.trim())}?${params.toString()}`;
}

/**
 * Resolves either a YouTube video/stream or an allowlisted official HTTPS embed URL.
 * Rejects untrusted domains or non-HTTPS URLs so arbitrary frames can never be injected.
 */
export function resolveOfficialEmbedSource(input: {
  url?: string | null;
  embedUrl?: string | null;
  videoId?: string | null;
  origin?: string | null;
}): ResolvedEmbedSource {
  const safeExternalUrl = sanitizeExternalHttpsUrl(input.url);

  const resolvedVideoId =
    (isValidYouTubeVideoId(input.videoId) ? input.videoId.trim() : null) ??
    extractYouTubeVideoId(input.embedUrl) ??
    extractYouTubeVideoId(input.url);

  if (resolvedVideoId) {
    const embedUrl = buildYouTubeEmbedUrl(resolvedVideoId, input.origin);
    const watchUrl = safeExternalUrl ?? buildYouTubeWatchUrl(resolvedVideoId);
    if (embedUrl && watchUrl) {
      return {
        ok: true,
        provider: 'youtube',
        videoId: resolvedVideoId,
        embedUrl,
        externalUrl: watchUrl,
      };
    }
  }

  const candidateEmbed = sanitizeExternalHttpsUrl(input.embedUrl ?? input.url);
  if (!candidateEmbed) {
    return {
      ok: false,
      reason: 'invalid_url',
      message: 'Endereço de reprodução inválido ou não utiliza conexão segura HTTPS.',
      externalUrl: safeExternalUrl,
    };
  }

  const parsed = new URL(candidateEmbed);
  const host = parsed.hostname.toLowerCase();

  if (OFFICIAL_NON_YOUTUBE_EMBED_HOSTS.has(host)) {
    // Enforce autoplay=0/false on known non-YouTube official players too
    if (host === 'player.twitch.tv') {
      parsed.searchParams.set('autoplay', 'false');
    } else if (host === 'player.vimeo.com' || host.endsWith('dailymotion.com')) {
      parsed.searchParams.set('autoplay', '0');
    }

    return {
      ok: true,
      provider: 'official-embed',
      embedUrl: parsed.toString(),
      externalUrl: safeExternalUrl ?? candidateEmbed,
    };
  }

  return {
    ok: false,
    reason: 'untrusted_host',
    message:
      'Este provedor não possui incorporação oficial autorizada dentro do aplicativo. Abra na plataforma original.',
    externalUrl: safeExternalUrl ?? candidateEmbed,
  };
}

/**
 * Maps official YouTube IFrame Player API onError codes to clear Portuguese UX feedback.
 * Reference: https://developers.google.com/youtube/iframe_api_reference#Events
 */
export function classifyYouTubePlayerError(errorCode: number | null): MediaPlayerErrorInfo {
  if (errorCode === 101 || errorCode === 150) {
    return {
      kind: 'embed_blocked',
      code: errorCode,
      title: 'Incorporação bloqueada pelo proprietário do vídeo',
      description:
        'O canal desativou a reprodução incorporada fora do YouTube para este vídeo. Use o botão abaixo para assistir diretamente no YouTube.',
      canRetry: false,
    };
  }

  if (errorCode === 100) {
    return {
      kind: 'video_unavailable',
      code: 100,
      title: 'Vídeo indisponível no YouTube',
      description:
        'Este vídeo foi removido ou alterado para privado pelo canal original.',
      canRetry: false,
    };
  }

  if (errorCode === 2) {
    return {
      kind: 'invalid_parameter',
      code: 2,
      title: 'Identificador de vídeo inválido',
      description:
        'Não foi possível inicializar o player incorporado para este link. Tente abrir diretamente no YouTube.',
      canRetry: false,
    };
  }

  if (errorCode === 5) {
    return {
      kind: 'html5_error',
      code: 5,
      title: 'Erro de reprodução HTML5 neste navegador',
      description:
        'O player incorporado encontrou uma restrição de reprodução neste dispositivo. Você pode tentar novamente ou abrir no YouTube.',
      canRetry: true,
    };
  }

  return {
    kind: 'connection_error',
    code: errorCode,
    title: 'Não foi possível carregar o player incorporado',
    description:
      'Houve uma falha de conexão ou bloqueio de rede ao carregar o player oficial. Verifique sua conexão, tente novamente ou abra o link externo.',
    canRetry: true,
  };
}
