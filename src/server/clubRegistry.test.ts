import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CLUB_REGISTRY_SEED,
  OFFICIAL_SPFC_CREST_PATH,
  resolveClubCrestRenderState,
  resolveClubFromRegistry,
  sanitizeVerifiedExternalCrestUrl,
  type ClubRegistryEntry,
} from '../config/clubRegistrySeed';
import {
  CLUB_REGISTRY_TTL_MS,
  ClubRegistryService,
  buildEnrichedClubRegistry,
  computeClubRegistryEtag,
  computeClubRegistryStats,
} from './clubRegistry';
import {
  DadosFutebolProvider,
  type CachedDadosFutebolTeamRecord,
} from './dadosFutebolProvider';

const MOCK_CACHED_SERIE_A_TEAMS: CachedDadosFutebolTeamRecord[] = [
  {
    id: 6,
    nome: 'São Paulo',
    sigla: 'SAO',
    // Even if an external source tries to provide an SPFC URL, it MUST be ignored
    escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/sao-paulo.png',
  },
  {
    id: 1,
    nome: 'Flamengo',
    sigla: 'FLA',
    escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/flamengo.png',
  },
  {
    id: 2,
    nome: 'Palmeiras',
    sigla: 'PAL',
    escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/palmeiras.png',
  },
  {
    id: 3,
    nome: 'Atlético-MG',
    sigla: 'CAM',
    escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/atletico-mg.png',
  },
  {
    id: 5,
    nome: 'Corinthians',
    sigla: 'COR',
    escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/corinthians.png',
  },
  {
    id: 7,
    nome: 'Grêmio',
    sigla: 'GRE',
    escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/gremio.png',
  },
  {
    id: 9,
    nome: 'Botafogo',
    sigla: 'BOT',
    escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/botafogo.png',
  },
  {
    id: 10,
    nome: 'Santos',
    sigla: 'SAN',
    escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/santos.png',
  },
  {
    id: 15,
    nome: 'Athletico-PR',
    sigla: 'CAP',
    escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/athletico-pr.png',
  },
  {
    id: 21,
    nome: 'Mirassol',
    sigla: 'MIR',
    escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/mirassol.png',
  },
];

test('1. São Paulo FC ALWAYS uses local official SVG and NEVER external URLs or homonym collisions', () => {
  const enriched = buildEnrichedClubRegistry(CLUB_REGISTRY_SEED, MOCK_CACHED_SERIE_A_TEAMS);
  const spfc = enriched.find((c) => c.canonicalId === 'sao-paulo');

  assert.ok(spfc);
  assert.equal(spfc.isOfficialSpfc, true);
  assert.equal(spfc.crestSource, 'local_official_spfc');
  assert.equal(spfc.crestUrl, OFFICIAL_SPFC_CREST_PATH);
  assert.equal(spfc.crestVerified, true);

  // Even when a caller supplies an external directVerifiedCrestUrl or imageFailed=true, SPFC stays on local SVG
  const renderState = resolveClubCrestRenderState(
    enriched,
    {
      name: 'São Paulo',
      dadosFutebolId: 6,
      directVerifiedCrestUrl: 'https://assets.dadosfutebol.com.br/escudos/sao-paulo.png',
    },
    true
  );
  assert.equal(renderState.mode, 'official_spfc_svg');
  assert.equal(renderState.src, OFFICIAL_SPFC_CREST_PATH);
  assert.equal(renderState.crestSource, 'local_official_spfc');

  // Homonym protection: Sport Club São Paulo (RS) MUST NOT match São Paulo FC
  const spRs = resolveClubFromRegistry(enriched, {
    name: 'São Paulo-RS',
    state: 'RS',
  });
  assert.equal(spRs.isOfficialSpfc, false);
  assert.notEqual(spRs.canonicalId, 'sao-paulo');
  assert.equal(spRs.crestSource, 'monogram_fallback');
});

test('2. Strict homonym disambiguation: Botafogo-RJ vs Botafogo-SP never swap crests', () => {
  const enriched = buildEnrichedClubRegistry(CLUB_REGISTRY_SEED, MOCK_CACHED_SERIE_A_TEAMS);

  // Botafogo-RJ via Dados Futebol ID 9
  const botRjById = resolveClubFromRegistry(enriched, {
    name: 'Botafogo',
    dadosFutebolId: 9,
    competitionContext: 'Brasileirão Série A',
  });
  assert.equal(botRjById.canonicalId, 'botafogo-rj');
  assert.equal(botRjById.state, 'RJ');
  assert.equal(botRjById.crestUrl, 'https://assets.dadosfutebol.com.br/escudos/botafogo.png');

  // Botafogo-SP via Paulistão 2027 context (name "Botafogo-SP" or even bare "Botafogo" in paulistao-2027)
  const botSpExplicit = resolveClubFromRegistry(enriched, {
    name: 'Botafogo-SP',
    competitionContext: 'paulistao-2027',
  });
  assert.equal(botSpExplicit.canonicalId, 'botafogo-sp');
  assert.equal(botSpExplicit.state, 'SP');
  assert.equal(botSpExplicit.crestUrl, '/assets/clubs/botafogo-sp.svg');
  assert.equal(botSpExplicit.crestSource, 'verified_local_asset');
  assert.notEqual(botSpExplicit.crestUrl, botRjById.crestUrl);

  const botSpByContext = resolveClubFromRegistry(enriched, {
    name: 'Botafogo',
    competitionContext: 'paulistao-2027',
  });
  assert.equal(botSpByContext.canonicalId, 'botafogo-sp');
  assert.equal(botSpByContext.crestUrl, '/assets/clubs/botafogo-sp.svg');

  // Bare "Botafogo" without ID, UF, or competition context MUST be blocked (monogram fallback, never guessed)
  const bareBotafogo = resolveClubFromRegistry(enriched, {
    name: 'Botafogo',
  });
  assert.equal(bareBotafogo.canonicalId, null);
  assert.equal(bareBotafogo.disambiguationBlocked, true);
  assert.equal(bareBotafogo.crestUrl, null);
  assert.equal(bareBotafogo.crestSource, 'monogram_fallback');
});

test('3. Strict homonym disambiguation: Atlético-MG vs Athletico-PR are differentiated accurately', () => {
  const enriched = buildEnrichedClubRegistry(CLUB_REGISTRY_SEED, MOCK_CACHED_SERIE_A_TEAMS);

  const galo = resolveClubFromRegistry(enriched, {
    name: 'Atlético-MG',
    dadosFutebolId: 3,
  });
  assert.equal(galo.canonicalId, 'atletico-mg');
  assert.equal(galo.abbr, 'CAM');
  assert.equal(galo.state, 'MG');
  assert.equal(galo.crestUrl, 'https://assets.dadosfutebol.com.br/escudos/atletico-mg.png');

  const furacao = resolveClubFromRegistry(enriched, {
    name: 'Athletico Paranaense',
    dadosFutebolId: 15,
  });
  assert.equal(furacao.canonicalId, 'athletico-pr');
  assert.equal(furacao.abbr, 'CAP');
  assert.equal(furacao.state, 'PR');
  assert.equal(furacao.crestUrl, 'https://assets.dadosfutebol.com.br/escudos/athletico-pr.png');

  // Bare "Atlético" without UF or ID MUST be blocked so Atlético-MG / Athletico-PR / Atlético-GO never collide
  const bareAtletico = resolveClubFromRegistry(enriched, { name: 'Atlético' });
  assert.equal(bareAtletico.canonicalId, null);
  assert.equal(bareAtletico.disambiguationBlocked, true);
  assert.equal(bareAtletico.crestUrl, null);
});

test('4. Strict homonym disambiguation: Grêmio-RS vs Grêmio São-Carlense vs Novorizontino', () => {
  const enriched = buildEnrichedClubRegistry(CLUB_REGISTRY_SEED, MOCK_CACHED_SERIE_A_TEAMS);

  const gremioRs = resolveClubFromRegistry(enriched, {
    name: 'Grêmio',
    dadosFutebolId: 7,
    competitionContext: 'Brasileirão Série A',
  });
  assert.equal(gremioRs.canonicalId, 'gremio-rs');
  assert.equal(gremioRs.state, 'RS');
  assert.equal(gremioRs.crestUrl, 'https://assets.dadosfutebol.com.br/escudos/gremio.png');

  const saoCarlense = resolveClubFromRegistry(enriched, {
    name: 'Grêmio São-Carlense',
    competitionContext: 'copinha-2027',
  });
  assert.equal(saoCarlense.canonicalId, 'gremio-sao-carlense');
  assert.equal(saoCarlense.abbr, 'GSC');
  assert.equal(saoCarlense.state, 'SP');
  assert.equal(saoCarlense.crestUrl, '/assets/clubs/gremio-sao-carlense.png');
  assert.equal(saoCarlense.crestSource, 'verified_local_asset');
  assert.notEqual(saoCarlense.crestUrl, gremioRs.crestUrl);

  const novorizontino = resolveClubFromRegistry(enriched, {
    name: 'Grêmio Novorizontino',
    competitionContext: 'paulistao-2027',
  });
  assert.equal(novorizontino.canonicalId, 'novorizontino');
  assert.equal(novorizontino.abbr, 'NOV');
  assert.equal(novorizontino.state, 'SP');
  assert.equal(novorizontino.crestUrl, '/assets/clubs/novorizontino.svg');
  assert.equal(novorizontino.crestSource, 'verified_local_asset');

  // Bare "Grêmio" in Copinha SP context MUST NOT steal Grêmio-RS crest
  const bareGremioCopinhaSp = resolveClubFromRegistry(enriched, {
    name: 'Grêmio',
    state: 'SP',
    competitionContext: 'copinha-2027',
  });
  assert.notEqual(bareGremioCopinhaSp.canonicalId, 'gremio-rs');
  assert.equal(bareGremioCopinhaSp.crestUrl, null);
});

test('5. Verified local assets load cleanly, Portuguesa-SP never collides with Portuguesa-RJ or Portuguesa Santista, and unverified clubs stay on monogram fallback', () => {
  const enriched = buildEnrichedClubRegistry(CLUB_REGISTRY_SEED, MOCK_CACHED_SERIE_A_TEAMS);

  const verifiedLocalCases = [
    { name: 'Portuguesa', competitionContext: 'paulistao-2027', expectedSrc: '/assets/clubs/portuguesa-sp.svg', expectedId: 'portuguesa-sp' },
    { name: 'São Bernardo', competitionContext: 'paulistao-2027', expectedSrc: '/assets/clubs/sao-bernardo.png', expectedId: 'sao-bernardo' },
    { name: 'Botafogo-SP', competitionContext: 'paulistao-2027', expectedSrc: '/assets/clubs/botafogo-sp.svg', expectedId: 'botafogo-sp' },
    { name: 'Novorizontino', competitionContext: 'paulistao-2027', expectedSrc: '/assets/clubs/novorizontino.svg', expectedId: 'novorizontino' },
    { name: 'Capitão Poço', competitionContext: 'copinha-2027', expectedSrc: '/assets/clubs/capitao-poco.png', expectedId: 'capitao-poco' },
    { name: 'Grêmio São-Carlense', competitionContext: 'copinha-2027', expectedSrc: '/assets/clubs/gremio-sao-carlense.png', expectedId: 'gremio-sao-carlense' },
  ];

  for (const item of verifiedLocalCases) {
    const state = resolveClubCrestRenderState(enriched, {
      name: item.name,
      competitionContext: item.competitionContext,
    });
    assert.equal(state.mode, 'verified_image', `Expected verified_image for ${item.name}`);
    assert.equal(state.src, item.expectedSrc);
    assert.equal(state.canonicalId, item.expectedId);
    assert.equal(state.crestSource, 'verified_local_asset');
  }

  // Portuguesa homonym protection: Portuguesa-RJ and Portuguesa Santista MUST NOT resolve to Portuguesa-SP
  for (const homonym of [
    { name: 'Portuguesa-RJ', state: 'RJ' },
    { name: 'Portuguesa', state: 'RJ' },
    { name: 'Associação Atlética Portuguesa', state: 'RJ' },
    { name: 'Portuguesa Santista', state: 'SP' },
  ]) {
    const resolved = resolveClubFromRegistry(enriched, homonym);
    assert.notEqual(resolved.canonicalId, 'portuguesa-sp');
    assert.equal(resolved.crestUrl, null);
    assert.equal(resolved.crestSource, 'monogram_fallback');
    assert.equal(resolved.disambiguationBlocked, true);
  }

  // Quixadá and unregistered clubs remain honestly on monogram_fallback
  const fallbackCases = [
    { name: 'Quixadá', competitionContext: 'copinha-2027', expectedMonogram: 'QUI' },
    { name: 'Clube Desconhecido FC', competitionContext: 'copinha-2027', expectedMonogram: 'CD' },
  ];

  for (const item of fallbackCases) {
    const state = resolveClubCrestRenderState(enriched, {
      name: item.name,
      competitionContext: item.competitionContext,
    });
    assert.equal(state.mode, 'monogram_fallback', `Expected monogram_fallback for ${item.name}`);
    assert.equal(state.src, null);
    assert.equal(state.monogram, item.expectedMonogram);
    assert.equal(state.crestSource, 'monogram_fallback');
  }
});

test('6. Image load failure (onError) switches verified_image cleanly to monogram_fallback', () => {
  const enriched = buildEnrichedClubRegistry(CLUB_REGISTRY_SEED, MOCK_CACHED_SERIE_A_TEAMS);

  const beforeError = resolveClubCrestRenderState(
    enriched,
    { name: 'Mirassol', competitionContext: 'paulistao-2027' },
    false
  );
  assert.equal(beforeError.mode, 'verified_image');
  assert.equal(beforeError.src, 'https://assets.dadosfutebol.com.br/escudos/mirassol.png');
  assert.equal(beforeError.monogram, 'MIR');

  // Simulate <img> onError -> imageFailed = true
  const afterError = resolveClubCrestRenderState(
    enriched,
    { name: 'Mirassol', competitionContext: 'paulistao-2027' },
    true
  );
  assert.equal(afterError.mode, 'monogram_fallback');
  assert.equal(afterError.src, null);
  assert.equal(afterError.monogram, 'MIR');
  assert.equal(afterError.crestSource, 'monogram_fallback');
});

test('7. sanitizeVerifiedExternalCrestUrl enforces HTTPS and rejects unsafe schemes or non-image URLs', () => {
  assert.equal(
    sanitizeVerifiedExternalCrestUrl('https://assets.dadosfutebol.com.br/escudos/flamengo.png'),
    'https://assets.dadosfutebol.com.br/escudos/flamengo.png'
  );
  assert.equal(sanitizeVerifiedExternalCrestUrl('http://insecure.example/crest.png'), null);
  assert.equal(sanitizeVerifiedExternalCrestUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeVerifiedExternalCrestUrl('data:image/svg+xml,<svg/>'), null);
  assert.equal(sanitizeVerifiedExternalCrestUrl(''), null);
});

test('8. ClubRegistryService caches 7 days, deduplicates concurrency, preserves last valid on error, supports Copinha 128 growth, and makes 0 upstream API calls', async () => {
  let nowMs = Date.parse('2026-12-16T12:00:00.000Z');
  let readCachedTeamsCalls = 0;
  let shouldThrow = false;

  const service = new ClubRegistryService({
    disableDiskCache: true,
    now: () => nowMs,
    getCachedDadosFutebolTeams: () => {
      readCachedTeamsCalls += 1;
      if (shouldThrow) {
        throw new Error('Transient local cache read failure');
      }
      return MOCK_CACHED_SERIE_A_TEAMS;
    },
  });

  // Concurrent requests share a single build cycle
  const [snap1, snap2] = await Promise.all([
    service.getRegistrySnapshot(),
    service.getRegistrySnapshot(),
  ]);

  assert.equal(snap1.httpStatus, 200);
  assert.equal(snap1.etag, snap2.etag);
  assert.ok(snap1.etag.startsWith('W/"ct-clubs-v1-'));
  assert.equal(snap1.payload.meta.upstreamCallsMade, 0);
  assert.equal(snap1.payload.meta.cacheTtlHours, 168);
  assert.equal(snap1.payload.meta.copinhaSlotCapacity, 128);
  assert.equal(snap1.payload.stats.totalClubs, CLUB_REGISTRY_SEED.length);
  // 1 official SPFC SVG + 19 verified Dados Futebol teams (preserved in seed) + 6 verified local assets = 26
  assert.equal(snap1.payload.stats.verifiedCrests, 26);
  assert.equal(snap1.payload.stats.fallbackClubs, CLUB_REGISTRY_SEED.length - 26);
  assert.equal(snap1.payload.stats.sourcesBreakdown.local_official_spfc, 1);
  assert.equal(snap1.payload.stats.sourcesBreakdown.dados_futebol_verified, 19);
  assert.equal(snap1.payload.stats.sourcesBreakdown.verified_local_asset, 6);

  // Within 7 days, cached snapshot is reused without rebuilding
  const callsAfterFirst = readCachedTeamsCalls;
  nowMs += CLUB_REGISTRY_TTL_MS - 60_000;
  const cachedSnap = await service.getRegistrySnapshot();
  assert.equal(cachedSnap.payload.meta.fromCache, true);
  assert.equal(cachedSnap.etag, snap1.etag);
  assert.equal(readCachedTeamsCalls, callsAfterFirst + 1); // fingerprint check only, zero upstream calls

  // Failure after TTL expiry preserves last valid catalog
  nowMs += 120_000;
  shouldThrow = true;
  const preservedSnap = await service.getRegistrySnapshot();
  assert.equal(preservedSnap.httpStatus, 200);
  assert.equal(preservedSnap.payload.meta.preservedLastValid, true);
  assert.equal(preservedSnap.payload.stats.verifiedCrests, 26);

  // Extensibility: register additional confirmed Copinha 2027 club without altering SPFC or existing clubs
  shouldThrow = false;
  const extraClub: ClubRegistryEntry = {
    canonicalId: 'ferroviaria-sp',
    name: 'Ferroviária',
    shortName: 'Ferroviária',
    abbr: 'AFE',
    state: 'SP',
    aliases: ['ferroviaria', 'ferroviaria sp'],
    externalIds: { dadosFutebolId: null, apiFootballId: null },
    crestUrl: null,
    crestSource: 'monogram_fallback',
    crestVerified: false,
    isOfficialSpfc: false,
    competitions: ['copinha-2027'],
  };
  service.registerAdditionalClubs([extraClub]);
  const grown = await service.getRegistrySnapshot();
  assert.equal(grown.payload.stats.totalClubs, CLUB_REGISTRY_SEED.length + 1);
  assert.equal(grown.payload.meta.copinhaConfirmedClubs, 5); // SPFC + 3 Grupo 15 + Ferroviária
  assert.notEqual(grown.etag, snap1.etag);

  // Deterministic ETag and stats helper sanity check
  assert.equal(computeClubRegistryEtag(grown.payload), grown.etag);
  const recomputedStats = computeClubRegistryStats(grown.payload.clubs);
  assert.deepEqual(recomputedStats, grown.payload.stats);
});

test('9. ClubRegistry reuses DadosFutebolProvider disk/memory cache with ZERO extra upstream API calls', async () => {
  let upstreamFetchCalls = 0;

  const mockFetch = (async (url: string | URL) => {
    upstreamFetchCalls += 1;
    const u = new URL(String(url));
    const path = `${u.pathname}${u.search}`;

    if (path === '/v1/campeonatos?temporada=2026') {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 3,
              nome: 'Brasileirão Série A',
              slug: 'brasileirao-serie-a',
              temporada: '2026',
              tipo: 'pontos-corridos',
              status: 'finalizado',
            },
          ],
        }),
        { status: 200 }
      );
    }

    if (path === '/v1/campeonatos/3/tabela') {
      return new Response(
        JSON.stringify({
          data: {
            campeonato_id: 3,
            campeonato_nome: 'Brasileirão Série A',
            temporada: '2026',
            classificacao: [
              {
                posicao: 1,
                time: {
                  id: 1,
                  nome: 'Flamengo',
                  sigla: 'FLA',
                  escudo_url: 'https://assets.dadosfutebol.com.br/escudos/flamengo.png',
                },
                pontos: 82,
                jogos: 38,
                vitorias: 24,
                empates: 10,
                derrotas: 4,
                gols_pro: 76,
                gols_contra: 33,
                saldo: 43,
              },
              {
                posicao: 11,
                time: {
                  id: 6,
                  nome: 'São Paulo',
                  sigla: 'SAO',
                  escudo_url: 'https://assets.dadosfutebol.com.br/escudos/sao-paulo.png',
                },
                pontos: 49,
                jogos: 38,
                vitorias: 13,
                empates: 10,
                derrotas: 15,
                gols_pro: 42,
                gols_contra: 41,
                saldo: 1,
              },
            ],
          },
        }),
        { status: 200 }
      );
    }

    if (path === '/v1/campeonatos/3/rodadas') {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }

    return new Response(JSON.stringify({ data: [] }), { status: 200 });
  }) as unknown as typeof fetch;

  const dfProvider = new DadosFutebolProvider({
    fetchImpl: mockFetch,
    tokenProvider: () => 'df_test_token',
    disableDiskCache: true,
  });

  // Prime Dados Futebol cache once
  await dfProvider.getCurrentOverview();
  const callsBeforeRegistry = upstreamFetchCalls;
  assert.equal(callsBeforeRegistry, 4);

  const registry = new ClubRegistryService({
    disableDiskCache: true,
    getCachedDadosFutebolTeams: () => dfProvider.getCachedTeamsSnapshot(),
  });

  const snap = await registry.getRegistrySnapshot();
  // ZERO extra upstream API calls!
  assert.equal(upstreamFetchCalls, callsBeforeRegistry);
  assert.equal(snap.payload.meta.upstreamCallsMade, 0);

  const flamengo = snap.payload.clubs.find((c) => c.canonicalId === 'flamengo');
  const spfc = snap.payload.clubs.find((c) => c.canonicalId === 'sao-paulo');
  assert.equal(flamengo?.crestUrl, 'https://assets.dadosfutebol.com.br/escudos/flamengo.png');
  assert.equal(spfc?.crestUrl, OFFICIAL_SPFC_CREST_PATH);
});

test('10. Cold-start resilience: all 19 verified Série A HTTPS crests survive empty /tmp cache, ignore invalid cache URLs, and accept legitimate HTTPS updates', async () => {
  // Cold start / empty cache scenario (e.g. Render Free deploy or hibernation without /tmp cache)
  const coldService = new ClubRegistryService({
    disableDiskCache: true,
    getCachedDadosFutebolTeams: () => [],
  });
  const coldSnap = await coldService.getRegistrySnapshot();

  assert.equal(coldSnap.payload.stats.totalClubs, 27);
  assert.equal(coldSnap.payload.stats.verifiedCrests, 26);
  assert.equal(coldSnap.payload.stats.fallbackClubs, 1);
  assert.equal(coldSnap.payload.stats.sourcesBreakdown.local_official_spfc, 1);
  assert.equal(coldSnap.payload.stats.sourcesBreakdown.dados_futebol_verified, 19);
  assert.equal(coldSnap.payload.stats.sourcesBreakdown.verified_local_asset, 6);
  assert.equal(coldSnap.payload.stats.sourcesBreakdown.monogram_fallback, 1);

  const dadosFutebolEntries = coldSnap.payload.clubs.filter(
    (c) => c.crestSource === 'dados_futebol_verified'
  );
  assert.equal(dadosFutebolEntries.length, 19);
  for (const club of dadosFutebolEntries) {
    assert.ok(club.crestUrl, `Missing crestUrl for ${club.canonicalId}`);
    assert.equal(
      sanitizeVerifiedExternalCrestUrl(club.crestUrl),
      club.crestUrl,
      `Seed URL must pass strict HTTPS sanitization for ${club.canonicalId}`
    );
    assert.ok(
      club.crestUrl.startsWith('https://assets.dadosfutebol.com.br/escudos/'),
      `Unexpected external host for ${club.canonicalId}: ${club.crestUrl}`
    );
    const render = resolveClubCrestRenderState(coldSnap.payload.clubs, {
      canonicalId: club.canonicalId,
      name: club.name,
    });
    assert.equal(render.mode, 'verified_image');
    assert.equal(render.src, club.crestUrl);
  }

  // SPFC remains locked to local official SVG and Quixadá remains monogram QUI
  const spfc = coldSnap.payload.clubs.find((c) => c.canonicalId === 'sao-paulo');
  assert.equal(spfc?.crestUrl, OFFICIAL_SPFC_CREST_PATH);
  assert.equal(spfc?.crestSource, 'local_official_spfc');

  const quixada = resolveClubCrestRenderState(coldSnap.payload.clubs, {
    canonicalId: 'quixada',
    name: 'Quixadá',
  });
  assert.equal(quixada.mode, 'monogram_fallback');
  assert.equal(quixada.monogram, 'QUI');

  // Invalid or null URL from remote cache MUST NOT erase verified seed HTTPS crest; valid HTTPS update MUST work
  const mixedCache = buildEnrichedClubRegistry(CLUB_REGISTRY_SEED, [
    { id: 1, nome: 'Flamengo', sigla: 'FLA', escudoUrl: null },
    { id: 2, nome: 'Palmeiras', sigla: 'PAL', escudoUrl: 'http://insecure.example/palmeiras.png' },
    { id: 5, nome: 'Corinthians', sigla: 'COR', escudoUrl: 'https://assets.dadosfutebol.com.br/escudos/corinthians-v2.png' },
  ]);
  assert.equal(
    mixedCache.find((c) => c.canonicalId === 'flamengo')?.crestUrl,
    'https://assets.dadosfutebol.com.br/escudos/flamengo.png'
  );
  assert.equal(
    mixedCache.find((c) => c.canonicalId === 'palmeiras')?.crestUrl,
    'https://assets.dadosfutebol.com.br/escudos/palmeiras.png'
  );
  assert.equal(
    mixedCache.find((c) => c.canonicalId === 'corinthians')?.crestUrl,
    'https://assets.dadosfutebol.com.br/escudos/corinthians-v2.png'
  );
});
