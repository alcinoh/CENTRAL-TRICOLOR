import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { MODULES } from '../config/navigation';
import {
  curateEditorialVideos,
  selectHomeEditorialHighlights,
  type EnrichedEditorialArticle,
} from '../services/editorialEngine';
import {
  formatCompetitionNamePtBr,
  formatMatchDatePtBr,
  formatSeasonLabelPtBr,
  formatStatusPtBr,
  formatVenue,
} from '../services/footballFormatters';
import type { Agenda2027Payload, AgendaMatch2027 } from '../types/agenda';
import type { FootballOverviewPayload, RealMatchFixture } from '../types/football';
import type { NewsFeedPayload, VideosFeedPayload } from '../types/media';
import type { ModuleId } from '../types/modules';
import type {
  GlanceSnapshotPayloadV2,
  SeasonPhase,
  WidgetMatchSummary,
  WidgetNewsItem,
  WidgetSlotStatus,
  WidgetSourceState,
  WidgetVideoHighlight,
} from '../types/widget';
import { agenda2027Provider } from './agenda2027Provider';
import { dadosFutebolProvider } from './dadosFutebolProvider';
import { newsProvider } from './newsProvider';
import { collectRuntimeSecrets, sanitizeJsonPayload } from './securityMiddleware';
import { videosProvider } from './videosProvider';

const SNAPSHOT_CACHE_FILENAME = 'central-tricolor-widget-snapshot-v2.json';

export const WIDGET_SNAPSHOT_TTL_MS = {
  live_match: 60 * 1000, // 1 min
  active_season: 3 * 60 * 1000, // 3 min
  pre_season: 3 * 60 * 1000, // 3 min
  off_season: 5 * 60 * 1000, // 5 min
  unavailable: 30 * 1000, // 30 s
} as const;

export const SEASON_PHASE_LABELS: Record<SeasonPhase, string> = {
  live_match: 'Jogo em andamento',
  active_season: 'Temporada ativa',
  pre_season: 'Pré-temporada',
  off_season: 'Entressafra',
  unavailable: 'Fase indisponível',
};

const PRE_SEASON_STRONG_TITLE_PATTERN =
  /\b(pre-temporada|pre temporada|reapresenta(cao|r)?|paulistao 2027|copinha 2027|estreia em 2027|amistoso)\b/i;

export interface WidgetSnapshotSources {
  getFootballOverview: (options?: {
    forceRefresh?: boolean;
    includeLive?: boolean;
  }) => Promise<FootballOverviewPayload>;
  getNews: (options?: { forceRefresh?: boolean }) => Promise<NewsFeedPayload>;
  getVideos: (options?: { forceRefresh?: boolean }) => Promise<VideosFeedPayload>;
  getAgenda2027?: (options?: { forceRefresh?: boolean }) => Promise<Agenda2027Payload>;
}

export interface WidgetSnapshotResult {
  httpStatus: 200 | 503;
  payload: GlanceSnapshotPayloadV2;
  etag: string | null;
  cacheControl: string;
}

interface PersistedSnapshotRecord {
  payload: GlanceSnapshotPayloadV2;
  savedAtMs: number;
}

function buildDeepLinksMap(): Record<ModuleId, string> {
  return MODULES.reduce((acc, mod) => {
    acc[mod.id] = mod.androidDeepLink;
    return acc;
  }, {} as Record<ModuleId, string>);
}

function normalizeForMatch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function detectSeasonPhase(
  overview: FootballOverviewPayload | null,
  enrichedArticles: readonly EnrichedEditorialArticle[] = [],
  nowMs: number = Date.now()
): SeasonPhase {
  if (!overview || overview.status !== 'ready') {
    return 'unavailable';
  }

  if (overview.live.isLive && overview.live.fixture) {
    return 'live_match';
  }

  const upcomingCount = overview.upcomingFixtures.length;
  const isEnded =
    Boolean(overview.isSeasonEnded) ||
    (upcomingCount === 0 && overview.recentResults.length > 0 && !overview.live.isLive);

  if (!isEnded && upcomingCount > 0) {
    return 'active_season';
  }

  if (isEnded && upcomingCount > 0) {
    return 'pre_season';
  }

  // Conservative pre-season detection during off-season: requires >= 3 recent
  // direct SPFC news items explicitly about pre-season / reapresentacao within 14 days.
  const recentPrepSignals = enrichedArticles.filter((article) => {
    if (!article.isDirectSpfcFocus || !article.freshness.isRecentWindow) {
      return false;
    }
    const ts = Date.parse(article.publishedAtIso);
    if (!Number.isNaN(ts) && nowMs - ts > 14 * 24 * 60 * 60 * 1000) {
      return false;
    }
    const titleNorm = normalizeForMatch(article.title);
    return (
      article.editorialCategories.includes('preparacao-2027') &&
      PRE_SEASON_STRONG_TITLE_PATTERN.test(titleNorm)
    );
  });

  if (isEnded && recentPrepSignals.length >= 3) {
    return 'pre_season';
  }

  if (isEnded) {
    return 'off_season';
  }

  return upcomingCount > 0 ? 'active_season' : 'off_season';
}

function mapFixtureToWidgetSummary(
  fixture: RealMatchFixture,
  isSeasonEnded: boolean
): WidgetMatchSummary {
  const hasScore = fixture.category !== 'scheduled' && fixture.homeScore !== null && fixture.awayScore !== null;
  const scoreLabel = hasScore ? `${fixture.homeScore} × ${fixture.awayScore}` : null;
  const label = scoreLabel
    ? `${fixture.homeTeamName} ${scoreLabel} ${fixture.awayTeamName}`
    : `${fixture.homeTeamName} × ${fixture.awayTeamName}`;

  const status: WidgetSlotStatus =
    fixture.category === 'live'
      ? 'ready'
      : fixture.category === 'scheduled'
        ? 'scheduled'
        : 'finished';

  const competition = `${formatCompetitionNamePtBr(fixture.leagueName)} ${formatSeasonLabelPtBr(
    fixture.season,
    isSeasonEnded && fixture.category === 'finished'
  )}`;

  const round = fixture.leagueRound
    ? `${fixture.leagueRound}${fixture.kickoffIso ? ` · ${formatMatchDatePtBr(fixture.kickoffIso)}` : ''}`
    : fixture.kickoffIso
      ? formatMatchDatePtBr(fixture.kickoffIso)
      : null;

  return {
    fixtureId: fixture.id,
    status,
    label,
    homeTeam: fixture.homeTeamName,
    awayTeam: fixture.awayTeamName,
    homeScore: fixture.homeScore,
    awayScore: fixture.awayScore,
    scoreLabel,
    competition,
    round,
    kickoffIso: fixture.kickoffIso || null,
    venueLabel: formatVenue(fixture.venueName, fixture.venueCity),
    statusLabel: formatStatusPtBr(fixture.statusShort, fixture.elapsedMinutes),
    isSpfcHome: fixture.isSpfcHome,
  };
}

function mapAgendaMatchToWidgetSummary(match: AgendaMatch2027): WidgetMatchSummary {
  const isConfirmed = match.confirmationLevel === 'confirmed';
  const kickoffLabel = match.kickoffIso ? formatMatchDatePtBr(match.kickoffIso) : null;
  const round = kickoffLabel ? `${match.stageLabel} · ${kickoffLabel}` : match.stageLabel;

  return {
    fixtureId: null,
    status: isConfirmed ? 'scheduled' : 'ready',
    label: `${match.homeTeamName} × ${match.awayTeamName}`,
    homeTeam: match.homeTeamName,
    awayTeam: match.awayTeamName,
    homeScore: null,
    awayScore: null,
    scoreLabel: null,
    competition: match.competitionShortName,
    round,
    kickoffIso: match.kickoffIso,
    venueLabel: formatVenue(match.venueName, match.venueCity),
    statusLabel: isConfirmed
      ? 'Confirmado oficialmente'
      : match.confirmationLevel === 'partial'
        ? 'Data e horário a definir'
        : 'Ainda não divulgado',
    isSpfcHome: match.isSpfcHome,
    confirmationLevel: match.confirmationLevel,
    squadCategory: match.squadCategory,
    broadcastLabel: match.broadcast.isConfirmed ? match.broadcast.label : null,
    broadcastDistribution: match.broadcast.distributionType,
    sourceLabel: `${match.officialSource.organization} (Oficial)`,
  };
}

function mapArticleToWidgetItem(article: EnrichedEditorialArticle): WidgetNewsItem {
  return {
    id: article.id,
    title: article.title,
    summary: article.summary,
    sourceId: article.sourceId,
    sourceName: article.sourceName,
    publishedAtIso: article.publishedAtIso,
    url: article.url,
    imageUrl: article.imageUrl,
    primaryCategory: article.primaryCategory,
    marketStatus: article.marketStatus,
  };
}

function pickLatestIso(candidates: Array<string | null | undefined>): string | null {
  let latestMs = -1;
  let latestIso: string | null = null;
  for (const iso of candidates) {
    if (!iso) {
      continue;
    }
    const ms = Date.parse(iso);
    if (!Number.isNaN(ms) && ms > latestMs) {
      latestMs = ms;
      latestIso = iso;
    }
  }
  return latestIso;
}

export function computeSnapshotEtag(payload: GlanceSnapshotPayloadV2): string {
  // Exclude volatile cache-delivery flags so identical semantic snapshots yield stable ETags
  const canonical = {
    ...payload,
    meta: {
      preservedLastValid: payload.meta.preservedLastValid,
      recommendedRefreshSeconds: payload.meta.recommendedRefreshSeconds,
    },
  };
  const hash = crypto
    .createHash('sha256')
    .update(JSON.stringify(canonical))
    .digest('hex')
    .slice(0, 20);
  return `W/"ct-v2-${hash}"`;
}

function stripWeakPrefix(tag: string): string {
  const trimmed = tag.trim();
  return trimmed.startsWith('W/') || trimmed.startsWith('w/') ? trimmed.slice(2).trim() : trimmed;
}

export function matchesIfNoneMatch(
  ifNoneMatchHeader: string | string[] | undefined,
  currentEtag: string | null
): boolean {
  if (!ifNoneMatchHeader || !currentEtag) {
    return false;
  }
  const raw = Array.isArray(ifNoneMatchHeader) ? ifNoneMatchHeader.join(',') : ifNoneMatchHeader;
  const trimmed = raw.trim();
  if (!trimmed) {
    return false;
  }
  if (trimmed === '*') {
    return true;
  }
  const normalizedTarget = stripWeakPrefix(currentEtag);
  return trimmed
    .split(',')
    .map((part) => stripWeakPrefix(part))
    .some((candidate) => candidate === normalizedTarget);
}

export function buildWidgetCacheControl(
  payload: GlanceSnapshotPayloadV2
): string {
  if (payload.dataStatus === 'unavailable') {
    return 'no-store';
  }
  if (payload.dataStatus === 'stale') {
    return 'public, max-age=60, stale-while-revalidate=300';
  }
  switch (payload.seasonPhase) {
    case 'live_match':
      return 'public, max-age=60, stale-while-revalidate=120';
    case 'active_season':
    case 'pre_season':
      return 'public, max-age=300, stale-while-revalidate=600';
    case 'off_season':
    default:
      return 'public, max-age=600, stale-while-revalidate=1800';
  }
}

function recommendedRefreshForPhase(phase: SeasonPhase): number {
  switch (phase) {
    case 'live_match':
      return 60;
    case 'active_season':
    case 'pre_season':
      return 900;
    case 'off_season':
      return 1800;
    case 'unavailable':
    default:
      return 300;
  }
}

export class WidgetSnapshotProvider {
  private readonly sources: WidgetSnapshotSources;
  private readonly cacheFilePath: string;
  private readonly now: () => number;
  private readonly getSecrets: () => string[];

  private lastValidSnapshot: GlanceSnapshotPayloadV2 | null = null;
  private cachedResult: {
    payload: GlanceSnapshotPayloadV2;
    etag: string;
    expiresAtMs: number;
  } | null = null;
  private inflight: Promise<WidgetSnapshotResult> | null = null;

  constructor(options?: {
    sources?: WidgetSnapshotSources;
    cacheFilePath?: string;
    disableDiskCache?: boolean;
    now?: () => number;
    getSecrets?: () => string[];
  }) {
    this.sources = options?.sources ?? {
      getFootballOverview: (opts) => dadosFutebolProvider.getCurrentOverview(opts),
      getNews: (opts) => newsProvider.getNews(opts),
      getVideos: (opts) => videosProvider.getVideos(opts),
      getAgenda2027: (opts) => agenda2027Provider.getAgenda2027(opts),
    };
    const cacheDir = process.env.CACHE_DIR?.trim() || os.tmpdir();
    this.cacheFilePath = options?.disableDiskCache
      ? ''
      : (options?.cacheFilePath ?? path.resolve(cacheDir, SNAPSHOT_CACHE_FILENAME));
    this.now = options?.now ?? (() => Date.now());
    this.getSecrets = options?.getSecrets ?? (() => collectRuntimeSecrets());
    this.loadLastValidFromDisk();
  }

  private loadLastValidFromDisk(): void {
    if (!this.cacheFilePath) {
      return;
    }
    try {
      if (!fs.existsSync(this.cacheFilePath)) {
        return;
      }
      const raw = fs.readFileSync(this.cacheFilePath, 'utf8');
      const parsed = JSON.parse(raw) as PersistedSnapshotRecord;
      if (
        parsed &&
        parsed.payload &&
        parsed.payload.schemaVersion === '2.0' &&
        parsed.payload.dataStatus !== 'unavailable'
      ) {
        this.lastValidSnapshot = parsed.payload;
      }
    } catch {
      // Ignore corrupt disk snapshot
    }
  }

  private saveLastValidToDisk(payload: GlanceSnapshotPayloadV2): void {
    if (!this.cacheFilePath) {
      return;
    }
    try {
      const record: PersistedSnapshotRecord = {
        payload,
        savedAtMs: this.now(),
      };
      const tmpPath = `${this.cacheFilePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(record), 'utf8');
      fs.renameSync(tmpPath, this.cacheFilePath);
    } catch {
      // Non-fatal on read-only filesystems
    }
  }

  /**
   * Invalidates short-lived memory cache while strictly preserving lastValidSnapshot.
   */
  invalidateMemoryCache(): void {
    this.cachedResult = null;
  }

  private isNearLiveWindow(): boolean {
    const prev = this.lastValidSnapshot;
    if (!prev) {
      return false;
    }
    if (prev.liveMatch.isActive) {
      return true;
    }
    const kickoffIso = prev.nextMatch?.kickoffIso;
    if (!kickoffIso) {
      return false;
    }
    const kickoffMs = Date.parse(kickoffIso);
    if (Number.isNaN(kickoffMs)) {
      return false;
    }
    const diffMs = this.now() - kickoffMs;
    // Only request live scope from 15 min before kickoff until 3h after kickoff
    return diffMs >= -15 * 60 * 1000 && diffMs <= 3 * 60 * 60 * 1000;
  }

  async getSnapshot(): Promise<WidgetSnapshotResult> {
    const nowMs = this.now();

    if (this.cachedResult && this.cachedResult.expiresAtMs > nowMs) {
      const payload: GlanceSnapshotPayloadV2 = {
        ...this.cachedResult.payload,
        meta: {
          ...this.cachedResult.payload.meta,
          fromCache: true,
        },
      };
      return {
        httpStatus: 200,
        payload,
        etag: this.cachedResult.etag,
        cacheControl: buildWidgetCacheControl(payload),
      };
    }

    if (this.inflight) {
      return this.inflight;
    }

    const run = (async (): Promise<WidgetSnapshotResult> => {
      const includeLive = this.isNearLiveWindow();
      const agendaEnabled = typeof this.sources.getAgenda2027 === 'function';
      const [sportsRes, newsRes, videosRes, agendaRes] = await Promise.allSettled([
        this.sources.getFootballOverview({ forceRefresh: false, includeLive }),
        this.sources.getNews({ forceRefresh: false }),
        this.sources.getVideos({ forceRefresh: false }),
        agendaEnabled
          ? this.sources.getAgenda2027!({ forceRefresh: false })
          : Promise.resolve(null),
      ]);

      const sportsPayload =
        sportsRes.status === 'fulfilled' && sportsRes.value?.status === 'ready'
          ? sportsRes.value
          : null;
      const newsPayload =
        newsRes.status === 'fulfilled' && newsRes.value?.status === 'ready'
          ? newsRes.value
          : null;
      const videosPayload =
        videosRes.status === 'fulfilled' && videosRes.value?.status === 'ready'
          ? videosRes.value
          : null;
      const agendaPayload =
        agendaEnabled && agendaRes.status === 'fulfilled' && agendaRes.value?.status === 'ready'
          ? agendaRes.value
          : null;

      const prev = this.lastValidSnapshot;
      const anyFreshReady = Boolean(sportsPayload || newsPayload || videosPayload || agendaPayload);

      // Total outage of all 3 upstream sources: preserve last valid snapshot if available
      if (!anyFreshReady) {
        if (prev) {
          const stalePayload = sanitizeJsonPayload<GlanceSnapshotPayloadV2>(
            {
              ...prev,
              dataStatus: 'stale',
              sources: {
                sports: {
                  ...prev.sources.sports,
                  status: prev.sources.sports.status === 'unavailable' ? 'unavailable' : 'stale',
                },
                news: {
                  ...prev.sources.news,
                  status: prev.sources.news.status === 'unavailable' ? 'unavailable' : 'stale',
                },
                videos: {
                  ...prev.sources.videos,
                  status: prev.sources.videos.status === 'unavailable' ? 'unavailable' : 'stale',
                },
              },
              meta: {
                ...prev.meta,
                fromCache: true,
                preservedLastValid: true,
              },
            },
            this.getSecrets()
          );

          const etag = computeSnapshotEtag(stalePayload);
          this.cachedResult = {
            payload: stalePayload,
            etag,
            expiresAtMs: nowMs + WIDGET_SNAPSHOT_TTL_MS.unavailable,
          };

          return {
            httpStatus: 200,
            payload: stalePayload,
            etag,
            cacheControl: buildWidgetCacheControl(stalePayload),
          };
        }

        // First boot with all providers unavailable: return honest 503 without fabricated data
        const unavailablePayload = sanitizeJsonPayload<GlanceSnapshotPayloadV2>(
          {
            schemaVersion: '2.0',
            clubCode: 'SPFC',
            clubName: 'São Paulo Futebol Clube',
            dataStatus: 'unavailable',
            seasonPhase: 'unavailable',
            seasonPhaseLabel: SEASON_PHASE_LABELS.unavailable,
            season: null,
            isSeasonEnded: null,
            updatedAtIso: null,
            liveMatch: {
              isActive: false,
              status: 'unavailable',
              summaryLabel: 'Consulta ao vivo indisponível no momento',
              fixture: null,
              detailsLimited: true,
            },
            nextMatch: null,
            lastResult: null,
            standingsSummary: {
              status: 'unavailable',
              leagueName: null,
              season: null,
              position: null,
              points: null,
              played: null,
              label: 'Classificação indisponível no momento',
            },
            headlineNews: null,
            secondaryNews: [],
            featuredVideo: null,
            sources: {
              sports: {
                status: 'unavailable',
                provider: 'API Dados Futebol (Plano Gratuito)',
                updatedAtIso: null,
              },
              news: {
                status: 'unavailable',
                provider: 'Feeds RSS oficiais',
                updatedAtIso: null,
              },
              videos: {
                status: 'unavailable',
                provider: 'YouTube Atom (canais verificados)',
                updatedAtIso: null,
              },
            },
            meta: {
              fromCache: false,
              preservedLastValid: false,
              recommendedRefreshSeconds: recommendedRefreshForPhase('unavailable'),
            },
            deepLinks: buildDeepLinksMap(),
          },
          this.getSecrets()
        );

        return {
          httpStatus: 503,
          payload: unavailablePayload,
          etag: null,
          cacheControl: 'no-store',
        };
      }

      // Build editorial highlights from fresh news or preserve previous valid news
      let headlineNews: WidgetNewsItem | null = null;
      let secondaryNews: WidgetNewsItem[] = [];
      let enrichedArticlesForPhase: EnrichedEditorialArticle[] = [];
      let newsSourceState: GlanceSnapshotPayloadV2['sources']['news'];

      if (newsPayload) {
        const highlights = selectHomeEditorialHighlights(newsPayload.articles, nowMs);
        if (highlights.lead) {
          headlineNews = mapArticleToWidgetItem(highlights.lead);
          enrichedArticlesForPhase = [highlights.lead, ...highlights.secondary];
        }
        secondaryNews = highlights.secondary.slice(0, 2).map(mapArticleToWidgetItem);
        newsSourceState = {
          status: 'ready',
          provider: 'Feeds RSS oficiais',
          updatedAtIso: newsPayload.fetchedAtIso,
        };
      } else if (prev && (prev.headlineNews || prev.secondaryNews.length > 0)) {
        headlineNews = prev.headlineNews;
        secondaryNews = prev.secondaryNews;
        newsSourceState = {
          ...prev.sources.news,
          status: 'stale',
        };
      } else {
        newsSourceState = {
          status: 'unavailable',
          provider: 'Feeds RSS oficiais',
          updatedAtIso: null,
        };
      }

      // Build curated video highlight from fresh videos or preserve previous valid video
      let featuredVideo: WidgetVideoHighlight | null = null;
      let videosSourceState: GlanceSnapshotPayloadV2['sources']['videos'];

      if (videosPayload) {
        const curated = curateEditorialVideos(videosPayload.videos, nowMs);
        const topSpfcTv = curated.spfctvSpotlight[0] ?? null;
        const topRecent = curated.recentVideos[0] ?? null;
        const topFallback = curated.allUniqueVideos[0] ?? null;
        const chosen =
          (topSpfcTv && topSpfcTv.freshness.isRecentWindow ? topSpfcTv : null) ??
          topRecent ??
          topSpfcTv ??
          topFallback;

        if (chosen) {
          featuredVideo = {
            id: chosen.id,
            videoId: chosen.videoId,
            title: chosen.title,
            channelId: chosen.channelId,
            channelName: chosen.channelName,
            isOfficial: chosen.isOfficial,
            publishedAtIso: chosen.publishedAtIso,
            url: chosen.url,
            thumbnailUrl: chosen.thumbnailUrl,
          };
        }
        videosSourceState = {
          status: 'ready',
          provider: 'YouTube Atom (canais verificados)',
          updatedAtIso: videosPayload.fetchedAtIso,
        };
      } else if (prev && prev.featuredVideo) {
        featuredVideo = prev.featuredVideo;
        videosSourceState = {
          ...prev.sources.videos,
          status: 'stale',
        };
      } else {
        videosSourceState = {
          status: 'unavailable',
          provider: 'YouTube Atom (canais verificados)',
          updatedAtIso: null,
        };
      }

      // Build sports section from fresh sports or preserve previous valid sports
      let seasonPhase: SeasonPhase;
      let season: number | null;
      let isSeasonEnded: boolean | null;
      let liveMatch: GlanceSnapshotPayloadV2['liveMatch'];
      let nextMatch: WidgetMatchSummary | null;
      let lastResult: WidgetMatchSummary | null;
      let standingsSummary: GlanceSnapshotPayloadV2['standingsSummary'];
      let sportsSourceState: GlanceSnapshotPayloadV2['sources']['sports'];

      if (sportsPayload) {
        const isEnded =
          Boolean(sportsPayload.isSeasonEnded) ||
          (!sportsPayload.live.isLive &&
            sportsPayload.upcomingFixtures.length === 0 &&
            sportsPayload.recentResults.length > 0);

        seasonPhase = detectSeasonPhase(sportsPayload, enrichedArticlesForPhase, nowMs);
        season = sportsPayload.activeSeason;
        isSeasonEnded = isEnded;

        const liveFixture = sportsPayload.live.isLive ? sportsPayload.live.fixture : null;
        const upcomingFixture = sportsPayload.upcomingFixtures[0] ?? null;
        const recentFixture = sportsPayload.recentResults[0] ?? null;

        liveMatch = {
          isActive: Boolean(liveFixture),
          status: 'ready',
          summaryLabel: liveFixture
            ? `${liveFixture.homeTeamName} ${liveFixture.homeScore ?? 0} × ${
                liveFixture.awayScore ?? 0
              } ${liveFixture.awayTeamName} (${formatStatusPtBr(
                liveFixture.statusShort,
                liveFixture.elapsedMinutes
              )})`
            : 'Sem partida do SPFC ao vivo',
          fixture: liveFixture ? mapFixtureToWidgetSummary(liveFixture, false) : null,
          detailsLimited: Boolean(sportsPayload.live.freePlanDetailsLimited ?? true),
        };

        nextMatch = upcomingFixture ? mapFixtureToWidgetSummary(upcomingFixture, false) : null;
        lastResult = recentFixture ? mapFixtureToWidgetSummary(recentFixture, isEnded) : null;

        const standing = sportsPayload.spfcPrimaryStanding;
        standingsSummary = {
          status: standing ? 'ready' : 'unavailable',
          leagueName: standing ? formatCompetitionNamePtBr(standing.leagueName) : null,
          season: standing?.season ?? null,
          position: standing?.position ?? null,
          points: standing?.points ?? null,
          played: standing?.played ?? null,
          label: standing
            ? `${standing.position}º lugar · ${standing.points} pts · ${
                standing.played
              } J (${formatCompetitionNamePtBr(standing.leagueName)} ${formatSeasonLabelPtBr(
                standing.season,
                isEnded
              )})`
            : 'Classificação indisponível no momento',
        };

        sportsSourceState = {
          status: 'ready',
          provider: sportsPayload.sourceLabel ?? 'API Dados Futebol (Plano Gratuito)',
          updatedAtIso: sportsPayload.meta.fetchedAtIso,
        };
      } else if (prev && prev.sources.sports.status !== 'unavailable') {
        seasonPhase = prev.seasonPhase;
        season = prev.season;
        isSeasonEnded = prev.isSeasonEnded;
        liveMatch = prev.liveMatch;
        nextMatch = prev.nextMatch;
        lastResult = prev.lastResult;
        standingsSummary = prev.standingsSummary;
        sportsSourceState = {
          ...prev.sources.sports,
          status: 'stale',
        };
      } else {
        seasonPhase = 'unavailable';
        season = null;
        isSeasonEnded = null;
        liveMatch = {
          isActive: false,
          status: 'unavailable',
          summaryLabel: 'Consulta ao vivo indisponível no momento',
          fixture: null,
          detailsLimited: true,
        };
        nextMatch = null;
        lastResult = null;
        standingsSummary = {
          status: 'unavailable',
          leagueName: null,
          season: null,
          position: null,
          points: null,
          played: null,
          label: 'Classificação indisponível no momento',
        };
        sportsSourceState = {
          status: 'unavailable',
          provider: 'API Dados Futebol (Plano Gratuito)',
          updatedAtIso: null,
        };
      }

      // Enrich nextMatch & seasonPhase with confirmed official 2027 schedule when 2026 has no upcoming fixtures
      let agenda2027Summary: GlanceSnapshotPayloadV2['agenda2027Summary'] = undefined;
      let agendaSourceState: WidgetSourceState | undefined = undefined;

      if (agendaPayload) {
        const nextConfirmedSummary = agendaPayload.nextConfirmedMatch
          ? mapAgendaMatchToWidgetSummary(agendaPayload.nextConfirmedMatch)
          : null;
        const nextProfessionalSummary = agendaPayload.nextProfessionalMatch
          ? mapAgendaMatchToWidgetSummary(agendaPayload.nextProfessionalMatch)
          : null;
        const nextSub20Summary = agendaPayload.nextSub20Match
          ? mapAgendaMatchToWidgetSummary(agendaPayload.nextSub20Match)
          : null;

        agenda2027Summary = {
          nextConfirmedMatch: nextConfirmedSummary,
          nextProfessionalMatch: nextProfessionalSummary,
          nextSub20Match: nextSub20Summary,
          confirmedCount: agendaPayload.matches.filter((m) => m.confirmationLevel === 'confirmed')
            .length,
          partialCount: agendaPayload.matches.filter((m) => m.confirmationLevel === 'partial')
            .length,
          competitionsCount: agendaPayload.competitions.length,
        };

        agendaSourceState = {
          status: 'ready',
          provider: 'Agenda Oficial 2027 (FPF / SPFC / CBF)',
          updatedAtIso: agendaPayload.generatedAtIso,
        };

        // Only populate nextMatch from Agenda 2027 if it is officially confirmed (never partial/unannounced)
        if (!nextMatch && nextConfirmedSummary) {
          nextMatch = nextConfirmedSummary;
          if (seasonPhase === 'off_season' || seasonPhase === 'unavailable') {
            seasonPhase = 'pre_season';
          }
        }
      } else if (agendaEnabled && prev?.agenda2027Summary) {
        agenda2027Summary = prev.agenda2027Summary;
        agendaSourceState = prev.sources.agenda2027
          ? { ...prev.sources.agenda2027, status: 'stale' }
          : {
              status: 'stale',
              provider: 'Agenda Oficial 2027 (FPF / SPFC / CBF)',
              updatedAtIso: null,
            };
      }

      const sourceStates = [
        sportsSourceState.status,
        newsSourceState.status,
        videosSourceState.status,
        ...(agendaSourceState ? [agendaSourceState.status] : []),
      ];
      const allReady = sourceStates.every((s) => s === 'ready');
      const usedPreservedFallback = sourceStates.some((s) => s === 'stale');

      const updatedAtIso = pickLatestIso([
        sportsSourceState.updatedAtIso,
        newsSourceState.updatedAtIso,
        videosSourceState.updatedAtIso,
        agendaSourceState?.updatedAtIso,
      ]);

      const allFromProviderCache =
        (sportsPayload ? sportsPayload.meta.fromCache : true) &&
        (newsPayload ? newsPayload.fromCache : true) &&
        (videosPayload ? videosPayload.fromCache : true) &&
        (agendaPayload ? agendaPayload.meta.fromCache : true);

      const sourcesBlock: GlanceSnapshotPayloadV2['sources'] = {
        sports: sportsSourceState,
        news: newsSourceState,
        videos: videosSourceState,
        ...(agendaSourceState ? { agenda2027: agendaSourceState } : {}),
      };

      const payload = sanitizeJsonPayload<GlanceSnapshotPayloadV2>(
        {
          schemaVersion: '2.0',
          clubCode: 'SPFC',
          clubName: 'São Paulo Futebol Clube',
          dataStatus: allReady ? 'ready' : 'partial',
          seasonPhase,
          seasonPhaseLabel: SEASON_PHASE_LABELS[seasonPhase],
          season,
          isSeasonEnded,
          updatedAtIso,
          liveMatch,
          nextMatch,
          lastResult,
          standingsSummary,
          headlineNews,
          secondaryNews,
          featuredVideo,
          ...(agenda2027Summary ? { agenda2027Summary } : {}),
          sources: sourcesBlock,
          meta: {
            fromCache: allFromProviderCache,
            preservedLastValid: usedPreservedFallback,
            recommendedRefreshSeconds: recommendedRefreshForPhase(seasonPhase),
          },
          deepLinks: buildDeepLinksMap(),
        },
        this.getSecrets()
      );

      this.lastValidSnapshot = payload;
      this.saveLastValidToDisk(payload);

      const etag = computeSnapshotEtag(payload);
      const ttlMs = WIDGET_SNAPSHOT_TTL_MS[seasonPhase];
      this.cachedResult = {
        payload,
        etag,
        expiresAtMs: nowMs + ttlMs,
      };

      return {
        httpStatus: 200,
        payload,
        etag,
        cacheControl: buildWidgetCacheControl(payload),
      };
    })();

    this.inflight = run;
    try {
      return await run;
    } finally {
      this.inflight = null;
    }
  }
}

export const widgetSnapshotProvider = new WidgetSnapshotProvider();
