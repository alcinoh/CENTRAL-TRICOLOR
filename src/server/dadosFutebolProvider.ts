import fs from 'fs';
import os from 'os';
import path from 'path';
import type {
  FootballClubInfo,
  FootballCompetitionInfo,
  FootballCompetitionLimitation,
  FootballOverviewPayload,
  FootballStandingsPayload,
  RealLiveMatchData,
  RealMatchFixture,
  RealStandingsGroup,
  RealStandingsRow,
} from '../types/football';
import { sanitizeVerifiedExternalCrestUrl } from '../config/clubRegistrySeed';

export const DADOS_FUTEBOL_API_BASE = 'https://api.dadosfutebol.com.br/v1';

const DEFAULT_CACHE_PATH = path.resolve(
  process.env.CACHE_DIR?.trim() || os.tmpdir(),
  'central-tricolor-dados-futebol-cache-v1.json'
);

export const DADOS_FUTEBOL_TTL_MS = {
  competitions: 24 * 60 * 60 * 1000, // 24 hours
  standings: 30 * 60 * 1000, // 30 minutes (active competition)
  rounds: 30 * 60 * 1000, // 30 minutes (active competition)
  completedSeason: 24 * 60 * 60 * 1000, // 24 hours for completed 2026 Brasileirão
  live: 60 * 1000, // 60 seconds when match is live
  liveIdle: 5 * 60 * 1000, // 5 minutes when actively checking Ao Vivo without a live match
  livePassive: 24 * 60 * 60 * 1000, // 24 hours passive reuse outside Ao Vivo when season is ended
  planProbe: 6 * 60 * 60 * 1000, // 6 hours for plan restriction checks
  manualCooldown: 90 * 1000, // 90 seconds guard on manual refresh
} as const;

export function isDadosFutebolCompetitionFinished(
  comp: Pick<DadosFutebolRawCompetition, 'status'> | null | undefined
): boolean {
  const raw = comp?.status?.trim().toLowerCase() ?? '';
  return raw === 'encerrado' || raw === 'finalizado';
}

const COPA_DO_BRASIL_FREE_PLAN_NOTE =
  'A Copa do Brasil 2026 consta na cobertura da API Dados Futebol, porém os endpoints de fases eliminatórias (/fases) e partidas diretas (/partidas) retornam HTTP 403 (Plano insuficiente) no plano gratuito, e /rodadas retorna 0 rodadas por se tratar de mata-mata.';

const LIVE_DETAILS_FREE_PLAN_NOTE =
  'No plano gratuito da API Dados Futebol, o placar e o status ao vivo são consultados via /v1/partidas/ao-vivo. Detalhes de cronômetro, lances (gols, cartões e substituições), estatísticas e escalações exigem plano Pro/Enterprise e não são simulados.';

export interface DadosFutebolRawTeam {
  id: number;
  nome: string;
  sigla?: string | null;
  escudo_url?: string | null;
}

export interface CachedDadosFutebolTeamRecord {
  id: number;
  nome: string;
  sigla: string | null;
  escudoUrl: string | null;
}

export interface DadosFutebolRawCompetition {
  id: number;
  nome: string;
  nome_popular?: string | null;
  slug: string;
  temporada: string;
  tipo: string;
  status?: string | null;
  regiao?: string | null;
  logo_url?: string | null;
  rodada_atual?: { numero?: number | null } | null;
}

export interface DadosFutebolRawPenalty {
  placar_mandante?: number | null;
  placar_visitante?: number | null;
}

export interface DadosFutebolRawMatch {
  id: number;
  rodada_id?: number | null;
  rodada_numero?: number | null;
  rodada_nome?: string | null;
  fase?: { id?: number; nome?: string; ordem?: number } | string | null;
  time_mandante: DadosFutebolRawTeam;
  time_visitante: DadosFutebolRawTeam;
  placar_mandante: number | null;
  placar_visitante: number | null;
  disputa_penalti?: boolean;
  penalti?: DadosFutebolRawPenalty | null;
  status: string;
  slug?: string | null;
  data?: string | null;
  data_realizacao?: string | null;
  hora_realizacao?: string | null;
  data_hora_realizacao?: string | null;
  estadio?: string | null;
  campeonato?: {
    id: number;
    nome: string;
    temporada?: string;
    slug?: string;
  } | null;
}

export interface DadosFutebolRawRound {
  id: number;
  campeonato_id?: number;
  numero: number;
  nome: string;
  slug?: string | null;
  status?: string | null;
  partidas: DadosFutebolRawMatch[];
}

export interface DadosFutebolRawStandingRow {
  posicao: number;
  time: DadosFutebolRawTeam;
  pontos: number;
  jogos: number;
  vitorias: number;
  empates: number;
  derrotas: number;
  gols_pro: number;
  gols_contra: number;
  saldo: number;
  aproveitamento?: number | null;
  variacao_posicao?: number | null;
  ultimos_jogos?: string[] | null;
}

export interface DadosFutebolRawStandingData {
  campeonato_id: number;
  campeonato_nome: string;
  temporada: string;
  fase?: { id?: number; nome?: string; ordem?: number } | null;
  grupos?: Array<{
    nome: string;
    classificacao: DadosFutebolRawStandingRow[];
  }> | null;
  classificacao?: DadosFutebolRawStandingRow[] | null;
}

export interface DadosFutebolEndpointAccessItem {
  endpoint: string;
  resourceLabel: string;
  httpStatus: number | null;
  authorized: boolean;
  fromCache: boolean;
  rateLimitLimit: number | null;
  rateLimitRemaining: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  summary: Record<string, unknown>;
}

export interface DadosFutebolPlanAccessReport {
  checkedAtIso: string;
  tokenConfigured: boolean;
  upstreamCallsMade: number;
  rateLimitLimit: number | null;
  rateLimitRemaining: number | null;
  endpoints: DadosFutebolEndpointAccessItem[];
}

interface CacheEntry<T> {
  httpStatus: number;
  data: T;
  errorCode: string | null;
  errorMessage: string | null;
  fetchedAtMs: number;
  expiresAtMs: number;
  endpoint: string;
}

interface FetchEnvelope<T> {
  httpStatus: number;
  ok: boolean;
  data: T | null;
  errorCode: string | null;
  errorMessage: string | null;
  fromCache: boolean;
  fetchedAtMs: number;
  rateLimitLimit: number | null;
  rateLimitRemaining: number | null;
}

export function normalizeClubName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isSaoPauloTeam(team: DadosFutebolRawTeam | null | undefined): boolean {
  if (!team || typeof team.nome !== 'string') {
    return false;
  }
  const norm = normalizeClubName(team.nome);
  if (norm === 'sao paulo' || norm === 'sao paulo fc' || norm === 'sao paulo futebol clube') {
    return true;
  }
  if (team.sigla && team.sigla.trim().toUpperCase() === 'SAO' && norm.includes('sao paulo')) {
    return true;
  }
  return false;
}

export function parseDadosFutebolKickoffIso(match: {
  data_hora_realizacao?: string | null;
  data?: string | null;
  data_realizacao?: string | null;
  hora_realizacao?: string | null;
}): string {
  if (match.data_hora_realizacao && !Number.isNaN(Date.parse(match.data_hora_realizacao))) {
    return match.data_hora_realizacao;
  }
  if (match.data && !Number.isNaN(Date.parse(match.data))) {
    return match.data;
  }
  if (match.data_realizacao) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(match.data_realizacao.trim());
    if (m) {
      const [, dd, mm, yyyy] = m;
      const hhmm =
        match.hora_realizacao && /^\d{2}:\d{2}$/.test(match.hora_realizacao.trim())
          ? match.hora_realizacao.trim()
          : '00:00';
      return `${yyyy}-${mm}-${dd}T${hhmm}:00-03:00`;
    }
  }
  return new Date(0).toISOString();
}

function mapMatchStatus(rawStatus: string): {
  statusShort: string;
  statusLong: string;
  category: RealMatchFixture['category'];
} {
  const norm = rawStatus.trim().toLowerCase();
  if (norm === 'ao_vivo' || norm === 'andamento' || norm === 'em_andamento') {
    return { statusShort: 'LIVE', statusLong: 'Ao vivo', category: 'live' };
  }
  if (norm === 'encerrado' || norm === 'finalizado') {
    return { statusShort: 'FT', statusLong: 'Encerrado', category: 'finished' };
  }
  if (norm === 'adiado') {
    return { statusShort: 'PST', statusLong: 'Adiado', category: 'scheduled' };
  }
  return { statusShort: 'NS', statusLong: 'Agendado', category: 'scheduled' };
}

function extractPhaseLabel(
  fase: DadosFutebolRawMatch['fase'],
  roundName: string | null | undefined
): string | null {
  if (roundName && roundName.trim().length > 0) {
    return roundName.trim();
  }
  if (typeof fase === 'string' && fase.trim().length > 0) {
    return fase.trim();
  }
  if (fase && typeof fase === 'object' && typeof fase.nome === 'string' && fase.nome.trim().length > 0) {
    return fase.nome.trim();
  }
  return null;
}

export function mapDadosFutebolRoundFixtures(
  rounds: DadosFutebolRawRound[],
  competition: { id: number; name: string; season: number }
): { fixtures: RealMatchFixture[]; detectedSpfcTeam: DadosFutebolRawTeam | null } {
  const fixtures: RealMatchFixture[] = [];
  let detectedSpfcTeam: DadosFutebolRawTeam | null = null;

  for (const round of rounds) {
    for (const match of round.partidas ?? []) {
      const homeIsSpfc = isSaoPauloTeam(match.time_mandante);
      const awayIsSpfc = isSaoPauloTeam(match.time_visitante);
      if (!homeIsSpfc && !awayIsSpfc) {
        continue;
      }
      if (!detectedSpfcTeam) {
        detectedSpfcTeam = homeIsSpfc ? match.time_mandante : match.time_visitante;
      }

      const statusInfo = mapMatchStatus(match.status ?? 'aguardando');
      fixtures.push({
        id: match.id,
        leagueId: competition.id,
        leagueName: competition.name,
        leagueRound: extractPhaseLabel(match.fase, match.rodada_nome ?? round.nome),
        season: competition.season,
        kickoffIso: parseDadosFutebolKickoffIso(match),
        venueName: match.estadio?.trim() || null,
        venueCity: null,
        statusShort: statusInfo.statusShort,
        statusLong: statusInfo.statusLong,
        elapsedMinutes: null,
        category: statusInfo.category,
        homeTeamId: match.time_mandante.id,
        homeTeamName: match.time_mandante.nome,
        homeTeamAbbr: match.time_mandante.sigla?.trim() || null,
        homeTeamCrestUrl: homeIsSpfc
          ? null
          : sanitizeVerifiedExternalCrestUrl(match.time_mandante.escudo_url),
        awayTeamId: match.time_visitante.id,
        awayTeamName: match.time_visitante.nome,
        awayTeamAbbr: match.time_visitante.sigla?.trim() || null,
        awayTeamCrestUrl: awayIsSpfc
          ? null
          : sanitizeVerifiedExternalCrestUrl(match.time_visitante.escudo_url),
        homeScore: typeof match.placar_mandante === 'number' ? match.placar_mandante : null,
        awayScore: typeof match.placar_visitante === 'number' ? match.placar_visitante : null,
        isSpfcHome: homeIsSpfc,
      });
    }
  }

  fixtures.sort((a, b) => Date.parse(a.kickoffIso) - Date.parse(b.kickoffIso));
  return { fixtures, detectedSpfcTeam };
}

export function partitionDadosFutebolFixtures(fixtures: RealMatchFixture[]): {
  upcoming: RealMatchFixture[];
  recent: RealMatchFixture[];
  all: RealMatchFixture[];
} {
  const all = [...fixtures].sort((a, b) => Date.parse(a.kickoffIso) - Date.parse(b.kickoffIso));
  const upcoming = all.filter((f) => f.category === 'scheduled');
  const recent = all
    .filter((f) => f.category === 'finished')
    .sort((a, b) => Date.parse(b.kickoffIso) - Date.parse(a.kickoffIso));
  return { upcoming, recent, all };
}

export function mapDadosFutebolStandings(
  raw: DadosFutebolRawStandingData | null
): {
  groups: RealStandingsGroup[];
  spfcRow: RealStandingsRow | null;
  detectedSpfcTeam: DadosFutebolRawTeam | null;
} {
  if (!raw) {
    return { groups: [], spfcRow: null, detectedSpfcTeam: null };
  }

  let spfcRow: RealStandingsRow | null = null;
  let detectedSpfcTeam: DadosFutebolRawTeam | null = null;

  const mapRows = (rows: DadosFutebolRawStandingRow[]): RealStandingsRow[] =>
    rows
      .map((row) => {
        const isSpfc = isSaoPauloTeam(row.time);
        const mapped: RealStandingsRow = {
          position: row.posicao,
          teamId: row.time.id,
          clubName: row.time.nome,
          teamAbbr: row.time.sigla?.trim() || null,
          clubCrestUrl: isSpfc
            ? null
            : sanitizeVerifiedExternalCrestUrl(row.time.escudo_url),
          isSpfc,
          points: row.pontos,
          played: row.jogos,
          won: row.vitorias,
          drawn: row.empates,
          lost: row.derrotas,
          goalsFor: row.gols_pro,
          goalsAgainst: row.gols_contra,
          goalDifference: row.saldo,
          winRate: typeof row.aproveitamento === 'number' ? row.aproveitamento : null,
          positionChange:
            typeof row.variacao_posicao === 'number' ? row.variacao_posicao : null,
          form:
            Array.isArray(row.ultimos_jogos) && row.ultimos_jogos.length > 0
              ? row.ultimos_jogos.map((r) => r.toUpperCase()).join('')
              : null,
          description: null,
        };
        if (isSpfc) {
          spfcRow = mapped;
          detectedSpfcTeam = row.time;
        }
        return mapped;
      })
      .sort((a, b) => a.position - b.position);

  const groups: RealStandingsGroup[] = [];

  if (Array.isArray(raw.grupos) && raw.grupos.length > 0) {
    for (const grp of raw.grupos) {
      if (Array.isArray(grp.classificacao) && grp.classificacao.length > 0) {
        groups.push({
          groupName: grp.nome || raw.campeonato_nome,
          rows: mapRows(grp.classificacao),
        });
      }
    }
  } else if (Array.isArray(raw.classificacao) && raw.classificacao.length > 0) {
    groups.push({
      groupName: raw.campeonato_nome,
      rows: mapRows(raw.classificacao),
    });
  }

  return { groups, spfcRow, detectedSpfcTeam };
}

export function mapDadosFutebolLive(
  liveMatches: DadosFutebolRawMatch[]
): RealLiveMatchData {
  const spfcLive = liveMatches.find(
    (m) => isSaoPauloTeam(m.time_mandante) || isSaoPauloTeam(m.time_visitante)
  );

  if (!spfcLive) {
    return {
      isLive: false,
      fixture: null,
      events: [],
      stats: [],
      lineups: { spfc: null, opponent: null },
      message: 'Nenhuma partida do São Paulo FC em andamento neste momento.',
      freePlanDetailsLimited: true,
      detailsLimitationNote: LIVE_DETAILS_FREE_PLAN_NOTE,
      totalLiveTrackedMatches: liveMatches.length,
    };
  }

  const homeIsSpfc = isSaoPauloTeam(spfcLive.time_mandante);
  const awayIsSpfc = isSaoPauloTeam(spfcLive.time_visitante);
  const seasonNum = Number(spfcLive.campeonato?.temporada) || new Date().getFullYear();

  const fixture: RealMatchFixture = {
    id: spfcLive.id,
    leagueId: spfcLive.campeonato?.id ?? 0,
    leagueName: spfcLive.campeonato?.nome ?? 'Competição oficial',
    leagueRound: extractPhaseLabel(spfcLive.fase, spfcLive.rodada_nome),
    season: seasonNum,
    kickoffIso: parseDadosFutebolKickoffIso(spfcLive),
    venueName: spfcLive.estadio?.trim() || null,
    venueCity: null,
    statusShort: 'LIVE',
    statusLong: 'Ao vivo',
    elapsedMinutes: null,
    category: 'live',
    homeTeamId: spfcLive.time_mandante.id,
    homeTeamName: spfcLive.time_mandante.nome,
    homeTeamAbbr: spfcLive.time_mandante.sigla?.trim() || null,
    homeTeamCrestUrl: homeIsSpfc
      ? null
      : sanitizeVerifiedExternalCrestUrl(spfcLive.time_mandante.escudo_url),
    awayTeamId: spfcLive.time_visitante.id,
    awayTeamName: spfcLive.time_visitante.nome,
    awayTeamAbbr: spfcLive.time_visitante.sigla?.trim() || null,
    awayTeamCrestUrl: awayIsSpfc
      ? null
      : sanitizeVerifiedExternalCrestUrl(spfcLive.time_visitante.escudo_url),
    homeScore: typeof spfcLive.placar_mandante === 'number' ? spfcLive.placar_mandante : 0,
    awayScore: typeof spfcLive.placar_visitante === 'number' ? spfcLive.placar_visitante : 0,
    isSpfcHome: homeIsSpfc,
  };

  return {
    isLive: true,
    fixture,
    events: [],
    stats: [],
    lineups: { spfc: null, opponent: null },
    message: `Partida ao vivo do São Paulo FC em ${fixture.leagueName}.`,
    freePlanDetailsLimited: true,
    detailsLimitationNote: LIVE_DETAILS_FREE_PLAN_NOTE,
    totalLiveTrackedMatches: liveMatches.length,
  };
}

function redactSecret(text: string, token: string): string {
  if (!token) {
    return text;
  }
  return text.split(token).join('[REDACTED]');
}

export class DadosFutebolProvider {
  private readonly cache = new Map<string, CacheEntry<unknown>>();
  private readonly inflight = new Map<string, Promise<FetchEnvelope<unknown>>>();
  private readonly cacheFilePath: string;
  private readonly fetchImpl: typeof fetch;
  private readonly tokenProvider: () => string | undefined;
  private readonly now: () => number;

  private sessionUpstreamCalls = 0;
  private lastRateLimitLimit: number | null = null;
  private lastRateLimitRemaining: number | null = null;
  private lastManualRefreshMs = 0;

  constructor(options?: {
    cacheFilePath?: string;
    fetchImpl?: typeof fetch;
    tokenProvider?: () => string | undefined;
    disableDiskCache?: boolean;
    now?: () => number;
  }) {
    this.cacheFilePath = options?.disableDiskCache
      ? ''
      : (options?.cacheFilePath ?? DEFAULT_CACHE_PATH);
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.tokenProvider = options?.tokenProvider ?? (() => process.env.DADOS_FUTEBOL_TOKEN);
    this.now = options?.now ?? (() => Date.now());
    this.loadDiskCache();
  }

  private getToken(): string | null {
    const raw = this.tokenProvider()?.trim();
    return raw && raw.length > 0 ? raw : null;
  }

  private loadDiskCache(): void {
    if (!this.cacheFilePath) {
      return;
    }
    try {
      if (!fs.existsSync(this.cacheFilePath)) {
        return;
      }
      const raw = fs.readFileSync(this.cacheFilePath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, CacheEntry<unknown>>;
      const now = this.now();
      for (const [key, entry] of Object.entries(parsed)) {
        if (!entry || typeof entry.expiresAtMs !== 'number') {
          continue;
        }
        const maxRetentionMs =
          entry.httpStatus >= 200 && entry.httpStatus < 300
            ? Math.max(entry.expiresAtMs, entry.fetchedAtMs + DADOS_FUTEBOL_TTL_MS.completedSeason)
            : entry.expiresAtMs;
        if (maxRetentionMs > now) {
          this.cache.set(key, entry);
        }
      }
    } catch {
      // Ignore corrupt cache files
    }
  }

  private persistDiskCache(): void {
    if (!this.cacheFilePath) {
      return;
    }
    try {
      const now = this.now();
      const obj: Record<string, CacheEntry<unknown>> = {};
      for (const [key, entry] of this.cache.entries()) {
        const maxRetentionMs =
          entry.httpStatus >= 200 && entry.httpStatus < 300
            ? Math.max(entry.expiresAtMs, entry.fetchedAtMs + DADOS_FUTEBOL_TTL_MS.completedSeason)
            : entry.expiresAtMs;
        if (maxRetentionMs > now) {
          obj[key] = entry;
        }
      }
      fs.writeFileSync(this.cacheFilePath, JSON.stringify(obj), 'utf8');
    } catch {
      // Non-fatal in read-only environments
    }
  }

  getQuotaSnapshot(): {
    sessionUpstreamCalls: number;
    rateLimitLimit: number | null;
    rateLimitRemaining: number | null;
  } {
    return {
      sessionUpstreamCalls: this.sessionUpstreamCalls,
      rateLimitLimit: this.lastRateLimitLimit,
      rateLimitRemaining: this.lastRateLimitRemaining,
    };
  }

  /**
   * Read-only extraction of teams already stored in the local Dados Futebol cache
   * (`standings_*` and `rounds_*`). Makes ZERO upstream API calls and never exposes
   * an external crest URL for São Paulo FC.
   */
  getCachedTeamsSnapshot(): CachedDadosFutebolTeamRecord[] {
    const byId = new Map<number, CachedDadosFutebolTeamRecord>();

    const collectTeam = (team: DadosFutebolRawTeam | null | undefined) => {
      if (!team || typeof team.id !== 'number' || team.id <= 0 || typeof team.nome !== 'string') {
        return;
      }
      const spfc = isSaoPauloTeam(team);
      const sigla = team.sigla?.trim() || null;
      const escudoUrl = spfc ? null : sanitizeVerifiedExternalCrestUrl(team.escudo_url);
      const existing = byId.get(team.id);
      if (!existing) {
        byId.set(team.id, {
          id: team.id,
          nome: team.nome.trim(),
          sigla,
          escudoUrl,
        });
        return;
      }
      if (!existing.sigla && sigla) {
        existing.sigla = sigla;
      }
      if (!existing.escudoUrl && escudoUrl) {
        existing.escudoUrl = escudoUrl;
      }
    };

    for (const [key, entry] of this.cache.entries()) {
      if (!entry || entry.httpStatus < 200 || entry.httpStatus >= 300 || !entry.data) {
        continue;
      }
      if (key.startsWith('standings_')) {
        const standing = entry.data as DadosFutebolRawStandingData;
        if (Array.isArray(standing.classificacao)) {
          for (const row of standing.classificacao) {
            collectTeam(row?.time);
          }
        }
        if (Array.isArray(standing.grupos)) {
          for (const group of standing.grupos) {
            if (Array.isArray(group?.classificacao)) {
              for (const row of group.classificacao) {
                collectTeam(row?.time);
              }
            }
          }
        }
      } else if (key.startsWith('rounds_')) {
        const rounds = entry.data as DadosFutebolRawRound[];
        if (Array.isArray(rounds)) {
          for (const round of rounds) {
            for (const match of round?.partidas ?? []) {
              collectTeam(match?.time_mandante);
              collectTeam(match?.time_visitante);
            }
          }
        }
      }
    }

    return Array.from(byId.values()).sort((a, b) => a.id - b.id);
  }

  canRunManualRefresh(): boolean {
    return this.now() - this.lastManualRefreshMs >= DADOS_FUTEBOL_TTL_MS.manualCooldown;
  }

  markManualRefresh(): void {
    this.lastManualRefreshMs = this.now();
  }

  /**
   * Low-level cached, deduplicated request to api.dadosfutebol.com.br/v1.
   * Also caches deterministic HTTP 403/404 responses so plan-restricted endpoints are never spammed.
   */
  async requestEndpoint<T>(
    cacheKey: string,
    endpointPath: string,
    ttlMs: number,
    options?: {
      forceRefresh?: boolean;
      cacheErrors?: boolean;
    }
  ): Promise<FetchEnvelope<T>> {
    const forceRefresh = Boolean(options?.forceRefresh);
    const cacheErrors = options?.cacheErrors ?? true;
    const now = this.now();

    const cached = this.cache.get(cacheKey);
    const effectiveExpiresAtMs = cached
      ? cached.httpStatus >= 200 && cached.httpStatus < 300
        ? cached.fetchedAtMs + ttlMs
        : cached.expiresAtMs
      : 0;
    if (!forceRefresh && cached && effectiveExpiresAtMs > now) {
      return {
        httpStatus: cached.httpStatus,
        ok: cached.httpStatus >= 200 && cached.httpStatus < 300,
        data: (cached.data as T | null) ?? null,
        errorCode: cached.errorCode,
        errorMessage: cached.errorMessage,
        fromCache: true,
        fetchedAtMs: cached.fetchedAtMs,
        rateLimitLimit: this.lastRateLimitLimit,
        rateLimitRemaining: this.lastRateLimitRemaining,
      };
    }

    const existingInflight = this.inflight.get(cacheKey);
    if (existingInflight) {
      return existingInflight as Promise<FetchEnvelope<T>>;
    }

    const token = this.getToken();
    if (!token) {
      return {
        httpStatus: 0,
        ok: false,
        data: null,
        errorCode: 'TOKEN_AUSENTE',
        errorMessage: 'Variável DADOS_FUTEBOL_TOKEN não configurada no backend.',
        fromCache: false,
        fetchedAtMs: now,
        rateLimitLimit: this.lastRateLimitLimit,
        rateLimitRemaining: this.lastRateLimitRemaining,
      };
    }

    const fullUrl = `${DADOS_FUTEBOL_API_BASE}${endpointPath}`;

    const run = (async (): Promise<FetchEnvelope<T>> => {
      try {
        this.sessionUpstreamCalls += 1;
        const response = await this.fetchImpl(fullUrl, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(12_000),
        });

        const limitHeader = response.headers.get('x-ratelimit-limit');
        const remHeader = response.headers.get('x-ratelimit-remaining');
        if (limitHeader !== null && !Number.isNaN(Number(limitHeader))) {
          this.lastRateLimitLimit = Number(limitHeader);
        }
        if (remHeader !== null && !Number.isNaN(Number(remHeader))) {
          this.lastRateLimitRemaining = Number(remHeader);
        }

        const rawText = await response.text();
        let parsed: Record<string, unknown> | null = null;
        if (rawText.trim().length > 0) {
          try {
            parsed = JSON.parse(rawText) as Record<string, unknown>;
          } catch {
            parsed = null;
          }
        }

        const fetchedAtMs = this.now();
        if (response.ok) {
          const dataValue =
            parsed && 'data' in parsed ? (parsed.data as T) : (parsed as T | null);

          this.cache.set(cacheKey, {
            httpStatus: response.status,
            data: dataValue,
            errorCode: null,
            errorMessage: null,
            fetchedAtMs,
            expiresAtMs: fetchedAtMs + ttlMs,
            endpoint: endpointPath,
          });
          this.persistDiskCache();

          return {
            httpStatus: response.status,
            ok: true,
            data: dataValue,
            errorCode: null,
            errorMessage: null,
            fromCache: false,
            fetchedAtMs,
            rateLimitLimit: this.lastRateLimitLimit,
            rateLimitRemaining: this.lastRateLimitRemaining,
          };
        }

        const rawErrCode =
          parsed && typeof parsed.erro === 'string'
            ? redactSecret(parsed.erro, token)
            : `HTTP_${response.status}`;
        const rawErrMsg =
          parsed && typeof parsed.mensagem === 'string'
            ? redactSecret(parsed.mensagem, token)
            : parsed && typeof parsed.message === 'string'
              ? redactSecret(parsed.message, token)
              : `HTTP ${response.status} ao consultar ${endpointPath}`;

        if (cacheErrors && (response.status === 403 || response.status === 404)) {
          this.cache.set(cacheKey, {
            httpStatus: response.status,
            data: null,
            errorCode: rawErrCode,
            errorMessage: rawErrMsg,
            fetchedAtMs,
            expiresAtMs: fetchedAtMs + DADOS_FUTEBOL_TTL_MS.planProbe,
            endpoint: endpointPath,
          });
          this.persistDiskCache();
        }

        // If we had stale cached valid data and hit 429/5xx, return stale gracefully
        if (cached && cached.httpStatus >= 200 && cached.httpStatus < 300) {
          return {
            httpStatus: cached.httpStatus,
            ok: true,
            data: cached.data as T,
            errorCode: rawErrCode,
            errorMessage: rawErrMsg,
            fromCache: true,
            fetchedAtMs: cached.fetchedAtMs,
            rateLimitLimit: this.lastRateLimitLimit,
            rateLimitRemaining: this.lastRateLimitRemaining,
          };
        }

        return {
          httpStatus: response.status,
          ok: false,
          data: null,
          errorCode: rawErrCode,
          errorMessage: rawErrMsg,
          fromCache: false,
          fetchedAtMs,
          rateLimitLimit: this.lastRateLimitLimit,
          rateLimitRemaining: this.lastRateLimitRemaining,
        };
      } catch (err) {
        const msg = redactSecret(
          err instanceof Error ? err.message : 'Erro de rede na API Dados Futebol.',
          token
        );
        if (cached && cached.httpStatus >= 200 && cached.httpStatus < 300) {
          return {
            httpStatus: cached.httpStatus,
            ok: true,
            data: cached.data as T,
            errorCode: 'NETWORK_ERROR',
            errorMessage: msg,
            fromCache: true,
            fetchedAtMs: cached.fetchedAtMs,
            rateLimitLimit: this.lastRateLimitLimit,
            rateLimitRemaining: this.lastRateLimitRemaining,
          };
        }
        return {
          httpStatus: 0,
          ok: false,
          data: null,
          errorCode: 'NETWORK_ERROR',
          errorMessage: msg,
          fromCache: false,
          fetchedAtMs: Date.now(),
          rateLimitLimit: this.lastRateLimitLimit,
          rateLimitRemaining: this.lastRateLimitRemaining,
        };
      } finally {
        this.inflight.delete(cacheKey);
      }
    })();

    this.inflight.set(cacheKey, run as Promise<FetchEnvelope<unknown>>);
    return run;
  }

  /**
   * Builds the current 2026 season overview strictly from confirmed Free-plan endpoints:
   * - /v1/campeonatos?temporada=2026
   * - /v1/campeonatos/{serieAId}/tabela
   * - /v1/campeonatos/{serieAId}/rodadas
   * - /v1/partidas/ao-vivo
   * Never mixes historical 2022–2024 API-Football data and never calls 403-blocked endpoints repeatedly.
   */
  async getCurrentOverview(options?: {
    forceRefresh?: boolean;
    includeLive?: boolean;
  }): Promise<FootballOverviewPayload> {
    const includeLive = Boolean(options?.includeLive);
    const allowForce = Boolean(options?.forceRefresh) && this.canRunManualRefresh();
    if (allowForce) {
      this.markManualRefresh();
    }

    const nowIso = new Date().toISOString();
    const endpointsUsed: string[] = [];

    if (!this.getToken()) {
      return {
        status: 'unavailable',
        sourceProvider: 'dados-futebol',
        sourceLabel: 'API Dados Futebol (Plano Gratuito)',
        isHistoricalArchive: false,
        club: null,
        activeSeason: null,
        availableSeasons: [],
        planLimitationNote: null,
        competitionLimitations: [],
        competitions: [],
        upcomingFixtures: [],
        recentResults: [],
        allFixtures: [],
        live: {
          isLive: false,
          fixture: null,
          events: [],
          stats: [],
          lineups: { spfc: null, opponent: null },
          message: 'Token da API Dados Futebol não configurado no backend.',
          freePlanDetailsLimited: true,
          detailsLimitationNote: LIVE_DETAILS_FREE_PLAN_NOTE,
        },
        spfcPrimaryStanding: null,
        message: 'Variável DADOS_FUTEBOL_TOKEN não configurada no backend.',
        meta: {
          fromCache: false,
          fetchedAtIso: nowIso,
          requestsRemaining: this.lastRateLimitRemaining,
          requestsLimit: this.lastRateLimitLimit,
          sessionUpstreamCalls: this.sessionUpstreamCalls,
          endpointsUsed: [],
        },
      };
    }

    // 1. Discover 2026 competitions dynamically
    const compsRes = await this.requestEndpoint<DadosFutebolRawCompetition[]>(
      'competitions_2026',
      '/campeonatos?temporada=2026',
      DADOS_FUTEBOL_TTL_MS.competitions,
      { forceRefresh: allowForce }
    );
    endpointsUsed.push('/v1/campeonatos?temporada=2026');

    if (!compsRes.ok || !Array.isArray(compsRes.data)) {
      return {
        status: 'unavailable',
        sourceProvider: 'dados-futebol',
        sourceLabel: 'API Dados Futebol (Plano Gratuito)',
        isHistoricalArchive: false,
        club: null,
        activeSeason: null,
        availableSeasons: [],
        planLimitationNote: null,
        competitionLimitations: [],
        competitions: [],
        upcomingFixtures: [],
        recentResults: [],
        allFixtures: [],
        live: {
          isLive: false,
          fixture: null,
          events: [],
          stats: [],
          lineups: { spfc: null, opponent: null },
          message: compsRes.errorMessage ?? 'Falha ao consultar competições atuais.',
          freePlanDetailsLimited: true,
          detailsLimitationNote: LIVE_DETAILS_FREE_PLAN_NOTE,
        },
        spfcPrimaryStanding: null,
        message:
          compsRes.errorMessage ??
          'Não foi possível consultar as competições de 2026 na API Dados Futebol.',
        meta: {
          fromCache: compsRes.fromCache,
          fetchedAtIso: new Date(compsRes.fetchedAtMs).toISOString(),
          requestsRemaining: this.lastRateLimitRemaining,
          requestsLimit: this.lastRateLimitLimit,
          sessionUpstreamCalls: this.sessionUpstreamCalls,
          endpointsUsed,
        },
      };
    }

    const serieA = compsRes.data.find((c) => c.slug === 'brasileirao-serie-a') ?? null;
    const copaDoBrasil = compsRes.data.find((c) => c.slug === 'copa-do-brasil') ?? null;
    const activeSeason = Number(serieA?.temporada ?? copaDoBrasil?.temporada ?? 2026) || 2026;
    const serieAFinished = isDadosFutebolCompetitionFinished(serieA);
    const copaFinished = isDadosFutebolCompetitionFinished(copaDoBrasil);
    const serieAStandingsTtl = serieAFinished
      ? DADOS_FUTEBOL_TTL_MS.completedSeason
      : DADOS_FUTEBOL_TTL_MS.standings;
    const serieARoundsTtl = serieAFinished
      ? DADOS_FUTEBOL_TTL_MS.completedSeason
      : DADOS_FUTEBOL_TTL_MS.rounds;

    // 2. Fetch Brasileirão Série A standings & rounds sequentially (24h TTL when finished)
    let standingsRes: FetchEnvelope<DadosFutebolRawStandingData> | null = null;
    let roundsRes: FetchEnvelope<DadosFutebolRawRound[]> | null = null;

    if (serieA) {
      standingsRes = await this.requestEndpoint<DadosFutebolRawStandingData>(
        `standings_${serieA.id}`,
        `/campeonatos/${serieA.id}/tabela`,
        serieAStandingsTtl,
        { forceRefresh: allowForce && !serieAFinished }
      );
      endpointsUsed.push(`/v1/campeonatos/${serieA.id}/tabela`);

      roundsRes = await this.requestEndpoint<DadosFutebolRawRound[]>(
        `rounds_${serieA.id}`,
        `/campeonatos/${serieA.id}/rodadas`,
        serieARoundsTtl,
        { forceRefresh: allowForce && !serieAFinished }
      );
      endpointsUsed.push(`/v1/campeonatos/${serieA.id}/rodadas`);
    }

    // 3. Check authorized Free-plan live matches endpoint (frequent ONLY when scope=live)
    const liveTtl = includeLive
      ? DADOS_FUTEBOL_TTL_MS.liveIdle
      : serieAFinished
        ? DADOS_FUTEBOL_TTL_MS.livePassive
        : DADOS_FUTEBOL_TTL_MS.standings;

    const liveRes = await this.requestEndpoint<DadosFutebolRawMatch[]>(
      'live_matches',
      '/partidas/ao-vivo',
      liveTtl,
      { forceRefresh: allowForce && includeLive }
    );
    endpointsUsed.push('/v1/partidas/ao-vivo');

    const mappedStandings = mapDadosFutebolStandings(standingsRes?.ok ? standingsRes.data : null);
    const mappedRounds =
      serieA && roundsRes?.ok && Array.isArray(roundsRes.data)
        ? mapDadosFutebolRoundFixtures(roundsRes.data, {
            id: serieA.id,
            name: serieA.nome,
            season: activeSeason,
          })
        : { fixtures: [], detectedSpfcTeam: null };

    const spfcTeam = mappedStandings.detectedSpfcTeam ?? mappedRounds.detectedSpfcTeam;
    const club: FootballClubInfo | null = spfcTeam
      ? {
          id: spfcTeam.id,
          name: spfcTeam.nome,
          code: spfcTeam.sigla ?? 'SAO',
          country: 'Brasil',
          founded: 1930,
          venueName: 'MorumBIS',
          venueCity: 'São Paulo',
        }
      : null;

    const partitioned = partitionDadosFutebolFixtures(mappedRounds.fixtures);
    const liveData = liveRes.ok && Array.isArray(liveRes.data)
      ? mapDadosFutebolLive(liveRes.data)
      : {
          isLive: false,
          fixture: null,
          events: [],
          stats: [],
          lineups: { spfc: null, opponent: null },
          message:
            liveRes.errorMessage ??
            'Não foi possível verificar partidas ao vivo na API Dados Futebol.',
          freePlanDetailsLimited: true,
          detailsLimitationNote: LIVE_DETAILS_FREE_PLAN_NOTE,
        };

    const competitions: FootballCompetitionInfo[] = [];
    const competitionLimitations: FootballCompetitionLimitation[] = [];

    if (serieA) {
      competitions.push({
        id: serieA.id,
        name: serieA.nome,
        type: serieA.tipo === 'pontos-corridos' ? 'Pontos corridos' : serieA.tipo,
        country: 'Brasil',
        season: activeSeason,
        hasStandings: true,
        hasEvents: false,
        hasStatistics: false,
        hasLineups: false,
        isFinished: serieAFinished,
        accessStatus: 'authorized',
        accessNote: null,
      });
    }

    if (copaDoBrasil) {
      competitions.push({
        id: copaDoBrasil.id,
        name: copaDoBrasil.nome,
        type: copaDoBrasil.tipo === 'mata-mata' ? 'Mata-mata' : copaDoBrasil.tipo,
        country: 'Brasil',
        season: activeSeason,
        hasStandings: false,
        hasEvents: false,
        hasStatistics: false,
        hasLineups: false,
        isFinished: copaFinished,
        accessStatus: 'plan_restricted',
        accessNote: COPA_DO_BRASIL_FREE_PLAN_NOTE,
      });
      competitionLimitations.push({
        competitionId: copaDoBrasil.id,
        competitionName: copaDoBrasil.nome,
        season: activeSeason,
        note: COPA_DO_BRASIL_FREE_PLAN_NOTE,
      });
    }

    const spfcPrimaryStanding =
      serieA && mappedStandings.spfcRow
        ? {
            leagueId: serieA.id,
            leagueName: serieA.nome,
            season: activeSeason,
            position: mappedStandings.spfcRow.position,
            points: mappedStandings.spfcRow.points,
            played: mappedStandings.spfcRow.played,
          }
        : null;

    const isSeasonEnded =
      serieAFinished && partitioned.upcoming.length === 0 && !liveData.isLive;

    const allFromCache =
      compsRes.fromCache &&
      (standingsRes ? standingsRes.fromCache : true) &&
      (roundsRes ? roundsRes.fromCache : true) &&
      liveRes.fromCache;

    const latestFetchedMs = Math.max(
      compsRes.fetchedAtMs,
      standingsRes?.fetchedAtMs ?? 0,
      roundsRes?.fetchedAtMs ?? 0,
      liveRes.fetchedAtMs
    );

    return {
      status: 'ready',
      sourceProvider: 'dados-futebol',
      sourceLabel: 'API Dados Futebol (Plano Gratuito)',
      isHistoricalArchive: false,
      isSeasonEnded,
      club,
      activeSeason,
      availableSeasons: [activeSeason],
      planLimitationNote:
        'Plano gratuito da API Dados Futebol: Brasileirão Série A 2026 (encerrado · cache de 24h para classificação e rodadas) e placar ao vivo (/v1/partidas/ao-vivo) liberados. Fases/partidas da Copa do Brasil 2026, Paulistão, Libertadores e detalhes ao vivo (lances, estatísticas e escalações) exigem plano pago e não são simulados.',
      competitionLimitations,
      competitions,
      upcomingFixtures: partitioned.upcoming,
      recentResults: partitioned.recent,
      allFixtures: partitioned.all,
      live: liveData,
      spfcPrimaryStanding,
      message: isSeasonEnded
        ? `Temporada ${activeSeason} (encerrada) carregada via API Dados Futebol (${partitioned.all.length} partidas finais do São Paulo FC no Brasileirão Série A).`
        : `Temporada ${activeSeason} carregada via API Dados Futebol (${partitioned.all.length} partidas do São Paulo FC no Brasileirão Série A).`,
      meta: {
        fromCache: allFromCache,
        fetchedAtIso: new Date(latestFetchedMs || Date.now()).toISOString(),
        requestsRemaining: this.lastRateLimitRemaining,
        requestsLimit: this.lastRateLimitLimit,
        sessionUpstreamCalls: this.sessionUpstreamCalls,
        endpointsUsed,
      },
    };
  }

  /**
   * Returns 2026 standings for an authorized Free-plan competition (reuses cached /tabela payload).
   */
  async getCurrentStandings(
    competitionId: number,
    options?: { forceRefresh?: boolean }
  ): Promise<FootballStandingsPayload> {
    const allowForce = Boolean(options?.forceRefresh) && this.canRunManualRefresh();
    if (allowForce) {
      this.markManualRefresh();
    }

    const compsRes = await this.requestEndpoint<DadosFutebolRawCompetition[]>(
      'competitions_2026',
      '/campeonatos?temporada=2026',
      DADOS_FUTEBOL_TTL_MS.competitions
    );
    const comps = Array.isArray(compsRes.data) ? compsRes.data : [];
    const comp = comps.find((c) => c.id === competitionId) ?? null;

    if (!comp) {
      return {
        status: 'unavailable',
        sourceProvider: 'dados-futebol',
        sourceLabel: 'API Dados Futebol (Plano Gratuito)',
        isHistoricalArchive: false,
        leagueId: competitionId,
        leagueName: `Competição ${competitionId}`,
        season: 2026,
        hasStandings: false,
        groups: [],
        message: 'Competição não disponível no plano gratuito da API Dados Futebol para 2026.',
        meta: {
          fromCache: compsRes.fromCache,
          fetchedAtIso: new Date(compsRes.fetchedAtMs).toISOString(),
          requestsRemaining: this.lastRateLimitRemaining,
          requestsLimit: this.lastRateLimitLimit,
          sessionUpstreamCalls: this.sessionUpstreamCalls,
          endpointsUsed: ['/v1/campeonatos?temporada=2026'],
        },
      };
    }

    const season = Number(comp.temporada) || 2026;

    if (comp.slug === 'copa-do-brasil' || comp.tipo === 'mata-mata') {
      return {
        status: 'ready',
        sourceProvider: 'dados-futebol',
        sourceLabel: 'API Dados Futebol (Plano Gratuito)',
        isHistoricalArchive: false,
        leagueId: comp.id,
        leagueName: comp.nome,
        season,
        hasStandings: false,
        groups: [],
        message: COPA_DO_BRASIL_FREE_PLAN_NOTE,
        meta: {
          fromCache: true,
          fetchedAtIso: new Date(compsRes.fetchedAtMs).toISOString(),
          requestsRemaining: this.lastRateLimitRemaining,
          requestsLimit: this.lastRateLimitLimit,
          sessionUpstreamCalls: this.sessionUpstreamCalls,
          endpointsUsed: [],
        },
      };
    }

    const compFinished = isDadosFutebolCompetitionFinished(comp);
    const standingsTtl = compFinished
      ? DADOS_FUTEBOL_TTL_MS.completedSeason
      : DADOS_FUTEBOL_TTL_MS.standings;

    const standingsRes = await this.requestEndpoint<DadosFutebolRawStandingData>(
      `standings_${comp.id}`,
      `/campeonatos/${comp.id}/tabela`,
      standingsTtl,
      { forceRefresh: allowForce && !compFinished }
    );

    if (!standingsRes.ok || !standingsRes.data) {
      return {
        status: 'unavailable',
        sourceProvider: 'dados-futebol',
        sourceLabel: 'API Dados Futebol (Plano Gratuito)',
        isHistoricalArchive: false,
        leagueId: comp.id,
        leagueName: comp.nome,
        season,
        hasStandings: false,
        groups: [],
        message:
          standingsRes.errorMessage ??
          `Classificação de ${comp.nome} (${season}) indisponível no momento.`,
        meta: {
          fromCache: standingsRes.fromCache,
          fetchedAtIso: new Date(standingsRes.fetchedAtMs).toISOString(),
          requestsRemaining: this.lastRateLimitRemaining,
          requestsLimit: this.lastRateLimitLimit,
          sessionUpstreamCalls: this.sessionUpstreamCalls,
          endpointsUsed: [`/v1/campeonatos/${comp.id}/tabela`],
        },
      };
    }

    const mapped = mapDadosFutebolStandings(standingsRes.data);
    const seasonDisplay = compFinished ? `${season} (encerrada)` : String(season);
    return {
      status: 'ready',
      sourceProvider: 'dados-futebol',
      sourceLabel: 'API Dados Futebol (Plano Gratuito)',
      isHistoricalArchive: false,
      isSeasonEnded: compFinished,
      leagueId: comp.id,
      leagueName: standingsRes.data.campeonato_nome || comp.nome,
      season,
      hasStandings: mapped.groups.length > 0,
      groups: mapped.groups,
      message:
        mapped.groups.length > 0
          ? `Classificação ${compFinished ? 'final' : 'real'} de ${comp.nome} ${seasonDisplay} carregada via API Dados Futebol.`
          : `Nenhuma linha de classificação disponível para ${comp.nome} ${seasonDisplay}.`,
      meta: {
        fromCache: standingsRes.fromCache,
        fetchedAtIso: new Date(standingsRes.fetchedAtMs).toISOString(),
        requestsRemaining: this.lastRateLimitRemaining,
        requestsLimit: this.lastRateLimitLimit,
        sessionUpstreamCalls: this.sessionUpstreamCalls,
        endpointsUsed: [`/v1/campeonatos/${comp.id}/tabela`],
      },
    };
  }

  /**
   * One-shot, disk-cached validation of actual Free plan permissions for Brasileirão 2026,
   * Copa do Brasil 2026, and Ao Vivo. Successful payloads are immediately reused by the cache.
   */
  async validateFreePlanAccess(): Promise<DadosFutebolPlanAccessReport> {
    const checkedAtIso = new Date().toISOString();
    const tokenConfigured = Boolean(this.getToken());
    if (!tokenConfigured) {
      return {
        checkedAtIso,
        tokenConfigured: false,
        upstreamCallsMade: 0,
        rateLimitLimit: null,
        rateLimitRemaining: null,
        endpoints: [],
      };
    }

    const callsBefore = this.sessionUpstreamCalls;
    const endpoints: DadosFutebolEndpointAccessItem[] = [];

    // 1. Campeonatos 2026
    const compsRes = await this.requestEndpoint<DadosFutebolRawCompetition[]>(
      'competitions_2026',
      '/campeonatos?temporada=2026',
      DADOS_FUTEBOL_TTL_MS.competitions
    );
    const comps = Array.isArray(compsRes.data) ? compsRes.data : [];
    const serieA = comps.find((c) => c.slug === 'brasileirao-serie-a') ?? null;
    const copaDoBrasil = comps.find((c) => c.slug === 'copa-do-brasil') ?? null;

    endpoints.push({
      endpoint: '/v1/campeonatos?temporada=2026',
      resourceLabel: 'Lista de campeonatos 2026',
      httpStatus: compsRes.httpStatus || null,
      authorized: compsRes.ok,
      fromCache: compsRes.fromCache,
      rateLimitLimit: compsRes.rateLimitLimit,
      rateLimitRemaining: compsRes.rateLimitRemaining,
      errorCode: compsRes.errorCode,
      errorMessage: compsRes.errorMessage,
      summary: {
        total: comps.length,
        competitions: comps.map((c) => ({
          id: c.id,
          nome: c.nome,
          slug: c.slug,
          temporada: c.temporada,
          tipo: c.tipo,
          status: c.status ?? null,
        })),
      },
    });

    const serieAId = serieA?.id ?? 3;
    const copaId = copaDoBrasil?.id ?? 62;

    // 2. Brasileirão Série A 2026 - Tabela
    const serieATabelaRes = await this.requestEndpoint<DadosFutebolRawStandingData>(
      `standings_${serieAId}`,
      `/campeonatos/${serieAId}/tabela`,
      DADOS_FUTEBOL_TTL_MS.standings
    );
    const serieARows =
      serieATabelaRes.data?.classificacao ??
      serieATabelaRes.data?.grupos?.[0]?.classificacao ??
      [];
    const spfcRow = serieARows.find((r) => isSaoPauloTeam(r.time)) ?? null;

    endpoints.push({
      endpoint: `/v1/campeonatos/${serieAId}/tabela`,
      resourceLabel: 'Brasileirão Série A 2026 — Classificação',
      httpStatus: serieATabelaRes.httpStatus || null,
      authorized: serieATabelaRes.ok,
      fromCache: serieATabelaRes.fromCache,
      rateLimitLimit: serieATabelaRes.rateLimitLimit,
      rateLimitRemaining: serieATabelaRes.rateLimitRemaining,
      errorCode: serieATabelaRes.errorCode,
      errorMessage: serieATabelaRes.errorMessage,
      summary: {
        campeonatoNome: serieATabelaRes.data?.campeonato_nome ?? null,
        temporada: serieATabelaRes.data?.temporada ?? null,
        totalClubes: serieARows.length,
        spfc: spfcRow
          ? {
              posicao: spfcRow.posicao,
              timeId: spfcRow.time.id,
              nome: spfcRow.time.nome,
              pontos: spfcRow.pontos,
              jogos: spfcRow.jogos,
              vitorias: spfcRow.vitorias,
              empates: spfcRow.empates,
              derrotas: spfcRow.derrotas,
              saldo: spfcRow.saldo,
            }
          : null,
      },
    });

    // 3. Brasileirão Série A 2026 - Rodadas (partidas no plano gratuito)
    const serieARodadasRes = await this.requestEndpoint<DadosFutebolRawRound[]>(
      `rounds_${serieAId}`,
      `/campeonatos/${serieAId}/rodadas`,
      DADOS_FUTEBOL_TTL_MS.rounds
    );
    const serieARodadas = Array.isArray(serieARodadasRes.data) ? serieARodadasRes.data : [];
    const serieAPartidas = serieARodadas.flatMap((r) =>
      (r.partidas ?? []).map((p) => ({ ...p, _rodada: r.nome }))
    );
    const spfcSerieA = serieAPartidas.filter(
      (p) => isSaoPauloTeam(p.time_mandante) || isSaoPauloTeam(p.time_visitante)
    );
    const spfcStatusCounts: Record<string, number> = {};
    for (const m of spfcSerieA) {
      spfcStatusCounts[m.status] = (spfcStatusCounts[m.status] ?? 0) + 1;
    }

    endpoints.push({
      endpoint: `/v1/campeonatos/${serieAId}/rodadas`,
      resourceLabel: 'Brasileirão Série A 2026 — Rodadas e Partidas',
      httpStatus: serieARodadasRes.httpStatus || null,
      authorized: serieARodadasRes.ok,
      fromCache: serieARodadasRes.fromCache,
      rateLimitLimit: serieARodadasRes.rateLimitLimit,
      rateLimitRemaining: serieARodadasRes.rateLimitRemaining,
      errorCode: serieARodadasRes.errorCode,
      errorMessage: serieARodadasRes.errorMessage,
      summary: {
        totalRodadas: serieARodadas.length,
        totalPartidas: serieAPartidas.length,
        spfcJogos: spfcSerieA.length,
        spfcPorStatus: spfcStatusCounts,
        ultimosSpfc: spfcSerieA
          .filter((m) => m.status === 'encerrado')
          .slice(-2)
          .map((m) => ({
            id: m.id,
            rodada: m._rodada,
            mandante: m.time_mandante.nome,
            visitante: m.time_visitante.nome,
            placar: `${m.placar_mandante ?? '-'}x${m.placar_visitante ?? '-'}`,
            data: m.data_realizacao,
            estadio: m.estadio,
          })),
        proximosSpfc: spfcSerieA
          .filter((m) => m.status === 'aguardando')
          .slice(0, 2)
          .map((m) => ({
            id: m.id,
            rodada: m._rodada,
            mandante: m.time_mandante.nome,
            visitante: m.time_visitante.nome,
            data: m.data_realizacao,
            hora: m.hora_realizacao,
            estadio: m.estadio,
          })),
      },
    });

    // 4. Copa do Brasil 2026 - Rodadas (endpoint gratuito)
    const copaRodadasRes = await this.requestEndpoint<DadosFutebolRawRound[]>(
      `rounds_${copaId}`,
      `/campeonatos/${copaId}/rodadas`,
      DADOS_FUTEBOL_TTL_MS.rounds
    );
    const copaRodadas = Array.isArray(copaRodadasRes.data) ? copaRodadasRes.data : [];
    const copaPartidas = copaRodadas.flatMap((r) => r.partidas ?? []);
    const spfcCopa = copaPartidas.filter(
      (p) => isSaoPauloTeam(p.time_mandante) || isSaoPauloTeam(p.time_visitante)
    );

    endpoints.push({
      endpoint: `/v1/campeonatos/${copaId}/rodadas`,
      resourceLabel: 'Copa do Brasil 2026 — Rodadas',
      httpStatus: copaRodadasRes.httpStatus || null,
      authorized: copaRodadasRes.ok,
      fromCache: copaRodadasRes.fromCache,
      rateLimitLimit: copaRodadasRes.rateLimitLimit,
      rateLimitRemaining: copaRodadasRes.rateLimitRemaining,
      errorCode: copaRodadasRes.errorCode,
      errorMessage: copaRodadasRes.errorMessage,
      summary: {
        totalRodadas: copaRodadas.length,
        totalPartidas: copaPartidas.length,
        spfcJogos: spfcCopa.length,
      },
    });

    // 5. Copa do Brasil 2026 - Fases (validar autorização real no plano Free)
    const copaFasesRes = await this.requestEndpoint<unknown>(
      `probe_fases_${copaId}`,
      `/campeonatos/${copaId}/fases`,
      DADOS_FUTEBOL_TTL_MS.planProbe,
      { cacheErrors: true }
    );
    endpoints.push({
      endpoint: `/v1/campeonatos/${copaId}/fases`,
      resourceLabel: 'Copa do Brasil 2026 — Fases eliminatórias',
      httpStatus: copaFasesRes.httpStatus || null,
      authorized: copaFasesRes.ok,
      fromCache: copaFasesRes.fromCache,
      rateLimitLimit: copaFasesRes.rateLimitLimit,
      rateLimitRemaining: copaFasesRes.rateLimitRemaining,
      errorCode: copaFasesRes.errorCode,
      errorMessage: copaFasesRes.errorMessage,
      summary: {
        hasData: Array.isArray(copaFasesRes.data)
          ? copaFasesRes.data.length
          : Boolean(copaFasesRes.data),
      },
    });

    // 6. Copa do Brasil 2026 - Partidas (validar autorização real no plano Free)
    const copaPartidasRes = await this.requestEndpoint<unknown>(
      `probe_partidas_${copaId}`,
      `/campeonatos/${copaId}/partidas`,
      DADOS_FUTEBOL_TTL_MS.planProbe,
      { cacheErrors: true }
    );
    endpoints.push({
      endpoint: `/v1/campeonatos/${copaId}/partidas`,
      resourceLabel: 'Copa do Brasil 2026 — Partidas diretas',
      httpStatus: copaPartidasRes.httpStatus || null,
      authorized: copaPartidasRes.ok,
      fromCache: copaPartidasRes.fromCache,
      rateLimitLimit: copaPartidasRes.rateLimitLimit,
      rateLimitRemaining: copaPartidasRes.rateLimitRemaining,
      errorCode: copaPartidasRes.errorCode,
      errorMessage: copaPartidasRes.errorMessage,
      summary: {
        hasData: Array.isArray(copaPartidasRes.data)
          ? copaPartidasRes.data.length
          : Boolean(copaPartidasRes.data),
      },
    });

    // 7. Partidas Ao Vivo (validar acesso real no plano Free)
    const liveRes = await this.requestEndpoint<DadosFutebolRawMatch[]>(
      'live_matches',
      '/partidas/ao-vivo',
      DADOS_FUTEBOL_TTL_MS.liveIdle
    );
    const liveMatches = Array.isArray(liveRes.data) ? liveRes.data : [];
    const spfcLive = liveMatches.find(
      (m) => isSaoPauloTeam(m.time_mandante) || isSaoPauloTeam(m.time_visitante)
    );

    endpoints.push({
      endpoint: '/v1/partidas/ao-vivo',
      resourceLabel: 'Partidas ao vivo',
      httpStatus: liveRes.httpStatus || null,
      authorized: liveRes.ok,
      fromCache: liveRes.fromCache,
      rateLimitLimit: liveRes.rateLimitLimit,
      rateLimitRemaining: liveRes.rateLimitRemaining,
      errorCode: liveRes.errorCode,
      errorMessage: liveRes.errorMessage,
      summary: {
        totalAoVivo: liveMatches.length,
        spfcAoVivo: spfcLive
          ? {
              id: spfcLive.id,
              mandante: spfcLive.time_mandante.nome,
              visitante: spfcLive.time_visitante.nome,
              placar: `${spfcLive.placar_mandante ?? 0}x${spfcLive.placar_visitante ?? 0}`,
              campeonato: spfcLive.campeonato?.nome ?? null,
            }
          : null,
      },
    });

    return {
      checkedAtIso,
      tokenConfigured: true,
      upstreamCallsMade: this.sessionUpstreamCalls - callsBefore,
      rateLimitLimit: this.lastRateLimitLimit,
      rateLimitRemaining: this.lastRateLimitRemaining,
      endpoints,
    };
  }
}

export const dadosFutebolProvider = new DadosFutebolProvider();
