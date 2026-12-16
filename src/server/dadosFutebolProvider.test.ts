import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DadosFutebolProvider,
  isSaoPauloTeam,
  mapDadosFutebolLive,
  mapDadosFutebolRoundFixtures,
  mapDadosFutebolStandings,
  parseDadosFutebolKickoffIso,
  partitionDadosFutebolFixtures,
  type DadosFutebolRawMatch,
  type DadosFutebolRawRound,
  type DadosFutebolRawStandingData,
} from './dadosFutebolProvider.ts';

test('isSaoPauloTeam identifies São Paulo FC accurately without false positives', () => {
  assert.equal(isSaoPauloTeam({ id: 6, nome: 'São Paulo', sigla: 'SAO' }), true);
  assert.equal(isSaoPauloTeam({ id: 6, nome: 'Sao Paulo FC', sigla: 'SAO' }), true);
  assert.equal(isSaoPauloTeam({ id: 1, nome: 'Flamengo', sigla: 'FLA' }), false);
  assert.equal(isSaoPauloTeam({ id: 2, nome: 'Palmeiras', sigla: 'PAL' }), false);
});

test('parseDadosFutebolKickoffIso parses ISO and Brazilian dd/mm/yyyy formats', () => {
  assert.equal(
    parseDadosFutebolKickoffIso({ data_hora_realizacao: '2026-12-02T21:30:00-03:00' }),
    '2026-12-02T21:30:00-03:00'
  );
  assert.equal(
    parseDadosFutebolKickoffIso({ data_realizacao: '26/11/2026', hora_realizacao: '20:00' }),
    '2026-11-26T20:00:00-03:00'
  );
});

test('mapDadosFutebolRoundFixtures filters São Paulo matches and partitions upcoming/finished', () => {
  const rounds: DadosFutebolRawRound[] = [
    {
      id: 1,
      numero: 37,
      nome: '37ª Rodada',
      partidas: [
        {
          id: 3068,
          time_mandante: { id: 6, nome: 'São Paulo', sigla: 'SAO' },
          time_visitante: { id: 99, nome: 'Remo', sigla: 'REM' },
          placar_mandante: 3,
          placar_visitante: 1,
          status: 'encerrado',
          data_hora_realizacao: '2026-11-26T20:00:00-03:00',
          estadio: 'Morumbis',
        },
        {
          id: 3069,
          time_mandante: { id: 1, nome: 'Flamengo', sigla: 'FLA' },
          time_visitante: { id: 2, nome: 'Palmeiras', sigla: 'PAL' },
          placar_mandante: 1,
          placar_visitante: 1,
          status: 'encerrado',
          data_hora_realizacao: '2026-11-26T21:30:00-03:00',
          estadio: 'Maracanã',
        },
      ],
    },
    {
      id: 2,
      numero: 38,
      nome: '38ª Rodada',
      partidas: [
        {
          id: 3083,
          time_mandante: { id: 15, nome: 'Athletico Paranaense', sigla: 'CAP' },
          time_visitante: { id: 6, nome: 'São Paulo', sigla: 'SAO' },
          placar_mandante: null,
          placar_visitante: null,
          status: 'aguardando',
          data_hora_realizacao: '2026-12-02T21:30:00-03:00',
          estadio: 'Arena da Baixada',
        },
      ],
    },
  ];

  const mapped = mapDadosFutebolRoundFixtures(rounds, {
    id: 3,
    name: 'Brasileirão Série A',
    season: 2026,
  });

  assert.equal(mapped.fixtures.length, 2);
  assert.equal(mapped.detectedSpfcTeam?.id, 6);

  const parted = partitionDadosFutebolFixtures(mapped.fixtures);
  assert.equal(parted.upcoming.length, 1);
  assert.equal(parted.upcoming[0].id, 3083);
  assert.equal(parted.recent.length, 1);
  assert.equal(parted.recent[0].id, 3068);
  assert.equal(parted.recent[0].isSpfcHome, true);
  assert.equal(parted.recent[0].leagueRound, '37ª Rodada');
});

test('mapDadosFutebolStandings extracts full table and flags SPFC row', () => {
  const raw: DadosFutebolRawStandingData = {
    campeonato_id: 3,
    campeonato_nome: 'Brasileirão Série A',
    temporada: '2026',
    classificacao: [
      {
        posicao: 1,
        time: { id: 1, nome: 'Flamengo', sigla: 'FLA' },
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
        time: { id: 6, nome: 'São Paulo', sigla: 'SAO' },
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
  };

  const result = mapDadosFutebolStandings(raw);
  assert.equal(result.groups.length, 1);
  assert.equal(result.groups[0].rows.length, 2);
  assert.equal(result.spfcRow?.position, 11);
  assert.equal(result.spfcRow?.points, 49);
  assert.equal(result.spfcRow?.isSpfc, true);
});

test('mapDadosFutebolLive never simulates elapsedMinutes or events when match is live', () => {
  const liveMatches: DadosFutebolRawMatch[] = [
    {
      id: 9901,
      rodada_nome: '10ª Rodada',
      time_mandante: { id: 6, nome: 'São Paulo', sigla: 'SAO' },
      time_visitante: { id: 2, nome: 'Palmeiras', sigla: 'PAL' },
      placar_mandante: 2,
      placar_visitante: 1,
      status: 'ao_vivo',
      data_hora_realizacao: '2026-06-15T16:00:00-03:00',
      estadio: 'Morumbis',
      campeonato: { id: 3, nome: 'Brasileirão Série A', temporada: '2026' },
    },
  ];

  const live = mapDadosFutebolLive(liveMatches);
  assert.equal(live.isLive, true);
  assert.equal(live.fixture?.homeScore, 2);
  assert.equal(live.fixture?.awayScore, 1);
  assert.equal(live.fixture?.elapsedMinutes, null);
  assert.equal(live.events.length, 0);
  assert.equal(live.stats.length, 0);
  assert.equal(live.freePlanDetailsLimited, true);
});

test('DadosFutebolProvider caches overview, avoids Copa do Brasil 403 spam, and never leaks token', async () => {
  const secretToken = 'df_test_secret_token_do_not_leak';
  const calledPaths: string[] = [];

  const mockFetch = (async (url: string | URL, init?: RequestInit) => {
    const u = new URL(String(url));
    const fullPath = `${u.pathname}${u.search}`;
    calledPaths.push(fullPath);

    const headers = init?.headers as Record<string, string>;
    assert.equal(headers.Authorization, `Bearer ${secretToken}`);

    if (fullPath === '/v1/campeonatos?temporada=2026') {
      return new Response(
        JSON.stringify({
          data: [
            { id: 3, nome: 'Brasileirão Série A', slug: 'brasileirao-serie-a', temporada: '2026', tipo: 'pontos-corridos' },
            { id: 62, nome: 'Copa do Brasil', slug: 'copa-do-brasil', temporada: '2026', tipo: 'mata-mata' },
          ],
        }),
        { status: 200, headers: { 'x-ratelimit-limit': '10', 'x-ratelimit-remaining': '9' } }
      );
    }

    if (fullPath === '/v1/campeonatos/3/tabela') {
      return new Response(
        JSON.stringify({
          data: {
            campeonato_id: 3,
            campeonato_nome: 'Brasileirão Série A',
            temporada: '2026',
            classificacao: [
              {
                posicao: 11,
                time: { id: 6, nome: 'São Paulo', sigla: 'SAO' },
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
        { status: 200, headers: { 'x-ratelimit-limit': '10', 'x-ratelimit-remaining': '8' } }
      );
    }

    if (fullPath === '/v1/campeonatos/3/rodadas') {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 210,
              numero: 38,
              nome: '38ª Rodada',
              partidas: [
                {
                  id: 3083,
                  time_mandante: { id: 15, nome: 'Athletico Paranaense', sigla: 'CAP' },
                  time_visitante: { id: 6, nome: 'São Paulo', sigla: 'SAO' },
                  placar_mandante: 1,
                  placar_visitante: 1,
                  status: 'encerrado',
                  data_hora_realizacao: '2026-12-02T21:30:00-03:00',
                  estadio: 'Arena da Baixada',
                },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'x-ratelimit-limit': '10', 'x-ratelimit-remaining': '7' } }
      );
    }

    if (fullPath === '/v1/partidas/ao-vivo') {
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { 'x-ratelimit-limit': '10', 'x-ratelimit-remaining': '6' },
      });
    }

    return new Response(
      JSON.stringify({ erro: 'Plano insuficiente', mensagem: `Bloqueado para ${secretToken}` }),
      { status: 403 }
    );
  }) as unknown as typeof fetch;

  const provider = new DadosFutebolProvider({
    fetchImpl: mockFetch,
    tokenProvider: () => secretToken,
    disableDiskCache: true,
  });

  const first = await provider.getCurrentOverview();
  assert.equal(first.status, 'ready');
  assert.equal(first.activeSeason, 2026);
  assert.equal(first.isHistoricalArchive, false);
  assert.equal(first.spfcPrimaryStanding?.position, 11);
  assert.equal(first.recentResults.length, 1);
  assert.equal(first.competitions.length, 2);
  assert.equal(first.competitions[1].accessStatus, 'plan_restricted');
  assert.equal(calledPaths.length, 4);
  assert.equal(calledPaths.some((p) => p.includes('/62/')), false);
  assert.equal(JSON.stringify(first).includes(secretToken), false);

  // Second call + standings for Serie A + standings for Copa do Brasil must consume 0 extra calls
  const second = await provider.getCurrentOverview();
  const serieAStandings = await provider.getCurrentStandings(3);
  const copaStandings = await provider.getCurrentStandings(62);

  assert.equal(calledPaths.length, 4);
  assert.equal(second.meta.fromCache, true);
  assert.equal(serieAStandings.hasStandings, true);
  assert.equal(serieAStandings.meta.fromCache, true);
  assert.equal(copaStandings.hasStandings, false);
  assert.ok(copaStandings.message.includes('HTTP 403'));
});

test('DadosFutebolProvider uses 24h cache for finished Brasileirao 2026 and avoids live polling unless includeLive is true', async () => {
  const calledPaths: string[] = [];
  let nowMs = Date.parse('2026-12-15T12:00:00.000Z');

  const mockFetch = (async (url: string | URL) => {
    const u = new URL(String(url));
    const fullPath = `${u.pathname}${u.search}`;
    calledPaths.push(fullPath);

    if (fullPath === '/v1/campeonatos?temporada=2026') {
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

    if (fullPath === '/v1/campeonatos/3/tabela') {
      return new Response(
        JSON.stringify({
          data: {
            campeonato_id: 3,
            campeonato_nome: 'Brasileirão Série A',
            temporada: '2026',
            classificacao: [
              {
                posicao: 11,
                time: { id: 6, nome: 'São Paulo', sigla: 'SAO' },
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

    if (fullPath === '/v1/campeonatos/3/rodadas') {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 210,
              numero: 38,
              nome: '38ª Rodada',
              partidas: [
                {
                  id: 3083,
                  time_mandante: { id: 15, nome: 'Athletico Paranaense', sigla: 'CAP' },
                  time_visitante: { id: 6, nome: 'São Paulo', sigla: 'SAO' },
                  placar_mandante: 1,
                  placar_visitante: 1,
                  status: 'encerrado',
                  data_hora_realizacao: '2026-12-02T21:30:00-03:00',
                  estadio: 'Arena da Baixada',
                },
              ],
            },
          ],
        }),
        { status: 200 }
      );
    }

    if (fullPath === '/v1/partidas/ao-vivo') {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }

    return new Response(JSON.stringify({ data: [] }), { status: 404 });
  }) as unknown as typeof fetch;

  const provider = new DadosFutebolProvider({
    fetchImpl: mockFetch,
    tokenProvider: () => 'df_test_token',
    now: () => nowMs,
    disableDiskCache: true,
  });

  const initial = await provider.getCurrentOverview({ includeLive: false });
  assert.equal(initial.status, 'ready');
  assert.equal(initial.isSeasonEnded, true);
  assert.equal(initial.competitions[0].isFinished, true);
  assert.equal(calledPaths.length, 4);

  // Advance 12 hours: finished Brasileirão 2026 standings/rounds AND passive live remain cached (0 calls)
  nowMs += 12 * 60 * 60 * 1000;
  const after12hPassive = await provider.getCurrentOverview({ includeLive: false });
  assert.equal(after12hPassive.meta.fromCache, true);
  assert.equal(calledPaths.length, 4);

  // Explicit Ao Vivo scope (includeLive: true) refreshes ONLY /v1/partidas/ao-vivo, keeping 24h standings/rounds cached
  const liveCheck = await provider.getCurrentOverview({ includeLive: true });
  assert.equal(liveCheck.status, 'ready');
  assert.equal(calledPaths.length, 5);
  assert.equal(calledPaths[4], '/v1/partidas/ao-vivo');
});

test('Dados Futebol mappers preserve verified escudo_url/sigla for non-SPFC clubs and never attach external crest to SPFC', () => {
  const standingRaw: DadosFutebolRawStandingData = {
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
        aproveitamento: 71.9,
        variacao_posicao: 0,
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
        aproveitamento: 43.0,
        variacao_posicao: 1,
      },
    ],
  };

  const mappedStandings = mapDadosFutebolStandings(standingRaw);
  const flaRow = mappedStandings.groups[0].rows[0];
  const spfcRow = mappedStandings.groups[0].rows[1];

  assert.equal(flaRow.teamAbbr, 'FLA');
  assert.equal(flaRow.clubCrestUrl, 'https://assets.dadosfutebol.com.br/escudos/flamengo.png');
  assert.equal(flaRow.winRate, 71.9);
  assert.equal(spfcRow.teamAbbr, 'SAO');
  assert.equal(spfcRow.clubCrestUrl, null);

  const rounds: DadosFutebolRawRound[] = [
    {
      id: 1,
      numero: 38,
      nome: '38ª Rodada',
      partidas: [
        {
          id: 3083,
          time_mandante: {
            id: 15,
            nome: 'Athletico-PR',
            sigla: 'CAP',
            escudo_url: 'https://assets.dadosfutebol.com.br/escudos/athletico-pr.png',
          },
          time_visitante: {
            id: 6,
            nome: 'São Paulo',
            sigla: 'SAO',
            escudo_url: 'https://assets.dadosfutebol.com.br/escudos/sao-paulo.png',
          },
          placar_mandante: 1,
          placar_visitante: 1,
          status: 'encerrado',
          data_hora_realizacao: '2026-12-02T21:30:00-03:00',
          estadio: 'Arena da Baixada',
        },
      ],
    },
  ];

  const mappedRounds = mapDadosFutebolRoundFixtures(rounds, {
    id: 3,
    name: 'Brasileirão Série A',
    season: 2026,
  });
  assert.equal(mappedRounds.fixtures[0].homeTeamAbbr, 'CAP');
  assert.equal(
    mappedRounds.fixtures[0].homeTeamCrestUrl,
    'https://assets.dadosfutebol.com.br/escudos/athletico-pr.png'
  );
  assert.equal(mappedRounds.fixtures[0].awayTeamAbbr, 'SAO');
  assert.equal(mappedRounds.fixtures[0].awayTeamCrestUrl, null);
});

