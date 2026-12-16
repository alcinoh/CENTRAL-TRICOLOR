import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { FootballOverviewPayload, RealMatchFixture } from '../types/football';
import type { NewsFeedPayload, RealNewsArticle, VideosFeedPayload } from '../types/media';
import { Agenda2027Provider } from './agenda2027Provider';
import {
  WidgetSnapshotProvider,
  buildWidgetCacheControl,
  computeSnapshotEtag,
  detectSeasonPhase,
  matchesIfNoneMatch,
} from './widgetSnapshotProvider';

const FIXED_NOW_ISO = '2026-12-15T18:00:00.000Z';
const FIXED_NOW_MS = Date.parse(FIXED_NOW_ISO);

function makeFixture(overrides: Partial<RealMatchFixture> = {}): RealMatchFixture {
  return {
    id: 1001,
    leagueId: 3,
    leagueName: 'Brasileirão Série A',
    leagueRound: '38ª Rodada',
    season: 2026,
    kickoffIso: '2026-12-06T19:00:00.000Z',
    venueName: 'MorumBIS',
    venueCity: 'São Paulo',
    statusShort: 'FT',
    statusLong: 'Encerrado',
    elapsedMinutes: null,
    category: 'finished',
    homeTeamId: 6,
    homeTeamName: 'São Paulo',
    awayTeamId: 10,
    awayTeamName: 'Atlético Mineiro',
    homeScore: 2,
    awayScore: 1,
    isSpfcHome: true,
    ...overrides,
  };
}

function makeSportsOverview(
  overrides: Partial<FootballOverviewPayload> = {}
): FootballOverviewPayload {
  const finished = makeFixture();
  return {
    status: 'ready',
    sourceProvider: 'dados-futebol',
    sourceLabel: 'API Dados Futebol (Plano Gratuito)',
    isHistoricalArchive: false,
    isSeasonEnded: true,
    club: {
      id: 6,
      name: 'São Paulo',
      code: 'SAO',
      country: 'Brasil',
      founded: 1930,
      venueName: 'MorumBIS',
      venueCity: 'São Paulo',
    },
    activeSeason: 2026,
    availableSeasons: [2026],
    planLimitationNote: null,
    competitions: [],
    upcomingFixtures: [],
    recentResults: [finished],
    allFixtures: [finished],
    live: {
      isLive: false,
      fixture: null,
      events: [],
      stats: [],
      lineups: { spfc: null, opponent: null },
      message: 'Nenhuma partida em andamento.',
      freePlanDetailsLimited: true,
      detailsLimitationNote: null,
    },
    spfcPrimaryStanding: {
      leagueId: 3,
      leagueName: 'Brasileirão Série A',
      season: 2026,
      position: 6,
      points: 59,
      played: 38,
    },
    message: 'OK',
    meta: {
      fromCache: true,
      fetchedAtIso: '2026-12-15T17:30:00.000Z',
      requestsRemaining: 9,
      requestsLimit: 10,
      sessionUpstreamCalls: 0,
      endpointsUsed: ['/v1/campeonatos/3/tabela'],
    },
    ...overrides,
  };
}

function makeNewsPayload(articles?: RealNewsArticle[]): NewsFeedPayload {
  const list: RealNewsArticle[] = articles ?? [
    {
      id: 'n1',
      title: 'São Paulo define planejamento do elenco no CT da Barra Funda',
      summary: 'Diretoria e comissão técnica alinham metas para a próxima temporada.',
      sourceId: 'spfc-oficial',
      sourceName: 'São Paulo FC Oficial',
      sourceUrl: 'https://www.saopaulofc.net',
      category: 'clube',
      publishedAtIso: '2026-12-15T17:00:00.000Z',
      url: 'https://www.saopaulofc.net/planejamento',
      imageUrl: 'https://www.saopaulofc.net/img/1.jpg',
    },
    {
      id: 'n2',
      title: 'São Paulo negocia renovação com destaque de Cotia',
      summary: 'Conversas avançadas nos bastidores do MorumBIS.',
      sourceId: 'ge-spfc',
      sourceName: 'ge.globo — São Paulo',
      sourceUrl: 'https://ge.globo.com/futebol/times/sao-paulo/',
      category: 'mercado',
      publishedAtIso: '2026-12-15T15:00:00.000Z',
      url: 'https://ge.globo.com/spfc/renovacao',
      imageUrl: null,
    },
    {
      id: 'n3',
      title: 'Bastidores do São Paulo: departamento médico atualiza recuperações',
      summary: 'Atletas seguem cronograma no REFFIS.',
      sourceId: 'uol-spfc',
      sourceName: 'UOL Esporte — SPFC',
      sourceUrl: 'https://www.uol.com.br/esporte/futebol/times/sao-paulo/',
      category: 'clube',
      publishedAtIso: '2026-12-15T13:00:00.000Z',
      url: 'https://www.uol.com.br/esporte/spfc-reffis',
      imageUrl: null,
    },
  ];
  return {
    status: 'ready',
    articles: list,
    sources: [],
    fromCache: true,
    fetchedAtIso: '2026-12-15T17:45:00.000Z',
    cacheTtlMinutes: 15,
    message: 'OK',
  };
}

function makeVideosPayload(): VideosFeedPayload {
  return {
    status: 'ready',
    videos: [
      {
        id: 'spfctv-abc12345678',
        videoId: 'abc12345678',
        channelId: 'spfctv',
        channelName: 'SPFCTV',
        youtubeChannelId: 'UCX3zTAsEoZ61rQMYb_08Tow',
        isOfficial: true,
        isSpfcRelated: true,
        title: 'BASTIDORES NO CT DA BARRA FUNDA | SPFCTV',
        publishedAtIso: '2026-12-15T16:00:00.000Z',
        url: 'https://www.youtube.com/watch?v=abc12345678',
        thumbnailUrl: 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg',
      },
    ],
    channels: [],
    fromCache: true,
    fetchedAtIso: '2026-12-15T17:40:00.000Z',
    cacheTtlMinutes: 25,
    message: 'OK',
  };
}

test('detectSeasonPhase classifies live_match, active_season, pre_season, off_season, and unavailable accurately', () => {
  assert.equal(detectSeasonPhase(null, [], FIXED_NOW_MS), 'unavailable');

  // Off-season (ended 2026, no upcoming, no live)
  assert.equal(detectSeasonPhase(makeSportsOverview(), [], FIXED_NOW_MS), 'off_season');

  // Live match
  const liveFixture = makeFixture({
    id: 2001,
    category: 'live',
    statusShort: 'LIVE',
    statusLong: 'Ao vivo',
    homeScore: 1,
    awayScore: 0,
  });
  assert.equal(
    detectSeasonPhase(
      makeSportsOverview({
        isSeasonEnded: false,
        live: {
          isLive: true,
          fixture: liveFixture,
          events: [],
          stats: [],
          lineups: { spfc: null, opponent: null },
          message: 'Ao vivo',
        },
      }),
      [],
      FIXED_NOW_MS
    ),
    'live_match'
  );

  // Active season
  const upcoming = makeFixture({
    id: 3001,
    category: 'scheduled',
    statusShort: 'NS',
    statusLong: 'Agendado',
    homeScore: null,
    awayScore: null,
    kickoffIso: '2027-01-20T22:00:00.000Z',
  });
  assert.equal(
    detectSeasonPhase(
      makeSportsOverview({
        isSeasonEnded: false,
        upcomingFixtures: [upcoming],
      }),
      [],
      FIXED_NOW_MS
    ),
    'active_season'
  );

  // Pre-season when previous season ended but next upcoming exists
  assert.equal(
    detectSeasonPhase(
      makeSportsOverview({
        isSeasonEnded: true,
        upcomingFixtures: [upcoming],
      }),
      [],
      FIXED_NOW_MS
    ),
    'pre_season'
  );
});

test('WidgetSnapshotProvider builds GlanceSnapshotPayload v2.0 reusing providers and produces deterministic ETag', async () => {
  let sportsCalls = 0;
  let newsCalls = 0;
  let videoCalls = 0;

  const provider = new WidgetSnapshotProvider({
    disableDiskCache: true,
    now: () => FIXED_NOW_MS,
    sources: {
      getFootballOverview: async () => {
        sportsCalls += 1;
        return makeSportsOverview();
      },
      getNews: async () => {
        newsCalls += 1;
        return makeNewsPayload();
      },
      getVideos: async () => {
        videoCalls += 1;
        return makeVideosPayload();
      },
    },
  });

  const first = await provider.getSnapshot();
  assert.equal(first.httpStatus, 200);
  assert.equal(first.payload.schemaVersion, '2.0');
  assert.equal(first.payload.dataStatus, 'ready');
  assert.equal(first.payload.seasonPhase, 'off_season');
  assert.equal(first.payload.nextMatch, null);
  assert.equal(first.payload.lastResult?.scoreLabel, '2 × 1');
  assert.equal(first.payload.standingsSummary.position, 6);
  assert.equal(first.payload.headlineNews?.sourceId, 'spfc-oficial');
  assert.equal(first.payload.secondaryNews.length, 2);
  assert.equal(first.payload.featuredVideo?.channelId, 'spfctv');
  assert.equal(first.payload.updatedAtIso, '2026-12-15T17:45:00.000Z');
  assert.equal(Object.keys(first.payload.deepLinks).length, 8);
  assert.ok(first.etag && first.etag.startsWith('W/"ct-v2-'));
  assert.equal(first.cacheControl, 'public, max-age=600, stale-while-revalidate=1800');

  // Second call hits consolidated memory cache without touching underlying providers
  const second = await provider.getSnapshot();
  assert.equal(sportsCalls, 1);
  assert.equal(newsCalls, 1);
  assert.equal(videoCalls, 1);
  assert.equal(second.etag, first.etag);
  assert.equal(second.payload.meta.fromCache, true);
  assert.equal(matchesIfNoneMatch(first.etag, second.etag), true);
  assert.equal(matchesIfNoneMatch(`"other", ${first.etag}`, second.etag), true);
  assert.equal(matchesIfNoneMatch('"different"', second.etag), false);
});

test('WidgetSnapshotProvider preserves last valid snapshot when all providers fail later and persists across disk reload', async () => {
  const tmpFile = path.join(os.tmpdir(), `ct-widget-test-${Date.now()}-${Math.random()}.json`);
  let nowMs = FIXED_NOW_MS;
  let shouldFailAll = false;

  try {
    const provider = new WidgetSnapshotProvider({
      cacheFilePath: tmpFile,
      now: () => nowMs,
      sources: {
        getFootballOverview: async () => {
          if (shouldFailAll) {
            throw new Error('Upstream timeout');
          }
          return makeSportsOverview();
        },
        getNews: async () => {
          if (shouldFailAll) {
            return {
              status: 'unavailable',
              articles: [],
              sources: [],
              fromCache: false,
              fetchedAtIso: new Date(nowMs).toISOString(),
              cacheTtlMinutes: 15,
              message: 'RSS fora do ar',
            };
          }
          return makeNewsPayload();
        },
        getVideos: async () => {
          if (shouldFailAll) {
            throw new Error('YouTube 503');
          }
          return makeVideosPayload();
        },
      },
    });

    const initial = await provider.getSnapshot();
    assert.equal(initial.httpStatus, 200);
    assert.equal(initial.payload.dataStatus, 'ready');
    assert.ok(fs.existsSync(tmpFile));

    // Expire short-term memory cache and fail all upstream providers
    nowMs += 10 * 60 * 1000;
    shouldFailAll = true;

    const degraded = await provider.getSnapshot();
    assert.equal(degraded.httpStatus, 200);
    assert.equal(degraded.payload.dataStatus, 'stale');
    assert.equal(degraded.payload.meta.preservedLastValid, true);
    assert.equal(degraded.payload.lastResult?.scoreLabel, '2 × 1');
    assert.equal(degraded.payload.headlineNews?.id, 'n1');
    assert.equal(degraded.payload.featuredVideo?.videoId, 'abc12345678');
    assert.equal(degraded.payload.sources.sports.status, 'stale');
    assert.equal(degraded.payload.sources.news.status, 'stale');
    assert.equal(degraded.payload.sources.videos.status, 'stale');
    assert.equal(buildWidgetCacheControl(degraded.payload), 'public, max-age=60, stale-while-revalidate=300');

    // Simulate process restart loading last valid snapshot from disk while upstream is still down
    const restarted = new WidgetSnapshotProvider({
      cacheFilePath: tmpFile,
      now: () => nowMs,
      sources: {
        getFootballOverview: async () => {
          throw new Error('Still down');
        },
        getNews: async () => {
          throw new Error('Still down');
        },
        getVideos: async () => {
          throw new Error('Still down');
        },
      },
    });
    const afterRestart = await restarted.getSnapshot();
    assert.equal(afterRestart.httpStatus, 200);
    assert.equal(afterRestart.payload.dataStatus, 'stale');
    assert.equal(afterRestart.payload.meta.preservedLastValid, true);
    assert.equal(afterRestart.payload.headlineNews?.id, 'n1');
  } finally {
    if (fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
  }
});

test('WidgetSnapshotProvider returns honest 503 with null/empty fields when all providers fail with no prior valid snapshot', async () => {
  const provider = new WidgetSnapshotProvider({
    disableDiskCache: true,
    now: () => FIXED_NOW_MS,
    sources: {
      getFootballOverview: async () => {
        throw new Error('Sports down');
      },
      getNews: async () => {
        throw new Error('News down');
      },
      getVideos: async () => {
        throw new Error('Videos down');
      },
    },
  });

  const res = await provider.getSnapshot();
  assert.equal(res.httpStatus, 503);
  assert.equal(res.etag, null);
  assert.equal(res.cacheControl, 'no-store');
  assert.equal(res.payload.dataStatus, 'unavailable');
  assert.equal(res.payload.seasonPhase, 'unavailable');
  assert.equal(res.payload.nextMatch, null);
  assert.equal(res.payload.lastResult, null);
  assert.equal(res.payload.headlineNews, null);
  assert.deepEqual(res.payload.secondaryNews, []);
  assert.equal(res.payload.featuredVideo, null);
  assert.equal(res.payload.updatedAtIso, null);
});

test('computeSnapshotEtag stays identical regardless of meta.fromCache flag', async () => {
  const provider = new WidgetSnapshotProvider({
    disableDiskCache: true,
    now: () => FIXED_NOW_MS,
    sources: {
      getFootballOverview: async () => makeSportsOverview(),
      getNews: async () => makeNewsPayload(),
      getVideos: async () => makeVideosPayload(),
    },
  });
  const res = await provider.getSnapshot();
  const tagFresh = computeSnapshotEtag({
    ...res.payload,
    meta: { ...res.payload.meta, fromCache: false },
  });
  const tagCached = computeSnapshotEtag({
    ...res.payload,
    meta: { ...res.payload.meta, fromCache: true },
  });
  assert.equal(tagFresh, tagCached);
});

test('WidgetSnapshotProvider enriches nextMatch from confirmed Agenda 2027 while keeping v2.0 backwards compatibility and 2026 lastResult', async () => {
  const agendaProvider = new Agenda2027Provider({
    disableDiskCache: true,
    now: () => FIXED_NOW_MS,
    fetchSecondary2027: async () => ({
      checked: true,
      has2027Coverage: false,
      sourceLabel: 'mock',
      fixtures: [],
    }),
    getNewsFeed: async () => makeNewsPayload(),
  });

  const provider = new WidgetSnapshotProvider({
    disableDiskCache: true,
    now: () => FIXED_NOW_MS,
    sources: {
      getFootballOverview: async () => makeSportsOverview(),
      getNews: async () => makeNewsPayload(),
      getVideos: async () => makeVideosPayload(),
      getAgenda2027: (opts) => agendaProvider.getAgenda2027(opts),
    },
  });

  const result = await provider.getSnapshot();
  assert.equal(result.httpStatus, 200);
  assert.equal(result.payload.schemaVersion, '2.0');
  assert.equal(result.payload.dataStatus, 'ready');
  assert.equal(result.payload.seasonPhase, 'pre_season');
  assert.equal(result.payload.nextMatch?.label, 'São Paulo × Quixadá');
  assert.equal(result.payload.nextMatch?.competition, 'Copinha 2027');
  assert.equal(result.payload.nextMatch?.confirmationLevel, 'confirmed');
  assert.equal(result.payload.nextMatch?.squadCategory, 'sub20');
  assert.equal(result.payload.nextMatch?.broadcastLabel, 'Cazé TV / YouTube');
  assert.equal(result.payload.nextMatch?.broadcastDistribution, 'free_streaming');
  assert.equal(result.payload.nextMatch?.venueLabel, 'Prof. Luiz Augusto de Oliveira · São Carlos');
  assert.equal(result.payload.lastResult?.scoreLabel, '2 × 1');
  assert.equal(result.payload.standingsSummary.position, 6);
  assert.equal(result.payload.agenda2027Summary?.confirmedCount, 3);
  assert.equal(result.payload.agenda2027Summary?.partialCount, 8);
  assert.equal(result.payload.agenda2027Summary?.competitionsCount, 3);
  assert.equal(result.payload.agenda2027Summary?.nextProfessionalMatch?.label, 'São Paulo × Mirassol');
  assert.equal(result.payload.agenda2027Summary?.nextProfessionalMatch?.confirmationLevel, 'partial');
  assert.equal(result.payload.sources.agenda2027?.status, 'ready');
});

