import { apiFetch } from '../config/api';
import type { AgendaConfirmationLevel } from '../types/agenda';
import type {
  Competition2027DetailPayload,
  Competition2027Id,
  CompetitionAvailabilityStatus,
  CompetitionMatch2027,
  CompetitionMatch2027DetailPayload,
  Competitions2027OverviewPayload,
  CompetitionStandingsBlock2027,
  StandingsMatchStatus2027,
  TiebreakCriterionId2027,
} from '../types/competitions2027';

export type CompetitionsFetchFn = (
  endpointPath: string,
  init?: RequestInit
) => Promise<Response>;

export interface ConditionalFetchResult<T> {
  payload: T;
  etag: string | null;
  fromNotModified: boolean;
  fromMemoryCache: boolean;
}

interface CacheEntry<T> {
  payload: T;
  etag: string | null;
  fetchedAtMs: number;
}

const OVERVIEW_CACHE_KEY = 'overview';

function detailCacheKey(competitionId: Competition2027Id): string {
  return `detail:${competitionId}`;
}

function matchCacheKey(matchId: string): string {
  return `match:${matchId}`;
}

export function isStrictBffCompetitionsPath(endpointPath: string): boolean {
  return endpointPath.startsWith('/api/competitions/2027');
}

/**
 * Pure client-side BFF fetcher for 2027 Competitions.
 * - Consumes strictly `/api/competitions/2027*` BFF routes (zero direct external API calls).
 * - Stores ETag per resource and sends `If-None-Match` on refresh/revalidation.
 * - Handles HTTP 304 Not Modified without losing cached data or failing JSON parsing.
 * - Deduplicates concurrent in-flight requests per cache key.
 */
export class Competitions2027Client {
  private readonly fetchFn: CompetitionsFetchFn;
  private readonly cache = new Map<string, CacheEntry<unknown>>();
  private readonly inflight = new Map<string, Promise<ConditionalFetchResult<unknown>>>();

  constructor(fetchFn: CompetitionsFetchFn = apiFetch) {
    this.fetchFn = fetchFn;
  }

  clearCache(): void {
    this.cache.clear();
    this.inflight.clear();
  }

  getCachedOverview(): Competitions2027OverviewPayload | null {
    return (this.cache.get(OVERVIEW_CACHE_KEY)?.payload as Competitions2027OverviewPayload) ?? null;
  }

  getCachedCompetitionDetail(
    competitionId: Competition2027Id
  ): Competition2027DetailPayload | null {
    return (
      (this.cache.get(detailCacheKey(competitionId))?.payload as Competition2027DetailPayload) ??
      null
    );
  }

  getCachedMatchDetail(matchId: string): CompetitionMatch2027DetailPayload | null {
    return (
      (this.cache.get(matchCacheKey(matchId))?.payload as CompetitionMatch2027DetailPayload) ?? null
    );
  }

  async fetchOverview(options?: {
    forceRefresh?: boolean;
  }): Promise<ConditionalFetchResult<Competitions2027OverviewPayload>> {
    const forceRefresh = Boolean(options?.forceRefresh);
    const endpoint = forceRefresh
      ? '/api/competitions/2027?refresh=1'
      : '/api/competitions/2027';
    return this.fetchResource<Competitions2027OverviewPayload>(
      OVERVIEW_CACHE_KEY,
      endpoint,
      forceRefresh,
      'Não foi possível consultar a Central de Competições 2027.'
    );
  }

  async fetchCompetitionDetail(
    competitionId: Competition2027Id,
    options?: { forceRefresh?: boolean }
  ): Promise<ConditionalFetchResult<Competition2027DetailPayload>> {
    const forceRefresh = Boolean(options?.forceRefresh);
    const encodedId = encodeURIComponent(competitionId);
    const endpoint = forceRefresh
      ? `/api/competitions/2027/${encodedId}?refresh=1`
      : `/api/competitions/2027/${encodedId}`;
    return this.fetchResource<Competition2027DetailPayload>(
      detailCacheKey(competitionId),
      endpoint,
      forceRefresh,
      'Não foi possível consultar os detalhes desta competição de 2027.'
    );
  }

  async fetchMatchDetail(
    matchId: string,
    options?: { forceRefresh?: boolean }
  ): Promise<ConditionalFetchResult<CompetitionMatch2027DetailPayload>> {
    const forceRefresh = Boolean(options?.forceRefresh);
    const encodedMatchId = encodeURIComponent(matchId);
    const endpoint = forceRefresh
      ? `/api/competitions/2027/matches/${encodedMatchId}?refresh=1`
      : `/api/competitions/2027/matches/${encodedMatchId}`;
    return this.fetchResource<CompetitionMatch2027DetailPayload>(
      matchCacheKey(matchId),
      endpoint,
      forceRefresh,
      'Não foi possível consultar os detalhes desta partida de 2027.'
    );
  }

  private async fetchResource<T>(
    cacheKey: string,
    endpointPath: string,
    forceRefresh: boolean,
    fallbackErrorMessage: string
  ): Promise<ConditionalFetchResult<T>> {
    if (!isStrictBffCompetitionsPath(endpointPath)) {
      throw new Error('Rota inválida para consulta de competições 2027.');
    }

    const existing = this.cache.get(cacheKey) as CacheEntry<T> | undefined;
    if (!forceRefresh && existing) {
      return {
        payload: existing.payload,
        etag: existing.etag,
        fromNotModified: false,
        fromMemoryCache: true,
      };
    }

    const pendingKey = forceRefresh ? `${cacheKey}:refresh` : cacheKey;
    const inflightPromise = this.inflight.get(pendingKey);
    if (inflightPromise) {
      return inflightPromise as Promise<ConditionalFetchResult<T>>;
    }

    const headers: Record<string, string> = {};
    if (existing?.etag) {
      headers['If-None-Match'] = existing.etag;
    }

    const requestPromise = (async (): Promise<ConditionalFetchResult<T>> => {
      try {
        const response = await this.fetchFn(endpointPath, {
          method: 'GET',
          headers,
        });

        const responseEtag = response.headers.get('etag') ?? existing?.etag ?? null;

        if (response.status === 304) {
          if (existing) {
            this.cache.set(cacheKey, {
              payload: existing.payload,
              etag: responseEtag,
              fetchedAtMs: Date.now(),
            });
            return {
              payload: existing.payload,
              etag: responseEtag,
              fromNotModified: true,
              fromMemoryCache: false,
            };
          }
          // Fallback retry without If-None-Match if browser returned 304 without cached body
          const retryRes = await this.fetchFn(endpointPath, { method: 'GET' });
          if (!retryRes.ok) {
            throw new Error(`${fallbackErrorMessage} (HTTP ${retryRes.status})`);
          }
          const retryPayload = (await retryRes.json()) as T;
          const retryEtag = retryRes.headers.get('etag');
          this.cache.set(cacheKey, {
            payload: retryPayload,
            etag: retryEtag,
            fetchedAtMs: Date.now(),
          });
          return {
            payload: retryPayload,
            etag: retryEtag,
            fromNotModified: false,
            fromMemoryCache: false,
          };
        }

        if (!response.ok) {
          let serverMessage: string | null = null;
          try {
            const errorJson = (await response.json()) as { message?: unknown };
            if (typeof errorJson.message === 'string' && errorJson.message.trim().length > 0) {
              serverMessage = errorJson.message.trim();
            }
          } catch {
            // Ignore non-JSON error body
          }
          throw new Error(serverMessage ?? `${fallbackErrorMessage} (HTTP ${response.status})`);
        }

        const payload = (await response.json()) as T;
        this.cache.set(cacheKey, {
          payload,
          etag: responseEtag,
          fetchedAtMs: Date.now(),
        });

        return {
          payload,
          etag: responseEtag,
          fromNotModified: false,
          fromMemoryCache: false,
        };
      } finally {
        this.inflight.delete(pendingKey);
      }
    })();

    this.inflight.set(pendingKey, requestPromise as Promise<ConditionalFetchResult<unknown>>);

    return requestPromise;
  }
}

export const sharedCompetitions2027Client = new Competitions2027Client();

export interface AvailabilityStatusMeta {
  label: string;
  shortLabel: string;
  toneClass: string;
  description: string;
}

export function getAvailabilityStatusMeta(
  status: CompetitionAvailabilityStatus
): AvailabilityStatusMeta {
  switch (status) {
    case 'standings_available':
      return {
        label: 'Classificação disponível',
        shortLabel: 'Classificação ativa',
        toneClass: 'text-emerald-400',
        description: 'Resultados oficiais já permitem exibir tabela calculada para 2027.',
      };
    case 'results_available':
      return {
        label: 'Resultados disponíveis',
        shortLabel: 'Resultados ativos',
        toneClass: 'text-emerald-300',
        description: 'Há resultados encerrados registrados para esta competição em 2027.',
      };
    case 'fixtures_available':
      return {
        label: 'Jogos confirmados',
        shortLabel: 'Jogos confirmados',
        toneClass: 'text-sky-300',
        description: 'Partidas oficialmente confirmadas com data e horário definidos.',
      };
    case 'partially_available':
      return {
        label: 'Parcialmente disponível',
        shortLabel: 'Parcial',
        toneClass: 'text-amber-300',
        description: 'Confrontos oficiais divulgados; datas, horários ou resultados ainda pendentes.',
      };
    case 'not_started':
      return {
        label: 'Ainda não iniciada',
        shortLabel: 'Não iniciada',
        toneClass: 'text-zinc-400',
        description: 'Apenas a janela oficial do calendário foi divulgada até o momento.',
      };
    case 'unavailable':
    default:
      return {
        label: 'Temporariamente indisponível',
        shortLabel: 'Indisponível',
        toneClass: 'text-zinc-400',
        description: 'Não foi possível obter os dados desta competição no momento.',
      };
  }
}

export interface MatchStatusMeta {
  label: string;
  toneClass: string;
  hasScore: boolean;
}

export function getMatchStatusMeta(
  matchStatus: StandingsMatchStatus2027,
  confirmationLevel: AgendaConfirmationLevel
): MatchStatusMeta {
  switch (matchStatus) {
    case 'live':
      return {
        label: 'Em andamento',
        toneClass: 'text-[#E10600]',
        hasScore: true,
      };
    case 'finished':
      return {
        label: 'Encerrado',
        toneClass: 'text-emerald-400',
        hasScore: true,
      };
    case 'walkover':
      return {
        label: 'Encerrado (W.O. oficial)',
        toneClass: 'text-emerald-400',
        hasScore: true,
      };
    case 'postponed':
      return {
        label: 'Adiado',
        toneClass: 'text-amber-300',
        hasScore: false,
      };
    case 'suspended':
      return {
        label: 'Suspenso',
        toneClass: 'text-amber-300',
        hasScore: false,
      };
    case 'cancelled':
      return {
        label: 'Cancelado',
        toneClass: 'text-zinc-400',
        hasScore: false,
      };
    case 'scheduled':
      return {
        label:
          confirmationLevel === 'confirmed'
            ? 'Jogo futuro · Confirmado'
            : confirmationLevel === 'partial'
              ? 'Jogo futuro · Data a definir'
              : 'Jogo futuro · Pendente',
        toneClass: confirmationLevel === 'confirmed' ? 'text-sky-300' : 'text-amber-300',
        hasScore: false,
      };
    case 'unknown':
    default:
      return {
        label: 'Status ainda não divulgado',
        toneClass: 'text-zinc-400',
        hasScore: false,
      };
  }
}

export function formatCompetitionDatePtBr(dateIso: string | null): string {
  if (!dateIso) {
    return 'A definir';
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!match) {
    return dateIso;
  }
  const [, yyyy, mm, dd] = match;
  return `${dd}/${mm}/${yyyy}`;
}

export function formatWinRatePtBr(winRatePercent: number | null): string {
  if (winRatePercent === null || !Number.isFinite(winRatePercent)) {
    return '—';
  }
  return `${winRatePercent.toFixed(1).replace('.', ',')}%`;
}

export function formatGoalDiff2027(goalDifference: number): string {
  if (goalDifference > 0) {
    return `+${goalDifference}`;
  }
  return String(goalDifference);
}

export function getStandingsUnavailableMessage(
  standings: CompetitionStandingsBlock2027 | null | undefined,
  competitionShortName?: string
): string {
  if (standings?.reasonUnavailable && standings.reasonUnavailable.trim().length > 0) {
    return standings.reasonUnavailable;
  }
  const suffix = competitionShortName ? ` (${competitionShortName})` : '';
  return `A classificação${suffix} ainda não está disponível. Os jogos desta competição ainda não possuem resultados suficientes.`;
}

export function hasProvisionalStandingsWarning(
  standings: CompetitionStandingsBlock2027 | null | undefined
): boolean {
  if (!standings || !standings.available) {
    return false;
  }
  return (
    !standings.isOfficialDefinitive ||
    !standings.tiebreakAudit.officialRegulationValidated ||
    standings.tiebreakAudit.unresolvedTiesOverall.length > 0 ||
    standings.tiebreakAudit.unavailableCriteria.length > 0
  );
}

export function formatTiebreakCriterionPtBr(criterion: TiebreakCriterionId2027): string {
  switch (criterion) {
    case 'points':
      return 'Pontos';
    case 'wins':
      return 'Vitórias';
    case 'goal_difference':
      return 'Saldo de gols';
    case 'goals_for':
      return 'Gols pró';
    case 'goals_against_asc':
      return 'Menos gols sofridos';
    case 'head_to_head_points':
      return 'Confronto direto (pontos)';
    case 'head_to_head_goal_difference':
      return 'Confronto direto (saldo)';
    case 'head_to_head_goals_for':
      return 'Confronto direto (gols)';
    case 'fewest_red_cards':
      return 'Menos cartões vermelhos';
    case 'fewest_yellow_cards':
      return 'Menos cartões amarelos';
    default:
      return criterion;
  }
}

export function formatMatchVenue2027(match: CompetitionMatch2027): string {
  if (match.fieldStatus.venue === 'confirmed' && match.venueName) {
    return match.venueCity ? `${match.venueName} · ${match.venueCity}` : match.venueName;
  }
  if (match.venueName) {
    return match.venueCity ? `${match.venueName} · ${match.venueCity}` : match.venueName;
  }
  return 'Ainda não divulgado';
}

export function formatDataSourceTypePtBr(match: CompetitionMatch2027): string {
  switch (match.dataSourceType) {
    case 'official_primary':
      return match.officialSource
        ? `Fonte oficial primária (${match.officialSource.organization})`
        : 'Fonte oficial primária';
    case 'official_plus_dados_futebol':
      return match.officialSource
        ? `Oficial (${match.officialSource.organization}) + Dados Futebol`
        : 'Oficial + Dados Futebol';
    case 'dados_futebol':
    default:
      return 'API Dados Futebol (2027)';
  }
}
