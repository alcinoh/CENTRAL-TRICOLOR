import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { OFFICIAL_SPFC_CREST_PATH } from '../config/clubRegistrySeed';
import type { NewsFeedPayload } from '../types/media';
import { Agenda2027Provider } from './agenda2027Provider';
import { ClubRegistryService } from './clubRegistry';
import {
  Competitions2027Provider,
  isValidCompetition2027Id,
  isValidCompetitionMatchId,
  type Competition2027DetailPayload,
  type CompetitionMatch2027DetailPayload,
  type Secondary2027FetchOutcome,
  type Secondary2027MatchCandidate,
} from './competitions2027Provider';

function makeEmptyNews(): NewsFeedPayload {
  return {
    status: 'ready',
    articles: [],
    sources: [],
    fromCache: true,
    fetchedAtIso: '2026-12-16T12:00:00.000Z',
    cacheTtlMinutes: 15,
    message: 'OK',
  };
}

function makeOfflineAgenda(nowMs: number): Agenda2027Provider {
  return new Agenda2027Provider({
    disableDiskCache: true,
    now: () => nowMs,
    fetchSecondary2027: async () => ({
      checked: true,
      has2027Coverage: false,
      sourceLabel: 'Offline test mock',
      fixtures: [],
    }),
    getNewsFeed: async () => makeEmptyNews(),
  });
}

function makeOfflineClubRegistry(nowMs: number): ClubRegistryService {
  return new ClubRegistryService({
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
      {
        id: 9,
        nome: 'Botafogo',
        sigla: 'BOT',
        escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/botafogo-rj.png',
      },
      {
        id: 7,
        nome: 'Grêmio',
        sigla: 'GRE',
        escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/gremio-rs.png',
      },
      {
        id: 2,
        nome: 'Palmeiras',
        sigla: 'PAL',
        escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/palmeiras.png',
      },
      {
        id: 1,
        nome: 'Flamengo',
        sigla: 'FLA',
        escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/flamengo.png',
      },
    ],
  });
}

function makeNoCoverageSecondary(): Secondary2027FetchOutcome {
  return {
    checked: true,
    has2027Coverage: false,
    status: 'no_2027_coverage',
    lastHttpStatus: 200,
    errorMessage: null,
    sourceLabel: 'API Dados Futebol (mock sem cobertura 2027)',
    upstreamCallsMade: 0,
    matches: [],
  };
}

test('Overview & individual competitions reflect honest 2027 states with ZERO zeroed standings and ZERO external HTTP calls', async () => {
  const originalFetch = globalThis.fetch;
  let networkCalls = 0;
  globalThis.fetch = (async () => {
    networkCalls += 1;
    throw new Error('Unexpected external HTTP call in Competitions2027Provider test!');
  }) as typeof fetch;

  try {
    const nowMs = Date.parse('2026-12-16T15:00:00-03:00');
    const provider = new Competitions2027Provider({
      disableDiskCache: true,
      now: () => nowMs,
      agenda2027: makeOfflineAgenda(nowMs),
      clubRegistry: makeOfflineClubRegistry(nowMs),
      fetchSecondary2027: async () => makeNoCoverageSecondary(),
    });

    const overviewRes = await provider.getOverviewSnapshot();
    assert.equal(overviewRes.httpStatus, 200);
    assert.ok(overviewRes.etag && overviewRes.etag.startsWith('W/"ct-comp27-overview-v1-'));
    assert.equal(overviewRes.payload.season, 2027);
    assert.equal(overviewRes.payload.competitions.length, 3);
    assert.equal(overviewRes.payload.meta.upstreamCallsMade, 0);

    const copinha = overviewRes.payload.competitions.find((c) => c.id === 'copinha-2027')!;
    const paulistao = overviewRes.payload.competitions.find((c) => c.id === 'paulistao-2027')!;
    const brasileirao = overviewRes.payload.competitions.find((c) => c.id === 'brasileirao-2027')!;

    // Copinha 2027: 3 confirmed fixtures, 32 planned groups / 128 planned clubs, NO zeroed standings
    assert.equal(copinha.availabilityStatus, 'fixtures_available');
    assert.equal(copinha.structure.format, 'groups_and_knockout');
    assert.equal(copinha.structure.plannedGroupsCount, 32);
    assert.equal(copinha.structure.plannedClubsCount, 128);
    assert.equal(copinha.structure.availableGroupsCount, 0);
    assert.equal(copinha.structure.knockoutStageStatus, 'not_started');
    assert.equal(copinha.counts.totalMatches, 3);
    assert.equal(copinha.counts.confirmedMatches, 3);
    assert.equal(copinha.counts.finishedResults, 0);
    assert.equal(copinha.counts.standingsRows, 0);
    assert.equal(copinha.standingsAvailable, false);
    assert.equal(copinha.standingsOfficialDefinitive, false);

    // Paulistão 2027: 8 partial fixtures, NO zeroed standings
    assert.equal(paulistao.availabilityStatus, 'partially_available');
    assert.equal(paulistao.structure.format, 'first_phase_and_knockout');
    assert.equal(paulistao.counts.totalMatches, 8);
    assert.equal(paulistao.counts.partialMatches, 8);
    assert.equal(paulistao.counts.confirmedMatches, 0);
    assert.equal(paulistao.standingsAvailable, false);

    // Brasileirão 2027: not started, 20 planned clubs / 38 planned rounds, 0 confirmed participants (never backfilled from 2026!)
    assert.equal(brasileirao.availabilityStatus, 'not_started');
    assert.equal(brasileirao.structure.format, 'double_round_robin');
    assert.equal(brasileirao.structure.plannedClubsCount, 20);
    assert.equal(brasileirao.structure.plannedRoundsCount, 38);
    assert.equal(brasileirao.structure.confirmedParticipantsCount, 0);
    assert.equal(brasileirao.counts.totalMatches, 0);
    assert.equal(brasileirao.standingsAvailable, false);

    // Individual competition detail for Copinha 2027
    const copinhaDetailRes = await provider.getCompetitionDetailSnapshot('copinha-2027');
    assert.equal(copinhaDetailRes.httpStatus, 200);
    const copinhaDetail = copinhaDetailRes.payload as Competition2027DetailPayload;
    assert.equal(copinhaDetail.standings.available, false);
    assert.equal(copinhaDetail.standings.overall.length, 0);
    assert.equal(copinhaDetail.standings.home.length, 0);
    assert.equal(copinhaDetail.standings.away.length, 0);
    assert.equal(copinhaDetail.standings.groups.length, 0);
    assert.equal(copinhaDetail.standings.ruleset.officialRegulationValidated, false);
    assert.equal(copinhaDetail.matches[0].homeTeam.crestUrl, OFFICIAL_SPFC_CREST_PATH);
    assert.equal(copinhaDetail.matches[0].homeTeam.crestSource, 'local_official_spfc');
    assert.equal(copinhaDetail.matches[0].groupName, 'Grupo 15');

    // Individual match detail lookup
    const matchRes = await provider.getMatchDetailSnapshot('copinha-2027-g15-r1-spfc-quixada');
    assert.equal(matchRes.httpStatus, 200);
    const matchPayload = matchRes.payload as CompetitionMatch2027DetailPayload;
    assert.equal(matchPayload.match.homeTeam.canonicalId, 'sao-paulo');
    assert.equal(matchPayload.match.homeTeam.crestUrl, OFFICIAL_SPFC_CREST_PATH);
    assert.equal(matchPayload.match.awayTeam.canonicalId, 'quixada');
    assert.equal(matchPayload.match.broadcast.label, 'Cazé TV / YouTube');
    assert.equal(matchPayload.relatedStandingsAvailable, false);
    assert.equal(matchPayload.relatedGroupStandings, null);

    // Non-existent valid match ID returns clean 404
    const missingMatch = await provider.getMatchDetailSnapshot('copinha-2027-inexistente-999');
    assert.equal(missingMatch.httpStatus, 404);

    assert.equal(networkCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Computes standings via StandingsEngine for partial 2027 results, separates Copinha groups & knockout, excludes 0-played clubs, and flags unresolved ties non-definitive', async () => {
  const nowMs = Date.parse('2027-01-08T18:00:00-03:00');

  const secondaryMatches: Secondary2027MatchCandidate[] = [
    // Copinha Grupo 15 R1 — matches official SPFC x Quixadá (finished 3x0)
    {
      externalMatchId: 9001,
      competitionId: 'copinha-2027',
      externalCompetitionId: 77,
      competitionName: 'Copa São Paulo de Futebol Júnior 2027',
      season: 2027,
      stageLabel: 'Grupo 15 · 1ª rodada',
      groupName: 'Grupo 15',
      roundNumber: 1,
      kickoffIso: '2027-01-04T19:00:00-03:00',
      dateIso: '2027-01-04',
      timeBrasilia: '19:00',
      venueName: 'Prof. Luiz Augusto de Oliveira',
      status: 'encerrado',
      homeTeam: { dadosFutebolId: 6, name: 'São Paulo', abbr: 'SAO', escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/sao-paulo.png' },
      awayTeam: { name: 'Quixadá', abbr: 'QUI', state: 'CE' },
      homeScore: 3,
      awayScore: 0,
    },
    // Copinha Grupo 15 R1 — non-SPFC match (Grêmio São-Carlense 1x1 Capitão Poço) -> identical stats -> unresolved tie!
    {
      externalMatchId: 9002,
      competitionId: 'copinha-2027',
      externalCompetitionId: 77,
      competitionName: 'Copa São Paulo de Futebol Júnior 2027',
      season: 2027,
      stageLabel: 'Grupo 15 · 1ª rodada',
      groupName: 'Grupo 15',
      roundNumber: 1,
      kickoffIso: '2027-01-04T16:45:00-03:00',
      dateIso: '2027-01-04',
      timeBrasilia: '16:45',
      venueName: 'Prof. Luiz Augusto de Oliveira',
      status: 'encerrado',
      homeTeam: { name: 'Grêmio São-Carlense', abbr: 'GSC', state: 'SP' },
      awayTeam: { name: 'Capitão Poço', abbr: 'CPO', state: 'PA' },
      homeScore: 1,
      awayScore: 1,
    },
    // Copinha Grupo 16 — scheduled match ONLY (0 played games -> must NOT create a Grupo 16 zeroed standings table!)
    {
      externalMatchId: 9003,
      competitionId: 'copinha-2027',
      externalCompetitionId: 77,
      competitionName: 'Copa São Paulo de Futebol Júnior 2027',
      season: 2027,
      stageLabel: 'Grupo 16 · 1ª rodada',
      groupName: 'Grupo 16',
      roundNumber: 1,
      kickoffIso: '2027-01-09T15:00:00-03:00',
      status: 'agendado',
      homeTeam: { name: 'Clube Teste A', abbr: 'CTA', state: 'SP' },
      awayTeam: { name: 'Clube Teste B', abbr: 'CTB', state: 'RJ' },
      homeScore: null,
      awayScore: null,
    },
    // Copinha knockout match — must stay in knockoutMatches and NOT pollute group standings
    {
      externalMatchId: 9004,
      competitionId: 'copinha-2027',
      externalCompetitionId: 77,
      competitionName: 'Copa São Paulo de Futebol Júnior 2027',
      season: 2027,
      stageKind: 'knockout',
      stageLabel: '2ª fase · Mata-mata',
      groupName: null,
      roundNumber: null,
      kickoffIso: '2027-01-13T19:00:00-03:00',
      status: 'encerrado',
      homeTeam: { dadosFutebolId: 6, name: 'São Paulo', abbr: 'SAO' },
      awayTeam: { name: 'Mirassol', dadosFutebolId: 21, abbr: 'MIR' },
      homeScore: 2,
      awayScore: 1,
    },
    // Brasileirão 2027 finished match + scheduled match (0-played clubs must NOT appear in standings)
    {
      externalMatchId: 9501,
      competitionId: 'brasileirao-2027',
      externalCompetitionId: 88,
      competitionName: 'Brasileirão Série A 2027',
      season: 2027,
      stageLabel: '1ª Rodada',
      roundNumber: 1,
      kickoffIso: '2027-01-28T20:00:00-03:00',
      status: 'encerrado',
      homeTeam: { dadosFutebolId: 6, name: 'São Paulo', abbr: 'SAO' },
      awayTeam: { dadosFutebolId: 9, name: 'Botafogo', abbr: 'BOT', state: 'RJ' },
      homeScore: 2,
      awayScore: 1,
    },
    {
      externalMatchId: 9502,
      competitionId: 'brasileirao-2027',
      externalCompetitionId: 88,
      competitionName: 'Brasileirão Série A 2027',
      season: 2027,
      stageLabel: '1ª Rodada',
      roundNumber: 1,
      kickoffIso: '2027-01-29T20:00:00-03:00',
      status: 'agendado',
      homeTeam: { dadosFutebolId: 1, name: 'Flamengo', abbr: 'FLA' },
      awayTeam: { dadosFutebolId: 2, name: 'Palmeiras', abbr: 'PAL' },
      homeScore: null,
      awayScore: null,
    },
    // Historical 2026 match attempting to sneak into Brasileirão 2027 -> MUST BE REJECTED!
    {
      externalMatchId: 2026999,
      competitionId: 'brasileirao-2027',
      externalCompetitionId: 3,
      competitionName: 'Brasileirão Série A 2026',
      season: 2026,
      stageLabel: '38ª Rodada',
      roundNumber: 38,
      kickoffIso: '2026-12-06T19:00:00-03:00',
      status: 'encerrado',
      homeTeam: { dadosFutebolId: 1, name: 'Flamengo', abbr: 'FLA' },
      awayTeam: { dadosFutebolId: 2, name: 'Palmeiras', abbr: 'PAL' },
      homeScore: 4,
      awayScore: 0,
    },
  ];

  const provider = new Competitions2027Provider({
    disableDiskCache: true,
    now: () => nowMs,
    agenda2027: makeOfflineAgenda(nowMs),
    clubRegistry: makeOfflineClubRegistry(nowMs),
    fetchSecondary2027: async () => ({
      checked: true,
      has2027Coverage: true,
      status: 'ok',
      lastHttpStatus: 200,
      errorMessage: null,
      sourceLabel: 'Mock Dados Futebol 2027',
      upstreamCallsMade: 0,
      matches: secondaryMatches,
    }),
  });

  // 1. Copinha 2027 assertions
  const copinhaRes = await provider.getCompetitionDetailSnapshot('copinha-2027');
  assert.equal(copinhaRes.httpStatus, 200);
  const copinha = copinhaRes.payload as Competition2027DetailPayload;

  assert.equal(copinha.competition.availabilityStatus, 'standings_available');
  assert.equal(copinha.standings.available, true);
  // MUST NOT be definitive because 2027 regulation is unvalidated AND Capitão Poço / Grêmio São-Carlense are tied
  assert.equal(copinha.standings.isOfficialDefinitive, false);
  assert.equal(copinha.standings.tiebreakAudit.officialRegulationValidated, false);
  assert.ok(copinha.standings.tiebreakAudit.unresolvedTiesOverall.length >= 1);
  assert.match(copinha.standings.definitivenessNote, /não definitiva|provisória/i);

  // Only Grupo 15 has standings (Grupo 16 has 0 played matches so MUST NOT appear)
  assert.equal(copinha.standings.groups.length, 1);
  assert.equal(copinha.standings.groups[0].groupName, 'Grupo 15');
  assert.equal(copinha.standings.groups[0].rows.length, 4);
  assert.equal(copinha.standings.groups[0].rows[0].canonicalId, 'sao-paulo');
  assert.equal(copinha.standings.groups[0].rows[0].points, 3);
  assert.equal(copinha.standings.groups[0].rows[0].played, 1);
  assert.equal(copinha.standings.groups[0].rows[0].crestUrl, OFFICIAL_SPFC_CREST_PATH);
  assert.equal(copinha.standings.groups[0].rows[0].crestSource, 'local_official_spfc');
  assert.equal(copinha.standings.groups[0].isOfficialDefinitive, false);

  // Zero-played clubs (Clube Teste A/B) NEVER appear in overall standings
  assert.equal(
    copinha.standings.overall.some((r) => r.clubName === 'Clube Teste A' || r.played === 0),
    false
  );

  // Knockout match is isolated in knockoutMatches and did not inflate SPFC's group played count
  assert.equal(copinha.knockoutMatches.length, 1);
  assert.equal(copinha.competition.structure.knockoutStageStatus, 'in_progress');
  assert.equal(copinha.standings.groups[0].rows[0].played, 1);

  // Official SPFC match kept official broadcast/venue AND received score from secondary API
  const spfcR1 = copinha.matches.find((m) => m.id === 'copinha-2027-g15-r1-spfc-quixada')!;
  assert.equal(spfcR1.dataSourceType, 'official_plus_dados_futebol');
  assert.equal(spfcR1.confirmationLevel, 'confirmed');
  assert.equal(spfcR1.broadcast.label, 'Cazé TV / YouTube');
  assert.equal(spfcR1.homeScore, 3);
  assert.equal(spfcR1.awayScore, 0);

  // Secondary match detail lookup by generated ID works and attaches relatedGroupStandings
  const g15MatchDetail = await provider.getMatchDetailSnapshot('df-2027-copinha-2027-9002');
  assert.equal(g15MatchDetail.httpStatus, 200);
  const g15Payload = g15MatchDetail.payload as CompetitionMatch2027DetailPayload;
  assert.equal(g15Payload.match.homeTeam.canonicalId, 'gremio-sao-carlense');
  assert.equal(g15Payload.relatedGroupStandings?.groupName, 'Grupo 15');

  // 2. Brasileirão 2027 assertions (2026 match rejected; scheduled Flamengo/Palmeiras excluded from standings)
  const brasRes = await provider.getCompetitionDetailSnapshot('brasileirao-2027');
  assert.equal(brasRes.httpStatus, 200);
  const bras = brasRes.payload as Competition2027DetailPayload;

  assert.equal(bras.secondarySync.rejectedNon2027Matches, 1);
  assert.equal(bras.standings.available, true);
  assert.equal(bras.standings.overall.length, 2); // Only São Paulo & Botafogo-RJ played
  assert.equal(bras.standings.overall.every((r) => r.played > 0), true);
  assert.equal(bras.standings.overall[0].canonicalId, 'sao-paulo');
  assert.equal(bras.standings.overall[0].winRatePercent, 100);
  assert.deepEqual(bras.standings.overall[0].lastFive, ['V']);
  assert.equal(bras.standings.overall[1].canonicalId, 'botafogo-rj');
  assert.equal(bras.standings.overall[1].crestUrl, 'https://assets.dadosfutebol.com.br/escudos/botafogo-rj.png');
  // Home & away standings also exclude 0-played clubs
  assert.equal(bras.standings.home.length, 1);
  assert.equal(bras.standings.home[0].canonicalId, 'sao-paulo');
  assert.equal(bras.standings.away.length, 1);
  assert.equal(bras.standings.away[0].canonicalId, 'botafogo-rj');
});

test('Homonym disambiguation protects Botafogo-SP vs Botafogo-RJ, Grêmio São-Carlense vs Grêmio-RS, and SPFC official SVG', async () => {
  const nowMs = Date.parse('2027-01-15T15:00:00-03:00');
  const provider = new Competitions2027Provider({
    disableDiskCache: true,
    now: () => nowMs,
    agenda2027: makeOfflineAgenda(nowMs),
    clubRegistry: makeOfflineClubRegistry(nowMs),
    fetchSecondary2027: async () => makeNoCoverageSecondary(),
  });

  const paulistaoRes = await provider.getCompetitionDetailSnapshot('paulistao-2027');
  const paulistao = paulistaoRes.payload as Competition2027DetailPayload;
  const botafogoSpMatch = paulistao.matches.find((m) => m.id === 'paulistao-2027-f1-j6-spfc-botafogo-sp')!;
  assert.equal(botafogoSpMatch.awayTeam.canonicalId, 'botafogo-sp');
  assert.equal(botafogoSpMatch.awayTeam.state, 'SP');
  assert.notEqual(botafogoSpMatch.awayTeam.crestUrl, 'https://assets.dadosfutebol.com.br/escudos/botafogo-rj.png');
  assert.equal(botafogoSpMatch.homeTeam.crestUrl, OFFICIAL_SPFC_CREST_PATH);

  const copinhaRes = await provider.getCompetitionDetailSnapshot('copinha-2027');
  const copinha = copinhaRes.payload as Competition2027DetailPayload;
  const gscMatch = copinha.matches.find((m) => m.id === 'copinha-2027-g15-r3-gremio-sao-carlense-spfc')!;
  assert.equal(gscMatch.homeTeam.canonicalId, 'gremio-sao-carlense');
  assert.notEqual(gscMatch.homeTeam.crestUrl, 'https://assets.dadosfutebol.com.br/escudos/gremio-rs.png');
  assert.equal(gscMatch.awayTeam.crestUrl, OFFICIAL_SPFC_CREST_PATH);
});

test('Cache TTL, concurrent deduplication, deterministic ETag, and preservation of last valid state on 403/404/429/5xx/network errors', async () => {
  let currentTimeMs = Date.parse('2027-01-05T12:00:00-03:00');
  let secondaryCalls = 0;
  let failureMode: null | 403 | 404 | 429 | 500 | 'network' = null;

  const tmpCacheFile = path.join(
    os.tmpdir(),
    `ct-comp27-test-${Date.now()}-${Math.random().toString(16).slice(2)}.json`
  );

  try {
    const provider = new Competitions2027Provider({
      cacheFilePath: tmpCacheFile,
      now: () => currentTimeMs,
      agenda2027: makeOfflineAgenda(currentTimeMs),
      clubRegistry: makeOfflineClubRegistry(currentTimeMs),
      fetchSecondary2027: async () => {
        secondaryCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        if (failureMode === 'network') {
          throw new Error('ECONNRESET');
        }
        if (failureMode !== null) {
          return {
            checked: true,
            has2027Coverage: false,
            status: 'error',
            lastHttpStatus: failureMode,
            errorMessage: `Simulated upstream HTTP ${failureMode}`,
            sourceLabel: 'Mock Dados Futebol',
            upstreamCallsMade: 1,
            matches: [],
          };
        }
        return {
          checked: true,
          has2027Coverage: true,
          status: 'ok',
          lastHttpStatus: 200,
          errorMessage: null,
          sourceLabel: 'Mock Dados Futebol',
          upstreamCallsMade: 1,
          matches: [
            {
              externalMatchId: 9100,
              competitionId: 'copinha-2027',
              externalCompetitionId: 77,
              competitionName: 'Copa São Paulo de Futebol Júnior 2027',
              season: 2027,
              stageLabel: 'Grupo 15 · 1ª rodada',
              groupName: 'Grupo 15',
              roundNumber: 1,
              kickoffIso: '2027-01-04T19:00:00-03:00',
              status: 'encerrado',
              homeTeam: { dadosFutebolId: 6, name: 'São Paulo' },
              awayTeam: { name: 'Quixadá', state: 'CE' },
              homeScore: 2,
              awayScore: 0,
            },
          ],
        };
      },
    });

    // 1. Concurrent deduplication: 4 simultaneous calls trigger only 1 fetch
    const [r1, r2, r3, r4] = await Promise.all([
      provider.getOverviewSnapshot(),
      provider.getOverviewSnapshot(),
      provider.getCompetitionDetailSnapshot('copinha-2027'),
      provider.getMatchDetailSnapshot('copinha-2027-g15-r1-spfc-quixada'),
    ]);
    assert.equal(secondaryCalls, 1);
    assert.equal(r1.etag, r2.etag);
    assert.equal(r3.httpStatus, 200);
    assert.equal(r4.httpStatus, 200);

    // 2. Subsequent hit uses memory cache with identical deterministic ETag
    const cachedHit = await provider.getOverviewSnapshot();
    assert.equal(secondaryCalls, 1);
    assert.equal(cachedHit.payload.meta.fromCache, true);
    assert.equal(cachedHit.etag, r1.etag);

    // 3. Test last-valid preservation across 403, 404, 429, 500, and network failures
    for (const mode of [403, 404, 429, 500, 'network'] as const) {
      provider.invalidateMemoryCache();
      currentTimeMs += 5 * 60 * 1000;
      failureMode = mode;

      const preserved = await provider.getCompetitionDetailSnapshot('copinha-2027');
      assert.equal(preserved.httpStatus, 200);
      const detail = preserved.payload as Competition2027DetailPayload;
      assert.equal(detail.meta.preservedLastValid, true);
      assert.equal(detail.standings.available, true);
      assert.equal(detail.standings.overall[0].points, 3);
      assert.equal(detail.secondarySync.status, 'error');
      if (mode !== 'network') {
        assert.equal(detail.secondarySync.lastHttpStatus, mode);
      }
    }

    // 4. Restart recovery from disk cache
    const reloaded = new Competitions2027Provider({
      cacheFilePath: tmpCacheFile,
      now: () => Date.parse('2027-01-05T12:05:00-03:00'),
      agenda2027: makeOfflineAgenda(Date.parse('2027-01-05T12:05:00-03:00')),
      clubRegistry: makeOfflineClubRegistry(Date.parse('2027-01-05T12:05:00-03:00')),
      fetchSecondary2027: async () => {
        throw new Error('Should not hit upstream when valid disk cache exists');
      },
    });
    const fromDisk = await reloaded.getOverviewSnapshot();
    assert.equal(fromDisk.httpStatus, 200);
    assert.equal(fromDisk.payload.meta.fromCache, true);
    assert.equal(fromDisk.etag, r1.etag);
  } finally {
    if (fs.existsSync(tmpCacheFile)) {
      fs.unlinkSync(tmpCacheFile);
    }
  }
});

test('Parameter validators enforce strict allowlist for competitionId and safe format for matchId', () => {
  assert.equal(isValidCompetition2027Id('copinha-2027'), true);
  assert.equal(isValidCompetition2027Id('paulistao-2027'), true);
  assert.equal(isValidCompetition2027Id('brasileirao-2027'), true);
  assert.equal(isValidCompetition2027Id('brasileirao-2026'), false);
  assert.equal(isValidCompetition2027Id('libertadores-2027'), false);
  assert.equal(isValidCompetition2027Id('../etc/passwd'), false);
  assert.equal(isValidCompetition2027Id(''), false);

  assert.equal(isValidCompetitionMatchId('copinha-2027-g15-r1-spfc-quixada'), true);
  assert.equal(isValidCompetitionMatchId('df-2027-copinha-2027-9001'), true);
  assert.equal(isValidCompetitionMatchId('ab'), false);
  assert.equal(isValidCompetitionMatchId('../secret'), false);
  assert.equal(isValidCompetitionMatchId('match with space'), false);
  assert.equal(isValidCompetitionMatchId('match$evil'), false);
});
