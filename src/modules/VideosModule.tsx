import { ChevronDown, ChevronUp, ExternalLink, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MODULE_BY_ID } from '../config/navigation';
import type { AutoRefreshState } from '../hooks/useAutoRefresh';
import { useMediaData } from '../providers/MediaDataProvider';
import { formatSyncTimestamp } from '../services/dataClient';
import {
  curateEditorialVideos,
  type CuratedVideoItem,
} from '../services/editorialEngine';
import type { VideoChannelId } from '../types/domain';
import { DataStatusNotice } from '../components/common/DataStatusNotice';
import { ModuleHeader } from '../components/common/ModuleHeader';
import { IntegratedVideoPlayer } from '../components/media/IntegratedVideoPlayer';

interface VideosModuleProps {
  syncState: AutoRefreshState;
}

const INITIAL_VISIBLE_VIDEOS = 18;

const CHANNEL_FILTERS: readonly { id: VideoChannelId; label: string }[] = [
  { id: 'todos', label: 'Todos os canais' },
  { id: 'spfctv', label: 'SPFCTV' },
  { id: 'nicola', label: 'Nicola' },
  { id: 'gabriel-sa', label: 'Gabriel Sá' },
  { id: 'uol', label: 'UOL' },
  { id: 'espn', label: 'ESPN' },
];

export function VideosModule({ syncState }: VideosModuleProps) {
  const { videos, isLoadingVideos, videosError, loadVideos } = useMediaData();
  const [selectedChannel, setSelectedChannel] = useState<VideoChannelId>('todos');
  const [showAll, setShowAll] = useState(false);
  const [showArchive, setShowArchive] = useState(false);
  // Single active video guarantees at most one embedded player instance at any time
  const [activeVideo, setActiveVideo] = useState<CuratedVideoItem | null>(null);
  const playerAnchorRef = useRef<HTMLDivElement | null>(null);

  const mod = MODULE_BY_ID.videos;

  useEffect(() => {
    void loadVideos(false);
  }, [loadVideos]);

  useEffect(() => {
    setShowAll(false);
  }, [selectedChannel]);

  const handleSelectVideo = (video: CuratedVideoItem) => {
    setActiveVideo(video);
    window.requestAnimationFrame(() => {
      playerAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const curated = useMemo(
    () => curateEditorialVideos(videos?.videos ?? []),
    [videos]
  );

  const { recentFilteredVideos, olderFilteredVideos } = useMemo(() => {
    const filterList = (list: CuratedVideoItem[]) => {
      if (selectedChannel === 'todos') {
        const spfcOnly = list.filter((v) => v.isDirectSpfcTitle || v.isSpfcRelated);
        return spfcOnly.length > 0 ? spfcOnly : list;
      }
      return list.filter((v) => v.channelId === selectedChannel);
    };

    return {
      recentFilteredVideos: filterList(curated.recentVideos),
      olderFilteredVideos: filterList(curated.olderVideos),
    };
  }, [curated, selectedChannel]);

  // Exclude videos already showcased in the SPFCTV spotlight from the combined main feed so nothing duplicates on screen
  const spfctvSpotlightIds = useMemo(
    () => new Set(curated.spfctvSpotlight.map((v) => v.videoId)),
    [curated.spfctvSpotlight]
  );

  const mainRecentFeed = useMemo(() => {
    if (selectedChannel !== 'todos') {
      return recentFilteredVideos;
    }
    const withoutSpotlight = recentFilteredVideos.filter(
      (v) => !spfctvSpotlightIds.has(v.videoId)
    );
    return withoutSpotlight.length > 0 ? withoutSpotlight : recentFilteredVideos;
  }, [selectedChannel, recentFilteredVideos, spfctvSpotlightIds]);

  const visibleRecentVideos = showAll
    ? mainRecentFeed
    : mainRecentFeed.slice(0, INITIAL_VISIBLE_VIDEOS);

  const unavailableChannels = useMemo(
    () => (videos?.channels ?? []).filter((c) => c.status === 'unavailable'),
    [videos]
  );

  const channelCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const v of curated.allUniqueVideos) {
      map[v.channelId] = (map[v.channelId] ?? 0) + 1;
    }
    return map;
  }, [curated.allUniqueVideos]);

  const renderVideoCard = (video: CuratedVideoItem, testId = 'video-card') => {
    const isSelected = activeVideo?.id === video.id;
    return (
      <article
        key={video.id}
        data-testid={testId}
        data-video-id={video.videoId}
        className={`flex flex-col justify-between overflow-hidden rounded-2xl border bg-[#121216] transition-colors ${
          isSelected
            ? 'border-[#E10600] bg-[#171216]'
            : 'border-white/10 hover:border-white/25 hover:bg-[#16161C]'
        }`}
      >
        <div>
          <button
            type="button"
            onClick={() => handleSelectVideo(video)}
            aria-label={`Assistir ${video.title} dentro da CENTRAL TRICOLOR`}
            className="group relative block aspect-video w-full overflow-hidden bg-[#0D0D10] text-left focus-visible:outline-2 focus-visible:outline-[#E10600]"
          >
            <img
              src={video.thumbnailUrl}
              alt={video.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover:bg-black/40"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#E10600] text-white shadow-lg transition-transform group-hover:scale-105">
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              </span>
            </div>
            {isSelected && (
              <span className="absolute left-3 top-3 rounded-lg bg-[#E10600] px-2.5 py-1 text-[11px] font-semibold text-white shadow">
                Aberto no player
              </span>
            )}
          </button>

          <div className="space-y-2 p-4">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400">
              <span
                className={
                  video.isOfficial
                    ? 'font-semibold text-[#E10600]'
                    : 'font-semibold text-zinc-200'
                }
              >
                {video.channelName}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-zinc-500">
                {formatSyncTimestamp(video.publishedAtIso)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-zinc-500">{video.freshness.relativeLabel}</span>
            </div>

            <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-white">
              {video.title}
            </h3>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-white/8 p-3">
          <button
            type="button"
            onClick={() => handleSelectVideo(video)}
            data-testid="watch-inside-button"
            className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#E10600] ${
              isSelected
                ? 'bg-[#E10600] text-white'
                : 'bg-white/10 text-white hover:bg-[#E10600]'
            }`}
          >
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            <span>{isSelected ? 'No player' : 'Assistir aqui'}</span>
          </button>

          <a
            href={video.url}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="open-youtube-link"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-[#0D0D10] px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-white/30 hover:text-white focus-visible:outline-2 focus-visible:outline-[#E10600]"
          >
            <span>Abrir no YouTube</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-8">
      <ModuleHeader
        title={mod.title}
        subtitle="Curadoria editorial do São Paulo FC · destaque SPFCTV, player integrado 16:9 e separação de arquivo (+14 dias)"
        plannedIntegration={mod.plannedIntegration}
        syncState={syncState}
      />

      {/* Interactive Channel Filter Bar */}
      <div
        role="tablist"
        aria-label="Filtrar por canal de vídeo"
        className="flex items-center gap-1.5 overflow-x-auto pb-1"
      >
        {CHANNEL_FILTERS.map((filter) => {
          const isActive = selectedChannel === filter.id;
          const count =
            filter.id === 'todos' ? curated.allUniqueVideos.length : (channelCounts[filter.id] ?? 0);
          return (
            <button
              key={filter.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`video-channel-${filter.id}`}
              onClick={() => setSelectedChannel(filter.id)}
              className={`min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#E10600] ${
                isActive
                  ? 'bg-[#E10600] text-white'
                  : 'bg-[#121216] text-zinc-400 hover:bg-[#19191F] hover:text-white'
              }`}
            >
              {filter.label}
              {videos?.status === 'ready' && (
                <span className="ml-1.5 font-mono text-[11px] opacity-80 tabular-nums">
                  ({count})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Integrated YouTube 16:9 Player (Single Active Instance, Zero Autoplay) */}
      {activeVideo && (
        <div ref={playerAnchorRef} className="scroll-mt-20">
          <IntegratedVideoPlayer
            key={activeVideo.id}
            title={activeVideo.title}
            subtitle={(() => {
              const matchedChannel = videos?.channels.find(
                (c) => c.id === activeVideo.channelId
              );
              return matchedChannel?.handle
                ? `Canal oficial ${activeVideo.channelName} (${matchedChannel.handle})`
                : activeVideo.channelName;
            })()}
            sourceLabel={activeVideo.channelName}
            publishedLabel={formatSyncTimestamp(activeVideo.publishedAtIso)}
            url={activeVideo.url}
            videoId={activeVideo.videoId}
            externalButtonLabel="Abrir no YouTube"
            contextBadge="YouTube IFrame Player API oficial · sem reprodução automática · vídeo mantido no canal original"
            onClose={() => setActiveVideo(null)}
          />
        </div>
      )}

      {/* Partial Channel Unavailability Notice */}
      {unavailableChannels.length > 0 && videos?.status === 'ready' && (
        <p className="rounded-2xl border border-white/10 bg-[#121216] px-4 py-3 text-xs leading-relaxed text-zinc-400">
          <span className="font-semibold text-zinc-200">Canal temporariamente indisponível:</span>{' '}
          {unavailableChannels
            .map((c) => `${c.name} (${c.errorMessage ?? 'sem resposta'})`)
            .join(' · ')}
          . Os demais canais continuam disponíveis normalmente.
        </p>
      )}

      {/* Loading / Full Error States */}
      {isLoadingVideos && !videos && (
        <div className="rounded-2xl border border-white/10 bg-[#121216] p-8 text-center text-sm text-zinc-400">
          Carregando vídeos recentes dos canais oficiais do YouTube...
        </div>
      )}

      {!isLoadingVideos && (videosError || videos?.status === 'unavailable') && (
        <DataStatusNotice
          title="Não foi possível carregar os vídeos do YouTube"
          description={videosError ?? videos?.message ?? 'Feeds do YouTube indisponíveis no momento.'}
          sourceLabel="YouTube · Feeds Atom oficiais"
          status="unavailable"
          checkedAtIso={videos?.fetchedAtIso ?? null}
          onRetry={() => void loadVideos(true)}
          isChecking={isLoadingVideos}
        />
      )}

      {/* SPFCTV Official Channel Spotlight (shown on combined view) */}
      {videos?.status === 'ready' &&
        selectedChannel === 'todos' &&
        curated.spfctvSpotlight.length > 0 && (
          <section
            aria-label="Destaque SPFCTV"
            data-testid="spfctv-spotlight"
            className="space-y-4 rounded-3xl border border-white/12 bg-[#121216] p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-display-tricolor text-2xl font-bold text-white">
                  Destaque SPFCTV · Canal oficial
                </h2>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Treinos, bastidores, entrevistas e conteúdos diretos do São Paulo FC no YouTube
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedChannel('spfctv')}
                className="inline-flex min-h-[40px] items-center gap-1 text-xs font-semibold text-[#E10600] hover:text-white"
              >
                <span>Ver todos da SPFCTV</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {curated.spfctvSpotlight.map((video) =>
                renderVideoCard(video, 'spfctv-spotlight-card')
              )}
            </div>
          </section>
        )}

      {/* Recent Videos Grid (<= 14 days) */}
      {videos?.status === 'ready' && (
        <section aria-label="Vídeos recentes do São Paulo FC" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display-tricolor text-2xl font-bold text-white">
                {selectedChannel === 'todos'
                  ? 'Vídeos recentes sobre o Tricolor'
                  : `Vídeos recentes · ${
                      CHANNEL_FILTERS.find((f) => f.id === selectedChannel)?.label ?? ''
                    }`}
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Publicações dos últimos 14 dias
                {curated.removedDuplicatesCount > 0 && (
                  <>
                    {' '}
                    ·{' '}
                    <span data-testid="video-dedup-count" className="tabular-nums">
                      {curated.removedDuplicatesCount}{' '}
                      {curated.removedDuplicatesCount === 1
                        ? 'duplicata removida'
                        : 'duplicatas removidas'}
                    </span>
                  </>
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-zinc-400 tabular-nums">
              <span>
                Exibindo {visibleRecentVideos.length} de {mainRecentFeed.length} recentes
              </span>
              {videos.fetchedAtIso && (
                <span className="text-zinc-500">
                  · Atualizado {formatSyncTimestamp(videos.fetchedAtIso)}
                </span>
              )}
            </div>
          </div>

          {visibleRecentVideos.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#121216] p-8 text-center">
              <p className="text-base font-semibold text-white">
                Nenhum vídeo publicado nos últimos 14 dias para este filtro
              </p>
              <p className="mx-auto mt-2 max-w-lg text-xs leading-relaxed text-zinc-400">
                Vídeos mais antigos não são misturados como recentes. Consulte a seção de
                publicações anteriores abaixo quando disponível.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {visibleRecentVideos.map((video) => renderVideoCard(video, 'video-card'))}
              </div>

              {!showAll && mainRecentFeed.length > INITIAL_VISIBLE_VIDEOS && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAll(true)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-white/15 bg-[#121216] px-6 py-2.5 text-xs font-semibold text-white transition-colors hover:border-white/30 hover:bg-[#19191F]"
                  >
                    Mostrar todos os {mainRecentFeed.length} vídeos recentes
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Separated Archive (+14 days) so old videos are never shown as recent */}
      {videos?.status === 'ready' && olderFilteredVideos.length > 0 && (
        <section
          aria-label="Publicações anteriores de vídeo"
          data-testid="videos-archive-section"
          className="space-y-4 rounded-2xl border border-white/10 bg-[#121216] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display-tricolor text-xl font-bold text-white">
                Publicações anteriores (+14 dias)
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Separadas do feed recente para não apresentar vídeos antigos como novidades ·{' '}
                <span className="font-mono tabular-nums">
                  {olderFilteredVideos.length}{' '}
                  {olderFilteredVideos.length === 1 ? 'vídeo' : 'vídeos'}
                </span>
              </p>
            </div>
            <button
              type="button"
              aria-expanded={showArchive}
              data-testid="toggle-videos-archive"
              onClick={() => setShowArchive((prev) => !prev)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#0D0D10] px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-white/30 hover:bg-[#19191F]"
            >
              <span>{showArchive ? 'Ocultar arquivo' : 'Exibir arquivo'}</span>
              {showArchive ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {showArchive && (
            <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-3">
              {olderFilteredVideos.map((video) => renderVideoCard(video, 'archive-video-card'))}
            </div>
          )}
        </section>
      )}

      {/* Verified YouTube Channels Status Directory */}
      {videos && videos.channels.length > 0 && (
        <section aria-label="Canais oficiais monitorados" className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display-tricolor text-xl font-bold text-white">
              Canais monitorados ({videos.channels.filter((c) => c.status === 'ready').length} de{' '}
              {videos.channels.length})
            </h2>
            <span className="font-mono text-xs text-zinc-500 tabular-nums">
              Cache de {videos.cacheTtlMinutes} min · YouTube Atom oficial
            </span>
          </div>

          <ul className="divide-y divide-white/8 rounded-2xl border border-white/10 bg-[#121216]">
            {videos.channels.map((channel) => (
              <li
                key={channel.id}
                className="flex flex-col gap-1.5 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">
                    {channel.name}{' '}
                    <span className="font-normal text-zinc-400">({channel.handle})</span>
                  </p>
                  <p className="truncate font-mono text-[11px] text-zinc-500">
                    ID: {channel.youtubeChannelId}
                  </p>
                </div>
                <div className="shrink-0 text-xs text-zinc-400">
                  {channel.status === 'ready' ? (
                    <span className="font-mono tabular-nums text-zinc-300">
                      Ativo · {channel.videoCount} vídeos
                      {(channel.id === 'uol' || channel.id === 'espn' || channel.id === 'nicola') &&
                        ` (${channel.spfcVideoCount} sobre SPFC)`}
                    </span>
                  ) : (
                    <span className="text-zinc-400">
                      Indisponível · {channel.errorMessage ?? 'sem resposta'}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
