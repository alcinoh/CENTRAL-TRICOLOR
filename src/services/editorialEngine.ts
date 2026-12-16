import type { RealNewsArticle, RealVideoItem } from '../types/media';

export type EditorialNewsCategoryId =
  | 'todas'
  | 'oficiais'
  | 'bastidores'
  | 'mercado'
  | 'contratacoes-saidas'
  | 'entrevistas'
  | 'preparacao-2027';

export type SpecificEditorialNewsCategoryId = Exclude<EditorialNewsCategoryId, 'todas'>;

export type MarketStatusId = 'confirmado' | 'negociacao' | 'rumor' | 'desmentido';

export type ContentFreshnessLevel = 'recent' | 'moderate' | 'older' | 'unknown';

export interface EditorialCategoryDescriptor {
  id: EditorialNewsCategoryId;
  label: string;
  shortLabel: string;
  description: string;
}

export interface MarketStatusDescriptor {
  id: MarketStatusId;
  label: string;
  shortLabel: string;
  explanation: string;
  toneClass: string;
}

export interface ContentFreshnessInfo {
  level: ContentFreshnessLevel;
  ageDays: number | null;
  relativeLabel: string;
  isRecentWindow: boolean;
}

export interface EnrichedEditorialArticle extends RealNewsArticle {
  editorialCategories: SpecificEditorialNewsCategoryId[];
  primaryCategory: SpecificEditorialNewsCategoryId;
  marketStatus: MarketStatusId | null;
  isDirectSpfcFocus: boolean;
  freshness: ContentFreshnessInfo;
  relevanceScore: number;
}

export interface HomeEditorialHighlights {
  lead: EnrichedEditorialArticle | null;
  secondary: EnrichedEditorialArticle[];
  marketPulse: EnrichedEditorialArticle[];
  hasRecentNews: boolean;
  directSpfcCount: number;
}

export interface CuratedVideoItem extends RealVideoItem {
  isDirectSpfcTitle: boolean;
  freshness: ContentFreshnessInfo;
  editorialScore: number;
}

export interface CuratedVideosResult {
  allUniqueVideos: CuratedVideoItem[];
  recentVideos: CuratedVideoItem[];
  olderVideos: CuratedVideoItem[];
  spfctvSpotlight: CuratedVideoItem[];
  removedDuplicatesCount: number;
  hasRecentVideos: boolean;
}

export const RECENT_WINDOW_DAYS = 14;
export const FRESH_WINDOW_DAYS = 7;

export const EDITORIAL_NEWS_CATEGORIES: readonly EditorialCategoryDescriptor[] = [
  {
    id: 'todas',
    label: 'Todas',
    shortLabel: 'Todas',
    description: 'Cobertura editorial completa do São Paulo FC.',
  },
  {
    id: 'oficiais',
    label: 'Notícias oficiais',
    shortLabel: 'Oficiais',
    description: 'Publicações diretas do site oficial do São Paulo FC e comunicados institucionais.',
  },
  {
    id: 'bastidores',
    label: 'Bastidores',
    shortLabel: 'Bastidores',
    description: 'Dia a dia no CT da Barra Funda, MorumBIS, diretoria, elenco e departamento médico.',
  },
  {
    id: 'mercado',
    label: 'Mercado da bola',
    shortLabel: 'Mercado',
    description: 'Movimentações da janela com separação entre confirmação, negociação, rumor e desmentido.',
  },
  {
    id: 'contratacoes-saidas',
    label: 'Contratações e saídas',
    shortLabel: 'Contratações e saídas',
    description: 'Chegadas, renovações, empréstimos, dispensas e definições do elenco tricolor.',
  },
  {
    id: 'entrevistas',
    label: 'Entrevistas e coletivas',
    shortLabel: 'Entrevistas',
    description: 'Declarações de jogadores, comissão técnica e dirigentes em entrevistas e coletivas.',
  },
  {
    id: 'preparacao-2027',
    label: 'Preparação para 2027',
    shortLabel: 'Preparação 2027',
    description: 'Planejamento da temporada 2027, pré-temporada, calendário e formação do elenco.',
  },
] as const;

export const EDITORIAL_CATEGORY_BY_ID: Record<
  EditorialNewsCategoryId,
  EditorialCategoryDescriptor
> = Object.fromEntries(
  EDITORIAL_NEWS_CATEGORIES.map((category) => [category.id, category])
) as Record<EditorialNewsCategoryId, EditorialCategoryDescriptor>;

export const MARKET_STATUS_DESCRIPTORS: readonly MarketStatusDescriptor[] = [
  {
    id: 'confirmado',
    label: 'Oficialmente confirmado',
    shortLabel: 'Confirmado',
    explanation: 'Anúncio oficial do São Paulo FC ou confirmação direta de contrato assinado.',
    toneClass: 'text-emerald-400',
  },
  {
    id: 'negociacao',
    label: 'Negociação em andamento',
    shortLabel: 'Negociação',
    explanation: 'A fonte relata tratativas, proposta enviada ou conversas abertas entre as partes.',
    toneClass: 'text-amber-300',
  },
  {
    id: 'rumor',
    label: 'Rumor ou especulação',
    shortLabel: 'Rumor / especulação',
    explanation: 'Sondagem, monitoramento, interesse inicial ou cenário em avaliação — não é fato confirmado.',
    toneClass: 'text-zinc-300',
  },
  {
    id: 'desmentido',
    label: 'Informação desmentida',
    shortLabel: 'Desmentido',
    explanation: 'Clube, estafe ou fonte negou ou descartou oficialmente a especulação.',
    toneClass: 'text-rose-400',
  },
] as const;

export const MARKET_STATUS_BY_ID: Record<MarketStatusId, MarketStatusDescriptor> =
  Object.fromEntries(
    MARKET_STATUS_DESCRIPTORS.map((status) => [status.id, status])
  ) as Record<MarketStatusId, MarketStatusDescriptor>;

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function hasAnyPattern(text: string, patterns: readonly RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

const SPFC_DIRECT_PATTERNS: readonly RegExp[] = [
  /\bsao paulo\b/,
  /\bspfc\b/,
  /\btricolor\b/,
  /\bmorumbis\b/,
  /\bmorumbi\b/,
  /\bbarra funda\b/,
  /\bcotia\b/,
  /\bsoberano\b/,
  /\bcalleri\b/,
  /\blucas moura\b/,
  /\bluciano\b/,
  /\barboleda\b/,
  /\barboelda\b/,
  /\brafael\b.*\b(goleiro|spfc|tricolor)\b/,
  /\bzubeldia\b/,
  /\bcrespo\b/,
  /\bcasares\b/,
];

const OFFICIAL_TITLE_PATTERNS: readonly RegExp[] = [
  /\bnota oficial\b/,
  /\bcomunicado oficial\b/,
  /\boficial:\b/,
  /\bsao paulo anuncia\b/,
  /\bclube anuncia\b/,
  /\binformacao oficial\b/,
  /\bboletim medico\b/,
];

const PREP_2027_PATTERNS: readonly RegExp[] = [
  /\b2027\b/,
  /\bpre-temporada\b/,
  /\bpre temporada\b/,
  /\bplaneja(r|mento)?\b.*\b(elenco|temporada|ano)\b/,
  /\bproxima temporada\b/,
  /\breapresenta(cao|r)?\b/,
  /\bcalendario\b.*\b2027\b/,
  /\bpaulistao 2027\b/,
  /\bcopinha 2027\b/,
  /\blibertadores 2027\b/,
  /\btemporada 2027\b/,
  /\bentressafra\b/,
];

const INTERVIEW_PATTERNS: readonly RegExp[] = [
  /\bentrevista\b/,
  /\bcoletiva\b/,
  /\bfala sobre\b/,
  /\bdesabafa\b/,
  /\bprojeta\b/,
  /\bcelebra\b/,
  /\bcomenta\b/,
  /\brevela\b/,
  /\bexplica\b/,
  /\badmite\b/,
  /\bpede\b.*\b(torcida|apoio|reforcos)\b/,
  /\baponta\b/,
  /\bafirma\b/,
  /\bdeclara\b/,
  /\bdiz que\b/,
  /\bdisse que\b/,
  /["“”][^"“”]{8,}["“”]/,
];

const TRANSFERS_IN_OUT_PATTERNS: readonly RegExp[] = [
  /\bcontrata(cao|coes|r|do|da)?\b/,
  /\breforco(s)?\b/,
  /\bsaida(s)?\b/,
  /\bdeixa o\b/,
  /\bdeixara o\b/,
  /\bdispensa(do|da|r)?\b/,
  /\brescisao\b/,
  /\brescinde\b/,
  /\brenova(cao|r|do|da)?\b/,
  /\bempresta(do|da|r)?\b/,
  /\bemprestimo\b/,
  /\bquem fica\b/,
  /\bquem volta\b/,
  /\bquem (pode )?sair\b/,
  /\bacerta com\b/,
  /\bassina (com|contrato|ate)\b/,
  /\bchega ao sao paulo\b/,
  /\bvend(a|e|ido|er)\b.*\b(jogador|atacante|volante|zagueiro|meia|lateral|goleiro|cria)\b/,
  /\bcompra(r|do)?\b.*\b(definitivo|direitos|passe)\b/,
  /\bdespedida\b/,
  /\bfim de contrato\b/,
];

const MARKET_PATTERNS: readonly RegExp[] = [
  ...TRANSFERS_IN_OUT_PATTERNS,
  /\bmercado da bola\b/,
  /\bjanela de transferencias\b/,
  /\bnegocia(cao|coes|r|ndo)?\b/,
  /\bproposta(s)?\b/,
  /\bsondagem\b/,
  /\bsonda\b/,
  /\binteresse (em|do|por|no)\b/,
  /\bmonitora\b/,
  /\balvo do\b/,
  /\bno radar\b/,
  /\bcotado\b/,
  /\btransferencia(s)?\b/,
  /\bespeculacao\b/,
  /\brumor(es)?\b/,
  /\bdesmente\b/,
  /\bdescarta\b/,
];

const BACKSTAGE_PATTERNS: readonly RegExp[] = [
  /\bbastidores\b/,
  /\bdiretoria\b/,
  /\bpresidente\b/,
  /\bconselho\b/,
  /\beleicao\b/,
  /\bfinancas\b/,
  /\borcamento\b/,
  /\bdivida(s)?\b/,
  /\bpatrocinio\b/,
  /\bct da barra funda\b/,
  /\bbarra funda\b/,
  /\bmorumbis\b/,
  /\bdepartamento medico\b/,
  /\blesao\b/,
  /\brecuperacao\b/,
  /\btreino\b/,
  /\bpreparacao fisica\b/,
  /\belenco\b/,
  /\bcomissao tecnica\b/,
  /\bcotia\b/,
  /\bsocio torcedor\b/,
  /\bingresso(s)?\b/,
  /\bestadio\b/,
  /\bfuncionario(s)?\b/,
  /\bvestuario\b/,
];

const MARKET_DENIED_PATTERNS: readonly RegExp[] = [
  /\bdesmente\b/,
  /\bdesmentiu\b/,
  /\bdesmentido\b/,
  /\bnega (interesse|proposta|acerto|negociacao|contato|saida|retorno)\b/,
  /\bnegou (interesse|proposta|acerto|negociacao|contato|saida|retorno)\b/,
  /\bnao procede\b/,
  /\bdescarta (contratacao|chegada|retorno|venda|saida|negociacao)\b/,
  /\bnao ha negociacao\b/,
  /\bafasta (rumor|especulacao|chance|possibilidade)\b/,
  /\bfake news\b/,
];

const MARKET_HEDGING_PATTERNS: readonly RegExp[] = [
  /\bpode(m|ra|ria)?\b/,
  /\brumor(es)?\b/,
  /\bespecula(cao|do|m)?\b/,
  /\bsonda(gem|m|do)?\b/,
  /\bestuda\b/,
  /\bavalia\b/,
  /\bmonitora\b/,
  /\bcogita\b/,
  /\binteresse\b/,
  /\bnegocia(cao|ndo|r)?\b/,
  /\bconversas?\b/,
  /\btenta\b/,
  /\bquer\b/,
  /\bplaneja\b/,
  /\bquem fica\b/,
  /\bquem pode sair\b/,
];

const MARKET_CONFIRMED_PATTERNS: readonly RegExp[] = [
  /\boficialmente confirmado\b/,
  /\bconfirma (a )?(contratacao|renovacao|saida|venda|chegada|emprestimo)\b/,
  /\banuncia (a )?(contratacao|renovacao|saida|chegada|emprestimo|reforco)\b/,
  /\boficializa (a )?(contratacao|renovacao|saida|chegada|emprestimo)\b/,
  /\bassina contrato\b/,
  /\bassinou contrato\b/,
  /\be o novo reforco\b/,
  /\be anunciado\b/,
  /\brenova (contrato )?ate\b/,
  /\brenovou ate\b/,
  /\brescinde contrato\b/,
  /\brescindiu contrato\b/,
  /\bse despede do sao paulo\b/,
];

const MARKET_NEGOTIATION_PATTERNS: readonly RegExp[] = [
  /\bnegocia(cao|coes|ndo)?\b/,
  /\bem negociacao\b/,
  /\bnegociacao avancada\b/,
  /\benvia proposta\b/,
  /\benviou proposta\b/,
  /\bfaz proposta\b/,
  /\bfez proposta\b/,
  /\brecebe proposta\b/,
  /\brecebeu proposta\b/,
  /\boferta oficial\b/,
  /\babre conversas\b/,
  /\babriu conversas\b/,
  /\bconversas avancadas\b/,
  /\btrata renovacao\b/,
  /\bavanca por\b/,
  /\bavancou por\b/,
  /\bencaminha (acerto|contratacao|renovacao|saida|venda|emprestimo)\b/,
  /\btenta acordo\b/,
  /\bdiscutem termos\b/,
  /\bproximo de fechar\b/,
];

export function isArticleDirectSpfcFocus(article: RealNewsArticle): boolean {
  if (
    article.sourceId === 'spfc-oficial' ||
    article.sourceId === 'ge-spfc' ||
    article.sourceId === 'uol-spfc'
  ) {
    return true;
  }

  const combined = normalizeText(`${article.title} ${article.summary}`);
  return hasAnyPattern(combined, SPFC_DIRECT_PATTERNS);
}

export function classifyContentFreshness(
  publishedAtIso: string,
  nowMs: number = Date.now()
): ContentFreshnessInfo {
  const timestamp = Date.parse(publishedAtIso);
  if (Number.isNaN(timestamp)) {
    return {
      level: 'unknown',
      ageDays: null,
      relativeLabel: 'Data não informada',
      isRecentWindow: false,
    };
  }

  const diffMs = Math.max(0, nowMs - timestamp);
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const ageDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffHours < 1) {
    return {
      level: 'recent',
      ageDays: 0,
      relativeLabel: 'Agora há pouco',
      isRecentWindow: true,
    };
  }

  if (diffHours < 24) {
    return {
      level: 'recent',
      ageDays: 0,
      relativeLabel: `Há ${diffHours}h`,
      isRecentWindow: true,
    };
  }

  if (ageDays === 1) {
    return {
      level: 'recent',
      ageDays: 1,
      relativeLabel: 'Ontem',
      isRecentWindow: true,
    };
  }

  if (ageDays <= FRESH_WINDOW_DAYS) {
    return {
      level: 'recent',
      ageDays,
      relativeLabel: `Há ${ageDays} dias`,
      isRecentWindow: true,
    };
  }

  if (ageDays <= RECENT_WINDOW_DAYS) {
    return {
      level: 'moderate',
      ageDays,
      relativeLabel: `Há ${ageDays} dias`,
      isRecentWindow: true,
    };
  }

  return {
    level: 'older',
    ageDays,
    relativeLabel: `Anterior · há ${ageDays} dias`,
    isRecentWindow: false,
  };
}

export function classifyEditorialCategories(
  article: RealNewsArticle
): {
  categories: SpecificEditorialNewsCategoryId[];
  primaryCategory: SpecificEditorialNewsCategoryId;
} {
  const titleNorm = normalizeText(article.title);
  const combinedNorm = normalizeText(`${article.title} ${article.summary}`);
  const categories = new Set<SpecificEditorialNewsCategoryId>();

  if (article.sourceId === 'spfc-oficial' || hasAnyPattern(titleNorm, OFFICIAL_TITLE_PATTERNS)) {
    categories.add('oficiais');
  }

  if (hasAnyPattern(combinedNorm, PREP_2027_PATTERNS)) {
    categories.add('preparacao-2027');
  }

  if (hasAnyPattern(combinedNorm, TRANSFERS_IN_OUT_PATTERNS)) {
    categories.add('contratacoes-saidas');
    categories.add('mercado');
  }

  if (article.category === 'mercado' || hasAnyPattern(combinedNorm, MARKET_PATTERNS)) {
    categories.add('mercado');
  }

  if (hasAnyPattern(titleNorm, INTERVIEW_PATTERNS) || /\b(entrevista|coletiva)\b/.test(combinedNorm)) {
    categories.add('entrevistas');
  }

  if (
    article.category === 'clube' ||
    hasAnyPattern(combinedNorm, BACKSTAGE_PATTERNS) ||
    categories.size === 0
  ) {
    categories.add('bastidores');
  }

  // Primary category prioritizes explicit title signals first so badges are razor-sharp
  let primaryCategory: SpecificEditorialNewsCategoryId = 'bastidores';
  if (hasAnyPattern(titleNorm, MARKET_DENIED_PATTERNS) || hasAnyPattern(titleNorm, TRANSFERS_IN_OUT_PATTERNS)) {
    primaryCategory = 'contratacoes-saidas';
  } else if (hasAnyPattern(titleNorm, PREP_2027_PATTERNS)) {
    primaryCategory = 'preparacao-2027';
  } else if (hasAnyPattern(titleNorm, INTERVIEW_PATTERNS)) {
    primaryCategory = 'entrevistas';
  } else if (hasAnyPattern(titleNorm, MARKET_PATTERNS)) {
    primaryCategory = 'mercado';
  } else if (article.sourceId === 'spfc-oficial') {
    primaryCategory = 'oficiais';
  } else if (categories.has('contratacoes-saidas')) {
    primaryCategory = 'contratacoes-saidas';
  } else if (categories.has('mercado')) {
    primaryCategory = 'mercado';
  } else if (categories.has('preparacao-2027')) {
    primaryCategory = 'preparacao-2027';
  } else if (categories.has('entrevistas')) {
    primaryCategory = 'entrevistas';
  } else if (categories.has('oficiais')) {
    primaryCategory = 'oficiais';
  }

  return {
    categories: Array.from(categories),
    primaryCategory,
  };
}

export function classifyMarketStatus(
  article: RealNewsArticle,
  categories: readonly SpecificEditorialNewsCategoryId[]
): MarketStatusId | null {
  const isMarketTopic =
    categories.includes('mercado') || categories.includes('contratacoes-saidas');
  if (!isMarketTopic) {
    return null;
  }

  const titleNorm = normalizeText(article.title);
  const combinedNorm = normalizeText(`${article.title} ${article.summary}`);

  // 1. Explicit denial always takes precedence so debunked rumors are never shown as active talks
  if (hasAnyPattern(combinedNorm, MARKET_DENIED_PATTERNS)) {
    return 'desmentido';
  }

  // 2. Officially confirmed requires official source or unambiguous confirmation WITHOUT hedging
  const hasHedgingInTitle = hasAnyPattern(titleNorm, MARKET_HEDGING_PATTERNS);
  const hasStrongConfirmation = hasAnyPattern(combinedNorm, MARKET_CONFIRMED_PATTERNS);

  if (hasStrongConfirmation && !hasHedgingInTitle) {
    return 'confirmado';
  }

  if (
    article.sourceId === 'spfc-oficial' &&
    !hasHedgingInTitle &&
    hasAnyPattern(combinedNorm, TRANSFERS_IN_OUT_PATTERNS)
  ) {
    return 'confirmado';
  }

  // 3. Active negotiation only when the source explicitly supports ongoing talks or proposals
  if (hasAnyPattern(combinedNorm, MARKET_NEGOTIATION_PATTERNS)) {
    return 'negociacao';
  }

  // 4. Conservative default: rumor / speculation — never promote speculation to confirmed fact
  return 'rumor';
}

export function enrichAndRankNews(
  articles: readonly RealNewsArticle[],
  nowMs: number = Date.now()
): EnrichedEditorialArticle[] {
  const enriched = articles.map((article) => {
    const isDirectSpfcFocus = isArticleDirectSpfcFocus(article);
    const { categories, primaryCategory } = classifyEditorialCategories(article);
    const marketStatus = classifyMarketStatus(article, categories);
    const freshness = classifyContentFreshness(article.publishedAtIso, nowMs);

    const timestamp = Date.parse(article.publishedAtIso);
    const ageHours = Number.isNaN(timestamp)
      ? 9999
      : Math.max(0, (nowMs - timestamp) / (1000 * 60 * 60));

    let score = 0;
    if (isDirectSpfcFocus) score += 1000;
    if (article.sourceId === 'spfc-oficial') score += 90;
    else if (article.sourceId === 'ge-spfc') score += 75;
    else if (article.sourceId === 'uol-spfc') score += 60;
    if (article.imageUrl) score += 20;
    if (categories.includes('preparacao-2027')) score += 25;
    if (marketStatus === 'confirmado') score += 35;

    // Recency bonus decays smoothly over 14 days
    const recencyBonus = Math.max(0, 336 - ageHours) * 1.4;
    score += recencyBonus;

    return {
      ...article,
      editorialCategories: categories,
      primaryCategory,
      marketStatus,
      isDirectSpfcFocus,
      freshness,
      relevanceScore: Math.round(score),
    };
  });

  // Sort strictly: direct SPFC focus first, then newest publication date, then editorial score
  return enriched.sort((a, b) => {
    if (a.isDirectSpfcFocus !== b.isDirectSpfcFocus) {
      return a.isDirectSpfcFocus ? -1 : 1;
    }
    const timeDiff = Date.parse(b.publishedAtIso) - Date.parse(a.publishedAtIso);
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) {
      return timeDiff;
    }
    return b.relevanceScore - a.relevanceScore;
  });
}

export function selectHomeEditorialHighlights(
  articles: readonly RealNewsArticle[],
  nowMs: number = Date.now()
): HomeEditorialHighlights {
  const ranked = enrichAndRankNews(articles, nowMs);
  const directPool = ranked.filter((item) => item.isDirectSpfcFocus);
  const workingPool = directPool.length > 0 ? directPool : ranked;

  if (workingPool.length === 0) {
    return {
      lead: null,
      secondary: [],
      marketPulse: [],
      hasRecentNews: false,
      directSpfcCount: 0,
    };
  }

  // Lead: newest direct SPFC story; if one within top 4 (and <= 72h behind newest) has an image, prefer it for visual editorial impact
  const newestTs = Date.parse(workingPool[0].publishedAtIso);
  const leadCandidateWithImage = workingPool.slice(0, 4).find((item) => {
    if (!item.imageUrl) return false;
    const itemTs = Date.parse(item.publishedAtIso);
    if (Number.isNaN(newestTs) || Number.isNaN(itemTs)) return true;
    return newestTs - itemTs <= 72 * 60 * 60 * 1000;
  });

  const lead = leadCandidateWithImage ?? workingPool[0];
  const secondary = workingPool.filter((item) => item.id !== lead.id).slice(0, 4);
  const marketPulse = workingPool
    .filter((item) => item.marketStatus !== null)
    .slice(0, 3);
  const hasRecentNews = workingPool.some((item) => item.freshness.isRecentWindow);

  return {
    lead,
    secondary,
    marketPulse,
    hasRecentNews,
    directSpfcCount: directPool.length,
  };
}

const TITLE_STOPWORDS = new Set([
  'de',
  'da',
  'do',
  'das',
  'dos',
  'em',
  'no',
  'na',
  'nos',
  'nas',
  'e',
  'o',
  'a',
  'os',
  'as',
  'um',
  'uma',
  'por',
  'para',
  'com',
  'sem',
  'sobre',
  'ao',
  'aos',
  'que',
  'se',
  'eh',
  'e',
  'sao',
  'paulo',
  'spfc',
  'tricolor',
  'cortes',
  'shorts',
  'ao',
  'vivo',
]);

function extractSignificantTitleTokens(title: string): string[] {
  return normalizeText(title)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !TITLE_STOPWORDS.has(token));
}

function areTokensSimilar(a: string, b: string): boolean {
  if (a === b) return true;
  // Catch small single-transposition typos (e.g., "arboelda" vs "arboleda")
  if (a.length >= 5 && b.length >= 5 && Math.abs(a.length - b.length) <= 1) {
    const sortedA = a.split('').sort().join('');
    const sortedB = b.split('').sort().join('');
    if (sortedA === sortedB) return true;
    if (a.slice(0, 4) === b.slice(0, 4)) {
      let mismatches = 0;
      const maxLen = Math.max(a.length, b.length);
      for (let i = 0; i < maxLen; i += 1) {
        if (a[i] !== b[i]) mismatches += 1;
      }
      if (mismatches <= 2) return true;
    }
  }
  return false;
}

export function computeTitleSimilarity(titleA: string, titleB: string): number {
  const normA = normalizeText(titleA);
  const normB = normalizeText(titleB);
  if (normA === normB) return 1;

  const tokensA = extractSignificantTitleTokens(titleA);
  const tokensB = extractSignificantTitleTokens(titleB);
  if (tokensA.length === 0 || tokensB.length === 0) {
    return 0;
  }

  let matched = 0;
  const usedB = new Set<number>();
  for (const tokenA of tokensA) {
    const idx = tokensB.findIndex((tokenB, i) => !usedB.has(i) && areTokensSimilar(tokenA, tokenB));
    if (idx !== -1) {
      matched += 1;
      usedB.add(idx);
    }
  }

  const unionSize = tokensA.length + tokensB.length - matched;
  return unionSize === 0 ? 0 : matched / unionSize;
}

export function isDirectSpfcVideoTitle(video: RealVideoItem): boolean {
  if (video.channelId === 'spfctv') {
    return true;
  }
  const titleNorm = normalizeText(video.title);
  return hasAnyPattern(titleNorm, SPFC_DIRECT_PATTERNS);
}

export function curateEditorialVideos(
  videos: readonly RealVideoItem[],
  nowMs: number = Date.now()
): CuratedVideosResult {
  // Sort newest first before deduplication so the most recent version of any re-upload is preserved
  const chronologicallySorted = [...videos].sort((a, b) => {
    const diff = Date.parse(b.publishedAtIso) - Date.parse(a.publishedAtIso);
    return Number.isNaN(diff) ? 0 : diff;
  });

  const seenVideoIds = new Set<string>();
  const keptVideos: RealVideoItem[] = [];
  let removedDuplicatesCount = 0;

  for (const candidate of chronologicallySorted) {
    if (seenVideoIds.has(candidate.videoId)) {
      removedDuplicatesCount += 1;
      continue;
    }

    const candidateTs = Date.parse(candidate.publishedAtIso);
    const isNearDuplicate = keptVideos.some((existing) => {
      if (existing.channelId !== candidate.channelId) {
        return false;
      }
      const existingTs = Date.parse(existing.publishedAtIso);
      const within72h =
        Number.isNaN(candidateTs) ||
        Number.isNaN(existingTs) ||
        Math.abs(existingTs - candidateTs) <= 72 * 60 * 60 * 1000;
      if (!within72h) {
        return false;
      }
      return computeTitleSimilarity(existing.title, candidate.title) >= 0.65;
    });

    if (isNearDuplicate) {
      removedDuplicatesCount += 1;
      continue;
    }

    seenVideoIds.add(candidate.videoId);
    keptVideos.push(candidate);
  }

  const curated: CuratedVideoItem[] = keptVideos.map((video) => {
    const isDirectSpfcTitle = isDirectSpfcVideoTitle(video);
    const freshness = classifyContentFreshness(video.publishedAtIso, nowMs);
    const ts = Date.parse(video.publishedAtIso);
    const ageHours = Number.isNaN(ts)
      ? 9999
      : Math.max(0, (nowMs - ts) / (1000 * 60 * 60));

    let score = 0;
    if (video.channelId === 'spfctv') score += 320;
    if (isDirectSpfcTitle) score += 260;
    else if (video.isSpfcRelated) score += 120;
    if (freshness.level === 'recent') score += 160;
    else if (freshness.level === 'moderate') score += 70;

    score += Math.max(0, 336 - ageHours);

    return {
      ...video,
      isDirectSpfcTitle,
      freshness,
      editorialScore: Math.round(score),
    };
  });

  const sortEditorial = (a: CuratedVideoItem, b: CuratedVideoItem) => {
    if (a.isDirectSpfcTitle !== b.isDirectSpfcTitle) {
      return a.isDirectSpfcTitle ? -1 : 1;
    }
    const timeDiff = Date.parse(b.publishedAtIso) - Date.parse(a.publishedAtIso);
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) {
      return timeDiff;
    }
    return b.editorialScore - a.editorialScore;
  };

  const recentVideos = curated
    .filter((video) => video.freshness.isRecentWindow)
    .sort(sortEditorial);

  const olderVideos = curated
    .filter((video) => !video.freshness.isRecentWindow)
    .sort((a, b) => Date.parse(b.publishedAtIso) - Date.parse(a.publishedAtIso));

  const spfctvAll = curated
    .filter((video) => video.channelId === 'spfctv')
    .sort((a, b) => Date.parse(b.publishedAtIso) - Date.parse(a.publishedAtIso));

  const spfctvRecent = spfctvAll.filter((video) => video.freshness.isRecentWindow);
  const spfctvSpotlight = (spfctvRecent.length > 0 ? spfctvRecent : spfctvAll).slice(0, 4);

  return {
    allUniqueVideos: [...recentVideos, ...olderVideos],
    recentVideos,
    olderVideos,
    spfctvSpotlight,
    removedDuplicatesCount,
    hasRecentVideos: recentVideos.length > 0,
  };
}
