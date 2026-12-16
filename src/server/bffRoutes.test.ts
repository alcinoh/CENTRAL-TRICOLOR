import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import type { FootballOverviewPayload } from '../types/football';
import type { NewsFeedPayload, VideosFeedPayload } from '../types/media';
import { OFFICIAL_SPFC_CREST_PATH } from '../config/clubRegistrySeed';
import { Agenda2027Provider } from './agenda2027Provider';
import { ClubRegistryService } from './clubRegistry';
import { Competitions2027Provider } from './competitions2027Provider';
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

test('BFF exposes GET /api/agenda/2027 with official 2027 data and rejects invalid query params', async () => {
  const agendaProvider = new Agenda2027Provider({
    disableDiskCache: true,
    now: () => Date.parse('2026-12-16T12:00:00-03:00'),
    fetchSecondary2027: async () => ({
      checked: true,
      has2027Coverage: false,
      sourceLabel: 'Mock Dados Futebol',
      fixtures: [],
    }),
    getNewsFeed: async () => makeMockNews(),
  });

  const app = createApiApp({
    env: { NODE_ENV: 'test' },
    isProduction: false,
    agenda2027: agendaProvider,
  });

  const { baseUrl, close } = await startTestServer(app);
  try {
    const res = await fetch(`${baseUrl}/api/agenda/2027`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const json = await res.json();
    assert.equal(json.season, 2027);
    assert.equal(json.competitions.length, 3);
    assert.equal(json.matches.length, 11);
    assert.equal(json.nextConfirmedMatch.homeTeamName, 'São Paulo');
    assert.equal(json.nextConfirmedMatch.awayTeamName, 'Quixadá');
    assert.equal(json.nextConfirmedMatch.broadcast.label, 'Cazé TV / YouTube');

    const badParam = await fetch(`${baseUrl}/api/agenda/2027?unknown=1`);
    assert.equal(badParam.status, 400);

    const badRefresh = await fetch(`${baseUrl}/api/agenda/2027?refresh=maybe`);
    assert.equal(badRefresh.status, 400);
  } finally {
    await close();
  }
});

test('BFF exposes GET /api/clubs/registry with ETag, 304 Not Modified, query validation, and zero secret leaks', async () => {
  const clubRegistry = new ClubRegistryService({
    disableDiskCache: true,
    now: () => Date.parse('2026-12-16T12:00:00.000Z'),
    getCachedDadosFutebolTeams: () => [
      {
        id: 6,
        nome: 'São Paulo',
        sigla: 'SAO',
        escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/sao-paulo.png',
      },
      {
        id: 21,
        nome: 'Mirassol',
        sigla: 'MIR',
        escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/mirassol.png',
      },
    ],
  });

  const app = createApiApp({
    env: {
      NODE_ENV: 'test',
      DADOS_FUTEBOL_TOKEN: CANARY_DADOS_TOKEN,
      API_FOOTBALL_KEY: CANARY_APIFOOTBALL_KEY,
    },
    isProduction: false,
    clubRegistry,
  });

  const { baseUrl, close } = await startTestServer(app);
  try {
    const res = await fetch(`${baseUrl}/api/clubs/registry`);
    assert.equal(res.status, 200);
    const etag = res.headers.get('etag');
    const cacheControl = res.headers.get('cache-control');
    assert.ok(etag && etag.startsWith('W/"ct-clubs-v1-'));
    assert.match(cacheControl ?? '', /max-age=/);

    const rawText = await res.text();
    assert.equal(rawText.includes(CANARY_DADOS_TOKEN), false);
    assert.equal(rawText.includes(CANARY_APIFOOTBALL_KEY), false);

    const json = JSON.parse(rawText);
    assert.equal(json.schemaVersion, '1.0');
    assert.equal(json.meta.upstreamCallsMade, 0);
    const spfc = json.clubs.find((c: { canonicalId: string }) => c.canonicalId === 'sao-paulo');
    const mirassol = json.clubs.find((c: { canonicalId: string }) => c.canonicalId === 'mirassol');
    assert.equal(spfc.crestUrl, OFFICIAL_SPFC_CREST_PATH);
    assert.equal(spfc.crestSource, 'local_official_spfc');
    assert.equal(mirassol.crestUrl, 'https://assets.dadosfutebol.com.br/escudos/mirassol.png');

    // If-None-Match returns HTTP 304 Not Modified with empty body
    const res304 = await fetch(`${baseUrl}/api/clubs/registry`, {
      headers: { 'If-None-Match': etag },
    });
    assert.equal(res304.status, 304);
    assert.equal(res304.headers.get('etag'), etag);
    assert.equal(await res304.text(), '');

    // Rejects unknown query parameters and invalid refresh flag
    const badParam = await fetch(`${baseUrl}/api/clubs/registry?unknown=1`);
    assert.equal(badParam.status, 400);

    const badRefresh = await fetch(`${baseUrl}/api/clubs/registry?refresh=nope`);
    assert.equal(badRefresh.status, 400);
  } finally {
    await close();
  }
});

test('BFF exposes /api/competitions/2027 routes with ETag, 304 Not Modified, strict param validation, 404 for unknown match, zero secret leaks, and preserves Widget Snapshot v2.0', async () => {
  const nowMs = Date.parse('2026-12-16T15:00:00-03:00');
  const agendaProvider = new Agenda2027Provider({
    disableDiskCache: true,
    now: () => nowMs,
    fetchSecondary2027: async () => ({
      checked: true,
      has2027Coverage: false,
      sourceLabel: 'Mock Dados Futebol',
      fixtures: [],
    }),
    getNewsFeed: async () => makeMockNews(),
  });

  const clubRegistry = new ClubRegistryService({
    disableDiskCache: true,
    now: () => nowMs,
    getCachedDadosFutebolTeams: () => [
      {
        id: 6,
        nome: 'São Paulo',
        sigla: 'SAO',
        escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/sao-paulo.png',
      },
      {
        id: 21,
        nome: 'Mirassol',
        sigla: 'MIR',
        escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/mirassol.png',
      },
    ],
  });

  const competitions2027 = new Competitions2027Provider({
    disableDiskCache: true,
    now: () => nowMs,
    agenda2027: agendaProvider,
    clubRegistry,
    fetchSecondary2027: async () => ({
      checked: true,
      has2027Coverage: false,
      status: 'no_2027_coverage',
      lastHttpStatus: 200,
      errorMessage: null,
      sourceLabel: `Mock Dados Futebol ${CANARY_DADOS_TOKEN}`,
      upstreamCallsMade: 0,
      matches: [],
    }),
  });

  const widgetSnapshot = new WidgetSnapshotProvider({
    disableDiskCache: true,
    now: () => nowMs,
    getSecrets: () => [CANARY_DADOS_TOKEN, CANARY_APIFOOTBALL_KEY],
    sources: {
      getFootballOverview: async () => makeMockSports(),
      getNews: async () => makeMockNews(),
      getVideos: async () => makeMockVideos(),
    },
  });

  const app = createApiApp({
    env: {
      NODE_ENV: 'test',
      DADOS_FUTEBOL_TOKEN: CANARY_DADOS_TOKEN,
      API_FOOTBALL_KEY: CANARY_APIFOOTBALL_KEY,
    },
    isProduction: false,
    agenda2027: agendaProvider,
    clubRegistry,
    competitions2027,
    widgetSnapshot,
  });

  const { baseUrl, close } = await startTestServer(app);
  try {
    // 1. GET /api/competitions/2027
    const overviewRes = await fetch(`${baseUrl}/api/competitions/2027`);
    assert.equal(overviewRes.status, 200);
    const overviewEtag = overviewRes.headers.get('etag');
    assert.ok(overviewEtag && overviewEtag.startsWith('W/"ct-comp27-overview-v1-'));
    assert.match(overviewRes.headers.get('cache-control') ?? '', /max-age=/);

    const overviewText = await overviewRes.text();
    assert.equal(overviewText.includes(CANARY_DADOS_TOKEN), false);
    assert.equal(overviewText.includes(CANARY_APIFOOTBALL_KEY), false);

    const overviewJson = JSON.parse(overviewText);
    assert.equal(overviewJson.schemaVersion, '1.0');
    assert.equal(overviewJson.season, 2027);
    assert.equal(overviewJson.competitions.length, 3);
    assert.equal(overviewJson.competitions[0].id, 'copinha-2027');
    assert.equal(overviewJson.competitions[0].availabilityStatus, 'fixtures_available');
    assert.equal(overviewJson.competitions[1].id, 'paulistao-2027');
    assert.equal(overviewJson.competitions[1].availabilityStatus, 'partially_available');
    assert.equal(overviewJson.competitions[2].id, 'brasileirao-2027');
    assert.equal(overviewJson.competitions[2].availabilityStatus, 'not_started');

    // 304 Not Modified on overview
    const overview304 = await fetch(`${baseUrl}/api/competitions/2027`, {
      headers: { 'If-None-Match': overviewEtag },
    });
    assert.equal(overview304.status, 304);
    assert.equal(await overview304.text(), '');

    // 2. GET /api/competitions/2027/:competitionId
    const copinhaRes = await fetch(`${baseUrl}/api/competitions/2027/copinha-2027`);
    assert.equal(copinhaRes.status, 200);
    const copinhaEtag = copinhaRes.headers.get('etag');
    assert.ok(copinhaEtag && copinhaEtag.startsWith('W/"ct-comp27-copinha-2027-v1-'));
    const copinhaJson = await copinhaRes.json();
    assert.equal(copinhaJson.competition.id, 'copinha-2027');
    assert.equal(copinhaJson.matches.length, 3);
    assert.equal(copinhaJson.standings.available, false);
    assert.equal(copinhaJson.standings.overall.length, 0);

    const copinha304 = await fetch(`${baseUrl}/api/competitions/2027/copinha-2027`, {
      headers: { 'If-None-Match': copinhaEtag },
    });
    assert.equal(copinha304.status, 304);

    // Invalid competitionId returns 400
    const badComp = await fetch(`${baseUrl}/api/competitions/2027/libertadores-2027`);
    assert.equal(badComp.status, 400);

    // 3. GET /api/competitions/2027/matches/:matchId
    const matchRes = await fetch(
      `${baseUrl}/api/competitions/2027/matches/copinha-2027-g15-r1-spfc-quixada`
    );
    assert.equal(matchRes.status, 200);
    const matchEtag = matchRes.headers.get('etag');
    assert.ok(matchEtag && matchEtag.startsWith('W/"ct-comp27-match-v1-'));
    const matchJson = await matchRes.json();
    assert.equal(matchJson.match.id, 'copinha-2027-g15-r1-spfc-quixada');
    assert.equal(matchJson.match.homeTeam.crestUrl, OFFICIAL_SPFC_CREST_PATH);
    assert.equal(matchJson.match.awayTeam.canonicalId, 'quixada');

    const match304 = await fetch(
      `${baseUrl}/api/competitions/2027/matches/copinha-2027-g15-r1-spfc-quixada`,
      { headers: { 'If-None-Match': matchEtag } }
    );
    assert.equal(match304.status, 304);

    // Valid format but non-existent match returns 404
    const missingMatch = await fetch(
      `${baseUrl}/api/competitions/2027/matches/copinha-2027-nao-existe-99`
    );
    assert.equal(missingMatch.status, 404);

    // Malformed matchId returns 400
    const badMatchId = await fetch(`${baseUrl}/api/competitions/2027/matches/bad!id`);
    assert.equal(badMatchId.status, 400);

    // Unknown query parameter returns 400
    const badQuery = await fetch(`${baseUrl}/api/competitions/2027?evil=1`);
    assert.equal(badQuery.status, 400);

    // 4. Confirm Widget Snapshot v2.0 stays 100% compatible
    const widgetRes = await fetch(`${baseUrl}/api/widget/snapshot`);
    assert.equal(widgetRes.status, 200);
    const widgetJson = await widgetRes.json();
    assert.equal(widgetJson.schemaVersion, '2.0');
    assert.equal(widgetJson.dataStatus, 'ready');
  } finally {
    await close();
  }
});



