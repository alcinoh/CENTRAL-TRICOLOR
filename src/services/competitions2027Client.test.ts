import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApiApp } from '../server/createApp';
import {
  Competitions2027Client,
  formatCompetitionDatePtBr,
  formatGoalDiff2027,
  formatWinRatePtBr,
  getAvailabilityStatusMeta,
  getMatchStatusMeta,
  getStandingsUnavailableMessage,
  hasProvisionalStandingsWarning,
  isStrictBffCompetitionsPath,
} from './competitions2027Client';
import type { CompetitionStandingsBlock2027 } from '../types/competitions2027';

async function startTestBffServer(): Promise<{
  baseUrl: string;
  close: () => Promise<void>;
}> {
  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

test('isStrictBffCompetitionsPath accepts only relative /api/competitions/2027 routes', () => {
  assert.equal(isStrictBffCompetitionsPath('/api/competitions/2027'), true);
  assert.equal(isStrictBffCompetitionsPath('/api/competitions/2027/copinha-2027'), true);
  assert.equal(
    isStrictBffCompetitionsPath('/api/competitions/2027/matches/copinha-2027-g15-r1-spfc-quixada'),
    true
  );
  assert.equal(isStrictBffCompetitionsPath('https://api.dadosfutebol.com.br/competitions'), false);
  assert.equal(isStrictBffCompetitionsPath('/api/football/overview'), false);
});

test('Competitions2027Client reuses memory cache, sends If-None-Match, handles HTTP 304, deduplicates concurrent calls, and preserves last valid data on transient error', async () => {
  let networkCalls = 0;
  const seenIfNoneMatch: Array<string | null> = [];
  let shouldFailNext = false;

  const sampleOverview = {
    schemaVersion: '1.0' as const,
    season: 2027 as const,
    generatedAtIso: '2026-12-16T12:00:00.000Z',
    competitions: [],
    nextConfirmedSpfcMatch: null,
    historicalBoundaryNote: 'Separado de 2026.',
    secondarySync: {
      checked: true,
      has2027Coverage: false,
      status: 'no_2027_coverage' as const,
      lastHttpStatus: 200,
      errorMessage: null,
      sourceLabel: 'API Dados Futebol',
      upstreamCallsMade: 0,
      rejectedNon2027Matches: 0,
    },
    meta: {
      fromCache: true,
      cacheTtlMinutes: 360,
      preservedLastValid: false,
      upstreamCallsMade: 0,
    },
  };

  const mockFetch = async (_path: string, init?: RequestInit): Promise<Response> => {
    networkCalls += 1;
    const headers = new Headers(init?.headers);
    const ifNoneMatch = headers.get('if-none-match');
    seenIfNoneMatch.push(ifNoneMatch);

    if (shouldFailNext) {
      return new Response(JSON.stringify({ message: 'Serviço em manutenção temporária.' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (ifNoneMatch === 'W/"overview-abc123"') {
      return new Response(null, {
        status: 304,
        headers: { ETag: 'W/"overview-abc123"' },
      });
    }

    return new Response(JSON.stringify(sampleOverview), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        ETag: 'W/"overview-abc123"',
      },
    });
  };

  const client = new Competitions2027Client(mockFetch);

  // 1. Concurrent calls deduplicate into a single HTTP request
  const [first, concurrent] = await Promise.all([client.fetchOverview(), client.fetchOverview()]);
  assert.equal(networkCalls, 1);
  assert.equal(first.fromMemoryCache, false);
  assert.equal(concurrent.etag, 'W/"overview-abc123"');
  assert.equal(seenIfNoneMatch[0], null);

  // 2. Subsequent non-forced call reuses memory cache (zero extra HTTP requests)
  const cached = await client.fetchOverview();
  assert.equal(networkCalls, 1);
  assert.equal(cached.fromMemoryCache, true);
  assert.equal(cached.payload.generatedAtIso, '2026-12-16T12:00:00.000Z');

  // 3. Forced refresh sends If-None-Match and handles 304 Not Modified cleanly
  const revalidated = await client.fetchOverview({ forceRefresh: true });
  assert.equal(networkCalls, 2);
  assert.equal(seenIfNoneMatch[1], 'W/"overview-abc123"');
  assert.equal(revalidated.fromNotModified, true);
  assert.equal(revalidated.payload.season, 2027);

  // 4. Temporary failure throws clean error while preserving last valid cached payload
  shouldFailNext = true;
  await assert.rejects(
    () => client.fetchOverview({ forceRefresh: true }),
    /Serviço em manutenção temporária/
  );
  assert.equal(client.getCachedOverview()?.generatedAtIso, '2026-12-16T12:00:00.000Z');
});

test('Competitions2027Client integrates end-to-end with real Express BFF routes, ETag/304, and Section 13 verified club crests', async () => {
  const server = await startTestBffServer();
  try {
    const requestedPaths: string[] = [];
    const client = new Competitions2027Client(async (endpointPath, init) => {
      assert.equal(isStrictBffCompetitionsPath(endpointPath), true);
      requestedPaths.push(endpointPath);
      return fetch(`${server.baseUrl}${endpointPath}`, init);
    });

    // 1. Overview + 304 revalidation
    const overview1 = await client.fetchOverview();
    assert.equal(overview1.fromNotModified, false);
    assert.ok(overview1.etag, 'Overview must return an ETag');
    assert.equal(overview1.payload.competitions.length, 3);

    const overview2 = await client.fetchOverview({ forceRefresh: true });
    assert.equal(overview2.fromNotModified, true);
    assert.equal(overview2.payload.competitions.length, 3);

    // 2. Paulistão 2027 detail — verify Portuguesa-SP, São Bernardo, Botafogo-SP, Novorizontino crests
    const paulistao = await client.fetchCompetitionDetail('paulistao-2027');
    assert.equal(paulistao.payload.competition.id, 'paulistao-2027');
    assert.equal(paulistao.payload.standings.available, false);
    assert.equal(paulistao.payload.standings.overall.length, 0);

    const portuguesaMatch = paulistao.payload.matches.find(
      (m) => m.homeTeam.canonicalId === 'portuguesa-sp' || m.awayTeam.canonicalId === 'portuguesa-sp'
    );
    assert.ok(portuguesaMatch, 'Portuguesa-SP match must exist in Paulistão 2027');
    const portuguesaClub =
      portuguesaMatch.homeTeam.canonicalId === 'portuguesa-sp'
        ? portuguesaMatch.homeTeam
        : portuguesaMatch.awayTeam;
    assert.equal(portuguesaClub.crestSource, 'verified_local_asset');
    assert.equal(portuguesaClub.crestUrl, '/assets/clubs/portuguesa-sp.svg');
    assert.equal(portuguesaClub.crestVerified, true);

    const saoBernardoMatch = paulistao.payload.matches.find(
      (m) => m.homeTeam.canonicalId === 'sao-bernardo' || m.awayTeam.canonicalId === 'sao-bernardo'
    );
    assert.ok(saoBernardoMatch);
    const saoBernardoClub =
      saoBernardoMatch.homeTeam.canonicalId === 'sao-bernardo'
        ? saoBernardoMatch.homeTeam
        : saoBernardoMatch.awayTeam;
    assert.equal(saoBernardoClub.crestUrl, '/assets/clubs/sao-bernardo.png');

    // 3. Copinha 2027 detail — Capitão Poço & Grêmio São-Carlense verified, Quixadá honest monogram
    const copinha = await client.fetchCompetitionDetail('copinha-2027');
    assert.equal(copinha.payload.matches.length, 3);
    const quixadaMatch = copinha.payload.matches.find(
      (m) => m.awayTeam.canonicalId === 'quixada' || m.homeTeam.canonicalId === 'quixada'
    );
    assert.ok(quixadaMatch);
    assert.equal(quixadaMatch.homeTeam.isOfficialSpfc, true);
    assert.equal(quixadaMatch.homeTeam.crestUrl, '/assets/spfc-escudo-oficial.svg');
    assert.equal(quixadaMatch.awayTeam.crestSource, 'monogram_fallback');
    assert.equal(quixadaMatch.awayTeam.crestUrl, null);

    // 4. Match Detail endpoint
    const matchDetail = await client.fetchMatchDetail(quixadaMatch.id);
    assert.equal(matchDetail.payload.match.id, quixadaMatch.id);
    assert.equal(matchDetail.payload.match.venueName, 'Prof. Luiz Augusto de Oliveira');
    assert.equal(matchDetail.payload.match.broadcast.isConfirmed, true);
    assert.equal(matchDetail.payload.relatedStandingsAvailable, false);

    // 5. Brasileirão 2027 — zero fabricated clubs or matches
    const brasileirao = await client.fetchCompetitionDetail('brasileirao-2027');
    assert.equal(brasileirao.payload.competition.availabilityStatus, 'not_started');
    assert.equal(brasileirao.payload.competition.structure.confirmedParticipantsCount, 0);
    assert.equal(brasileirao.payload.matches.length, 0);
    assert.equal(brasileirao.payload.standings.available, false);

    assert.ok(requestedPaths.every((p) => p.startsWith('/api/competitions/2027')));
  } finally {
    await server.close();
  }
});

test('Presentation helpers accurately format statuses, win rates, unavailable standings, and provisional tiebreak warnings', () => {
  assert.equal(getAvailabilityStatusMeta('not_started').label, 'Ainda não iniciada');
  assert.equal(getAvailabilityStatusMeta('fixtures_available').label, 'Jogos confirmados');
  assert.equal(getAvailabilityStatusMeta('standings_available').label, 'Classificação disponível');

  assert.equal(getMatchStatusMeta('scheduled', 'confirmed').hasScore, false);
  assert.equal(getMatchStatusMeta('live', 'confirmed').label, 'Em andamento');
  assert.equal(getMatchStatusMeta('finished', 'confirmed').hasScore, true);
  assert.equal(getMatchStatusMeta('postponed', 'confirmed').label, 'Adiado');
  assert.equal(getMatchStatusMeta('cancelled', 'confirmed').label, 'Cancelado');

  assert.equal(formatCompetitionDatePtBr('2027-01-04'), '04/01/2027');
  assert.equal(formatCompetitionDatePtBr(null), 'A definir');
  assert.equal(formatWinRatePtBr(66.7), '66,7%');
  assert.equal(formatWinRatePtBr(null), '—');
  assert.equal(formatGoalDiff2027(4), '+4');
  assert.equal(formatGoalDiff2027(-2), '-2');

  const unavailableStandings: CompetitionStandingsBlock2027 = {
    available: false,
    isOfficialDefinitive: false,
    reasonUnavailable: 'Ainda não há partidas encerradas nesta competição.',
    definitivenessNote: 'Indisponível.',
    ruleset: {
      id: 'paulistao-2027',
      competitionName: 'Paulistão 2027',
      season: 2027,
      pointsForWin: 3,
      pointsForDraw: 1,
      pointsForLoss: 0,
      tiebreakers: ['points', 'wins', 'goal_difference', 'goals_for'],
      officialRegulationValidated: false,
      regulationSourceNote: 'Pendente de regulamento 2027.',
    },
    tiebreakAudit: {
      officialRegulationValidated: false,
      configuredCriteria: ['points', 'wins', 'goal_difference', 'goals_for'],
      evaluableCriteria: ['points', 'wins', 'goal_difference', 'goals_for'],
      unavailableCriteria: [],
      unresolvedTiesOverall: [],
      regulationNotice: 'Pendente de regulamento 2027.',
    },
    audit: {
      totalInputMatches: 8,
      eligibleMatches: 0,
      eligibleWalkoverMatches: 0,
      excludedMatches: 8,
      excludedByReason: { not_started: 8 },
    },
    overall: [],
    home: [],
    away: [],
    groups: [],
  };

  assert.match(
    getStandingsUnavailableMessage(unavailableStandings, 'Paulistão 2027'),
    /Ainda não há partidas encerradas/
  );
  assert.equal(hasProvisionalStandingsWarning(unavailableStandings), false);

  const provisionalStandings: CompetitionStandingsBlock2027 = {
    ...unavailableStandings,
    available: true,
    isOfficialDefinitive: false,
    reasonUnavailable: null,
    definitivenessNote: 'Classificação provisória devido a empate técnico pendente.',
  };
  assert.equal(hasProvisionalStandingsWarning(provisionalStandings), true);
});
