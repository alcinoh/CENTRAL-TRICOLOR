import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Agenda2027Provider,
  canonicalizeClubKey,
  deriveConfirmationLevel,
  partitionAgendaNotices,
  reconcileAgendaWithSecondaryFixtures,
  type SecondaryAgendaFixtureCandidate,
} from './agenda2027Provider';
import {
  cloneOfficialAgendaMatches2027,
  FPF_COPINHA_2027_SOURCE,
} from '../config/agenda2027OfficialSeed';
import type { NewsFeedPayload, RealNewsArticle } from '../types/media';

function buildArticle(partial: Partial<RealNewsArticle> & Pick<RealNewsArticle, 'id' | 'title' | 'sourceId' | 'sourceName' | 'url'>): RealNewsArticle {
  return {
    summary: '',
    sourceUrl: partial.url,
    category: 'clube',
    publishedAtIso: '2026-12-15T18:00:00.000Z',
    imageUrl: null,
    ...partial,
  };
}

test('Agenda 2027 official seed has exact verified Copinha 2027 matches (venue, broadcast distribution, PDF traceability)', async () => {
  const provider = new Agenda2027Provider({
    disableDiskCache: true,
    now: () => Date.parse('2026-12-16T12:00:00-03:00'),
    fetchSecondary2027: async () => ({
      checked: true,
      has2027Coverage: false,
      sourceLabel: 'Mock Dados Futebol',
      fixtures: [],
    }),
    getNewsFeed: async (): Promise<NewsFeedPayload> => ({
      status: 'ready',
      articles: [],
      sources: [],
      fromCache: true,
      fetchedAtIso: '2026-12-16T12:00:00-03:00',
      cacheTtlMinutes: 15,
      message: 'ok',
    }),
  });

  const payload = await provider.getAgenda2027();
  assert.equal(payload.season, 2027);
  assert.equal(payload.status, 'ready');

  const copinha = payload.matches.filter((m) => m.competitionId === 'copinha-2027');
  assert.equal(copinha.length, 3);

  // Game 1: 04/01/2027 19:00 — São Paulo x Quixadá — Cazé TV / YouTube (gratuita)
  assert.equal(copinha[0].dateIso, '2027-01-04');
  assert.equal(copinha[0].timeBrasilia, '19:00');
  assert.equal(copinha[0].homeTeamName, 'São Paulo');
  assert.equal(copinha[0].awayTeamName, 'Quixadá');
  assert.equal(copinha[0].isSpfcHome, true);
  assert.equal(copinha[0].venueName, 'Prof. Luiz Augusto de Oliveira');
  assert.equal(copinha[0].venueCity, 'São Carlos');
  assert.equal(copinha[0].confirmationLevel, 'confirmed');
  assert.equal(copinha[0].broadcast.status, 'confirmed_free');
  assert.equal(copinha[0].broadcast.distributionType, 'free_streaming');
  assert.equal(copinha[0].broadcast.label, 'Cazé TV / YouTube');
  assert.equal(copinha[0].officialSource.documentUrl, FPF_COPINHA_2027_SOURCE.documentUrl);
  assert.deepEqual(copinha[0].fieldStatus, {
    date: 'confirmed',
    time: 'confirmed',
    venue: 'confirmed',
    broadcast: 'confirmed',
  });

  // Game 2: 07/01/2027 17:00 — Capitão Poço x São Paulo — Record (TV aberta)
  assert.equal(copinha[1].dateIso, '2027-01-07');
  assert.equal(copinha[1].timeBrasilia, '17:00');
  assert.equal(copinha[1].homeTeamName, 'Capitão Poço');
  assert.equal(copinha[1].awayTeamName, 'São Paulo');
  assert.equal(copinha[1].isSpfcHome, false);
  assert.equal(copinha[1].venueName, 'Prof. Luiz Augusto de Oliveira');
  assert.equal(copinha[1].broadcast.status, 'confirmed_open_tv');
  assert.equal(copinha[1].broadcast.distributionType, 'open_tv');
  assert.equal(copinha[1].broadcast.label, 'Record');

  // Game 3: 10/01/2027 11:00 — Grêmio São-Carlense x São Paulo — Record TV aberta
  assert.equal(copinha[2].dateIso, '2027-01-10');
  assert.equal(copinha[2].timeBrasilia, '11:00');
  assert.equal(copinha[2].homeTeamName, 'Grêmio São-Carlense');
  assert.equal(copinha[2].awayTeamName, 'São Paulo');
  assert.equal(copinha[2].isSpfcHome, false);
  assert.equal(copinha[2].venueName, 'Prof. Luiz Augusto de Oliveira');
  assert.equal(copinha[2].broadcast.status, 'confirmed_open_tv');
  assert.equal(copinha[2].broadcast.distributionType, 'open_tv');
  assert.equal(copinha[2].broadcast.label, 'Record TV aberta');

  // Next confirmed match is Copinha opener
  assert.equal(payload.nextConfirmedMatch?.id, copinha[0].id);
});

test('Paulistão 2027 has all 8 official partial fixtures and Brasileirão 2027 has official window with zero fabricated matches', async () => {
  const provider = new Agenda2027Provider({
    disableDiskCache: true,
    now: () => Date.parse('2026-12-16T12:00:00-03:00'),
    fetchSecondary2027: async () => ({
      checked: false,
      has2027Coverage: false,
      sourceLabel: 'mock',
      fixtures: [],
    }),
    getNewsFeed: async () => ({
      status: 'ready',
      articles: [],
      sources: [],
      fromCache: true,
      fetchedAtIso: '2026-12-16T12:00:00-03:00',
      cacheTtlMinutes: 15,
      message: 'ok',
    }),
  });

  const payload = await provider.getAgenda2027();
  const paulistao = payload.matches.filter((m) => m.competitionId === 'paulistao-2027');
  assert.equal(paulistao.length, 8);
  assert.deepEqual(
    paulistao.map((m) => `${m.homeTeamName} x ${m.awayTeamName}`),
    [
      'São Paulo x Mirassol',
      'Portuguesa x São Paulo',
      'São Paulo x Corinthians',
      'Santos x São Paulo',
      'São Bernardo x São Paulo',
      'São Paulo x Botafogo-SP',
      'São Paulo x Palmeiras',
      'Novorizontino x São Paulo',
    ]
  );

  assert.equal(paulistao[0].venueName, 'MorumBIS');
  assert.equal(paulistao[0].fieldStatus.venue, 'confirmed');
  for (let i = 1; i < paulistao.length; i += 1) {
    assert.equal(paulistao[i].venueName, null);
    assert.equal(paulistao[i].fieldStatus.venue, 'unannounced');
  }
  for (const m of paulistao) {
    assert.equal(m.confirmationLevel, 'partial');
    assert.equal(m.dateIso, null);
    assert.equal(m.timeBrasilia, null);
    assert.equal(m.fieldStatus.date, 'unannounced');
    assert.equal(m.fieldStatus.time, 'unannounced');
    assert.equal(m.fieldStatus.broadcast, 'unannounced');
  }

  const brasileiraoMatches = payload.matches.filter((m) => m.competitionId === 'brasileirao-2027');
  assert.equal(brasileiraoMatches.length, 0);

  const brasileiraoComp = payload.competitions.find((c) => c.id === 'brasileirao-2027');
  assert.ok(brasileiraoComp);
  assert.equal(brasileiraoComp.confirmationLevel, 'unannounced');
  assert.equal(brasileiraoComp.windowStartIso, '2027-01-27');
  assert.equal(brasileiraoComp.windowEndIso, '2027-12-01');
  assert.equal(brasileiraoComp.matchCount, 0);
});

test('deriveConfirmationLevel enforces independent fieldStatus semantics', () => {
  assert.equal(
    deriveConfirmationLevel(
      { date: 'confirmed', time: 'confirmed', venue: 'unannounced', broadcast: 'unannounced' },
      true
    ),
    'confirmed'
  );
  assert.equal(
    deriveConfirmationLevel(
      { date: 'confirmed', time: 'unannounced', venue: 'confirmed', broadcast: 'unannounced' },
      true
    ),
    'partial'
  );
  assert.equal(
    deriveConfirmationLevel(
      { date: 'unannounced', time: 'unannounced', venue: 'unannounced', broadcast: 'unannounced' },
      false
    ),
    'unannounced'
  );
});

test('secondary API NEVER promotes partial match to confirmed and NEVER overwrites official confirmed data', () => {
  const seed = cloneOfficialAgendaMatches2027();
  const secondary: SecondaryAgendaFixtureCandidate[] = [
    // Exact 4-key match for partial Paulistão opener — provides date & time
    {
      externalMatchId: 9001,
      competitionId: 77,
      competitionSlug: 'paulistao',
      competitionName: 'Campeonato Paulista 2027',
      season: 2027,
      homeTeamName: 'São Paulo FC',
      awayTeamName: 'Mirassol FC',
      kickoffIso: '2027-01-17T18:30:00-03:00',
      dateIso: '2027-01-17',
      timeBrasilia: '18:30',
      venueName: 'Pacaembu', // Conflicts with official confirmed MorumBIS
      statusLabel: 'aguardando',
    },
    // Conflicting date/time/venue on official confirmed Copinha Game 1
    {
      externalMatchId: 9002,
      competitionId: 88,
      competitionSlug: 'copinha',
      competitionName: 'Copa São Paulo de Futebol Júnior 2027',
      season: 2027,
      homeTeamName: 'São Paulo',
      awayTeamName: 'Quixadá FC',
      kickoffIso: '2027-01-05T21:00:00-03:00',
      dateIso: '2027-01-05',
      timeBrasilia: '21:00',
      venueName: 'Estádio Desconhecido',
      statusLabel: 'aguardando',
    },
    // Inverted home/away on Paulistão Game 3 (Corinthians x São Paulo instead of São Paulo x Corinthians)
    {
      externalMatchId: 9003,
      competitionId: 77,
      competitionSlug: 'paulistao',
      competitionName: 'Campeonato Paulista 2027',
      season: 2027,
      homeTeamName: 'SC Corinthians Paulista',
      awayTeamName: 'São Paulo',
      kickoffIso: '2027-01-24T16:00:00-03:00',
      dateIso: '2027-01-24',
      timeBrasilia: '16:00',
      venueName: 'Neo Química Arena',
      statusLabel: 'aguardando',
    },
    // Non-matching club (Botafogo RJ vs Botafogo-SP) must NOT fuzzy match
    {
      externalMatchId: 9004,
      competitionId: 77,
      competitionSlug: 'paulistao',
      competitionName: 'Campeonato Paulista 2027',
      season: 2027,
      homeTeamName: 'São Paulo',
      awayTeamName: 'Botafogo',
      kickoffIso: '2027-02-01T20:00:00-03:00',
      dateIso: '2027-02-01',
      timeBrasilia: '20:00',
      venueName: 'MorumBIS',
      statusLabel: 'aguardando',
    },
  ];

  const result = reconcileAgendaWithSecondaryFixtures(seed, secondary, '2026-12-16T12:00:00-03:00');

  // 1. Paulistão opener MUST remain partial with unannounced date/time and preserved MorumBIS
  const opener = result.matches.find((m) => m.id === 'paulistao-2027-f1-j1-spfc-mirassol');
  assert.ok(opener);
  assert.equal(opener.confirmationLevel, 'partial');
  assert.equal(opener.dateIso, null);
  assert.equal(opener.timeBrasilia, null);
  assert.equal(opener.fieldStatus.date, 'unannounced');
  assert.equal(opener.fieldStatus.time, 'unannounced');
  assert.equal(opener.venueName, 'MorumBIS');
  assert.equal(opener.secondaryApiReference?.dateIso, '2027-01-17');
  assert.equal(opener.secondaryApiReference?.timeBrasilia, '18:30');

  // 2. Official Copinha opener MUST remain 04/01 19:00 Prof. Luiz Augusto de Oliveira
  const copinha1 = result.matches.find((m) => m.id === 'copinha-2027-g15-r1-spfc-quixada');
  assert.ok(copinha1);
  assert.equal(copinha1.dateIso, '2027-01-04');
  assert.equal(copinha1.timeBrasilia, '19:00');
  assert.equal(copinha1.venueName, 'Prof. Luiz Augusto de Oliveira');

  // 3. Inverted Corinthians match must NOT attach reference and must log home_away divergence
  const majestoso = result.matches.find((m) => m.id === 'paulistao-2027-f1-j3-spfc-corinthians');
  assert.ok(majestoso);
  assert.equal(majestoso.secondaryApiReference, null);

  // 4. Botafogo (RJ) must NOT fuzzy-match Botafogo-SP
  const botafogoSp = result.matches.find((m) => m.id === 'paulistao-2027-f1-j6-spfc-botafogo-sp');
  assert.ok(botafogoSp);
  assert.equal(botafogoSp.secondaryApiReference, null);
  assert.notEqual(canonicalizeClubKey('Botafogo'), canonicalizeClubKey('Botafogo-SP'));
  assert.notEqual(canonicalizeClubKey('Portuguesa Santista'), canonicalizeClubKey('Portuguesa'));

  // 5. Divergences logged cleanly with resolution = kept_official
  assert.ok(result.divergences.some((d) => d.matchId === opener.id && d.field === 'venue'));
  assert.ok(result.divergences.some((d) => d.matchId === copinha1.id && d.field === 'date'));
  assert.ok(result.divergences.some((d) => d.matchId === copinha1.id && d.field === 'time'));
  assert.ok(result.divergences.some((d) => d.matchId === copinha1.id && d.field === 'venue'));
  assert.ok(result.divergences.some((d) => d.matchId === majestoso.id && d.field === 'home_away'));
  assert.ok(result.divergences.every((d) => d.resolution === 'kept_official'));
});

test('officialUpdateNotices accepts ONLY FPF, SPFC and CBF; secondary journalism (ge.globo, UOL) goes strictly to informativeReferences', () => {
  const articles: RealNewsArticle[] = [
    buildArticle({
      id: 'a1',
      title: 'FPF define tabela do Paulistão 2027: Tricolor estreará diante do Mirassol',
      sourceId: 'spfc-oficial',
      sourceName: 'São Paulo FC Oficial',
      url: 'https://www.saopaulofc.net/fpf-define-tabela-do-paulistao-2027/',
    }),
    buildArticle({
      id: 'a2',
      title: 'Tabela detalhada da Copinha 2027 é publicada pela FPF',
      sourceId: 'fpf-oficial',
      sourceName: 'Federação Paulista de Futebol',
      url: 'https://futebolpaulista.com.br/Noticias/Detalhe.aspx?Noticia=33717',
    }),
    buildArticle({
      id: 'a3',
      title: 'CBF divulga calendário oficial do Brasileirão 2027',
      sourceId: 'cbf-oficial',
      sourceName: 'CBF Oficial',
      url: 'https://www.cbf.com.br/calendario-2027',
    }),
    buildArticle({
      id: 'a4',
      title: 'Tabela do Paulistão 2027: veja datas e horários previstos do São Paulo',
      sourceId: 'ge-spfc',
      sourceName: 'ge.globo — São Paulo',
      url: 'https://ge.globo.com/futebol/times/sao-paulo/noticia/tabela-paulistao-2027.ghtml',
    }),
    buildArticle({
      id: 'a5',
      title: 'Copinha 2027: onde assistir e tabela do São Paulo em São Carlos',
      sourceId: 'uol-spfc',
      sourceName: 'UOL Esporte — SPFC',
      url: 'https://www.uol.com.br/esporte/futebol/times/sao-paulo/copinha-2027-tabela.htm',
    }),
  ];

  const { officialUpdateNotices, informativeReferences } = partitionAgendaNotices(articles);

  assert.equal(officialUpdateNotices.length, 3);
  assert.deepEqual(
    officialUpdateNotices.map((n) => n.organization).sort(),
    ['CBF', 'FPF', 'SPFC']
  );
  assert.equal(
    officialUpdateNotices.some((n) => n.sourceId === 'ge-spfc' || n.sourceId === 'uol-spfc'),
    false
  );

  assert.equal(informativeReferences.length, 2);
  assert.deepEqual(
    informativeReferences.map((r) => r.sourceId).sort(),
    ['ge-spfc', 'uol-spfc']
  );
  assert.ok(informativeReferences.every((r) => r.priority === 'informative_rss'));
});

test('Agenda2027Provider caches payload and shortens TTL when near a confirmed match window', async () => {
  let secondaryCalls = 0;
  let nowMs = Date.parse('2027-01-03T12:00:00-03:00'); // Within 72h of 2027-01-04 19:00

  const provider = new Agenda2027Provider({
    disableDiskCache: true,
    now: () => nowMs,
    fetchSecondary2027: async () => {
      secondaryCalls += 1;
      return {
        checked: true,
        has2027Coverage: false,
        sourceLabel: 'mock',
        fixtures: [],
      };
    },
    getNewsFeed: async () => ({
      status: 'ready',
      articles: [],
      sources: [],
      fromCache: true,
      fetchedAtIso: new Date(nowMs).toISOString(),
      cacheTtlMinutes: 15,
      message: 'ok',
    }),
  });

  const first = await provider.getAgenda2027();
  assert.equal(first.meta.fromCache, false);
  assert.equal(first.meta.cacheTtlMinutes, 30);
  assert.equal(secondaryCalls, 1);

  const second = await provider.getAgenda2027();
  assert.equal(second.meta.fromCache, true);
  assert.equal(secondaryCalls, 1);

  // Advance 35 minutes -> cache expires
  nowMs += 35 * 60 * 1000;
  const third = await provider.getAgenda2027();
  assert.equal(third.meta.fromCache, false);
  assert.equal(secondaryCalls, 2);
});
