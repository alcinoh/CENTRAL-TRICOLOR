import { ArrowRight, ChevronRight, ExternalLink, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BRAND_CONFIG } from '../config/brand';
import { VIDEO_CHANNELS } from '../config/sources';
import type { AutoRefreshState } from '../hooks/useAutoRefresh';
import { useFootballData } from '../providers/FootballDataProvider';
import { useMediaData } from '../providers/MediaDataProvider';
import { formatSyncTimestamp } from '../services/dataClient';
import {
  EDITORIAL_CATEGORY_BY_ID,
  MARKET_STATUS_BY_ID,
  curateEditorialVideos,
  selectHomeEditorialHighlights,
  type CuratedVideoItem,
} from '../services/editorialEngine';
import {
  formatCompetitionNamePtBr,
  formatMatchDateTimePtBr,
  formatSeasonLabelPtBr,
  formatStatusPtBr,
  formatVenue,
} from '../services/footballFormatters';
import type { ModuleId } from '../types/modules';
import {
  formatAgendaDatePtBr,
  getConfirmationMeta,
} from '../components/agenda/Agenda2027Section';
import { SpfcCrest } from '../components/brand/SpfcCrest';
import { TricolorStripe } from '../components/brand/TricolorStripe';
import { ClubCrest } from '../components/common/ClubCrest';
import { EditorialImage } from '../components/common/EditorialImage';
import { ModuleIcon } from '../components/layout/ModuleIcon';
import { IntegratedVideoPlayer } from '../components/media/IntegratedVideoPlayer';

const ACTIVE_RSS_FALLBACK_NAMES = [
  'São Paulo FC Oficial',
  'ge.globo — São Paulo',
  'UOL Esporte — SPFC',
  'CONMEBOL Oficial',
] as const;

interface InicioModuleProps {
  onNavigate: (id: ModuleId) => void;
  syncState: AutoRefreshState;
}

function LeadArticleImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return null;
  }
  return (
    <div className="aspect-[16/9] w-full overflow-hidden rounded-xl border border-white/10 bg-[#0D0D10]">
      <img
        src={src}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
      />
    </div>
  );
}

export function InicioModule({ onNavigate, syncState }: InicioModuleProps) {
  const { agenda2027, overview, isLoadingOverview, overviewError } = useFootballData();
  const { news, isLoadingNews, loadNews, videos, isLoadingVideos, loadVideos } = useMediaData();
  const [activeHomeVideo, setActiveHomeVideo] = useState<CuratedVideoItem | null>(null);
  const homePlayerAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void loadNews(false);
    void loadVideos(false);
  }, [loadNews, loadVideos]);

  const clubId = overview?.club?.id ?? null;
  const currentYear = new Date().getFullYear();
  const isHistoricalSeason =
    Boolean(overview?.isHistoricalArchive) ||
    (overview?.activeSeason !== null &&
      overview?.activeSeason !== undefined &&
      overview.activeSeason < currentYear);
  const isSeasonEnded =
    !isHistoricalSeason &&
    (Boolean(overview?.isSeasonEnded) ||
      Boolean(
        overview?.status === 'ready' &&
          overview.upcomingFixtures.length === 0 &&
          overview.recentResults.length > 0 &&
          !overview.live.isLive
      ));
  const seasonLabel = formatSeasonLabelPtBr(overview?.activeSeason ?? 2026, isSeasonEnded);
  const sourceLabel = overview?.sourceLabel ?? 'API Dados Futebol (Plano Gratuito)';
  const nextMatch = overview?.upcomingFixtures[0] ?? null;
  const latestResult = overview?.recentResults[0] ?? null;
  const recentStrip = (overview?.recentResults ?? []).slice(0, 3);
  const featuredMatch = nextMatch ?? latestResult;
  const isShowingRecentFallback = !nextMatch && Boolean(latestResult);

  const live = overview?.live ?? null;
  const primaryStanding = overview?.spfcPrimaryStanding ?? null;
  const standingsCompetitions =
    overview?.competitions.filter((comp) => comp.hasStandings) ?? [];

  const editorialHighlights = useMemo(
    () => selectHomeEditorialHighlights(news?.articles ?? []),
    [news]
  );

  const activeNewsSources = news?.sources.length
    ? news.sources.map((s) => s.name)
    : [...ACTIVE_RSS_FALLBACK_NAMES];

  const curatedVideos = useMemo(
    () => curateEditorialVideos(videos?.videos ?? []),
    [videos]
  );

  const homeFeaturedVideos = useMemo(() => {
    const directSpfcPool = curatedVideos.recentVideos.filter((v) => v.isDirectSpfcTitle);
    const fallbackPool = curatedVideos.recentVideos.filter(
      (v) => !v.isDirectSpfcTitle && v.isSpfcRelated
    );
    const orderedPool = [...directSpfcPool, ...fallbackPool];
    if (orderedPool.length === 0) {
      return [];
    }

    const picked: CuratedVideoItem[] = [];
    const usedIds = new Set<string>();

    // Always lead with the latest recent SPFCTV video when available
    const latestSpfctv = orderedPool.find((v) => v.channelId === 'spfctv');
    if (latestSpfctv) {
      picked.push(latestSpfctv);
      usedIds.add(latestSpfctv.videoId);
    }

    // Fill remaining slots with newest direct-SPFC-title videos across integrated channels
    for (const candidate of orderedPool) {
      if (picked.length >= 3) break;
      if (usedIds.has(candidate.videoId)) continue;
      picked.push(candidate);
      usedIds.add(candidate.videoId);
    }

    return picked;
  }, [curatedVideos]);

  const handleSelectHomeVideo = (video: CuratedVideoItem) => {
    setActiveHomeVideo(video);
    window.requestAnimationFrame(() => {
      homePlayerAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const renderMatchSides = () => {
    if (!featuredMatch) {
      return (
        <div className="flex items-center justify-between py-2">
          <div className="flex items-center gap-2.5">
            <SpfcCrest size={28} />
            <span className="font-display-tricolor text-xl font-bold text-white">
              SPFC
            </span>
          </div>
          <span className="font-mono text-sm text-zinc-500">×</span>
          <span className="text-sm font-medium text-zinc-400">
            {isLoadingOverview ? 'Carregando...' : 'Indisponível'}
          </span>
        </div>
      );
    }

    const homeIsSpfc =
      featuredMatch.isSpfcHome || (clubId !== null && featuredMatch.homeTeamId === clubId);
    const awayIsSpfc =
      !featuredMatch.isSpfcHome && (clubId !== null ? featuredMatch.awayTeamId === clubId : true);

    return (
      <div className="space-y-2 py-1">
        <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
          <span className="truncate">
            {formatCompetitionNamePtBr(featuredMatch.leagueName)}
            {featuredMatch.leagueRound ? ` · ${featuredMatch.leagueRound}` : ''}
          </span>
          <span className="shrink-0 font-mono tabular-nums text-zinc-500">
            {formatMatchDateTimePtBr(featuredMatch.kickoffIso)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 py-1">
          <div className="flex min-w-0 items-center gap-2">
            <ClubCrest
              name={homeIsSpfc ? 'São Paulo' : featuredMatch.homeTeamName}
              dadosFutebolId={isHistoricalSeason ? null : featuredMatch.homeTeamId}
              apiFootballId={isHistoricalSeason ? featuredMatch.homeTeamId : null}
              abbr={featuredMatch.homeTeamAbbr}
              crestUrl={featuredMatch.homeTeamCrestUrl}
              competitionContext={featuredMatch.leagueName}
              isSpfc={homeIsSpfc}
              size={26}
            />
            <span
              className={`truncate text-sm font-semibold ${
                homeIsSpfc ? 'text-white' : 'text-zinc-200'
              }`}
            >
              {homeIsSpfc ? 'São Paulo' : featuredMatch.homeTeamName}
            </span>
          </div>

          <span className="shrink-0 font-mono text-base font-semibold text-white tabular-nums">
            {featuredMatch.category === 'scheduled'
              ? '×'
              : `${featuredMatch.homeScore ?? 0} × ${featuredMatch.awayScore ?? 0}`}
          </span>

          <div className="flex min-w-0 items-center justify-end gap-2">
            <span
              className={`truncate text-right text-sm font-semibold ${
                awayIsSpfc ? 'text-white' : 'text-zinc-200'
              }`}
            >
              {awayIsSpfc ? 'São Paulo' : featuredMatch.awayTeamName}
            </span>
            <ClubCrest
              name={awayIsSpfc ? 'São Paulo' : featuredMatch.awayTeamName}
              dadosFutebolId={isHistoricalSeason ? null : featuredMatch.awayTeamId}
              apiFootballId={isHistoricalSeason ? featuredMatch.awayTeamId : null}
              abbr={featuredMatch.awayTeamAbbr}
              crestUrl={featuredMatch.awayTeamCrestUrl}
              competitionContext={featuredMatch.leagueName}
              isSpfc={awayIsSpfc}
              size={26}
            />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-8">
      {/* Dominant Focal Anchor: MorumBIS Hero + SPFC Crest */}
      <section
        aria-label="Apresentação da Central Tricolor"
        className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#121216]"
      >
        <div className="relative min-h-[260px] sm:min-h-[300px]">
          <EditorialImage
            src={BRAND_CONFIG.assets.stadiumHero}
            alt="Vista noturna do estádio com iluminação tricolor"
            fill
            fallbackLabel="Estádio MorumBIS · São Paulo FC"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/70 to-[#09090B]/25"
          />

          <div className="relative z-10 flex min-h-[260px] flex-col justify-end p-5 sm:min-h-[300px] sm:p-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex items-start gap-4 sm:items-center sm:gap-5">
                <div className="shrink-0 drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)]">
                  <SpfcCrest size={64} />
                </div>
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-zinc-300">
                    <span>{BRAND_CONFIG.clubFullName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{overview?.club?.venueName ?? BRAND_CONFIG.stadiumName}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {overview?.activeSeason
                        ? isHistoricalSeason
                          ? `Dados históricos · Temporada ${overview.activeSeason}`
                          : `Temporada ${seasonLabel} · Central Editorial 2027`
                        : 'Temporada 2026 (encerrada) · Central Editorial 2027'}
                    </span>
                  </div>
                  <h1 className="font-display-tricolor text-4xl font-bold tracking-tight text-white sm:text-5xl">
                    CENTRAL TRICOLOR
                  </h1>
                  <p className="max-w-xl text-sm leading-relaxed text-zinc-300 sm:text-[15px]">
                    Central editorial e esportiva do São Paulo FC: destaques da preparação para
                    2027, mercado da bola verificado, vídeos com player integrado e dados oficiais.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('ao-vivo')}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#E10600] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#C40500] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap"
                >
                  <span>Central ao vivo</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
        <TricolorStripe />
      </section>

      {/* Agenda Tricolor · 2027 (FPF, SPFC e CBF) */}
      {agenda2027 && (
        <section
          aria-label="Agenda Tricolor 2027 oficial"
          data-testid="home-agenda-2027"
          className="space-y-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display-tricolor text-2xl font-bold text-white">
                Agenda Tricolor · 2027
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Compromissos oficiais confirmados e previstos · fontes primárias FPF, SPFC e CBF
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('jogos')}
              className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-[#F4F4F5] hover:text-[#E10600] whitespace-nowrap"
            >
              <span>Abrir Agenda 2027 completa</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* 1. Next Confirmed Match (Copinha 2027 Sub-20) */}
            {agenda2027.nextConfirmedMatch && (
              <button
                type="button"
                onClick={() => onNavigate('jogos')}
                className="group flex flex-col justify-between rounded-2xl border border-white/12 bg-[#121216] p-5 text-left transition-colors hover:border-white/25 hover:bg-[#16161C] focus-visible:outline-2 focus-visible:outline-[#E10600]"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-emerald-400">
                      {getConfirmationMeta(agenda2027.nextConfirmedMatch.confirmationLevel).label}
                    </span>
                    <span className="font-mono text-zinc-400 tabular-nums">
                      {formatAgendaDatePtBr(agenda2027.nextConfirmedMatch.dateIso)} ·{' '}
                      {agenda2027.nextConfirmedMatch.timeBrasilia}
                    </span>
                  </div>

                  <p className="text-xs font-medium text-zinc-400">
                    {agenda2027.nextConfirmedMatch.competitionShortName} ·{' '}
                    {agenda2027.nextConfirmedMatch.squadCategory === 'sub20'
                      ? 'Sub-20'
                      : 'Profissional'}
                  </p>

                  <div className="flex items-center justify-between gap-2 py-1">
                    <div className="flex min-w-0 items-center gap-2">
                      <ClubCrest
                        name={agenda2027.nextConfirmedMatch.homeTeamName}
                        isSpfc={agenda2027.nextConfirmedMatch.isSpfcHome}
                        competitionContext={agenda2027.nextConfirmedMatch.competitionId}
                        size={24}
                      />
                      <span className="truncate text-sm font-semibold text-white">
                        {agenda2027.nextConfirmedMatch.homeTeamName}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-zinc-500">×</span>
                    <div className="flex min-w-0 items-center justify-end gap-2">
                      <span className="truncate text-right text-sm font-semibold text-zinc-200">
                        {agenda2027.nextConfirmedMatch.awayTeamName}
                      </span>
                      <ClubCrest
                        name={agenda2027.nextConfirmedMatch.awayTeamName}
                        isSpfc={!agenda2027.nextConfirmedMatch.isSpfcHome}
                        competitionContext={agenda2027.nextConfirmedMatch.competitionId}
                        size={24}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-4 space-y-1 border-t border-white/8 pt-3 text-xs text-zinc-400">
                  <p className="truncate text-zinc-300">
                    {agenda2027.nextConfirmedMatch.venueName}
                    {agenda2027.nextConfirmedMatch.venueCity
                      ? ` · ${agenda2027.nextConfirmedMatch.venueCity}`
                      : ''}
                  </p>
                  <p className="truncate text-emerald-400">
                    {agenda2027.nextConfirmedMatch.broadcast.label} ·{' '}
                    {agenda2027.nextConfirmedMatch.broadcast.distributionLabel}
                  </p>
                </div>
              </button>
            )}

            {/* 2. Paulistão 2027 Opener (Profissional · Partial) */}
            {agenda2027.nextProfessionalMatch && (
              <button
                type="button"
                onClick={() => onNavigate('jogos')}
                className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#121216] p-5 text-left transition-colors hover:border-white/25 hover:bg-[#16161C] focus-visible:outline-2 focus-visible:outline-[#E10600]"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-amber-300">
                      {getConfirmationMeta(agenda2027.nextProfessionalMatch.confirmationLevel).label}
                    </span>
                    <span className="text-zinc-500">Profissional</span>
                  </div>

                  <p className="text-xs font-medium text-zinc-400">
                    {agenda2027.nextProfessionalMatch.competitionShortName} ·{' '}
                    {agenda2027.nextProfessionalMatch.stageLabel}
                  </p>

                  <div className="flex items-center justify-between gap-2 py-1">
                    <div className="flex min-w-0 items-center gap-2">
                      <ClubCrest
                        name={agenda2027.nextProfessionalMatch.homeTeamName}
                        isSpfc={agenda2027.nextProfessionalMatch.isSpfcHome}
                        competitionContext={agenda2027.nextProfessionalMatch.competitionId}
                        size={24}
                      />
                      <span className="truncate text-sm font-semibold text-white">
                        {agenda2027.nextProfessionalMatch.homeTeamName}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-zinc-500">×</span>
                    <div className="flex min-w-0 items-center justify-end gap-2">
                      <span className="truncate text-right text-sm font-semibold text-zinc-200">
                        {agenda2027.nextProfessionalMatch.awayTeamName}
                      </span>
                      <ClubCrest
                        name={agenda2027.nextProfessionalMatch.awayTeamName}
                        isSpfc={!agenda2027.nextProfessionalMatch.isSpfcHome}
                        competitionContext={agenda2027.nextProfessionalMatch.competitionId}
                        size={24}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-4 space-y-1 border-t border-white/8 pt-3 text-xs text-zinc-400">
                  <p className="text-zinc-300">
                    {agenda2027.nextProfessionalMatch.venueName
                      ? `${agenda2027.nextProfessionalMatch.venueName} · 8 jogos definidos na 1ª fase`
                      : '8 confrontos definidos na 1ª fase'}
                  </p>
                  <p className="text-zinc-500">Data, horário e transmissão a definir pela FPF</p>
                </div>
              </button>
            )}

            {/* 3. Brasileirão 2027 Official CBF Calendar Window */}
            {(() => {
              const brasileirao = agenda2027.competitions.find((c) => c.id === 'brasileirao-2027');
              if (!brasileirao) return null;
              return (
                <button
                  type="button"
                  onClick={() => onNavigate('jogos')}
                  className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#121216] p-5 text-left transition-colors hover:border-white/25 hover:bg-[#16161C] focus-visible:outline-2 focus-visible:outline-[#E10600]"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-zinc-400">Janela oficial CBF</span>
                      <span className="text-zinc-500">Profissional</span>
                    </div>

                    <p className="font-display-tricolor text-xl font-bold text-white">
                      {brasileirao.shortName}
                    </p>

                    <p className="font-mono text-sm font-semibold text-zinc-200 tabular-nums">
                      {brasileirao.windowLabel}
                    </p>
                  </div>

                  <div className="mt-4 space-y-1 border-t border-white/8 pt-3 text-xs text-zinc-400">
                    <p className="text-zinc-300">Confrontos individuais ainda não divulgados</p>
                    <p className="text-zinc-500">
                      Fonte: {brasileirao.officialSource.organization} · sem jogos simulados
                    </p>
                  </div>
                </button>
              );
            })()}
          </div>
        </section>
      )}

      {/* Destaques Editoriais 2027 */}
      <section
        aria-label="Destaques editoriais do São Paulo FC"
        data-testid="home-editorial-highlights"
        className="space-y-4"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display-tricolor text-2xl font-bold text-white">
              Destaques editoriais · 2027
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Cobertura priorizada sobre o São Paulo FC · fontes RSS oficiais e jornalísticas
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {news?.fetchedAtIso && (
              <span className="font-mono text-xs text-zinc-500 tabular-nums">
                Atualizado: {formatSyncTimestamp(news.fetchedAtIso)}
              </span>
            )}
            <button
              type="button"
              onClick={() => onNavigate('noticias')}
              className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-[#F4F4F5] hover:text-[#E10600] whitespace-nowrap"
            >
              <span>Abrir central de notícias</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {isLoadingNews && !news ? (
          <div className="rounded-2xl border border-white/10 bg-[#121216] p-6 text-sm text-zinc-400">
            Carregando destaques reais das fontes RSS do São Paulo FC...
          </div>
        ) : editorialHighlights.lead ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Lead Direct-SPFC Story */}
            <a
              href={editorialHighlights.lead.url}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="home-editorial-lead"
              className="group flex flex-col justify-between gap-4 rounded-2xl border border-white/12 bg-[#121216] p-5 transition-colors hover:border-white/25 hover:bg-[#16161C] focus-visible:outline-2 focus-visible:outline-[#E10600] lg:col-span-7"
            >
              <div className="space-y-3.5">
                {editorialHighlights.lead.imageUrl && (
                  <LeadArticleImage
                    src={editorialHighlights.lead.imageUrl}
                    alt={editorialHighlights.lead.title}
                  />
                )}

                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
                  <span
                    className={
                      editorialHighlights.lead.sourceId === 'spfc-oficial'
                        ? 'font-semibold text-[#E10600]'
                        : 'font-semibold text-zinc-100'
                    }
                  >
                    {editorialHighlights.lead.sourceName}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-zinc-300">
                    {EDITORIAL_CATEGORY_BY_ID[editorialHighlights.lead.primaryCategory].label}
                  </span>
                  {editorialHighlights.lead.marketStatus && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${
                          MARKET_STATUS_BY_ID[editorialHighlights.lead.marketStatus].toneClass
                        }`}
                      >
                        {MARKET_STATUS_BY_ID[editorialHighlights.lead.marketStatus].label}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-zinc-500">
                    {formatSyncTimestamp(editorialHighlights.lead.publishedAtIso)}
                  </span>
                </div>

                <h3 className="font-display-tricolor text-2xl font-bold leading-tight text-white transition-colors group-hover:text-[#F4F4F5] sm:text-[26px]">
                  {editorialHighlights.lead.title}
                </h3>

                {editorialHighlights.lead.summary && (
                  <p className="line-clamp-3 text-sm leading-relaxed text-zinc-300">
                    {editorialHighlights.lead.summary}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-white/8 pt-3 text-xs text-zinc-400">
                <span>
                  {editorialHighlights.lead.freshness.relativeLabel} · Abrir matéria original
                </span>
                <ExternalLink
                  className="h-3.5 w-3.5 text-zinc-500 transition-colors group-hover:text-white"
                  aria-hidden="true"
                />
              </div>
            </a>

            {/* Secondary SPFC Stories + Active Sources */}
            <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#121216] p-5 lg:col-span-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Mais recentes do São Paulo FC
                  </h3>
                  <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                    {editorialHighlights.directSpfcCount} matérias SPFC
                  </span>
                </div>

                {!editorialHighlights.hasRecentNews && (
                  <p className="rounded-xl border border-white/10 bg-[#0D0D10] px-3.5 py-2.5 text-xs text-zinc-400">
                    Nenhuma publicação nos últimos 14 dias. Exibindo as matérias mais recentes
                    disponíveis nos feeds oficiais.
                  </p>
                )}

                <ul
                  aria-label="Manchetes recentes do São Paulo FC"
                  className="divide-y divide-white/8"
                >
                  {editorialHighlights.secondary.map((article) => (
                    <li key={article.id} className="py-3 first:pt-1">
                      <a
                        href={article.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group flex items-start justify-between gap-3 text-left"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-zinc-400">
                            <span
                              className={
                                article.sourceId === 'spfc-oficial'
                                  ? 'font-semibold text-[#E10600]'
                                  : 'font-medium text-zinc-300'
                              }
                            >
                              {article.sourceName}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{EDITORIAL_CATEGORY_BY_ID[article.primaryCategory].shortLabel}</span>
                            {article.marketStatus && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={`font-semibold ${
                                    MARKET_STATUS_BY_ID[article.marketStatus].toneClass
                                  }`}
                                >
                                  {MARKET_STATUS_BY_ID[article.marketStatus].shortLabel}
                                </span>
                              </>
                            )}
                          </div>
                          <p className="line-clamp-2 text-sm font-medium leading-snug text-zinc-100 transition-colors group-hover:text-white">
                            {article.title}
                          </p>
                          <p className="font-mono text-[11px] text-zinc-500 tabular-nums">
                            {formatSyncTimestamp(article.publishedAtIso)} ·{' '}
                            {article.freshness.relativeLabel}
                          </p>
                        </div>
                        <ExternalLink
                          className="mt-1 h-3.5 w-3.5 shrink-0 text-zinc-500 transition-colors group-hover:text-white"
                          aria-hidden="true"
                        />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-4 border-t border-white/8 pt-3 text-xs text-zinc-400">
                <p className="font-medium text-zinc-200">
                  Fontes RSS ativas ({activeNewsSources.length})
                </p>
                <p className="mt-0.5 leading-relaxed text-zinc-500">
                  {activeNewsSources.join(' · ')}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-[#121216] p-6 text-sm text-zinc-400">
            Nenhuma notícia recente disponível no momento nos feeds RSS oficiais.
          </div>
        )}

        {/* Compact Mercado da Bola Pulse on Início */}
        {editorialHighlights.marketPulse.length > 0 && (
          <div className="rounded-2xl border border-white/10 bg-[#121216] p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Radar do Mercado da Bola · Classificação editorial
                </h3>
                <p className="mt-0.5 text-[11px] text-zinc-500">
                  Rumores e especulações são identificados separadamente de confirmações oficiais.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('noticias')}
                className="inline-flex min-h-[40px] items-center gap-1 text-xs font-semibold text-zinc-200 hover:text-[#E10600]"
              >
                <span>Ver Mercado da Bola</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <ul className="divide-y divide-white/8">
              {editorialHighlights.marketPulse.map((item) => {
                const statusInfo = item.marketStatus
                  ? MARKET_STATUS_BY_ID[item.marketStatus]
                  : null;
                return (
                  <li key={item.id} className="py-2.5 first:pt-1 last:pb-0">
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-zinc-100 group-hover:text-white">
                          {item.title}
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-zinc-400">
                          {statusInfo && (
                            <span className={`font-semibold ${statusInfo.toneClass}`}>
                              {statusInfo.label}
                            </span>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{item.sourceName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-zinc-500">
                            {formatSyncTimestamp(item.publishedAtIso)}
                          </span>
                        </p>
                      </div>
                      <ExternalLink
                        className="h-3.5 w-3.5 shrink-0 text-zinc-500 group-hover:text-white"
                        aria-hidden="true"
                      />
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {/* Vídeos Recentes do Tricolor com Player Integrado */}
      <section
        aria-label="Vídeos recentes do São Paulo FC"
        data-testid="home-recent-videos"
        className="space-y-4"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display-tricolor text-2xl font-bold text-white">
              Vídeos recentes do Tricolor
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Assista aqui no player integrado ou abra no YouTube · destaque para SPFCTV e cobertura
              do São Paulo FC
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('videos')}
            className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-[#F4F4F5] hover:text-[#E10600] whitespace-nowrap"
          >
            <span>Ver todos os canais ({VIDEO_CHANNELS.length})</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Single Active 16:9 Integrated Video Player inside Início */}
        {activeHomeVideo && (
          <div ref={homePlayerAnchorRef} className="scroll-mt-20">
            <IntegratedVideoPlayer
              key={activeHomeVideo.id}
              title={activeHomeVideo.title}
              subtitle={activeHomeVideo.channelName}
              sourceLabel={activeHomeVideo.channelName}
              publishedLabel={formatSyncTimestamp(activeHomeVideo.publishedAtIso)}
              url={activeHomeVideo.url}
              videoId={activeHomeVideo.videoId}
              externalButtonLabel="Abrir no YouTube"
              contextBadge="YouTube IFrame Player API oficial · sem reprodução automática · vídeo mantido no canal original"
              onClose={() => setActiveHomeVideo(null)}
            />
          </div>
        )}

        {isLoadingVideos && !videos ? (
          <div className="rounded-2xl border border-white/10 bg-[#121216] p-6 text-sm text-zinc-400">
            Carregando vídeos recentes dos canais oficiais do YouTube...
          </div>
        ) : homeFeaturedVideos.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {homeFeaturedVideos.map((video) => {
              const isSelected = activeHomeVideo?.id === video.id;
              return (
                <article
                  key={video.id}
                  data-testid="home-video-card"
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
                      onClick={() => handleSelectHomeVideo(video)}
                      aria-label={`Assistir ${video.title} no player integrado`}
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

                    <div className="space-y-1.5 p-4">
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
                      </div>

                      <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-white">
                        {video.title}
                      </h3>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 border-t border-white/8 p-3">
                    <button
                      type="button"
                      onClick={() => handleSelectHomeVideo(video)}
                      data-testid="home-watch-inside-button"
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
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-[#0D0D10] px-3 py-2 text-xs font-medium text-zinc-300 transition-colors hover:border-white/30 hover:text-white focus-visible:outline-2 focus-visible:outline-[#E10600]"
                    >
                      <span>YouTube</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-[#121216] p-6 text-sm text-zinc-400">
            Nenhum vídeo recente sobre o São Paulo FC nos últimos 14 dias. Abra o módulo Vídeos
            para consultar o arquivo dos canais conectados.
          </div>
        )}
      </section>

      {/* Primary Matchday & Competition Summary Slots */}
      <section aria-label="Resumo operacional do clube" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display-tricolor text-2xl font-bold text-white">
            Resumo esportivo do Tricolor
          </h2>
          <span className="font-mono text-xs text-zinc-500 tabular-nums">
            Última verificação: {formatSyncTimestamp(syncState.lastCheckedAtIso)}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* Próximo Jogo / Último Resultado Real */}
          <button
            type="button"
            onClick={() => onNavigate('jogos')}
            className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#121216] p-5 text-left transition-colors hover:border-white/25 hover:bg-[#16161C] focus-visible:outline-2 focus-visible:outline-[#E10600]"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>
                  {isShowingRecentFallback
                    ? isHistoricalSeason
                      ? `Último resultado histórico · Temporada ${overview?.activeSeason}`
                      : `Último resultado · ${seasonLabel}`
                    : overview?.activeSeason
                      ? `Próximo compromisso · Temporada ${seasonLabel}`
                      : 'Próximo compromisso'}
                </span>
                <ChevronRight
                  className="h-4 w-4 text-zinc-500 transition-transform group-hover:translate-x-0.5 group-hover:text-white"
                  aria-hidden="true"
                />
              </div>

              {renderMatchSides()}
            </div>

            <div className="mt-4 border-t border-white/8 pt-3 text-xs text-zinc-400">
              {featuredMatch
                ? `${formatVenue(featuredMatch.venueName, featuredMatch.venueCity)} · ${
                    overview?.allFixtures.length ?? 0
                  } jogos em ${seasonLabel}`
                : isLoadingOverview
                  ? 'Consultando calendário 2026 na API Dados Futebol...'
                  : overviewError ?? 'Calendário indisponível no momento'}
            </div>
          </button>

          {/* Ao Vivo Real */}
          <button
            type="button"
            onClick={() => onNavigate('ao-vivo')}
            className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#121216] p-5 text-left transition-colors hover:border-white/25 hover:bg-[#16161C] focus-visible:outline-2 focus-visible:outline-[#E10600]"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>{live?.isLive ? 'Partida em andamento' : 'Placar ao vivo'}</span>
                <ChevronRight
                  className="h-4 w-4 text-zinc-500 transition-transform group-hover:translate-x-0.5 group-hover:text-white"
                  aria-hidden="true"
                />
              </div>

              {live?.isLive && live.fixture ? (
                <div className="space-y-1.5 py-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-2xl font-semibold text-white tabular-nums">
                      {live.fixture.homeScore ?? 0} : {live.fixture.awayScore ?? 0}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#E10600] tabular-nums">
                      {formatStatusPtBr(live.fixture.statusShort, live.fixture.elapsedMinutes)}
                    </span>
                  </div>
                  <p className="truncate text-xs text-zinc-300">
                    {live.fixture.homeTeamName} × {live.fixture.awayTeamName}
                  </p>
                </div>
              ) : (
                <div className="flex items-baseline justify-between py-2">
                  <span className="font-mono text-2xl font-medium text-white tabular-nums">
                    — : —
                  </span>
                  <span className="font-mono text-xs text-zinc-500 tabular-nums">
                    {isLoadingOverview ? 'Verificando' : 'Sem jogo'}
                  </span>
                </div>
              )}
            </div>

            <div className="mt-4 border-t border-white/8 pt-3 text-xs text-zinc-400">
              {live?.isLive && live.fixture
                ? `${formatCompetitionNamePtBr(live.fixture.leagueName)} · ${live.fixture.season}`
                : isLoadingOverview
                  ? 'Consultando /v1/partidas/ao-vivo...'
                  : 'Nenhuma partida do São Paulo em andamento agora'}
            </div>
          </button>

          {/* Classificação Real */}
          <button
            type="button"
            onClick={() => onNavigate('classificacao')}
            className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-[#121216] p-5 text-left transition-colors hover:border-white/25 hover:bg-[#16161C] focus-visible:outline-2 focus-visible:outline-[#E10600]"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>
                  {primaryStanding
                    ? `${isHistoricalSeason ? 'Histórico · ' : isSeasonEnded ? 'Classificação final · ' : ''}${formatCompetitionNamePtBr(primaryStanding.leagueName)} ${formatSeasonLabelPtBr(primaryStanding.season, isSeasonEnded)}`
                    : 'Classificação'}
                </span>
                <ChevronRight
                  className="h-4 w-4 text-zinc-500 transition-transform group-hover:translate-x-0.5 group-hover:text-white"
                  aria-hidden="true"
                />
              </div>

              {primaryStanding ? (
                <div className="py-1">
                  <p className="font-display-tricolor text-3xl font-bold text-white tabular-nums">
                    {primaryStanding.position}º lugar
                  </p>
                  <p className="mt-1 font-mono text-xs text-zinc-300 tabular-nums">
                    {primaryStanding.points} pts · {primaryStanding.played} jogos
                  </p>
                </div>
              ) : (
                <div className="py-1">
                  <p className="font-display-tricolor text-2xl font-bold text-white tabular-nums">
                    {isLoadingOverview
                      ? 'Carregando tabelas...'
                      : standingsCompetitions.length > 0
                        ? `${standingsCompetitions.length} tabela disponível`
                        : 'Classificação indisponível'}
                  </p>
                  <p className="mt-1 truncate text-xs text-zinc-400">
                    {standingsCompetitions.length > 0
                      ? standingsCompetitions
                          .map((c) => formatCompetitionNamePtBr(c.name))
                          .join(' · ')
                      : overviewError ?? 'Consultando competições do clube'}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-4 border-t border-white/8 pt-3 text-xs text-zinc-400">
              {primaryStanding
                ? `${sourceLabel} · ${formatSeasonLabelPtBr(primaryStanding.season, isSeasonEnded)}`
                : 'Abrir tabela oficial do Brasileirão 2026'}
            </div>
          </button>
        </div>

        {/* Últimos Resultados Reais da Temporada 2026 */}
        {recentStrip.length > 0 && (
          <div className="rounded-2xl border border-white/10 bg-[#121216] p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Últimos resultados · Temporada {seasonLabel}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('jogos')}
                className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-zinc-200 hover:text-[#E10600]"
              >
                <span>Ver todos ({overview?.recentResults.length})</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <ul className="divide-y divide-white/8">
              {recentStrip.map((match) => (
                <li
                  key={match.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                >
                  <span className="text-zinc-400">
                    {formatCompetitionNamePtBr(match.leagueName)} {match.season}
                    {match.leagueRound ? ` · ${match.leagueRound}` : ''}
                  </span>
                  <span className="font-medium text-white tabular-nums">
                    {match.homeTeamName}{' '}
                    <span className="font-mono font-semibold">
                      {match.homeScore ?? 0} × {match.awayScore ?? 0}
                    </span>{' '}
                    {match.awayTeamName}
                  </span>
                  <span className="font-mono text-zinc-500 tabular-nums">
                    {formatMatchDateTimePtBr(match.kickoffIso)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {overview?.planLimitationNote && (
          <p className="rounded-2xl border border-white/10 bg-[#121216] px-4 py-3 text-xs leading-relaxed text-zinc-400">
            <span className="font-semibold text-zinc-200">
              {isHistoricalSeason
                ? `Aviso de dados históricos (Temporada ${overview.activeSeason}):`
                : `Cobertura atual (${sourceLabel} · Temporada ${overview.activeSeason}):`}
            </span>{' '}
            {overview.planLimitationNote}
          </p>
        )}
      </section>

      {/* Direct Access to Onde Assistir & Android Widget */}
      <section
        aria-label="Serviços complementares"
        className="divide-y divide-white/8 rounded-2xl border border-white/10 bg-[#121216]"
      >
        <button
          type="button"
          onClick={() => onNavigate('onde-assistir')}
          className="flex min-h-[68px] w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-2 focus-visible:outline-[#E10600]"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#19191F] text-[#E10600]">
            <ModuleIcon moduleId="onde-assistir" className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-white">
              Onde assistir aos jogos do SPFC
            </span>
            <span className="block text-xs text-zinc-400">
              Transmissões confirmadas da Copinha 2027 (Cazé TV / Record) · Guia oficial de detentores
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('widget')}
          className="flex min-h-[68px] w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-2 focus-visible:outline-[#E10600]"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#19191F] text-[#E10600]">
            <ModuleIcon moduleId="widget" className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-white">
              Widget Android (Jetpack Glance)
            </span>
            <span className="block text-xs text-zinc-400">
              Prévia 2×2, 4×2 e 4×4 com próximo jogo confirmado de 2027 e payload JSON para Kotlin
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
        </button>
      </section>
    </div>
  );
}
