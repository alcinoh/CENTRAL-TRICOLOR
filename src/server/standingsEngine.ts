import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  CLUB_REGISTRY_SEED,
  normalizeClubLookupText,
  resolveClubFromRegistry,
  type ClubRegistryEntry,
} from '../config/clubRegistrySeed';
import {
  parseDadosFutebolKickoffIso,
  type DadosFutebolRawRound,
  type DadosFutebolRawStandingData,
} from './dadosFutebolProvider';

export type StandingsMatchStatus =
  | 'finished'
  | 'walkover'
  | 'scheduled'
  | 'live'
  | 'postponed'
  | 'suspended'
  | 'cancelled'
  | 'unknown';

export type MatchExclusionReason =
  | 'not_started'
  | 'in_progress'
  | 'postponed'
  | 'suspended'
  | 'cancelled_or_annulled'
  | 'missing_or_invalid_score'
  | 'unreliable_score'
  | 'unconfirmed_walkover'
  | 'incomplete_walkover_info'
  | 'invalid_teams'
  | 'unknown_status';

export type FormOutcome = 'V' | 'E' | 'D';

export type TiebreakCriterionId =
  | 'points'
  | 'wins'
  | 'goal_difference'
  | 'goals_for'
  | 'goals_against_asc'
  | 'head_to_head_points'
  | 'head_to_head_goal_difference'
  | 'head_to_head_goals_for'
  | 'fewest_red_cards'
  | 'fewest_yellow_cards';

export interface StandingsTeamRef {
  canonicalId?: string | null;
  dadosFutebolId?: number | null;
  apiFootballId?: number | null;
  name?: string | null;
  abbr?: string | null;
  state?: string | null;
}

export interface StandingsWalkoverInfo {
  officialConfirmed: boolean;
  winnerSide?: 'home' | 'away' | null;
  awardedHomeScore?: number | null;
  awardedAwayScore?: number | null;
  officialNote?: string | null;
}

export interface StandingsDisciplineInfo {
  homeRedCards?: number | null;
  awayRedCards?: number | null;
  homeYellowCards?: number | null;
  awayYellowCards?: number | null;
}

export interface StandingsMatchInput {
  id: string | number;
  roundNumber?: number | null;
  roundLabel?: string | null;
  kickoffIso?: string | null;
  competitionContext?: string | null;
  status: StandingsMatchStatus | string | null | undefined;
  homeTeam: StandingsTeamRef | null | undefined;
  awayTeam: StandingsTeamRef | null | undefined;
  homeScore: number | null | undefined;
  awayScore: number | null | undefined;
  scoreReliable?: boolean;
  walkover?: StandingsWalkoverInfo | null;
  discipline?: StandingsDisciplineInfo | null;
}

export interface StandingsRulesetConfig {
  id: string;
  competitionName: string;
  season: number | null;
  pointsForWin: number;
  pointsForDraw: number;
  pointsForLoss: number;
  tiebreakers: readonly TiebreakCriterionId[];
  /**
   * Maximum number of tied clubs eligible for head-to-head comparison.
   * For CBF Brasileirão Série A, head-to-head applies strictly between 2 clubs (`2`).
   * Use `null` or `undefined` to allow multi-club mini-table head-to-head.
   */
  headToHeadMaxTiedTeams?: number | null;
  officialRegulationValidated: boolean;
  regulationSourceNote: string;
}

export interface StandingsPreviousRankEntry {
  clubKey?: string | null;
  canonicalId?: string | null;
  dadosFutebolId?: number | null;
  apiFootballId?: number | null;
  name?: string | null;
  state?: string | null;
  position: number;
}

export interface StandingsTableRow {
  position: number;
  previousPosition: number | null;
  positionChange: number | null;
  clubKey: string;
  canonicalId: string | null;
  dadosFutebolId: number | null;
  apiFootballId: number | null;
  clubName: string;
  abbr: string;
  state: string | null;
  isSpfc: boolean;
  points: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  winRatePercent: number | null;
  lastFive: readonly FormOutcome[];
  lastFiveLabel: string;
  redCards: number | null;
  yellowCards: number | null;
  unresolvedTie: boolean;
}

export interface UnresolvedTieGroup {
  positions: readonly number[];
  clubKeys: readonly string[];
  clubNames: readonly string[];
  missingCriteria: readonly TiebreakCriterionId[];
  note: string;
}

export interface MatchEligibilityEvaluation {
  eligible: boolean;
  normalizedStatus: StandingsMatchStatus;
  reason: MatchExclusionReason | null;
  effectiveHomeScore: number | null;
  effectiveAwayScore: number | null;
  isWalkover: boolean;
}

export interface StandingsMatchAudit {
  totalInputMatches: number;
  eligibleMatches: number;
  eligibleWalkoverMatches: number;
  excludedMatches: number;
  excludedByReason: Record<MatchExclusionReason, number>;
}

export interface StandingsCalculationResult {
  ruleset: StandingsRulesetConfig;
  tiebreakAudit: {
    officialRegulationValidated: boolean;
    configuredCriteria: readonly TiebreakCriterionId[];
    evaluableCriteria: readonly TiebreakCriterionId[];
    unavailableCriteria: readonly TiebreakCriterionId[];
    unresolvedTiesOverall: readonly UnresolvedTieGroup[];
    regulationNotice: string;
  };
  audit: StandingsMatchAudit;
  overall: StandingsTableRow[];
  home: StandingsTableRow[];
  away: StandingsTableRow[];
  hasValidPreviousStandings: boolean;
}

export interface CalculateStandingsOptions {
  ruleset?: StandingsRulesetConfig;
  clubsRegistry?: readonly ClubRegistryEntry[];
  competitionContext?: string | null;
  previousOverallStandings?: readonly StandingsPreviousRankEntry[] | null;
  previousHomeStandings?: readonly StandingsPreviousRankEntry[] | null;
  previousAwayStandings?: readonly StandingsPreviousRankEntry[] | null;
  /**
   * Optional explicit participant list (for tables where a club has 0 eligible matches so far).
   * Zero-match participants keep played = 0 and winRatePercent = null.
   */
  participants?: readonly StandingsTeamRef[];
}

export const BASIC_UNVALIDATED_RULESET: StandingsRulesetConfig = {
  id: 'basic-unvalidated',
  competitionName: 'Competição (critérios básicos)',
  season: null,
  pointsForWin: 3,
  pointsForDraw: 1,
  pointsForLoss: 0,
  tiebreakers: ['points', 'wins', 'goal_difference', 'goals_for'],
  headToHeadMaxTiedTeams: null,
  officialRegulationValidated: false,
  regulationSourceNote:
    'Ordem oficial de desempate ainda não validada no projeto para esta competição/temporada. Aplicado cálculo básico determinístico (pontos, vitórias, saldo de gols e gols pró).',
};

export const BRASILEIRAO_2026_SERIE_A_RULESET: StandingsRulesetConfig = {
  id: 'brasileirao-serie-a-2026',
  competitionName: 'Brasileirão Série A',
  season: 2026,
  pointsForWin: 3,
  pointsForDraw: 1,
  pointsForLoss: 0,
  tiebreakers: [
    'points',
    'wins',
    'goal_difference',
    'goals_for',
    'head_to_head_points',
    'head_to_head_goal_difference',
    'fewest_red_cards',
    'fewest_yellow_cards',
  ],
  headToHeadMaxTiedTeams: 2,
  officialRegulationValidated: true,
  regulationSourceNote:
    'Critérios do Brasileirão Série A (CBF): pontos, vitórias, saldo de gols, gols pró, confronto direto (entre 2 clubes), cartões vermelhos e cartões amarelos. Critérios sem dados na fonte (ex.: cartões no plano gratuito) são sinalizados sem simulação.',
};

export type Competition2027RulesetId =
  | 'copinha-2027'
  | 'paulistao-2027'
  | 'brasileirao-2027';

/**
 * Returns a transparent ruleset for 2027 competitions.
 * Because the official 2027 tiebreak regulations for Copinha, Paulistão, and Brasileirão
 * are NOT stored/validated in the project yet, this NEVER invents competition-specific
 * tiebreak orders and explicitly flags `officialRegulationValidated: false`.
 */
export function getCompetitionRuleset2027(
  competitionId: Competition2027RulesetId
): StandingsRulesetConfig {
  const names: Record<Competition2027RulesetId, string> = {
    'copinha-2027': 'Copa São Paulo de Futebol Júnior 2027',
    'paulistao-2027': 'Campeonato Paulista 2027',
    'brasileirao-2027': 'Brasileirão Série A 2027',
  };

  return {
    ...BASIC_UNVALIDATED_RULESET,
    id: `${competitionId}-unvalidated`,
    competitionName: names[competitionId],
    season: 2027,
    officialRegulationValidated: false,
    regulationSourceNote: `Regulamento oficial de critérios de desempate de ${names[competitionId]} ainda não foi validado no projeto. Mantido apenas o cálculo básico (pontos, vitórias, saldo de gols e gols pró), sem presumir ordem específica entre Copinha, Paulistão e Brasileirão.`,
  };
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= 0;
}

export function normalizeMatchStatus(
  rawStatus: StandingsMatchStatus | string | null | undefined,
  walkover?: StandingsWalkoverInfo | null
): StandingsMatchStatus {
  if (typeof rawStatus !== 'string' || rawStatus.trim().length === 0) {
    return walkover ? 'walkover' : 'unknown';
  }

  const norm = rawStatus
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[\s.-]+/g, '_');

  if (
    norm === 'wo' ||
    norm === 'w_o' ||
    norm === 'walkover' ||
    norm === 'awd' ||
    norm === 'awarded' ||
    norm === 'decidido_wo' ||
    norm === 'encerrado_wo'
  ) {
    return 'walkover';
  }

  if (
    norm === 'finished' ||
    norm === 'encerrado' ||
    norm === 'encerrada' ||
    norm === 'finalizado' ||
    norm === 'finalizada' ||
    norm === 'ft' ||
    norm === 'aet' ||
    norm === 'pen'
  ) {
    return walkover ? 'walkover' : 'finished';
  }

  if (
    norm === 'scheduled' ||
    norm === 'aguardando' ||
    norm === 'agendado' ||
    norm === 'agendada' ||
    norm === 'nao_iniciado' ||
    norm === 'nao_iniciada' ||
    norm === 'ns' ||
    norm === 'tbd'
  ) {
    return 'scheduled';
  }

  if (
    norm === 'live' ||
    norm === 'ao_vivo' ||
    norm === 'em_andamento' ||
    norm === 'andamento' ||
    norm === 'in_play' ||
    norm === '1h' ||
    norm === '2h' ||
    norm === 'ht' ||
    norm === 'et' ||
    norm === 'intervalo'
  ) {
    return 'live';
  }

  if (norm === 'postponed' || norm === 'adiado' || norm === 'adiada' || norm === 'pst') {
    return 'postponed';
  }

  if (
    norm === 'suspended' ||
    norm === 'suspenso' ||
    norm === 'suspensa' ||
    norm === 'susp' ||
    norm === 'interrompido' ||
    norm === 'interrompida' ||
    norm === 'int'
  ) {
    return 'suspended';
  }

  if (
    norm === 'cancelled' ||
    norm === 'canceled' ||
    norm === 'cancelado' ||
    norm === 'cancelada' ||
    norm === 'anulado' ||
    norm === 'anulada' ||
    norm === 'canc' ||
    norm === 'abd' ||
    norm === 'abandoned' ||
    norm === 'abandonado'
  ) {
    return 'cancelled';
  }

  return 'unknown';
}

function hasValidTeamIdentity(team: StandingsTeamRef | null | undefined): boolean {
  if (!team) {
    return false;
  }
  const hasName = typeof team.name === 'string' && team.name.trim().length > 0;
  const hasCanonical = typeof team.canonicalId === 'string' && team.canonicalId.trim().length > 0;
  const hasDadosId = typeof team.dadosFutebolId === 'number' && team.dadosFutebolId > 0;
  const hasApiId = typeof team.apiFootballId === 'number' && team.apiFootballId > 0;
  return hasName || hasCanonical || hasDadosId || hasApiId;
}

/**
 * Pure, strict eligibility validator for a single match.
 * - Never converts missing/null/undefined/NaN scores to 0.
 * - Never counts scheduled, live, postponed, suspended, cancelled, or unreliable matches.
 * - Accepts walkover (WO) strictly when officially confirmed with unambiguous awarded scores.
 */
export function evaluateMatchEligibility(
  match: StandingsMatchInput
): MatchEligibilityEvaluation {
  const normalizedStatus = normalizeMatchStatus(match.status, match.walkover);

  if (!hasValidTeamIdentity(match.homeTeam) || !hasValidTeamIdentity(match.awayTeam)) {
    return {
      eligible: false,
      normalizedStatus,
      reason: 'invalid_teams',
      effectiveHomeScore: null,
      effectiveAwayScore: null,
      isWalkover: normalizedStatus === 'walkover',
    };
  }

  if (normalizedStatus === 'scheduled') {
    return {
      eligible: false,
      normalizedStatus,
      reason: 'not_started',
      effectiveHomeScore: null,
      effectiveAwayScore: null,
      isWalkover: false,
    };
  }

  if (normalizedStatus === 'live') {
    return {
      eligible: false,
      normalizedStatus,
      reason: 'in_progress',
      effectiveHomeScore: null,
      effectiveAwayScore: null,
      isWalkover: false,
    };
  }

  if (normalizedStatus === 'postponed') {
    return {
      eligible: false,
      normalizedStatus,
      reason: 'postponed',
      effectiveHomeScore: null,
      effectiveAwayScore: null,
      isWalkover: false,
    };
  }

  if (normalizedStatus === 'suspended') {
    return {
      eligible: false,
      normalizedStatus,
      reason: 'suspended',
      effectiveHomeScore: null,
      effectiveAwayScore: null,
      isWalkover: false,
    };
  }

  if (normalizedStatus === 'cancelled') {
    return {
      eligible: false,
      normalizedStatus,
      reason: 'cancelled_or_annulled',
      effectiveHomeScore: null,
      effectiveAwayScore: null,
      isWalkover: false,
    };
  }

  if (normalizedStatus === 'unknown') {
    return {
      eligible: false,
      normalizedStatus,
      reason: 'unknown_status',
      effectiveHomeScore: null,
      effectiveAwayScore: null,
      isWalkover: false,
    };
  }

  if (match.scoreReliable === false) {
    return {
      eligible: false,
      normalizedStatus,
      reason: 'unreliable_score',
      effectiveHomeScore: null,
      effectiveAwayScore: null,
      isWalkover: normalizedStatus === 'walkover',
    };
  }

  if (normalizedStatus === 'walkover') {
    const wo = match.walkover;
    if (!wo || wo.officialConfirmed !== true) {
      return {
        eligible: false,
        normalizedStatus,
        reason: 'unconfirmed_walkover',
        effectiveHomeScore: null,
        effectiveAwayScore: null,
        isWalkover: true,
      };
    }

    const homeScore = isNonNegativeInteger(wo.awardedHomeScore)
      ? wo.awardedHomeScore
      : isNonNegativeInteger(match.homeScore)
        ? match.homeScore
        : null;
    const awayScore = isNonNegativeInteger(wo.awardedAwayScore)
      ? wo.awardedAwayScore
      : isNonNegativeInteger(match.awayScore)
        ? match.awayScore
        : null;

    if (homeScore === null || awayScore === null || homeScore === awayScore) {
      return {
        eligible: false,
        normalizedStatus,
        reason: 'incomplete_walkover_info',
        effectiveHomeScore: null,
        effectiveAwayScore: null,
        isWalkover: true,
      };
    }

    if (
      (wo.winnerSide === 'home' && homeScore <= awayScore) ||
      (wo.winnerSide === 'away' && awayScore <= homeScore)
    ) {
      return {
        eligible: false,
        normalizedStatus,
        reason: 'incomplete_walkover_info',
        effectiveHomeScore: null,
        effectiveAwayScore: null,
        isWalkover: true,
      };
    }

    return {
      eligible: true,
      normalizedStatus,
      reason: null,
      effectiveHomeScore: homeScore,
      effectiveAwayScore: awayScore,
      isWalkover: true,
    };
  }

  // Regular finished match
  if (!isNonNegativeInteger(match.homeScore) || !isNonNegativeInteger(match.awayScore)) {
    return {
      eligible: false,
      normalizedStatus,
      reason: 'missing_or_invalid_score',
      effectiveHomeScore: null,
      effectiveAwayScore: null,
      isWalkover: false,
    };
  }

  return {
    eligible: true,
    normalizedStatus,
    reason: null,
    effectiveHomeScore: match.homeScore,
    effectiveAwayScore: match.awayScore,
    isWalkover: false,
  };
}

interface ResolvedTeamIdentity {
  clubKey: string;
  canonicalId: string | null;
  dadosFutebolId: number | null;
  apiFootballId: number | null;
  clubName: string;
  abbr: string;
  state: string | null;
  isSpfc: boolean;
}

function resolveTeamIdentity(
  team: StandingsTeamRef,
  clubsRegistry: readonly ClubRegistryEntry[],
  competitionContext: string | null | undefined
): ResolvedTeamIdentity {
  const resolved = resolveClubFromRegistry(clubsRegistry, {
    canonicalId: team.canonicalId,
    dadosFutebolId: team.dadosFutebolId,
    apiFootballId: team.apiFootballId,
    name: team.name,
    abbr: team.abbr,
    state: team.state,
    competitionContext,
  });

  if (resolved.canonicalId) {
    const matchedEntry = clubsRegistry.find((c) => c.canonicalId === resolved.canonicalId) ?? null;
    return {
      clubKey: resolved.canonicalId,
      canonicalId: resolved.canonicalId,
      dadosFutebolId: team.dadosFutebolId ?? matchedEntry?.externalIds.dadosFutebolId ?? null,
      apiFootballId: team.apiFootballId ?? matchedEntry?.externalIds.apiFootballId ?? null,
      clubName: resolved.name,
      abbr: resolved.abbr,
      state: resolved.state,
      isSpfc: resolved.isOfficialSpfc,
    };
  }

  // Collision-safe fallback key for unregistered clubs or disambiguation-blocked homonyms
  const normName = normalizeClubLookupText(team.name) || 'clube-sem-nome';
  const normState = team.state?.trim().toUpperCase() || null;
  const fallbackKey =
    typeof team.dadosFutebolId === 'number' && team.dadosFutebolId > 0
      ? `unregistered:df:${team.dadosFutebolId}`
      : typeof team.apiFootballId === 'number' && team.apiFootballId > 0
        ? `unregistered:af:${team.apiFootballId}`
        : normState
          ? `unregistered:${normName}:${normState.toLowerCase()}`
          : `unregistered:${normName}`;

  return {
    clubKey: fallbackKey,
    canonicalId: null,
    dadosFutebolId: team.dadosFutebolId ?? null,
    apiFootballId: team.apiFootballId ?? null,
    clubName: resolved.name,
    abbr: resolved.abbr,
    state: resolved.state,
    isSpfc: false,
  };
}

interface NormalizedEligibleMatch {
  idKey: string;
  sortTimestampMs: number;
  sortRound: number;
  home: ResolvedTeamIdentity;
  away: ResolvedTeamIdentity;
  homeScore: number;
  awayScore: number;
  isWalkover: boolean;
  homeRedCards: number | null;
  awayRedCards: number | null;
  homeYellowCards: number | null;
  awayYellowCards: number | null;
}

interface ClubAccumulator {
  identity: ResolvedTeamIdentity;
  points: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  outcomes: FormOutcome[];
  redCardsTotal: number;
  yellowCardsTotal: number;
  redCardsComplete: boolean;
  yellowCardsComplete: boolean;
}

function createEmptyAccumulator(identity: ResolvedTeamIdentity): ClubAccumulator {
  return {
    identity,
    points: 0,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    outcomes: [],
    redCardsTotal: 0,
    yellowCardsTotal: 0,
    redCardsComplete: true,
    yellowCardsComplete: true,
  };
}

function createEmptyExcludedByReason(): Record<MatchExclusionReason, number> {
  return {
    not_started: 0,
    in_progress: 0,
    postponed: 0,
    suspended: 0,
    cancelled_or_annulled: 0,
    missing_or_invalid_score: 0,
    unreliable_score: 0,
    unconfirmed_walkover: 0,
    incomplete_walkover_info: 0,
    invalid_teams: 0,
    unknown_status: 0,
  };
}

export function calculateWinRatePercent(
  points: number,
  played: number,
  pointsForWin = 3
): number | null {
  if (played <= 0 || pointsForWin <= 0) {
    return null;
  }
  const maxPoints = played * pointsForWin;
  return Math.round((points / maxPoints) * 1000) / 10;
}

interface HeadToHeadStats {
  points: number;
  goalDifference: number;
  goalsFor: number;
}

function computeHeadToHeadMap(
  groupKeys: ReadonlySet<string>,
  matches: readonly NormalizedEligibleMatch[],
  ruleset: StandingsRulesetConfig
): Map<string, HeadToHeadStats> {
  const map = new Map<string, HeadToHeadStats>();
  for (const key of groupKeys) {
    map.set(key, { points: 0, goalDifference: 0, goalsFor: 0 });
  }

  for (const match of matches) {
    if (!groupKeys.has(match.home.clubKey) || !groupKeys.has(match.away.clubKey)) {
      continue;
    }
    const homeStats = map.get(match.home.clubKey)!;
    const awayStats = map.get(match.away.clubKey)!;

    homeStats.goalsFor += match.homeScore;
    homeStats.goalDifference += match.homeScore - match.awayScore;
    awayStats.goalsFor += match.awayScore;
    awayStats.goalDifference += match.awayScore - match.homeScore;

    if (match.homeScore > match.awayScore) {
      homeStats.points += ruleset.pointsForWin;
      awayStats.points += ruleset.pointsForLoss;
    } else if (match.homeScore < match.awayScore) {
      homeStats.points += ruleset.pointsForLoss;
      awayStats.points += ruleset.pointsForWin;
    } else {
      homeStats.points += ruleset.pointsForDraw;
      awayStats.points += ruleset.pointsForDraw;
    }
  }

  return map;
}

function getScalarCriterionValue(
  acc: ClubAccumulator,
  criterion: TiebreakCriterionId,
  h2hMap: Map<string, HeadToHeadStats> | null
): number | null {
  switch (criterion) {
    case 'points':
      return acc.points;
    case 'wins':
      return acc.won;
    case 'goal_difference':
      return acc.goalsFor - acc.goalsAgainst;
    case 'goals_for':
      return acc.goalsFor;
    case 'goals_against_asc':
      return -acc.goalsAgainst; // higher value is better (fewer goals conceded)
    case 'head_to_head_points':
      return h2hMap?.get(acc.identity.clubKey)?.points ?? null;
    case 'head_to_head_goal_difference':
      return h2hMap?.get(acc.identity.clubKey)?.goalDifference ?? null;
    case 'head_to_head_goals_for':
      return h2hMap?.get(acc.identity.clubKey)?.goalsFor ?? null;
    case 'fewest_red_cards':
      return acc.played > 0 && acc.redCardsComplete ? -acc.redCardsTotal : null;
    case 'fewest_yellow_cards':
      return acc.played > 0 && acc.yellowCardsComplete ? -acc.yellowCardsTotal : null;
  }
}

function isHeadToHeadCriterion(criterion: TiebreakCriterionId): boolean {
  return (
    criterion === 'head_to_head_points' ||
    criterion === 'head_to_head_goal_difference' ||
    criterion === 'head_to_head_goals_for'
  );
}

function compareDeterministicFallback(a: ClubAccumulator, b: ClubAccumulator): number {
  const nameCmp = a.identity.clubName.localeCompare(b.identity.clubName, 'pt-BR', {
    sensitivity: 'base',
  });
  if (nameCmp !== 0) {
    return nameCmp;
  }
  return a.identity.clubKey.localeCompare(b.identity.clubKey, 'en');
}

interface PartitionResult {
  ordered: ClubAccumulator[];
  unresolvedClubKeys: Set<string>;
  unresolvedGroups: Array<{
    clubKeys: string[];
    clubNames: string[];
    missingCriteria: TiebreakCriterionId[];
  }>;
}

/**
 * Recursively partitions a tied group by each configured tiebreak criterion in order.
 * This ensures head-to-head mini-tables and card availability checks are evaluated
 * strictly on the currently tied subset, and deterministically flags any ties that
 * remain unresolved due to missing data (e.g. red/yellow cards unavailable in Free plan).
 */
function sortAccumulatorsWithTiebreaks(
  items: readonly ClubAccumulator[],
  criteria: readonly TiebreakCriterionId[],
  criterionIndex: number,
  scopeMatches: readonly NormalizedEligibleMatch[],
  ruleset: StandingsRulesetConfig,
  useHeadToHead: boolean
): PartitionResult {
  if (items.length <= 1) {
    return {
      ordered: [...items],
      unresolvedClubKeys: new Set(),
      unresolvedGroups: [],
    };
  }

  if (criterionIndex >= criteria.length) {
    const sorted = [...items].sort(compareDeterministicFallback);
    const missingCriteria: TiebreakCriterionId[] = [];
    for (const c of criteria) {
      if (c === 'fewest_red_cards' && sorted.some((a) => !a.redCardsComplete || a.played === 0)) {
        missingCriteria.push(c);
      }
      if (
        c === 'fewest_yellow_cards' &&
        sorted.some((a) => !a.yellowCardsComplete || a.played === 0)
      ) {
        missingCriteria.push(c);
      }
    }

    return {
      ordered: sorted,
      unresolvedClubKeys: new Set(sorted.map((a) => a.identity.clubKey)),
      unresolvedGroups: [
        {
          clubKeys: sorted.map((a) => a.identity.clubKey),
          clubNames: sorted.map((a) => a.identity.clubName),
          missingCriteria,
        },
      ],
    };
  }

  const criterion = criteria[criterionIndex];

  // Head-to-head only applies when enabled (overall table) and within headToHeadMaxTiedTeams
  let h2hMap: Map<string, HeadToHeadStats> | null = null;
  if (isHeadToHeadCriterion(criterion)) {
    const maxAllowed = ruleset.headToHeadMaxTiedTeams;
    const withinLimit =
      maxAllowed === null || maxAllowed === undefined || items.length <= maxAllowed;
    if (!useHeadToHead || !withinLimit) {
      return sortAccumulatorsWithTiebreaks(
        items,
        criteria,
        criterionIndex + 1,
        scopeMatches,
        ruleset,
        useHeadToHead
      );
    }
    const groupKeys = new Set(items.map((a) => a.identity.clubKey));
    h2hMap = computeHeadToHeadMap(groupKeys, scopeMatches, ruleset);
  }

  // Evaluate criterion only if EVERY team in the tied subset has a reliable value
  const scored = items.map((acc) => ({
    acc,
    value: getScalarCriterionValue(acc, criterion, h2hMap),
  }));

  if (scored.some((s) => s.value === null)) {
    return sortAccumulatorsWithTiebreaks(
      items,
      criteria,
      criterionIndex + 1,
      scopeMatches,
      ruleset,
      useHeadToHead
    );
  }

  // Group into descending value buckets
  const buckets = new Map<number, ClubAccumulator[]>();
  for (const item of scored) {
    const v = item.value!;
    const bucket = buckets.get(v);
    if (bucket) {
      bucket.push(item.acc);
    } else {
      buckets.set(v, [item.acc]);
    }
  }

  const sortedValues = Array.from(buckets.keys()).sort((a, b) => b - a);
  const ordered: ClubAccumulator[] = [];
  const unresolvedClubKeys = new Set<string>();
  const unresolvedGroups: PartitionResult['unresolvedGroups'] = [];

  for (const val of sortedValues) {
    const subGroup = buckets.get(val)!;
    const subResult = sortAccumulatorsWithTiebreaks(
      subGroup,
      criteria,
      criterionIndex + 1,
      scopeMatches,
      ruleset,
      useHeadToHead
    );
    ordered.push(...subResult.ordered);
    for (const k of subResult.unresolvedClubKeys) {
      unresolvedClubKeys.add(k);
    }
    unresolvedGroups.push(...subResult.unresolvedGroups);
  }

  return { ordered, unresolvedClubKeys, unresolvedGroups };
}

function buildPreviousRankLookup(
  previous: readonly StandingsPreviousRankEntry[] | null | undefined,
  clubsRegistry: readonly ClubRegistryEntry[],
  competitionContext: string | null | undefined
): { valid: boolean; byKey: Map<string, number> } {
  const byKey = new Map<string, number>();
  if (!Array.isArray(previous) || previous.length === 0) {
    return { valid: false, byKey };
  }

  for (const entry of previous) {
    if (!entry || !isNonNegativeInteger(entry.position) || entry.position <= 0) {
      continue;
    }
    if (entry.clubKey && entry.clubKey.trim().length > 0) {
      byKey.set(entry.clubKey.trim(), entry.position);
      continue;
    }
    const resolved = resolveTeamIdentity(
      {
        canonicalId: entry.canonicalId,
        dadosFutebolId: entry.dadosFutebolId,
        apiFootballId: entry.apiFootballId,
        name: entry.name,
        state: entry.state,
      },
      clubsRegistry,
      competitionContext
    );
    byKey.set(resolved.clubKey, entry.position);
  }

  return { valid: byKey.size > 0, byKey };
}

function buildTableForScope(
  scope: 'overall' | 'home' | 'away',
  matches: readonly NormalizedEligibleMatch[],
  allParticipants: ReadonlyMap<string, ResolvedTeamIdentity>,
  ruleset: StandingsRulesetConfig,
  previousLookup: { valid: boolean; byKey: Map<string, number> }
): {
  rows: StandingsTableRow[];
  unresolvedTies: UnresolvedTieGroup[];
} {
  const accMap = new Map<string, ClubAccumulator>();
  for (const [key, identity] of allParticipants.entries()) {
    accMap.set(key, createEmptyAccumulator(identity));
  }

  const recordSide = (
    identity: ResolvedTeamIdentity,
    gf: number,
    ga: number,
    redCards: number | null,
    yellowCards: number | null
  ) => {
    let acc = accMap.get(identity.clubKey);
    if (!acc) {
      acc = createEmptyAccumulator(identity);
      accMap.set(identity.clubKey, acc);
    }

    acc.played += 1;
    acc.goalsFor += gf;
    acc.goalsAgainst += ga;

    if (gf > ga) {
      acc.won += 1;
      acc.points += ruleset.pointsForWin;
      acc.outcomes.push('V');
    } else if (gf === ga) {
      acc.drawn += 1;
      acc.points += ruleset.pointsForDraw;
      acc.outcomes.push('E');
    } else {
      acc.lost += 1;
      acc.points += ruleset.pointsForLoss;
      acc.outcomes.push('D');
    }

    if (isNonNegativeInteger(redCards)) {
      acc.redCardsTotal += redCards;
    } else {
      acc.redCardsComplete = false;
    }

    if (isNonNegativeInteger(yellowCards)) {
      acc.yellowCardsTotal += yellowCards;
    } else {
      acc.yellowCardsComplete = false;
    }
  };

  for (const match of matches) {
    if (scope === 'overall' || scope === 'home') {
      recordSide(
        match.home,
        match.homeScore,
        match.awayScore,
        match.homeRedCards,
        match.homeYellowCards
      );
    }
    if (scope === 'overall' || scope === 'away') {
      recordSide(
        match.away,
        match.awayScore,
        match.homeScore,
        match.awayRedCards,
        match.awayYellowCards
      );
    }
  }

  const criteria = ruleset.tiebreakers.length > 0
    ? ruleset.tiebreakers
    : BASIC_UNVALIDATED_RULESET.tiebreakers;

  const sorted = sortAccumulatorsWithTiebreaks(
    Array.from(accMap.values()),
    criteria,
    0,
    matches,
    ruleset,
    scope === 'overall'
  );

  const positionByKey = new Map<string, number>();
  const rows: StandingsTableRow[] = sorted.ordered.map((acc, index) => {
    const position = index + 1;
    positionByKey.set(acc.identity.clubKey, position);

    const previousPosition = previousLookup.valid
      ? (previousLookup.byKey.get(acc.identity.clubKey) ?? null)
      : null;
    const positionChange =
      previousPosition !== null ? previousPosition - position : null;

    const lastFive = acc.outcomes.slice(-5);

    return {
      position,
      previousPosition,
      positionChange,
      clubKey: acc.identity.clubKey,
      canonicalId: acc.identity.canonicalId,
      dadosFutebolId: acc.identity.dadosFutebolId,
      apiFootballId: acc.identity.apiFootballId,
      clubName: acc.identity.clubName,
      abbr: acc.identity.abbr,
      state: acc.identity.state,
      isSpfc: acc.identity.isSpfc,
      points: acc.points,
      played: acc.played,
      won: acc.won,
      drawn: acc.drawn,
      lost: acc.lost,
      goalsFor: acc.goalsFor,
      goalsAgainst: acc.goalsAgainst,
      goalDifference: acc.goalsFor - acc.goalsAgainst,
      winRatePercent: calculateWinRatePercent(acc.points, acc.played, ruleset.pointsForWin),
      lastFive,
      lastFiveLabel: lastFive.join(''),
      redCards: acc.played > 0 && acc.redCardsComplete ? acc.redCardsTotal : null,
      yellowCards: acc.played > 0 && acc.yellowCardsComplete ? acc.yellowCardsTotal : null,
      unresolvedTie: sorted.unresolvedClubKeys.has(acc.identity.clubKey),
    };
  });

  const unresolvedTies: UnresolvedTieGroup[] = sorted.unresolvedGroups.map((grp) => ({
    positions: grp.clubKeys.map((k) => positionByKey.get(k) ?? 0),
    clubKeys: grp.clubKeys,
    clubNames: grp.clubNames,
    missingCriteria: grp.missingCriteria,
    note:
      grp.missingCriteria.length > 0
        ? `Empate técnico persistente entre ${grp.clubNames.join(' e ')} após os critérios calculáveis; critérios ausentes nos dados: ${grp.missingCriteria.join(', ')}. Ordenação determinística por nome aplicada.`
        : `Empate técnico absoluto entre ${grp.clubNames.join(' e ')} em todos os critérios configurados. Ordenação determinística por nome aplicada.`,
  }));

  return { rows, unresolvedTies };
}

/**
 * Main deterministic Standings Engine entry point.
 * Pure, side-effect-free, zero external network calls, reproducible regardless of input order.
 */
export function calculateStandings(
  matches: readonly StandingsMatchInput[],
  options: CalculateStandingsOptions = {}
): StandingsCalculationResult {
  const ruleset = options.ruleset ?? BASIC_UNVALIDATED_RULESET;
  const clubsRegistry = options.clubsRegistry ?? CLUB_REGISTRY_SEED;
  const defaultContext = options.competitionContext ?? ruleset.competitionName;

  const excludedByReason = createEmptyExcludedByReason();
  const normalizedEligible: NormalizedEligibleMatch[] = [];
  const allParticipants = new Map<string, ResolvedTeamIdentity>();

  for (const participant of options.participants ?? []) {
    if (!hasValidTeamIdentity(participant)) {
      continue;
    }
    const id = resolveTeamIdentity(participant, clubsRegistry, defaultContext);
    allParticipants.set(id.clubKey, id);
  }

  let eligibleWalkoverMatches = 0;

  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i];
    const evalResult = evaluateMatchEligibility(match);

    if (!evalResult.eligible || evalResult.effectiveHomeScore === null || evalResult.effectiveAwayScore === null) {
      const reason = evalResult.reason ?? 'unknown_status';
      excludedByReason[reason] += 1;
      continue;
    }

    const matchContext = match.competitionContext ?? defaultContext;
    const home = resolveTeamIdentity(match.homeTeam!, clubsRegistry, matchContext);
    const away = resolveTeamIdentity(match.awayTeam!, clubsRegistry, matchContext);

    if (home.clubKey === away.clubKey) {
      excludedByReason.invalid_teams += 1;
      continue;
    }

    if (evalResult.isWalkover) {
      eligibleWalkoverMatches += 1;
    }

    allParticipants.set(home.clubKey, home);
    allParticipants.set(away.clubKey, away);

    const parsedTs = match.kickoffIso ? Date.parse(match.kickoffIso) : Number.NaN;
    normalizedEligible.push({
      idKey: String(match.id ?? i),
      sortTimestampMs: Number.isFinite(parsedTs) ? parsedTs : Number.MAX_SAFE_INTEGER,
      sortRound:
        typeof match.roundNumber === 'number' && Number.isFinite(match.roundNumber)
          ? match.roundNumber
          : Number.MAX_SAFE_INTEGER,
      home,
      away,
      homeScore: evalResult.effectiveHomeScore,
      awayScore: evalResult.effectiveAwayScore,
      isWalkover: evalResult.isWalkover,
      homeRedCards: isNonNegativeInteger(match.discipline?.homeRedCards)
        ? match.discipline!.homeRedCards!
        : null,
      awayRedCards: isNonNegativeInteger(match.discipline?.awayRedCards)
        ? match.discipline!.awayRedCards!
        : null,
      homeYellowCards: isNonNegativeInteger(match.discipline?.homeYellowCards)
        ? match.discipline!.homeYellowCards!
        : null,
      awayYellowCards: isNonNegativeInteger(match.discipline?.awayYellowCards)
        ? match.discipline!.awayYellowCards!
        : null,
    });
  }

  // Deterministic chronological ordering so `lastFive` and every accumulation are input-order independent
  normalizedEligible.sort((a, b) => {
    if (a.sortTimestampMs !== b.sortTimestampMs) {
      return a.sortTimestampMs - b.sortTimestampMs;
    }
    if (a.sortRound !== b.sortRound) {
      return a.sortRound - b.sortRound;
    }
    return a.idKey.localeCompare(b.idKey, 'en', { numeric: true });
  });

  const prevOverall = buildPreviousRankLookup(
    options.previousOverallStandings,
    clubsRegistry,
    defaultContext
  );
  const prevHome = buildPreviousRankLookup(
    options.previousHomeStandings,
    clubsRegistry,
    defaultContext
  );
  const prevAway = buildPreviousRankLookup(
    options.previousAwayStandings,
    clubsRegistry,
    defaultContext
  );

  const overallResult = buildTableForScope(
    'overall',
    normalizedEligible,
    allParticipants,
    ruleset,
    prevOverall
  );
  const homeResult = buildTableForScope(
    'home',
    normalizedEligible,
    allParticipants,
    ruleset,
    prevHome
  );
  const awayResult = buildTableForScope(
    'away',
    normalizedEligible,
    allParticipants,
    ruleset,
    prevAway
  );

  // Audit which configured criteria actually had complete data across eligible matches
  const allHaveRedCards =
    normalizedEligible.length > 0 &&
    normalizedEligible.every((m) => m.homeRedCards !== null && m.awayRedCards !== null);
  const allHaveYellowCards =
    normalizedEligible.length > 0 &&
    normalizedEligible.every((m) => m.homeYellowCards !== null && m.awayYellowCards !== null);

  const evaluableCriteria: TiebreakCriterionId[] = [];
  const unavailableCriteria: TiebreakCriterionId[] = [];

  for (const criterion of ruleset.tiebreakers) {
    if (criterion === 'fewest_red_cards' && !allHaveRedCards) {
      unavailableCriteria.push(criterion);
    } else if (criterion === 'fewest_yellow_cards' && !allHaveYellowCards) {
      unavailableCriteria.push(criterion);
    } else {
      evaluableCriteria.push(criterion);
    }
  }

  const excludedTotal = matches.length - normalizedEligible.length;

  return {
    ruleset,
    tiebreakAudit: {
      officialRegulationValidated: ruleset.officialRegulationValidated,
      configuredCriteria: [...ruleset.tiebreakers],
      evaluableCriteria,
      unavailableCriteria,
      unresolvedTiesOverall: overallResult.unresolvedTies,
      regulationNotice: ruleset.regulationSourceNote,
    },
    audit: {
      totalInputMatches: matches.length,
      eligibleMatches: normalizedEligible.length,
      eligibleWalkoverMatches,
      excludedMatches: excludedTotal,
      excludedByReason,
    },
    overall: overallResult.rows,
    home: homeResult.rows,
    away: awayResult.rows,
    hasValidPreviousStandings: prevOverall.valid || prevHome.valid || prevAway.valid,
  };
}

/**
 * Pure adapter converting cached Dados Futebol rounds (`rounds_3`) into `StandingsMatchInput[]`
 * without making any external API request.
 */
export function convertDadosFutebolRoundsToStandingsMatches(
  rounds: readonly DadosFutebolRawRound[],
  competitionContext = 'Brasileirão Série A 2026'
): StandingsMatchInput[] {
  const result: StandingsMatchInput[] = [];

  for (const round of rounds) {
    for (const match of round.partidas ?? []) {
      result.push({
        id: match.id,
        roundNumber: match.rodada_numero ?? round.numero ?? null,
        roundLabel: match.rodada_nome ?? round.nome ?? null,
        kickoffIso: parseDadosFutebolKickoffIso(match),
        competitionContext,
        status: match.status,
        homeTeam: match.time_mandante
          ? {
              dadosFutebolId: match.time_mandante.id,
              name: match.time_mandante.nome,
              abbr: match.time_mandante.sigla ?? null,
            }
          : null,
        awayTeam: match.time_visitante
          ? {
              dadosFutebolId: match.time_visitante.id,
              name: match.time_visitante.nome,
              abbr: match.time_visitante.sigla ?? null,
            }
          : null,
        homeScore: match.placar_mandante,
        awayScore: match.placar_visitante,
      });
    }
  }

  return result;
}

export interface CachedDadosFutebol2026Snapshot {
  cacheFilePath: string;
  rounds: DadosFutebolRawRound[];
  officialStandings: DadosFutebolRawStandingData | null;
}

/**
 * Read-only loader for the already-persisted local Dados Futebol 2026 cache file.
 * Makes ZERO network calls and never modifies the cache file.
 */
export function loadCachedDadosFutebol2026Snapshot(
  cacheFilePath?: string
): CachedDadosFutebol2026Snapshot | null {
  const resolvedPath =
    cacheFilePath ??
    path.resolve(
      process.env.CACHE_DIR?.trim() || os.tmpdir(),
      'central-tricolor-dados-futebol-cache-v1.json'
    );

  if (!fs.existsSync(resolvedPath)) {
    return null;
  }

  try {
    const raw = JSON.parse(fs.readFileSync(resolvedPath, 'utf8')) as Record<
      string,
      { httpStatus?: number; data?: unknown }
    >;
    const roundsEntry = raw['rounds_3'];
    const standingsEntry = raw['standings_3'];

    const rounds =
      roundsEntry &&
      typeof roundsEntry.httpStatus === 'number' &&
      roundsEntry.httpStatus >= 200 &&
      roundsEntry.httpStatus < 300 &&
      Array.isArray(roundsEntry.data)
        ? (roundsEntry.data as DadosFutebolRawRound[])
        : [];

    const officialStandings =
      standingsEntry &&
      typeof standingsEntry.httpStatus === 'number' &&
      standingsEntry.httpStatus >= 200 &&
      standingsEntry.httpStatus < 300 &&
      standingsEntry.data &&
      typeof standingsEntry.data === 'object'
        ? (standingsEntry.data as DadosFutebolRawStandingData)
        : null;

    if (rounds.length === 0) {
      return null;
    }

    return {
      cacheFilePath: resolvedPath,
      rounds,
      officialStandings,
    };
  } catch {
    return null;
  }
}
