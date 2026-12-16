import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import type { FootballOverviewPayload } from '../types/football';
import type { NewsFeedPayload, VideosFeedPayload } from '../types/media';
import { createApiApp } from './createApp';
import { WidgetSnapshotProvider } from './widgetSnapshotProvider';

const CANARY_DADOS_TOKEN = 'canary_dados_futebol_secret_991122';
const CANARY_APIFOOTBALL_KEY = 'canary_api_football_secret_883344';

function makeMockSports(overrides: Partial<FootballOverviewPayload> = {}): FootballOverviewPayload {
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
    recentResults: [
      {
        id: 777,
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
        awayTeamId: 12,
        awayTeamName: 'Grêmio',
        homeScore: 2,
        awayScore: 0,
        isSpfcHome: true,
      },
    ],
    allFixtures: [],
    live: {
      isLive: false,
      fixture: null,
      events: [],
      stats: [],
      lineups: { spfc: null, opponent: null },
      message: 'Sem partida ao vivo.',
      freePlanDetailsLimited: true,
      detailsLimitationNote: null,
    },
    spfcPrimaryStanding: {
      leagueId: 3,
      leagueName: 'Brasileirão Série A',
      season: 2026,
      position: 5,
      points: 61,
      played: 38,
    },
    message: 'OK',
    meta: {
      fromCache: true,
      fetchedAtIso: '2026-12-15T17:00:00.000Z',
      requestsRemaining: 9,
      requestsLimit: 10,
      sessionUpstreamCalls: 0,
      endpointsUsed: [],
    },
    ...overrides,
  };
}

function makeMockNews(): NewsFeedPayload {
  return {
    status: 'ready',
    articles: [
      {
        id: 'spfc-1',
        title: 'São Paulo inicia preparação para a temporada 2027 no CT da Barra Funda',
        summary: 'Comissão técnica avalia elenco e jovens de Cotia.',
        sourceId: 'spfc-oficial',
        sourceName: 'São Paulo FC Oficial',
        sourceUrl: 'https://www.saopaulofc.net',
        category: 'clube',
        publishedAtIso: '2026-12-15T17:10:00.000Z',
        url: 'https://www.saopaulofc.net/noticia-1',
        imageUrl: 'https://www.saopaulofc.net/img-1.jpg',
      },
      {
        id: 'spfc-2',
        title: 'Bastidores do São Paulo: diretoria monitora reforços para o meio-campo',
        summary: 'Clube busca oportunidades sem comprometer orçamento.',
        sourceId: 'ge-spfc',
        sourceName: 'ge.globo — São Paulo',
        sourceUrl: 'https://ge.globo.com/futebol/times/sao-paulo/',
        category: 'mercado',
        publishedAtIso: '2026-12-15T16:10:00.000Z',
        url: 'https://ge.globo.com/spfc-2',
        imageUrl: null,
      },
    ],
    sources: [],
    fromCache: true,
    fetchedAtIso: '2026-12-15T17:15:00.000Z',
    cacheTtlMinutes: 15,
    message: 'OK',
  };
}

function makeMockVideos(): VideosFeedPayload {
  return {
    status: 'ready',
    videos: [
      {
        id: 'spfctv-vid12345678',
        videoId: 'vid12345678',
        channelId: 'spfctv',
        channelName: 'SPFCTV',
        youtubeChannelId: 'UCX3zTAsEoZ61rQMYb_08Tow',
        isOfficial: true,
        isSpfcRelated: true,
        title: 'TREINO E BASTIDORES | SPFCTV',
        publishedAtIso: '2026-12-15T16:30:00.000Z',
        url: 'https://www.youtube.com/watch?v=vid12345678',
        thumbnailUrl: 'https://i.ytimg.com/vi/vid12345678/hqdefault.jpg',
      },
    ],
    channels: [],
    fromCache: true,
    fetchedAtIso: '2026-12-15T17:20:00.000Z',
    cacheTtlMinutes: 25,
    message: 'OK',
  };
}

async function startTestServer(app: ReturnType<typeof createApiApp>): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

test('BFF HTTP integration: /api/widget/snapshot ETag, 304 Not Modified, provider failure preservation, CORS, rate limit, and zero secret leaks', async () => {
  let failAllUpstream = false;
  const nowMs = Date.parse('2026-12-15T18:00:00.000Z');

  const env: NodeJS.ProcessEnv = {
    NODE_ENV: 'test',
    DADOS_FUTEBOL_TOKEN: CANARY_DADOS_TOKEN,
    API_FOOTBALL_KEY: CANARY_APIFOOTBALL_KEY,
    CORS_ALLOWED_ORIGINS: 'https://central-tricolor-bff.onrender.com',
  };

  const snapshotProvider = new WidgetSnapshotProvider({
    disableDiskCache: true,
    now: () => nowMs,
    getSecrets: () => [CANARY_DADOS_TOKEN, CANARY_APIFOOTBALL_KEY],
    sources: {
      getFootballOverview: async () => {
        if (failAllUpstream) {
          throw new Error(`Upstream failed with ${CANARY_DADOS_TOKEN}`);
        }
        return makeMockSports({
          message: `Echo test ${CANARY_DADOS_TOKEN}`,
        });
      },
      getNews: async () => {
        if (failAllUpstream) {
          throw new Error('RSS outage');
        }
        return makeMockNews();
      },
      getVideos: async () => {
        if (failAllUpstream) {
          throw new Error('YouTube outage');
        }
        return makeMockVideos();
      },
    },
  });

  const app = createApiApp({
    env,
    isProduction: false,
    widgetSnapshot: snapshotProvider,
    dadosFutebol: {
      getCurrentOverview: async () =>
        makeMockSports({ message: `Leaked attempt ${CANARY_DADOS_TOKEN}` }),
      getCurrentStandings: async () => ({
        status: 'ready',
        leagueId: 3,
        leagueName: 'Brasileirão Série A',
        season: 2026,
        hasStandings: true,
        groups: [],
        message: 'OK',
        meta: {
          fromCache: true,
          fetchedAtIso: '2026-12-15T17:00:00.000Z',
          requestsRemaining: 9,
          requestsLimit: 10,
          sessionUpstreamCalls: 0,
          endpointsUsed: [],
        },
      }),
      validateFreePlanAccess: async () => ({
        checkedAtIso: '2026-12-15T17:00:00.000Z',
        tokenConfigured: true,
        upstreamCallsMade: 0,
        rateLimitLimit: 10,
        rateLimitRemaining: 9,
        endpoints: [],
      }),
    },
    footballHistorical: {
      getOverview: async () =>
        makeMockSports({
          sourceProvider: 'api-football',
          message: `Leaked key ${CANARY_APIFOOTBALL_KEY}`,
        }),
      getStandings: async () => ({
        status: 'ready',
        leagueId: 71,
        leagueName: 'Serie A',
        season: 2024,
        hasStandings: true,
        groups: [],
        message: 'OK',
        meta: {
          fromCache: true,
          fetchedAtIso: '2026-12-15T17:00:00.000Z',
          requestsRemaining: 90,
          requestsLimit: 100,
          sessionUpstreamCalls: 0,
          endpointsUsed: [],
        },
      }),
      probeTeamSeason: async () => ({
        endpoint: '/fixtures',
        allowed: false,
        teamId: 126,
        season: 2026,
        resultsCount: 0,
        errors: ['Plano gratuito restrito'],
        fromCache: true,
        fetchedAtIso: '2026-12-15T17:00:00.000Z',
        requestsRemaining: 90,
        requestsLimit: 100,
      }),
    },
    news: { getNews: async () => makeMockNews() },
    videos: { getVideos: async () => makeMockVideos() },
    rateLimits: {
      widget: { windowMs: 60_000, maxRequests: 6 },
      api: { windowMs: 60_000, maxRequests: 20 },
      health: { windowMs: 60_000, maxRequests: 10 },
    },
  });

  const { baseUrl, close } = await startTestServer(app);
  try {
    // 1. Lightweight /api/health probe
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = (await healthRes.json()) as { status: string; service: string };
    assert.equal(healthBody.status, 'ok');
    assert.equal(healthBody.service, 'central-tricolor-bff');

    // 2. GET /api/widget/snapshot returns 200 with ETag & Cache-Control (and works without Origin for WorkManager)
    const snap1 = await fetch(`${baseUrl}/api/widget/snapshot`);
    assert.equal(snap1.status, 200);
    const etag = snap1.headers.get('etag');
    const cacheControl = snap1.headers.get('cache-control');
    assert.ok(etag && etag.startsWith('W/"ct-v2-'));
    assert.match(cacheControl ?? '', /max-age=600/);
    const snap1Text = await snap1.text();
    assert.equal(snap1Text.includes(CANARY_DADOS_TOKEN), false);
    assert.equal(snap1Text.includes(CANARY_APIFOOTBALL_KEY), false);
    const snap1Json = JSON.parse(snap1Text);
    assert.equal(snap1Json.schemaVersion, '2.0');
    assert.equal(snap1Json.dataStatus, 'ready');
    assert.equal(snap1Json.lastResult.scoreLabel, '2 × 0');
    assert.equal(snap1Json.headlineNews.id, 'spfc-1');
    assert.equal(snap1Json.featuredVideo.videoId, 'vid12345678');

    // 3. If-None-Match returns HTTP 304 Not Modified with empty body
    const snap304 = await fetch(`${baseUrl}/api/widget/snapshot`, {
      headers: { 'If-None-Match': etag },
    });
    assert.equal(snap304.status, 304);
    assert.equal(snap304.headers.get('etag'), etag);
    assert.equal(await snap304.text(), '');

    // 4. Rejects unsupported query parameters on /api/widget/snapshot
    const badQuery = await fetch(`${baseUrl}/api/widget/snapshot?evil=1`);
    assert.equal(badQuery.status, 400);

    // 5. Provider failure preserves last valid snapshot instead of wiping data
    snapshotProvider.invalidateMemoryCache();
    failAllUpstream = true;
    const snapStale = await fetch(`${baseUrl}/api/widget/snapshot`);
    assert.equal(snapStale.status, 200);
    const staleText = await snapStale.text();
    assert.equal(staleText.includes(CANARY_DADOS_TOKEN), false);
    const staleJson = JSON.parse(staleText);
    assert.equal(staleJson.dataStatus, 'stale');
    assert.equal(staleJson.meta.preservedLastValid, true);
    assert.equal(staleJson.headlineNews.id, 'spfc-1');
    assert.equal(staleJson.lastResult.scoreLabel, '2 × 0');

    // 6. CORS: authorized Capacitor WebView origin succeeds with exact ACAO header
    const corsOk = await fetch(`${baseUrl}/api/widget/snapshot`, {
      headers: { Origin: 'https://localhost' },
    });
    assert.equal(corsOk.status, 200);
    assert.equal(corsOk.headers.get('access-control-allow-origin'), 'https://localhost');

    // 7. CORS: unauthorized external origin is blocked with 403 and no ACAO header
    const corsBlocked = await fetch(`${baseUrl}/api/widget/snapshot`, {
      headers: { Origin: 'https://malicious-site.example' },
    });
    assert.equal(corsBlocked.status, 403);
    assert.equal(corsBlocked.headers.get('access-control-allow-origin'), null);

    // 8. Rate limiting: exceeding 6 requests triggers HTTP 429 + Retry-After
    const nextRes1 = await fetch(`${baseUrl}/api/widget/snapshot`);
    const nextRes2 = await fetch(`${baseUrl}/api/widget/snapshot`);
    const statuses = [nextRes1.status, nextRes2.status];
    assert.ok(statuses.includes(429), `Expected 429 in ${JSON.stringify(statuses)}`);
    const limitedRes = nextRes1.status === 429 ? nextRes1 : nextRes2;
    assert.ok(Number(limitedRes.headers.get('retry-after')) >= 1);

    // 9. Existing routes remain functional and redact any leaked secret in upstream payloads
    const currentOverview = await fetch(`${baseUrl}/api/football/current/overview`);
    assert.equal(currentOverview.status, 200);
    const currentOverviewText = await currentOverview.text();
    assert.equal(currentOverviewText.includes(CANARY_DADOS_TOKEN), false);
    assert.equal(currentOverviewText.includes('[REDACTED]'), true);

    const historicalOverview = await fetch(`${baseUrl}/api/football/overview`);
    assert.equal(historicalOverview.status, 200);
    const historicalOverviewText = await historicalOverview.text();
    assert.equal(historicalOverviewText.includes(CANARY_APIFOOTBALL_KEY), false);

    const newsRes = await fetch(`${baseUrl}/api/news`);
    assert.equal(newsRes.status, 200);

    const videosRes = await fetch(`${baseUrl}/api/videos`);
    assert.equal(videosRes.status, 200);

    const invalidStandings = await fetch(`${baseUrl}/api/football/current/standings?competition=abc`);
    assert.equal(invalidStandings.status, 400);
  } finally {
    await close();
  }
});

test('BFF enforces HTTPS in production for non-localhost hosts and can hide public diagnostics when configured', async () => {
  const app = createApiApp({
    env: {
      NODE_ENV: 'production',
      ENFORCE_HTTPS: 'true',
      DISABLE_PUBLIC_DIAGNOSTICS: 'true',
    },
    isProduction: true,
  });

  const { baseUrl, close } = await startTestServer(app);
  try {
    // Non-local Host with HTTP forwarded proto gets rejected with 426
    const httpRejected = await fetch(`${baseUrl}/api/health`, {
      headers: {
        'X-Forwarded-Host': 'central-tricolor-bff.onrender.com',
        'X-Forwarded-Proto': 'http',
      },
    });
    assert.equal(httpRejected.status, 426);

    // Non-local Host with HTTPS forwarded proto succeeds and sets HSTS
    const httpsOk = await fetch(`${baseUrl}/api/health`, {
      headers: {
        'X-Forwarded-Host': 'central-tricolor-bff.onrender.com',
        'X-Forwarded-Proto': 'https',
      },
    });
    assert.equal(httpsOk.status, 200);
    assert.match(httpsOk.headers.get('strict-transport-security') ?? '', /max-age=31536000/);

    // Detailed diagnostics hidden when DISABLE_PUBLIC_DIAGNOSTICS=true
    const hiddenDiag = await fetch(`${baseUrl}/api/health/dados-futebol`, {
      headers: {
        'X-Forwarded-Host': 'central-tricolor-bff.onrender.com',
        'X-Forwarded-Proto': 'https',
      },
    });
    assert.equal(hiddenDiag.status, 404);
  } finally {
    await close();
  }
});
