import assert from 'node:assert/strict';
import test from 'node:test';
import type { RealNewsArticle, RealVideoItem } from '../types/media';
import {
  classifyContentFreshness,
  classifyEditorialCategories,
  classifyMarketStatus,
  curateEditorialVideos,
  selectHomeEditorialHighlights,
} from './editorialEngine';

const NOW_MS = Date.parse('2026-12-15T18:00:00.000Z');

function makeArticle(overrides: Partial<RealNewsArticle>): RealNewsArticle {
  return {
    id: overrides.id ?? 'art-1',
    title: overrides.title ?? 'São Paulo inicia preparação para 2027 no CT da Barra Funda',
    summary: overrides.summary ?? 'Elenco tricolor define programação no CT da Barra Funda.',
    sourceId: overrides.sourceId ?? 'ge-spfc',
    sourceName: overrides.sourceName ?? 'ge.globo — São Paulo',
    sourceUrl: overrides.sourceUrl ?? 'https://ge.globo.com/futebol/times/sao-paulo/',
    category: overrides.category ?? 'profissional',
    publishedAtIso: overrides.publishedAtIso ?? '2026-12-15T14:00:00.000Z',
    url: overrides.url ?? 'https://ge.globo.com/futebol/times/sao-paulo/noticia/exemplo.ghtml',
    imageUrl: overrides.imageUrl ?? null,
  };
}

function makeVideo(overrides: Partial<RealVideoItem>): RealVideoItem {
  return {
    id: overrides.id ?? 'vid-1',
    videoId: overrides.videoId ?? 'abc12345678',
    channelId: overrides.channelId ?? 'spfctv',
    channelName: overrides.channelName ?? 'SPFCTV',
    youtubeChannelId: overrides.youtubeChannelId ?? 'UCX3zTAsEOZ61rQMYb_08Tow',
    isOfficial: overrides.isOfficial ?? true,
    isSpfcRelated: overrides.isSpfcRelated ?? true,
    title: overrides.title ?? 'BASTIDORES | Pré-temporada do São Paulo FC',
    publishedAtIso: overrides.publishedAtIso ?? '2026-12-14T15:00:00.000Z',
    url: overrides.url ?? 'https://www.youtube.com/watch?v=abc12345678',
    thumbnailUrl: overrides.thumbnailUrl ?? 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg',
  };
}

test('classifies news accurately across all 6 editorial categories', () => {
  const official = makeArticle({
    sourceId: 'spfc-oficial',
    sourceName: 'São Paulo FC Oficial',
    title: 'Nota oficial: São Paulo anuncia renovação de contrato',
    summary: 'Clube confirma extensão do vínculo no MorumBIS.',
  });
  const officialResult = classifyEditorialCategories(official);
  assert.ok(officialResult.categories.includes('oficiais'));
  assert.ok(officialResult.categories.includes('contratacoes-saidas'));
  assert.ok(officialResult.categories.includes('mercado'));

  const interview = makeArticle({
    title: 'Em entrevista coletiva, Lucas projeta temporada 2027 no São Paulo',
    summary: 'Atacante falou sobre a pré-temporada e os objetivos do elenco.',
  });
  const interviewResult = classifyEditorialCategories(interview);
  assert.ok(interviewResult.categories.includes('entrevistas'));
  assert.ok(interviewResult.categories.includes('preparacao-2027'));

  const backstage = makeArticle({
    title: 'Bastidores do MorumBIS: diretoria define orçamento e logística do CT da Barra Funda',
    summary: 'Reunião do conselho aprovou diretrizes financeiras.',
  });
  const backstageResult = classifyEditorialCategories(backstage);
  assert.ok(backstageResult.categories.includes('bastidores'));
});

test('differentiates all 4 Mercado da Bola statuses without turning rumors into facts', () => {
  const confirmed = makeArticle({
    sourceId: 'spfc-oficial',
    title: 'São Paulo anuncia a contratação de lateral para 2027',
    summary: 'Atleta assina contrato definitivo com o Tricolor até 2029.',
  });
  assert.equal(
    classifyMarketStatus(confirmed, classifyEditorialCategories(confirmed).categories),
    'confirmado'
  );

  const negotiation = makeArticle({
    title: 'São Paulo envia proposta e abre conversas por volante',
    summary: 'Diretoria está em negociação avançada com o estafe do atleta.',
  });
  assert.equal(
    classifyMarketStatus(negotiation, classifyEditorialCategories(negotiation).categories),
    'negociacao'
  );

  const rumor = makeArticle({
    title: 'São Paulo planeja elenco para 2027; veja quem fica, quem volta e quem pode sair',
    summary: 'Clube monitora opções e estuda movimentações na janela de transferências.',
  });
  assert.equal(
    classifyMarketStatus(rumor, classifyEditorialCategories(rumor).categories),
    'rumor'
  );

  const denied = makeArticle({
    title: 'Diretoria do São Paulo desmente negociação e descarta contratação de atacante',
    summary: 'Clube negou interesse e afirmou que o rumor não procede.',
  });
  assert.equal(
    classifyMarketStatus(denied, classifyEditorialCategories(denied).categories),
    'desmentido'
  );
});

test('prioritizes direct SPFC articles above generic CONMEBOL press releases on Início', () => {
  const genericConmebol = makeArticle({
    id: 'conmebol-1',
    sourceId: 'conmebol',
    sourceName: 'CONMEBOL Oficial',
    title: 'Betano becomes Official Sponsor of CONMEBOL competitions',
    summary: 'Partnership announcement for South American tournaments.',
    publishedAtIso: '2026-12-15T17:30:00.000Z',
    imageUrl: 'https://example.com/conmebol.jpg',
  });

  const spfcLead = makeArticle({
    id: 'spfc-lead',
    sourceId: 'ge-spfc',
    sourceName: 'ge.globo — São Paulo',
    title: 'São Paulo define planejamento de elenco para 2027',
    summary: 'Veja quem fica, quem volta de empréstimo e quem pode sair do Tricolor.',
    publishedAtIso: '2026-12-15T12:00:00.000Z',
    imageUrl: 'https://example.com/spfc.jpg',
  });

  const highlights = selectHomeEditorialHighlights([genericConmebol, spfcLead], NOW_MS);
  assert.equal(highlights.lead?.id, 'spfc-lead');
  assert.equal(highlights.directSpfcCount, 1);
  assert.equal(highlights.hasRecentNews, true);
  assert.equal(highlights.marketPulse.length, 1);
  assert.equal(highlights.marketPulse[0]?.marketStatus, 'rumor');
});

test('deduplicates exact and near-duplicate YouTube videos, highlights SPFCTV, and separates archive (+14d)', () => {
  const spfctvLatest = makeVideo({
    id: 'v-spfctv',
    videoId: 'spfctv00001',
    channelId: 'spfctv',
    channelName: 'SPFCTV',
    title: 'TREINO NO CT DA BARRA FUNDA | SPFCTV',
    publishedAtIso: '2026-12-15T10:00:00.000Z',
  });

  const uolOriginal = makeVideo({
    id: 'v-uol-1',
    videoId: 'uol00000001',
    channelId: 'uol',
    channelName: 'UOL Esporte',
    isOfficial: false,
    title: 'ARBOLEDA FALA SOBRE O SÃO PAULO EM 2027',
    publishedAtIso: '2026-12-14T18:00:00.000Z',
  });

  const uolNearDupTypo = makeVideo({
    id: 'v-uol-2',
    videoId: 'uol00000002',
    channelId: 'uol',
    channelName: 'UOL Esporte',
    isOfficial: false,
    title: 'ARBOELDA FALA SOBRE O SÃO PAULO EM 2027',
    publishedAtIso: '2026-12-14T17:30:00.000Z',
  });

  const olderVideo = makeVideo({
    id: 'v-old',
    videoId: 'old00000001',
    channelId: 'gabriel-sa',
    channelName: 'Gabriel Sá',
    isOfficial: false,
    title: 'Análise antiga sobre o São Paulo',
    publishedAtIso: '2026-11-20T12:00:00.000Z',
  });

  const curated = curateEditorialVideos(
    [spfctvLatest, uolOriginal, uolNearDupTypo, olderVideo],
    NOW_MS
  );

  assert.equal(curated.removedDuplicatesCount, 1);
  assert.equal(curated.allUniqueVideos.length, 3);
  assert.equal(curated.recentVideos.length, 2);
  assert.equal(curated.olderVideos.length, 1);
  assert.equal(curated.olderVideos[0]?.videoId, 'old00000001');
  assert.equal(curated.spfctvSpotlight.length, 1);
  assert.equal(curated.spfctvSpotlight[0]?.videoId, 'spfctv00001');
});

test('classifies content freshness cleanly without marking old publications as recent', () => {
  const recent = classifyContentFreshness('2026-12-15T12:00:00.000Z', NOW_MS);
  assert.equal(recent.level, 'recent');
  assert.equal(recent.isRecentWindow, true);

  const moderate = classifyContentFreshness('2026-12-05T12:00:00.000Z', NOW_MS);
  assert.equal(moderate.level, 'moderate');
  assert.equal(moderate.isRecentWindow, true);

  const older = classifyContentFreshness('2026-11-15T12:00:00.000Z', NOW_MS);
  assert.equal(older.level, 'older');
  assert.equal(older.isRecentWindow, false);
  assert.match(older.relativeLabel, /^Anterior · há \d+ dias$/);
});
