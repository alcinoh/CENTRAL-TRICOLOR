export const OFFICIAL_SPFC_CREST_PATH = '/assets/spfc-escudo-oficial.svg' as const;

export type ClubCrestSource =
  | 'local_official_spfc'
  | 'dados_futebol_verified'
  | 'verified_local_asset'
  | 'api_football_historical'
  | 'monogram_fallback';

export type ClubCompetitionTag =
  | 'brasileirao-2026'
  | 'brasileirao-2027'
  | 'paulistao-2027'
  | 'copinha-2027';

export interface ClubExternalIds {
  dadosFutebolId: number | null;
  apiFootballId: number | null;
}

export interface ClubRegistryEntry {
  canonicalId: string;
  name: string;
  shortName: string;
  abbr: string;
  state: string;
  aliases: readonly string[];
  externalIds: ClubExternalIds;
  crestUrl: string | null;
  crestSource: ClubCrestSource;
  crestVerified: boolean;
  isOfficialSpfc: boolean;
  competitions: readonly ClubCompetitionTag[];
}

export interface ClubRegistryStats {
  totalClubs: number;
  verifiedCrests: number;
  fallbackClubs: number;
  sourcesBreakdown: Record<ClubCrestSource, number>;
}

export interface ClubRegistryPayload {
  schemaVersion: '1.0';
  generatedAtIso: string;
  clubs: ClubRegistryEntry[];
  stats: ClubRegistryStats;
  meta: {
    fromCache: boolean;
    cacheTtlHours: number;
    preservedLastValid: boolean;
    upstreamCallsMade: number;
    copinhaSlotCapacity: 128;
    copinhaConfirmedClubs: number;
  };
}

export interface ClubLookupQuery {
  name?: string | null;
  canonicalId?: string | null;
  dadosFutebolId?: number | null;
  apiFootballId?: number | null;
  state?: string | null;
  competitionContext?: string | null;
  abbr?: string | null;
  directVerifiedCrestUrl?: string | null;
  isSpfcHint?: boolean;
}

export interface ResolvedClubPresentation {
  canonicalId: string | null;
  name: string;
  abbr: string;
  state: string | null;
  isOfficialSpfc: boolean;
  crestUrl: string | null;
  crestSource: ClubCrestSource;
  crestVerified: boolean;
  matchedRegistry: boolean;
  disambiguationBlocked: boolean;
}

export interface ClubCrestRenderState {
  mode: 'official_spfc_svg' | 'verified_image' | 'monogram_fallback';
  src: string | null;
  alt: string;
  monogram: string;
  canonicalId: string | null;
  crestSource: ClubCrestSource;
}

export function normalizeClubLookupText(value: string | null | undefined): string {
  if (!value || typeof value !== 'string') {
    return '';
  }
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizeVerifiedExternalCrestUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') {
    return null;
  }
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 500) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host === '127.0.0.1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function buildFallbackMonogram(clubName: string, abbr?: string | null): string {
  const cleanAbbr = (abbr ?? '')
    .replace(/[^A-Za-z0-9]/g, '')
    .trim()
    .toUpperCase();
  if (cleanAbbr.length >= 2 && cleanAbbr.length <= 3) {
    return cleanAbbr;
  }

  const normalized = clubName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .trim();

  const stopWords = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'ec', 'fc', 'sc', 'ac', 'se', 'cr', 'ca', 'aa', 'ad']);
  const rawParts = normalized.split(/\s+/).filter(Boolean);
  const significantParts = rawParts.filter((p) => !stopWords.has(p.toLowerCase()));
  const parts = significantParts.length > 0 ? significantParts : rawParts;

  if (parts.length >= 3) {
    return `${parts[0][0]}${parts[1][0]}${parts[2][0]}`.toUpperCase();
  }
  if (parts.length === 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 3).toUpperCase();
  }
  return 'CLB';
}

/**
 * Central canonical club seed:
 * - Contains ONLY verified real clubs (no fabricated future participants).
 * - São Paulo FC always points exclusively to the immutable local official SVG.
 * - Homonymous clubs (Botafogo RJ/SP, Atlético-MG/Athletico-PR, Grêmio RS/São-Carlense/Novorizontino)
 *   are strictly separated with explicit state (UF) and unambiguous aliases.
 * - Designed to accept future confirmed clubs (e.g. up to 128 Copinha 2027 participants)
 *   without changing ClubCrest rendering logic.
 */
export const CLUB_REGISTRY_SEED: readonly ClubRegistryEntry[] = [
  // === SÃO PAULO FUTEBOL CLUBE (OFFICIAL LOCAL SVG ONLY) ===
  {
    canonicalId: 'sao-paulo',
    name: 'São Paulo',
    shortName: 'São Paulo',
    abbr: 'SAO',
    state: 'SP',
    aliases: [
      'sao paulo',
      'sao paulo fc',
      'sao paulo futebol clube',
      'sao paulo sp',
      'sao paulo sub 20',
      'sao paulo sub20',
      'spfc',
    ],
    externalIds: { dadosFutebolId: 6, apiFootballId: 126 },
    crestUrl: OFFICIAL_SPFC_CREST_PATH,
    crestSource: 'local_official_spfc',
    crestVerified: true,
    isOfficialSpfc: true,
    competitions: ['brasileirao-2026', 'brasileirao-2027', 'paulistao-2027', 'copinha-2027'],
  },

  // === CONFIRMED SÉRIE A 2026 CLUBS (IDs and HTTPS crests verified from Dados Futebol) ===
  {
    canonicalId: 'flamengo',
    name: 'Flamengo',
    shortName: 'Flamengo',
    abbr: 'FLA',
    state: 'RJ',
    aliases: ['flamengo', 'flamengo rj', 'cr flamengo', 'clube de regatas do flamengo'],
    externalIds: { dadosFutebolId: 1, apiFootballId: 127 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/flamengo.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026', 'brasileirao-2027'],
  },
  {
    canonicalId: 'palmeiras',
    name: 'Palmeiras',
    shortName: 'Palmeiras',
    abbr: 'PAL',
    state: 'SP',
    aliases: ['palmeiras', 'se palmeiras', 'sociedade esportiva palmeiras'],
    externalIds: { dadosFutebolId: 2, apiFootballId: 121 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/palmeiras.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026', 'brasileirao-2027', 'paulistao-2027'],
  },
  {
    canonicalId: 'atletico-mg',
    name: 'Atlético Mineiro',
    shortName: 'Atlético-MG',
    abbr: 'CAM',
    state: 'MG',
    aliases: [
      'atletico mineiro',
      'atletico mg',
      'clube atletico mineiro',
      'ca mineiro',
      'galo',
    ],
    externalIds: { dadosFutebolId: 3, apiFootballId: 1062 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/atletico-mineiro.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026', 'brasileirao-2027'],
  },
  {
    canonicalId: 'fluminense',
    name: 'Fluminense',
    shortName: 'Fluminense',
    abbr: 'FLU',
    state: 'RJ',
    aliases: ['fluminense', 'fluminense fc', 'fluminense football club', 'fluminense rj'],
    externalIds: { dadosFutebolId: 4, apiFootballId: 124 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/fluminense.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026', 'brasileirao-2027'],
  },
  {
    canonicalId: 'corinthians',
    name: 'Corinthians',
    shortName: 'Corinthians',
    abbr: 'COR',
    state: 'SP',
    aliases: [
      'corinthians',
      'sc corinthians',
      'sc corinthians paulista',
      'sport club corinthians paulista',
    ],
    externalIds: { dadosFutebolId: 5, apiFootballId: 131 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/corinthians.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026', 'brasileirao-2027', 'paulistao-2027'],
  },
  {
    canonicalId: 'gremio-rs',
    name: 'Grêmio',
    shortName: 'Grêmio',
    abbr: 'GRE',
    state: 'RS',
    aliases: [
      'gremio',
      'gremio rs',
      'gremio fbpa',
      'gremio porto alegrense',
      'gremio foot ball porto alegrense',
    ],
    externalIds: { dadosFutebolId: 7, apiFootballId: 130 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/gremio.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026', 'brasileirao-2027'],
  },
  {
    canonicalId: 'internacional',
    name: 'Internacional',
    shortName: 'Internacional',
    abbr: 'INT',
    state: 'RS',
    aliases: ['internacional', 'internacional rs', 'sc internacional', 'sport club internacional'],
    externalIds: { dadosFutebolId: 8, apiFootballId: 119 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/internacional.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026'],
  },
  {
    canonicalId: 'botafogo-rj',
    name: 'Botafogo',
    shortName: 'Botafogo',
    abbr: 'BOT',
    state: 'RJ',
    aliases: [
      'botafogo rj',
      'botafogo fr',
      'botafogo de futebol e regatas',
      'botafogo futebol e regatas',
    ],
    externalIds: { dadosFutebolId: 9, apiFootballId: 120 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/botafogo.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026', 'brasileirao-2027'],
  },
  {
    canonicalId: 'santos',
    name: 'Santos',
    shortName: 'Santos',
    abbr: 'SAN',
    state: 'SP',
    aliases: ['santos', 'santos fc', 'santos futebol clube', 'santos sp'],
    externalIds: { dadosFutebolId: 10, apiFootballId: 128 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/santos.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026', 'brasileirao-2027', 'paulistao-2027'],
  },
  {
    canonicalId: 'cruzeiro',
    name: 'Cruzeiro',
    shortName: 'Cruzeiro',
    abbr: 'CRU',
    state: 'MG',
    aliases: ['cruzeiro', 'cruzeiro ec', 'cruzeiro esporte clube', 'cruzeiro mg'],
    externalIds: { dadosFutebolId: 11, apiFootballId: 135 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/cruzeiro.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026', 'brasileirao-2027'],
  },
  {
    canonicalId: 'bahia',
    name: 'Bahia',
    shortName: 'Bahia',
    abbr: 'BAH',
    state: 'BA',
    aliases: ['bahia', 'ec bahia', 'esporte clube bahia', 'bahia ba'],
    externalIds: { dadosFutebolId: 13, apiFootballId: 118 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/bahia.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026', 'brasileirao-2027'],
  },
  {
    canonicalId: 'athletico-pr',
    name: 'Athletico Paranaense',
    shortName: 'Athletico-PR',
    abbr: 'CAP',
    state: 'PR',
    aliases: [
      'athletico paranaense',
      'athletico pr',
      'atletico paranaense',
      'atletico pr',
      'club athletico paranaense',
      'athletico',
    ],
    externalIds: { dadosFutebolId: 15, apiFootballId: 134 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/athletico-paranaense.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026', 'brasileirao-2027'],
  },
  {
    canonicalId: 'coritiba',
    name: 'Coritiba',
    shortName: 'Coritiba',
    abbr: 'CFC',
    state: 'PR',
    aliases: ['coritiba', 'coritiba fc', 'coritiba foot ball club', 'coritiba pr'],
    externalIds: { dadosFutebolId: 19, apiFootballId: 147 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/coritiba.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026', 'brasileirao-2027'],
  },
  {
    canonicalId: 'mirassol',
    name: 'Mirassol',
    shortName: 'Mirassol',
    abbr: 'MIR',
    state: 'SP',
    aliases: ['mirassol', 'mirassol fc', 'mirassol futebol clube', 'mirassol sp'],
    externalIds: { dadosFutebolId: 21, apiFootballId: 7848 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/mirassol.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026', 'brasileirao-2027', 'paulistao-2027'],
  },
  {
    canonicalId: 'remo',
    name: 'Remo',
    shortName: 'Remo',
    abbr: 'REM',
    state: 'PA',
    aliases: ['remo', 'clube do remo', 'remo pa'],
    externalIds: { dadosFutebolId: 22, apiFootballId: 1198 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/remo.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026'],
  },
  {
    canonicalId: 'vitoria',
    name: 'Vitória',
    shortName: 'Vitória',
    abbr: 'VIT',
    state: 'BA',
    aliases: ['vitoria', 'ec vitoria', 'esporte clube vitoria', 'vitoria ba'],
    externalIds: { dadosFutebolId: 24, apiFootballId: 136 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/vitoria.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026', 'brasileirao-2027'],
  },
  {
    canonicalId: 'chapecoense',
    name: 'Chapecoense',
    shortName: 'Chapecoense',
    abbr: 'CHA',
    state: 'SC',
    aliases: ['chapecoense', 'acf chapecoense', 'associacao chapecoense de futebol', 'chapecoense sc'],
    externalIds: { dadosFutebolId: 25, apiFootballId: 132 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/chapecoense.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026'],
  },
  {
    canonicalId: 'red-bull-bragantino',
    name: 'Red Bull Bragantino',
    shortName: 'RB Bragantino',
    abbr: 'RBB',
    state: 'SP',
    aliases: ['red bull bragantino', 'rb bragantino', 'bragantino', 'bragantino sp'],
    externalIds: { dadosFutebolId: 28, apiFootballId: 794 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/red-bull-bragantino.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026', 'brasileirao-2027', 'paulistao-2027'],
  },
  {
    canonicalId: 'vasco',
    name: 'Vasco',
    shortName: 'Vasco',
    abbr: 'VAS',
    state: 'RJ',
    aliases: ['vasco', 'vasco da gama', 'cr vasco da gama', 'vasco rj'],
    externalIds: { dadosFutebolId: 30, apiFootballId: 133 },
    crestUrl: 'https://assets.dadosfutebol.com.br/escudos/vasco.png',
    crestSource: 'dados_futebol_verified',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['brasileirao-2026', 'brasileirao-2027'],
  },

  // === CONFIRMED PAULISTÃO 2027 OPPONENTS (Official FPF/SPFC 1st phase) ===
  {
    canonicalId: 'portuguesa-sp',
    name: 'Portuguesa',
    shortName: 'Portuguesa',
    abbr: 'POR',
    state: 'SP',
    aliases: [
      'portuguesa',
      'portuguesa sp',
      'portuguesa de desportos',
      'associacao portuguesa de desportos',
      'portuguesa saf',
    ],
    externalIds: { dadosFutebolId: null, apiFootballId: null },
    crestUrl: '/assets/clubs/portuguesa-sp.svg',
    crestSource: 'verified_local_asset',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['paulistao-2027'],
  },
  {
    canonicalId: 'sao-bernardo',
    name: 'São Bernardo',
    shortName: 'São Bernardo',
    abbr: 'SBE',
    state: 'SP',
    aliases: ['sao bernardo', 'sao bernardo fc', 'sao bernardo futebol clube', 'sao bernardo sp'],
    externalIds: { dadosFutebolId: null, apiFootballId: null },
    crestUrl: '/assets/clubs/sao-bernardo.png',
    crestSource: 'verified_local_asset',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['paulistao-2027'],
  },
  {
    canonicalId: 'botafogo-sp',
    name: 'Botafogo-SP',
    shortName: 'Botafogo-SP',
    abbr: 'BSP',
    state: 'SP',
    aliases: [
      'botafogo sp',
      'botafogo futebol clube',
      'botafogo fc sp',
      'botafogo de ribeirao preto',
      'botafogo ribeirao preto',
    ],
    externalIds: { dadosFutebolId: null, apiFootballId: null },
    crestUrl: '/assets/clubs/botafogo-sp.svg',
    crestSource: 'verified_local_asset',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['paulistao-2027'],
  },
  {
    canonicalId: 'novorizontino',
    name: 'Novorizontino',
    shortName: 'Novorizontino',
    abbr: 'NOV',
    state: 'SP',
    aliases: ['novorizontino', 'gremio novorizontino', 'novorizontino sp'],
    externalIds: { dadosFutebolId: null, apiFootballId: null },
    crestUrl: '/assets/clubs/novorizontino.svg',
    crestSource: 'verified_local_asset',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['paulistao-2027'],
  },

  // === CONFIRMED COPINHA 2027 GRUPO 15 PARTICIPANTS (FPF Official 15/12/2026) ===
  {
    canonicalId: 'quixada',
    name: 'Quixadá',
    shortName: 'Quixadá',
    abbr: 'QUI',
    state: 'CE',
    aliases: ['quixada', 'quixada fc', 'quixada futebol clube', 'quixada ce'],
    externalIds: { dadosFutebolId: null, apiFootballId: null },
    crestUrl: null,
    crestSource: 'monogram_fallback',
    crestVerified: false,
    isOfficialSpfc: false,
    competitions: ['copinha-2027'],
  },
  {
    canonicalId: 'capitao-poco',
    name: 'Capitão Poço',
    shortName: 'Capitão Poço',
    abbr: 'CPO',
    state: 'PA',
    aliases: [
      'capitao poco',
      'capitao poco ec',
      'capitao poco esporte clube',
      'capitao poco pa',
    ],
    externalIds: { dadosFutebolId: null, apiFootballId: null },
    crestUrl: '/assets/clubs/capitao-poco.png',
    crestSource: 'verified_local_asset',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['copinha-2027'],
  },
  {
    canonicalId: 'gremio-sao-carlense',
    name: 'Grêmio São-Carlense',
    shortName: 'Grêmio São-Carlense',
    abbr: 'GSC',
    state: 'SP',
    aliases: [
      'gremio sao carlense',
      'gremio desportivo sao carlense',
      'gd sao carlense',
      'sao carlense',
    ],
    externalIds: { dadosFutebolId: null, apiFootballId: null },
    crestUrl: '/assets/clubs/gremio-sao-carlense.png',
    crestSource: 'verified_local_asset',
    crestVerified: true,
    isOfficialSpfc: false,
    competitions: ['copinha-2027'],
  },
] as const;

export function cloneClubRegistrySeed(): ClubRegistryEntry[] {
  return CLUB_REGISTRY_SEED.map((club) => ({
    ...club,
    aliases: [...club.aliases],
    externalIds: { ...club.externalIds },
    competitions: [...club.competitions],
  }));
}

function isPaulistaoContext(normContext: string): boolean {
  return (
    normContext.includes('paulistao') ||
    normContext.includes('campeonato paulista') ||
    normContext.includes('paulista')
  );
}

function isBrasileiraoSerieAContext(normContext: string): boolean {
  return (
    normContext.includes('brasileirao') ||
    normContext.includes('serie a') ||
    normContext.includes('campeonato brasileiro') ||
    normContext.includes('libertadores')
  );
}

function isCopinhaContext(normContext: string): boolean {
  return normContext.includes('copinha') || normContext.includes('copa sao paulo');
}

/**
 * Resolves a club lookup strictly without allowing homonym cross-contamination.
 * Rules:
 * - São Paulo FC always resolves to `local_official_spfc` (`/assets/spfc-escudo-oficial.svg`).
 * - Exact canonicalId / verified external IDs have highest priority.
 * - Ambiguous bare names ("Botafogo", "Atlético", "Portuguesa" in RJ, "Grêmio" in Copinha SP)
 *   are disambiguated ONLY when explicit UF/competition context proves the club; otherwise
 *   no external crest is bound and a safe monogram fallback is returned.
 */
export function resolveClubFromRegistry(
  clubs: readonly ClubRegistryEntry[],
  query: ClubLookupQuery
): ResolvedClubPresentation {
  const displayName = (query.name ?? '').trim() || 'Clube';
  const normName = normalizeClubLookupText(query.name);
  const normState = (query.state ?? '').trim().toUpperCase() || null;
  const normContext = normalizeClubLookupText(query.competitionContext);

  // Guard: never confuse Sport Club São Paulo (RS) with São Paulo FC (SP)
  const isSaoPauloRs =
    normName === 'sao paulo rs' ||
    normName === 'sc sao paulo' ||
    normName === 'sport club sao paulo' ||
    normName.includes('rio grande');

  if (
    !isSaoPauloRs &&
    (query.isSpfcHint ||
      query.canonicalId === 'sao-paulo' ||
      query.dadosFutebolId === 6 ||
      query.apiFootballId === 126 ||
      (normName !== '' &&
        ['sao paulo', 'sao paulo fc', 'sao paulo futebol clube', 'sao paulo sp', 'spfc'].includes(
          normName
        ) &&
        (!normState || normState === 'SP')))
  ) {
    return {
      canonicalId: 'sao-paulo',
      name: 'São Paulo',
      abbr: 'SAO',
      state: 'SP',
      isOfficialSpfc: true,
      crestUrl: OFFICIAL_SPFC_CREST_PATH,
      crestSource: 'local_official_spfc',
      crestVerified: true,
      matchedRegistry: true,
      disambiguationBlocked: false,
    };
  }

  // 1. Canonical ID match
  let matched: ClubRegistryEntry | undefined;
  if (query.canonicalId) {
    matched = clubs.find((c) => c.canonicalId === query.canonicalId);
  }

  // 2. Trusted external ID match (Dados Futebol / API-Football)
  if (!matched && typeof query.dadosFutebolId === 'number' && query.dadosFutebolId > 0) {
    matched = clubs.find((c) => c.externalIds.dadosFutebolId === query.dadosFutebolId);
  }
  if (!matched && typeof query.apiFootballId === 'number' && query.apiFootballId > 0) {
    matched = clubs.find((c) => c.externalIds.apiFootballId === query.apiFootballId);
  }

  // 3. Explicit homonym disambiguation before generic alias lookup
  let disambiguationBlocked = false;

  if (!matched && normName === 'botafogo') {
    if (normState === 'SP' || isPaulistaoContext(normContext)) {
      matched = clubs.find((c) => c.canonicalId === 'botafogo-sp');
    } else if (normState === 'RJ' || isBrasileiraoSerieAContext(normContext)) {
      matched = clubs.find((c) => c.canonicalId === 'botafogo-rj');
    } else {
      disambiguationBlocked = true;
    }
  }

  if (!matched && normName === 'atletico') {
    if (normState === 'MG') {
      matched = clubs.find((c) => c.canonicalId === 'atletico-mg');
    } else if (normState === 'PR') {
      matched = clubs.find((c) => c.canonicalId === 'athletico-pr');
    } else {
      disambiguationBlocked = true;
    }
  }

  if (!matched && normName === 'gremio' && normState === 'SP') {
    // Never resolve a São Paulo-state "Grêmio" to Grêmio-RS
    disambiguationBlocked = true;
  }

  if (
    !matched &&
    (normName === 'portuguesa rj' ||
      normName === 'portuguesa carioca' ||
      normName === 'portuguesa da ilha' ||
      normName === 'aa portuguesa' ||
      normName === 'associacao atletica portuguesa' ||
      normName === 'portuguesa santista' ||
      normName === 'aa portuguesa santista' ||
      (normName === 'portuguesa' && normState && normState !== 'SP'))
  ) {
    // Portuguesa-RJ, Portuguesa Santista, and non-SP homonyms must NEVER resolve to Portuguesa-SP (Lusa)
    disambiguationBlocked = true;
  }

  // 4. Exact unambiguous alias match
  if (!matched && !disambiguationBlocked && normName) {
    const candidates = clubs.filter((club) => {
      if (club.isOfficialSpfc && isSaoPauloRs) {
        return false;
      }
      if (normState && club.state !== normState) {
        return false;
      }
      return club.aliases.includes(normName);
    });

    if (candidates.length === 1) {
      matched = candidates[0];
    } else if (candidates.length > 1) {
      disambiguationBlocked = true;
    }
  }

  // Guard: never let a Copinha SP team accidentally pick Grêmio-RS on bare "gremio"
  if (
    matched &&
    matched.canonicalId === 'gremio-rs' &&
    isCopinhaContext(normContext) &&
    normState === 'SP'
  ) {
    matched = undefined;
    disambiguationBlocked = true;
  }

  if (matched) {
    if (matched.isOfficialSpfc) {
      return {
        canonicalId: 'sao-paulo',
        name: matched.name,
        abbr: matched.abbr,
        state: matched.state,
        isOfficialSpfc: true,
        crestUrl: OFFICIAL_SPFC_CREST_PATH,
        crestSource: 'local_official_spfc',
        crestVerified: true,
        matchedRegistry: true,
        disambiguationBlocked: false,
      };
    }

    const verifiedDirectUrl =
      !matched.crestUrl && typeof query.dadosFutebolId === 'number' &&
      matched.externalIds.dadosFutebolId === query.dadosFutebolId
        ? sanitizeVerifiedExternalCrestUrl(query.directVerifiedCrestUrl)
        : null;

    const finalCrestUrl = matched.crestUrl ?? verifiedDirectUrl;
    const finalSource: ClubCrestSource = matched.crestUrl
      ? matched.crestSource
      : verifiedDirectUrl
        ? 'dados_futebol_verified'
        : 'monogram_fallback';

    return {
      canonicalId: matched.canonicalId,
      name: matched.name,
      abbr: matched.abbr,
      state: matched.state,
      isOfficialSpfc: false,
      crestUrl: finalCrestUrl,
      crestSource: finalSource,
      crestVerified: Boolean(finalCrestUrl),
      matchedRegistry: true,
      disambiguationBlocked: false,
    };
  }

  // Unregistered club or blocked homonym: only accept direct verified crest when explicitly bound by external ID & NOT disambiguation-blocked
  const safeDirectUrl =
    !disambiguationBlocked && typeof query.dadosFutebolId === 'number' && query.dadosFutebolId > 0
      ? sanitizeVerifiedExternalCrestUrl(query.directVerifiedCrestUrl)
      : null;

  return {
    canonicalId: null,
    name: displayName,
    abbr: buildFallbackMonogram(displayName, query.abbr),
    state: normState,
    isOfficialSpfc: false,
    crestUrl: safeDirectUrl,
    crestSource: safeDirectUrl ? 'dados_futebol_verified' : 'monogram_fallback',
    crestVerified: Boolean(safeDirectUrl),
    matchedRegistry: false,
    disambiguationBlocked,
  };
}

export function resolveClubCrestRenderState(
  clubs: readonly ClubRegistryEntry[],
  query: ClubLookupQuery,
  imageFailed = false
): ClubCrestRenderState {
  const resolved = resolveClubFromRegistry(clubs, query);

  if (resolved.isOfficialSpfc) {
    return {
      mode: 'official_spfc_svg',
      src: OFFICIAL_SPFC_CREST_PATH,
      alt: 'Escudo oficial do São Paulo Futebol Clube',
      monogram: 'SAO',
      canonicalId: 'sao-paulo',
      crestSource: 'local_official_spfc',
    };
  }

  if (resolved.crestUrl && !imageFailed) {
    return {
      mode: 'verified_image',
      src: resolved.crestUrl,
      alt: `Escudo do ${resolved.name}`,
      monogram: resolved.abbr,
      canonicalId: resolved.canonicalId,
      crestSource: resolved.crestSource,
    };
  }

  return {
    mode: 'monogram_fallback',
    src: null,
    alt: `Monograma de ${resolved.name}`,
    monogram: resolved.abbr,
    canonicalId: resolved.canonicalId,
    crestSource: 'monogram_fallback',
  };
}
