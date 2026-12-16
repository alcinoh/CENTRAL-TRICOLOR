import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  CLUB_REGISTRY_SEED,
  OFFICIAL_SPFC_CREST_PATH,
  normalizeClubLookupText,
  resolveClubFromRegistry,
  type ClubCrestSource,
  type ClubRegistryEntry,
} from '../config/clubRegistrySeed';
import type {
  Agenda2027Payload,
  AgendaBroadcastInfo,
  AgendaCompetition2027,
  AgendaCompetitionId,
  AgendaConfirmationLevel,
  AgendaDivergenceRecord,
  AgendaFieldStatus,
  AgendaInformativeReference,
  AgendaMatch2027,
  AgendaOfficialNotice,
  AgendaOfficialSource,
  AgendaSecondaryApiReference,
  AgendaSquadCategory,
} from '../types/agenda';
import {
  agenda2027Provider,
  mapSecondaryCompetitionId,
  type Agenda2027Provider,
} from './agenda2027Provider';
import { clubRegistryService, type ClubRegistryService } from './clubRegistry';
import {
  dadosFutebolProvider,
  parseDadosFutebolKickoffIso,
  type DadosFutebolRawCompetition,
  type DadosFutebolRawMatch,
  type DadosFutebolRawRound,
} from './dadosFutebolProvider';
import {
  calculateStandings,
  evaluateMatchEligibility,
  getCompetitionRuleset2027,
  normalizeMatchStatus,
  type StandingsCalculationResult,
  type StandingsDisciplineInfo,
  type StandingsMatchAudit,
  type StandingsMatchInput,
  type StandingsMatchStatus,
  type StandingsRulesetConfig,
  type StandingsTableRow,
  type StandingsWalkoverInfo,
  type TiebreakCriterionId,
  type UnresolvedTieGroup,
} from './standingsEngine';

export type Competition2027Id = AgendaCompetitionId;

export const VALID_COMPETITION_2027_IDS: readonly Competition2027Id[] = [
  'copinha-2027',
  'paulistao-2027',
  'brasileirao-2027',
] as const;

export type CompetitionAvailabilityStatus =
  | 'not_started'
  | 'fixtures_available'
  | 'results_available'
  | 'standings_available'
  | 'partially_available'
  | 'unavailable';

export type CompetitionFormatKind =
  | 'groups_and_knockout'
  | 'first_phase_and_knockout'
  | 'double_round_robin';

export type CompetitionStageKind =
  | 'group'
  | 'first_phase'
  | 'league'
  | 'knockout';

export type CompetitionMatchSourceType =
  | 'official_primary'
  | 'dados_futebol'
  | 'official_plus_dados_futebol';

export interface CompetitionClubPresentation {
  clubKey: string;
  canonicalId: string | null;
  dadosFutebolId: number | null;
  apiFootballId: number | null;
  name: string;
  abbr: string;
  state: string | null;
  crestUrl: string | null;
  crestSource: ClubCrestSource;
  crestVerified: boolean;
  isOfficialSpfc: boolean;
  disambiguationBlocked: boolean;
}

export interface CompetitionMatch2027 {
  id: string;
  competitionId: Competition2027Id;
  competitionName: string;
  competitionShortName: string;
  season: 2027;
  squadCategory: AgendaSquadCategory;
  stageKind: CompetitionStageKind;
  stageLabel: string;
  groupName: string | null;
  roundNumber: number | null;
  orderIndex: number;
  homeTeam: CompetitionClubPresentation;
  awayTeam: CompetitionClubPresentation;
  isSpfcMatch: boolean;
  isSpfcHome: boolean | null;
  confirmationLevel: AgendaConfirmationLevel;
  matchStatus: StandingsMatchStatus;
  dateIso: string | null;
  timeBrasilia: string | null;
  kickoffIso: string | null;
  venueName: string | null;
  venueCity: string | null;
  broadcast: AgendaBroadcastInfo;
  fieldStatus: AgendaFieldStatus;
  homeScore: number | null;
  awayScore: number | null;
  scoreReliable: boolean;
  eligibleForStandings: boolean;
  walkover: StandingsWalkoverInfo | null;
  discipline: StandingsDisciplineInfo | null;
  dataSourceType: CompetitionMatchSourceType;
  officialSource: AgendaOfficialSource | null;
  secondaryApiReference: AgendaSecondaryApiReference | null;
  notes: string | null;
}

export interface EnrichedStandingsRow2027 extends StandingsTableRow {
  crestUrl: string | null;
  crestSource: ClubCrestSource;
  crestVerified: boolean;
  isOfficialSpfc: boolean;
}

export interface CompetitionGroupStandings2027 {
  groupName: string;
  available: boolean;
  isOfficialDefinitive: boolean;
  eligibleMatches: number;
  rows: EnrichedStandingsRow2027[];
  unresolvedTies: readonly UnresolvedTieGroup[];
}

export interface CompetitionStandingsBlock2027 {
  available: boolean;
  isOfficialDefinitive: boolean;
  reasonUnavailable: string | null;
  definitivenessNote: string;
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
  overall: EnrichedStandingsRow2027[];
  home: EnrichedStandingsRow2027[];
  away: EnrichedStandingsRow2027[];
  groups: CompetitionGroupStandings2027[];
}

export interface CompetitionStructure2027 {
  format: CompetitionFormatKind;
  plannedGroupsCount: number | null;
  availableGroupsCount: number;
  plannedClubsCount: number | null;
  confirmedParticipantsCount: number;
  plannedRoundsCount: number | null;
  completedRoundsCount: number;
  knockoutStageStatus: 'not_started' | 'in_progress' | 'finished' | null;
  knockoutMatchesCount: number;
}

export interface CompetitionSecondarySyncMeta {
  checked: boolean;
  has2027Coverage: boolean;
  status: 'not_configured' | 'no_2027_coverage' | 'ok' | 'error';
  lastHttpStatus: number | null;
  errorMessage: string | null;
  sourceLabel: string;
  upstreamCallsMade: number;
  rejectedNon2027Matches: number;
}

export interface CompetitionSummary2027 {
  id: Competition2027Id;
  name: string;
  shortName: string;
  season: 2027;
  squadCategory: AgendaSquadCategory;
  availabilityStatus: CompetitionAvailabilityStatus;
  confirmationLevel: AgendaConfirmationLevel;
  windowStartIso: string | null;
  windowEndIso: string | null;
  windowLabel: string;
  stageSummary: string;
  structure: CompetitionStructure2027;
  counts: {
    totalMatches: number;
    spfcMatches: number;
    confirmedMatches: number;
    partialMatches: number;
    finishedResults: number;
    standingsRows: number;
  };
  standingsAvailable: boolean;
  standingsOfficialDefinitive: boolean;
  standingsUnavailableReason: string | null;
  nextSpfcMatch: CompetitionMatch2027 | null;
  latestSpfcResult: CompetitionMatch2027 | null;
  officialSource: AgendaOfficialSource;
  notes: string;
}

export interface Competition2027DetailPayload {
  schemaVersion: '1.0';
  season: 2027;
  generatedAtIso: string;
  competition: CompetitionSummary2027;
  matches: CompetitionMatch2027[];
  spfcMatches: CompetitionMatch2027[];
  results: CompetitionMatch2027[];
  knockoutMatches: CompetitionMatch2027[];
  standings: CompetitionStandingsBlock2027;
  officialUpdateNotices: AgendaOfficialNotice[];
  informativeReferences: AgendaInformativeReference[];
  divergences: AgendaDivergenceRecord[];
  historicalBoundaryNote: string;
  secondarySync: CompetitionSecondarySyncMeta;
  meta: {
    fromCache: boolean;
    cacheTtlMinutes: number;
    preservedLastValid: boolean;
    upstreamCallsMade: number;
  };
}

export interface Competitions2027OverviewPayload {
  schemaVersion: '1.0';
  season: 2027;
  generatedAtIso: string;
  competitions: CompetitionSummary2027[];
  nextConfirmedSpfcMatch: CompetitionMatch2027 | null;
  historicalBoundaryNote: string;
  secondarySync: CompetitionSecondarySyncMeta;
  meta: {
    fromCache: boolean;
    cacheTtlMinutes: number;
    preservedLastValid: boolean;
    upstreamCallsMade: number;
  };
}

export interface CompetitionMatch2027DetailPayload {
  schemaVersion: '1.0';
  season: 2027;
  generatedAtIso: string;
  competition: {
    id: Competition2027Id;
    name: string;
    shortName: string;
    availabilityStatus: CompetitionAvailabilityStatus;
  };
  match: CompetitionMatch2027;
  relatedStandingsAvailable: boolean;
  relatedGroupStandings: CompetitionGroupStandings2027 | null;
  historicalBoundaryNote: string;
  meta: {
    fromCache: boolean;
    cacheTtlMinutes: number;
    preservedLastValid: boolean;
    upstreamCallsMade: number;
  };
}

export interface CompetitionsSnapshotResponse<T> {
  httpStatus: 200 | 404 | 503;
  payload: T;
  etag: string | null;
  cacheControl: string;
}

export interface Secondary2027MatchCandidate {
  externalMatchId: number | string;
  competitionId: Competition2027Id;
  externalCompetitionId: number;
  competitionName: string;
  season: number;
  stageKind?: CompetitionStageKind;
  stageLabel: string;
  groupName?: string | null;
  roundNumber?: number | null;
  kickoffIso?: string | null;
  dateIso?: string | null;
  timeBrasilia?: string | null;
  venueName?: string | null;
  venueCity?: string | null;
  status: StandingsMatchStatus | string | null | undefined;
  homeTeam: {
    dadosFutebolId?: number | null;
    apiFootballId?: number | null;
    canonicalId?: string | null;
    name: string;
    abbr?: string | null;
    state?: string | null;
    escudoUrl?: string | null;
  };
  awayTeam: {
    dadosFutebolId?: number | null;
    apiFootballId?: number | null;
    canonicalId?: string | null;
    name: string;
    abbr?: string | null;
    state?: string | null;
    escudoUrl?: string | null;
  };
  homeScore: number | null | undefined;
  awayScore: number | null | undefined;
  scoreReliable?: boolean;
  walkover?: StandingsWalkoverInfo | null;
  discipline?: StandingsDisciplineInfo | null;
}

export interface Secondary2027FetchOutcome {
  checked: boolean;
  has2027Coverage: boolean;
  status: 'not_configured' | 'no_2027_coverage' | 'ok' | 'error';
  lastHttpStatus: number | null;
  errorMessage: string | null;
  sourceLabel: string;
  upstreamCallsMade: number;
  matches: Secondary2027MatchCandidate[];
}

export const COMPETITIONS_2027_TTL_MS = {
  standard: 6 * 60 * 60 * 1000, // 6 hours
  nearMatchWindow: 30 * 60 * 1000, // 30 minutes within 72h of a confirmed match
  secondaryProbe: 24 * 60 * 60 * 1000, // 24 hours for competitions?temporada=2027 check
  manualCooldown: 90 * 1000, // 90 seconds guard on manual refresh
} as const;

const NEAR_MATCH_WINDOW_MS = 72 * 60 * 60 * 1000;

const HISTORICAL_BOUNDARY_NOTE =
  'Temporada 2027 estritamente separada do acervo encerrado de 2026: nenhum clube, placar ou tabela de 2026 é reaproveitado como dado de 2027.';

const COMPETITIONS_2027_CACHE_FILE = path.resolve(
  process.env.CACHE_DIR?.trim() || os.tmpdir(),
  'central-tricolor-competitions-2027-cache-v2.json'
);

const UNANNOUNCED_BROADCAST: AgendaBroadcastInfo = {
  status: 'unannounced',
  distributionType: 'unannounced',
  isConfirmed: false,
  label: 'Transmissão ainda não divulgada',
  distributionLabel: 'Aguardando definição oficial',
  channels: [],
};

const UNANNOUNCED_FIELD_STATUS: AgendaFieldStatus = {
  date: 'unannounced',
  time: 'unannounced',
  venue: 'unannounced',
  broadcast: 'unannounced',
};

export function isValidCompetition2027Id(value: string): value is Competition2027Id {
  return (VALID_COMPETITION_2027_IDS as readonly string[]).includes(value);
}

export function isValidCompetitionMatchId(value: string): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  const trimmed = value.trim();
  if (trimmed !== value || trimmed.length < 3 || trimmed.length > 96) {
    return false;
  }
  return /^[a-z0-9][a-z0-9_-]{2,95}$/i.test(trimmed);
}

export function computeCompetitionsEtag(prefix: string, stableContent: unknown): string {
  const hash = crypto
    .createHash('sha256')
    .update(JSON.stringify(stableContent))
    .digest('hex')
    .slice(0, 20);
  return `W/"${prefix}-${hash}"`;
}

function resolveClubPresentation(
  clubsRegistry: readonly ClubRegistryEntry[],
  input: {
    canonicalId?: string | null;
    dadosFutebolId?: number | null;
    apiFootballId?: number | null;
    name: string;
    abbr?: string | null;
    state?: string | null;
    directVerifiedCrestUrl?: string | null;
  },
  competitionContext: string
): CompetitionClubPresentation {
  const resolved = resolveClubFromRegistry(clubsRegistry, {
    canonicalId: input.canonicalId,
    dadosFutebolId: input.dadosFutebolId,
    apiFootballId: input.apiFootballId,
    name: input.name,
    abbr: input.abbr,
    state: input.state,
    competitionContext,
    directVerifiedCrestUrl: input.directVerifiedCrestUrl,
  });

  const matchedEntry = resolved.canonicalId
    ? clubsRegistry.find((c) => c.canonicalId === resolved.canonicalId) ?? null
    : null;

  const normName = normalizeClubLookupText(input.name) || 'clube';
  const normState = input.state?.trim().toUpperCase() || null;
  const clubKey =
    resolved.canonicalId ??
    (typeof input.dadosFutebolId === 'number' && input.dadosFutebolId > 0
      ? `unregistered:df:${input.dadosFutebolId}`
      : typeof input.apiFootballId === 'number' && input.apiFootballId > 0
        ? `unregistered:af:${input.apiFootballId}`
        : normState
          ? `unregistered:${normName}:${normState.toLowerCase()}`
          : `unregistered:${normName}`);

  if (resolved.isOfficialSpfc) {
    return {
      clubKey: 'sao-paulo',
      canonicalId: 'sao-paulo',
      dadosFutebolId: matchedEntry?.externalIds.dadosFutebolId ?? 6,
      apiFootballId: matchedEntry?.externalIds.apiFootballId ?? 126,
      name: 'São Paulo',
      abbr: 'SAO',
      state: 'SP',
      crestUrl: OFFICIAL_SPFC_CREST_PATH,
      crestSource: 'local_official_spfc',
      crestVerified: true,
      isOfficialSpfc: true,
      disambiguationBlocked: false,
    };
  }

  return {
    clubKey,
    canonicalId: resolved.canonicalId,
    dadosFutebolId: input.dadosFutebolId ?? matchedEntry?.externalIds.dadosFutebolId ?? null,
    apiFootballId: input.apiFootballId ?? matchedEntry?.externalIds.apiFootballId ?? null,
    name: resolved.name,
    abbr: resolved.abbr,
    state: resolved.state,
    crestUrl: resolved.crestUrl,
    crestSource: resolved.crestSource,
    crestVerified: resolved.crestVerified,
    isOfficialSpfc: false,
    disambiguationBlocked: resolved.disambiguationBlocked,
  };
}

function extractCopinhaGroupName(stageLabel: string | null | undefined): string | null {
  if (!stageLabel) {
    return null;
  }
  const match = /grupo\s+([0-9]{1,2}|[a-z])/i.exec(stageLabel);
  if (!match) {
    return null;
  }
  return `Grupo ${match[1].toUpperCase()}`;
}

function extractRoundNumber(stageLabel: string | null | undefined, fallback: number | null): number | null {
  if (typeof fallback === 'number' && Number.isInteger(fallback) && fallback > 0) {
    return fallback;
  }
  if (!stageLabel) {
    return null;
  }
  const match = /(\d{1,2})\s*(?:ª|a)?\s*rodada/i.exec(stageLabel);
  if (match) {
    const parsed = Number(match[1]);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function inferStageKind(
  competitionId: Competition2027Id,
  stageLabel: string | null | undefined,
  explicitKind?: CompetitionStageKind
): CompetitionStageKind {
  if (explicitKind) {
    return explicitKind;
  }
  const norm = normalizeClubLookupText(stageLabel ?? '');
  if (
    norm.includes('mata mata') ||
    norm.includes('eliminatoria') ||
    norm.includes('segunda fase') ||
    norm.includes('2 fase') ||
    norm.includes('terceira fase') ||
    norm.includes('3 fase') ||
    norm.includes('oitavas') ||
    norm.includes('quartas') ||
    norm.includes('semifinal') ||
    norm.includes('final')
  ) {
    return 'knockout';
  }
  if (competitionId === 'copinha-2027') {
    return 'group';
  }
  if (competitionId === 'paulistao-2027') {
    return 'first_phase';
  }
  return 'league';
}

function extractDateAndTimeFromRawMatch(match: DadosFutebolRawMatch): {
  kickoffIso: string | null;
  dateIso: string | null;
  timeBrasilia: string | null;
} {
  if (match.data_realizacao) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(match.data_realizacao.trim());
    if (m) {
      const [, dd, mm, yyyy] = m;
      const dateIso = `${yyyy}-${mm}-${dd}`;
      const timeBrasilia =
        match.hora_realizacao && /^\d{2}:\d{2}$/.test(match.hora_realizacao.trim())
          ? match.hora_realizacao.trim()
          : null;
      const kickoffIso = timeBrasilia ? `${dateIso}T${timeBrasilia}:00-03:00` : null;
      return { kickoffIso, dateIso, timeBrasilia };
    }
  }
  const kickoffIso = parseDadosFutebolKickoffIso(match);
  if (kickoffIso) {
    const datePart = kickoffIso.slice(0, 10);
    const timeMatch = /T(\d{2}:\d{2})/.exec(kickoffIso);
    return {
      kickoffIso,
      dateIso: /^\d{4}-\d{2}-\d{2}$/.test(datePart) ? datePart : null,
      timeBrasilia: timeMatch ? timeMatch[1] : null,
    };
  }
  return { kickoffIso: null, dateIso: null, timeBrasilia: null };
}

function enrichStandingsRows(
  rows: readonly StandingsTableRow[],
  clubsRegistry: readonly ClubRegistryEntry[],
  competitionContext: string
): EnrichedStandingsRow2027[] {
  // Mandatory guard: never expose 0-played clubs as zeroed rows in 2027 standings tables
  const playedOnly = rows.filter((row) => row.played > 0);
  return playedOnly.map((row, idx) => {
    const presentation = resolveClubPresentation(
      clubsRegistry,
      {
        canonicalId: row.canonicalId,
        dadosFutebolId: row.dadosFutebolId,
        apiFootballId: row.apiFootballId,
        name: row.clubName,
        abbr: row.abbr,
        state: row.state,
      },
      competitionContext
    );

    return {
      ...row,
      position: idx + 1,
      crestUrl: presentation.crestUrl,
      crestSource: presentation.crestSource,
      crestVerified: presentation.crestVerified,
      isOfficialSpfc: presentation.isOfficialSpfc,
      isSpfc: presentation.isOfficialSpfc,
    };
  });
}

function toStandingsInput(match: CompetitionMatch2027): StandingsMatchInput {
  return {
    id: match.id,
    roundNumber: match.roundNumber,
    roundLabel: match.stageLabel,
    kickoffIso: match.kickoffIso,
    competitionContext: match.competitionName,
    status: match.matchStatus,
    homeTeam: {
      canonicalId: match.homeTeam.canonicalId,
      dadosFutebolId: match.homeTeam.dadosFutebolId,
      apiFootballId: match.homeTeam.apiFootballId,
      name: match.homeTeam.name,
      abbr: match.homeTeam.abbr,
      state: match.homeTeam.state,
    },
    awayTeam: {
      canonicalId: match.awayTeam.canonicalId,
      dadosFutebolId: match.awayTeam.dadosFutebolId,
      apiFootballId: match.awayTeam.apiFootballId,
      name: match.awayTeam.name,
      abbr: match.awayTeam.abbr,
      state: match.awayTeam.state,
    },
    homeScore: match.homeScore,
    awayScore: match.awayScore,
    scoreReliable: match.scoreReliable,
    walkover: match.walkover,
    discipline: match.discipline,
  };
}

export function deriveCompetitionAvailabilityStatus(params: {
  hasUpstreamFatalUnavailable?: boolean;
  totalMatches: number;
  confirmedMatches: number;
  partialMatches: number;
  eligibleResultsCount: number;
  standingsAvailable: boolean;
}): CompetitionAvailabilityStatus {
  if (params.hasUpstreamFatalUnavailable && params.totalMatches === 0) {
    return 'unavailable';
  }
  if (params.eligibleResultsCount > 0 && params.standingsAvailable) {
    return 'standings_available';
  }
  if (params.eligibleResultsCount > 0) {
    return 'results_available';
  }
  if (params.confirmedMatches > 0) {
    return 'fixtures_available';
  }
  if (params.partialMatches > 0 || params.totalMatches > 0) {
    return 'partially_available';
  }
  return 'not_started';
}

function buildOfficialMatchRecord(
  match: AgendaMatch2027,
  clubsRegistry: readonly ClubRegistryEntry[]
): CompetitionMatch2027 {
  const competitionContext = match.competitionName;
  const homeTeam = resolveClubPresentation(
    clubsRegistry,
    { name: match.homeTeamName },
    competitionContext
  );
  const awayTeam = resolveClubPresentation(
    clubsRegistry,
    { name: match.awayTeamName },
    competitionContext
  );
  const stageKind = inferStageKind(match.competitionId, match.stageLabel);
  const groupName =
    match.competitionId === 'copinha-2027' && stageKind === 'group'
      ? extractCopinhaGroupName(match.stageLabel)
      : null;

  return {
    id: match.id,
    competitionId: match.competitionId,
    competitionName: match.competitionName,
    competitionShortName: match.competitionShortName,
    season: 2027,
    squadCategory: match.squadCategory,
    stageKind,
    stageLabel: match.stageLabel,
    groupName,
    roundNumber: extractRoundNumber(match.stageLabel, match.orderIndex),
    orderIndex: match.orderIndex,
    homeTeam,
    awayTeam,
    isSpfcMatch: homeTeam.isOfficialSpfc || awayTeam.isOfficialSpfc,
    isSpfcHome: homeTeam.isOfficialSpfc ? true : awayTeam.isOfficialSpfc ? false : null,
    confirmationLevel: match.confirmationLevel,
    matchStatus: 'scheduled',
    dateIso: match.dateIso,
    timeBrasilia: match.timeBrasilia,
    kickoffIso: match.kickoffIso,
    venueName: match.venueName,
    venueCity: match.venueCity,
    broadcast: { ...match.broadcast, channels: [...match.broadcast.channels] },
    fieldStatus: { ...match.fieldStatus },
    homeScore: null,
    awayScore: null,
    scoreReliable: true,
    eligibleForStandings: false,
    walkover: null,
    discipline: null,
    dataSourceType: 'official_primary',
    officialSource: { ...match.officialSource },
    secondaryApiReference: match.secondaryApiReference ? { ...match.secondaryApiReference } : null,
    notes: match.notes,
  };
}

function buildStandingsBlock(
  competitionId: Competition2027Id,
  matches: readonly CompetitionMatch2027[],
  clubsRegistry: readonly ClubRegistryEntry[],
  competitionName: string
): CompetitionStandingsBlock2027 {
  const ruleset = getCompetitionRuleset2027(competitionId);
  // League / group / first-phase matches only feed standings tables (knockout stays separate)
  const tablePhaseMatches = matches.filter((m) => m.stageKind !== 'knockout');
  const standingsInputs = tablePhaseMatches.map(toStandingsInput);

  const calc: StandingsCalculationResult = calculateStandings(standingsInputs, {
    ruleset,
    clubsRegistry,
    competitionContext: competitionName,
    // Intentionally omit `participants` so 0-played clubs are NEVER emitted as zeroed rows
  });

  const overall = enrichStandingsRows(calc.overall, clubsRegistry, competitionName);
  const home = enrichStandingsRows(calc.home, clubsRegistry, competitionName);
  const away = enrichStandingsRows(calc.away, clubsRegistry, competitionName);

  // Per-group standings for Copinha 2027 (only for groups with >= 1 eligible match)
  const groups: CompetitionGroupStandings2027[] = [];
  if (competitionId === 'copinha-2027') {
    const byGroup = new Map<string, CompetitionMatch2027[]>();
    for (const match of tablePhaseMatches) {
      if (!match.groupName) {
        continue;
      }
      const list = byGroup.get(match.groupName);
      if (list) {
        list.push(match);
      } else {
        byGroup.set(match.groupName, [match]);
      }
    }

    const sortedGroupNames = Array.from(byGroup.keys()).sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { numeric: true })
    );

    for (const groupName of sortedGroupNames) {
      const groupMatches = byGroup.get(groupName)!;
      const groupCalc = calculateStandings(groupMatches.map(toStandingsInput), {
        ruleset,
        clubsRegistry,
        competitionContext: competitionName,
      });
      if (groupCalc.audit.eligibleMatches > 0) {
        const groupRows = enrichStandingsRows(groupCalc.overall, clubsRegistry, competitionName);
        if (groupRows.length > 0) {
          const isGroupDefinitive =
            groupCalc.tiebreakAudit.officialRegulationValidated &&
            groupCalc.tiebreakAudit.unresolvedTiesOverall.length === 0 &&
            groupCalc.tiebreakAudit.unavailableCriteria.length === 0;
          groups.push({
            groupName,
            available: true,
            isOfficialDefinitive: isGroupDefinitive,
            eligibleMatches: groupCalc.audit.eligibleMatches,
            rows: groupRows,
            unresolvedTies: groupCalc.tiebreakAudit.unresolvedTiesOverall,
          });
        }
      }
    }
  }

  const available = calc.audit.eligibleMatches > 0 && overall.length > 0;
  const hasUnresolvedTies = calc.tiebreakAudit.unresolvedTiesOverall.length > 0;
  const hasUnavailableCriteria = calc.tiebreakAudit.unavailableCriteria.length > 0;
  const isOfficialDefinitive =
    available &&
    calc.tiebreakAudit.officialRegulationValidated &&
    !hasUnresolvedTies &&
    !hasUnavailableCriteria;

  let reasonUnavailable: string | null = null;
  if (!available) {
    if (competitionId === 'brasileirao-2027') {
      reasonUnavailable =
        'Classificação indisponível: o Brasileirão Série A 2027 ainda não iniciou e não há partidas encerradas elegíveis (dados de 2026 não são reutilizados).';
    } else if (competitionId === 'copinha-2027') {
      reasonUnavailable =
        'Classificação dos grupos ainda indisponível: nenhuma partida encerrada elegível registrada na Copinha 2027 até o momento.';
    } else {
      reasonUnavailable =
        'Classificação ainda indisponível: nenhuma partida encerrada elegível registrada no Paulistão 2027 até o momento.';
    }
  }

  let definitivenessNote: string;
  if (!available) {
    definitivenessNote =
      'Nenhuma tabela zerada foi gerada enquanto não houver partidas encerradas elegíveis em 2027.';
  } else if (isOfficialDefinitive) {
    definitivenessNote =
      'Classificação calculada pelo StandingsEngine com regulamento oficial validado e sem empates técnicos pendentes.';
  } else if (hasUnresolvedTies && !calc.tiebreakAudit.officialRegulationValidated) {
    definitivenessNote =
      'Classificação provisória não definitiva: regulamento oficial de desempate 2027 não validado e há empate técnico pendente (ordem alfabética é apenas auxiliar).';
  } else if (hasUnresolvedTies) {
    definitivenessNote =
      'Classificação não definitiva: há empate técnico pendente por critérios ausentes ou empatados (ordem alfabética é apenas auxiliar).';
  } else {
    definitivenessNote =
      'Classificação provisória: regulamento oficial de desempate 2027 ainda não validado; aplicados apenas critérios básicos determinísticos (pontos, vitórias, saldo e gols pró).';
  }

  return {
    available,
    isOfficialDefinitive,
    reasonUnavailable,
    definitivenessNote,
    ruleset: calc.ruleset,
    tiebreakAudit: calc.tiebreakAudit,
    audit: calc.audit,
    overall: available ? overall : [],
    home: available ? home : [],
    away: available ? away : [],
    groups,
  };
}

function deriveKnockoutStageStatus(
  competitionId: Competition2027Id,
  knockoutMatches: readonly CompetitionMatch2027[]
): 'not_started' | 'in_progress' | 'finished' | null {
  if (competitionId === 'brasileirao-2027') {
    return null;
  }
  if (knockoutMatches.length === 0) {
    return 'not_started';
  }
  const hasFinalFinished = knockoutMatches.some(
    (m) =>
      normalizeClubLookupText(m.stageLabel) === 'final' &&
      (m.matchStatus === 'finished' || m.matchStatus === 'walkover')
  );
  if (hasFinalFinished) {
    return 'finished';
  }
  return 'in_progress';
}

function buildCompetitionStructure(
  competitionId: Competition2027Id,
  matches: readonly CompetitionMatch2027[],
  standings: CompetitionStandingsBlock2027,
  knockoutMatches: readonly CompetitionMatch2027[]
): CompetitionStructure2027 {
  const uniqueClubKeys = new Set<string>();
  const completedRounds = new Set<number>();

  for (const match of matches) {
    uniqueClubKeys.add(match.homeTeam.clubKey);
    uniqueClubKeys.add(match.awayTeam.clubKey);
    if (
      match.eligibleForStandings &&
      typeof match.roundNumber === 'number' &&
      match.roundNumber > 0
    ) {
      completedRounds.add(match.roundNumber);
    }
  }

  const knockoutStageStatus = deriveKnockoutStageStatus(competitionId, knockoutMatches);

  if (competitionId === 'copinha-2027') {
    return {
      format: 'groups_and_knockout',
      plannedGroupsCount: 32,
      availableGroupsCount: standings.groups.length,
      plannedClubsCount: 128,
      confirmedParticipantsCount: uniqueClubKeys.size,
      plannedRoundsCount: null,
      completedRoundsCount: completedRounds.size,
      knockoutStageStatus,
      knockoutMatchesCount: knockoutMatches.length,
    };
  }

  if (competitionId === 'paulistao-2027') {
    return {
      format: 'first_phase_and_knockout',
      plannedGroupsCount: null,
      availableGroupsCount: 0,
      plannedClubsCount: null,
      confirmedParticipantsCount: uniqueClubKeys.size,
      plannedRoundsCount: null,
      completedRoundsCount: completedRounds.size,
      knockoutStageStatus,
      knockoutMatchesCount: knockoutMatches.length,
    };
  }

  return {
    format: 'double_round_robin',
    plannedGroupsCount: null,
    availableGroupsCount: 0,
    plannedClubsCount: 20,
    confirmedParticipantsCount: uniqueClubKeys.size,
    plannedRoundsCount: 38,
    completedRoundsCount: completedRounds.size,
    knockoutStageStatus: null,
    knockoutMatchesCount: 0,
  };
}

function selectNextAndLatestSpfcMatches(
  spfcMatches: readonly CompetitionMatch2027[],
  nowMs: number
): {
  nextSpfcMatch: CompetitionMatch2027 | null;
  latestSpfcResult: CompetitionMatch2027 | null;
} {
  const finished = spfcMatches
    .filter((m) => m.eligibleForStandings)
    .sort((a, b) => {
      const tsA = a.kickoffIso ? Date.parse(a.kickoffIso) : 0;
      const tsB = b.kickoffIso ? Date.parse(b.kickoffIso) : 0;
      if (tsA !== tsB) {
        return tsB - tsA;
      }
      return b.orderIndex - a.orderIndex;
    });

  const upcomingConfirmed = spfcMatches
    .filter(
      (m) =>
        !m.eligibleForStandings &&
        m.confirmationLevel === 'confirmed' &&
        m.kickoffIso !== null &&
        !Number.isNaN(Date.parse(m.kickoffIso)) &&
        Date.parse(m.kickoffIso) >= nowMs - 2 * 60 * 60 * 1000
    )
    .sort((a, b) => Date.parse(a.kickoffIso!) - Date.parse(b.kickoffIso!));

  const upcomingPartial = spfcMatches
    .filter((m) => !m.eligibleForStandings && m.confirmationLevel !== 'confirmed')
    .sort((a, b) => a.orderIndex - b.orderIndex);

  return {
    nextSpfcMatch: upcomingConfirmed[0] ?? upcomingPartial[0] ?? null,
    latestSpfcResult: finished[0] ?? null,
  };
}

/**
 * Pure, deterministic builder for a single 2027 competition.
 * Reuses ClubRegistry, StandingsEngine, and Agenda2027 without duplicating logic or calling any API.
 */
export function buildCompetition2027Detail(params: {
  competition: AgendaCompetition2027;
  officialMatches: readonly AgendaMatch2027[];
  secondaryMatches: readonly Secondary2027MatchCandidate[];
  clubsRegistry: readonly ClubRegistryEntry[];
  officialUpdateNotices: readonly AgendaOfficialNotice[];
  informativeReferences: readonly AgendaInformativeReference[];
  divergences: readonly AgendaDivergenceRecord[];
  secondarySync: CompetitionSecondarySyncMeta;
  generatedAtIso: string;
  nowMs: number;
  fromCache?: boolean;
  cacheTtlMinutes?: number;
  preservedLastValid?: boolean;
}): Competition2027DetailPayload {
  const { competition, clubsRegistry } = params;
  const competitionId = competition.id;
  const competitionContext = competition.name;

  // 1. Start from official Agenda 2027 matches (immutable official confirmation semantics)
  const mergedMatches: CompetitionMatch2027[] = params.officialMatches
    .filter((m) => m.competitionId === competitionId && m.season === 2027)
    .map((m) => buildOfficialMatchRecord(m, clubsRegistry));

  let rejectedNon2027Matches = 0;

  // 2. Reconcile secondary 2027 matches strictly enforcing season === 2027 & canonical club matching
  let secondaryOrderCounter = mergedMatches.length + 1;
  for (const candidate of params.secondaryMatches) {
    if (candidate.competitionId !== competitionId) {
      continue;
    }
    if (candidate.season !== 2027) {
      rejectedNon2027Matches += 1;
      continue;
    }

    const homeTeam = resolveClubPresentation(
      clubsRegistry,
      {
        canonicalId: candidate.homeTeam.canonicalId,
        dadosFutebolId: candidate.homeTeam.dadosFutebolId,
        apiFootballId: candidate.homeTeam.apiFootballId,
        name: candidate.homeTeam.name,
        abbr: candidate.homeTeam.abbr,
        state: candidate.homeTeam.state,
        directVerifiedCrestUrl: candidate.homeTeam.escudoUrl,
      },
      competitionContext
    );
    const awayTeam = resolveClubPresentation(
      clubsRegistry,
      {
        canonicalId: candidate.awayTeam.canonicalId,
        dadosFutebolId: candidate.awayTeam.dadosFutebolId,
        apiFootballId: candidate.awayTeam.apiFootballId,
        name: candidate.awayTeam.name,
        abbr: candidate.awayTeam.abbr,
        state: candidate.awayTeam.state,
        directVerifiedCrestUrl: candidate.awayTeam.escudoUrl,
      },
      competitionContext
    );

    if (homeTeam.clubKey === awayTeam.clubKey) {
      continue;
    }

    const stageKind = inferStageKind(competitionId, candidate.stageLabel, candidate.stageKind);
    const groupName =
      candidate.groupName?.trim() ||
      (competitionId === 'copinha-2027' && stageKind === 'group'
        ? extractCopinhaGroupName(candidate.stageLabel)
        : null);
    const normalizedStatus = normalizeMatchStatus(candidate.status, candidate.walkover);

    // Match against existing official match ONLY on exact home+away canonical club keys (never inverted!)
    const existingOfficial = mergedMatches.find(
      (m) =>
        m.dataSourceType === 'official_primary' &&
        m.stageKind === stageKind &&
        m.homeTeam.clubKey === homeTeam.clubKey &&
        m.awayTeam.clubKey === awayTeam.clubKey
    );

    if (existingOfficial) {
      const evalRes = evaluateMatchEligibility({
        id: existingOfficial.id,
        roundNumber: existingOfficial.roundNumber,
        kickoffIso: existingOfficial.kickoffIso ?? candidate.kickoffIso,
        competitionContext,
        status: normalizedStatus,
        homeTeam: { canonicalId: homeTeam.canonicalId, name: homeTeam.name },
        awayTeam: { canonicalId: awayTeam.canonicalId, name: awayTeam.name },
        homeScore: candidate.homeScore,
        awayScore: candidate.awayScore,
        scoreReliable: candidate.scoreReliable,
        walkover: candidate.walkover,
        discipline: candidate.discipline,
      });

      existingOfficial.matchStatus = normalizedStatus;
      existingOfficial.homeScore =
        typeof candidate.homeScore === 'number' && Number.isInteger(candidate.homeScore) && candidate.homeScore >= 0
          ? candidate.homeScore
          : null;
      existingOfficial.awayScore =
        typeof candidate.awayScore === 'number' && Number.isInteger(candidate.awayScore) && candidate.awayScore >= 0
          ? candidate.awayScore
          : null;
      existingOfficial.scoreReliable = candidate.scoreReliable ?? true;
      existingOfficial.walkover = candidate.walkover ?? null;
      existingOfficial.discipline = candidate.discipline ?? null;
      existingOfficial.eligibleForStandings = evalRes.eligible;
      existingOfficial.dataSourceType = 'official_plus_dados_futebol';

      if (!existingOfficial.secondaryApiReference) {
        existingOfficial.secondaryApiReference = {
          provider: 'dados-futebol',
          externalMatchId: Number(candidate.externalMatchId) || 0,
          competitionId: candidate.externalCompetitionId,
          competitionName: candidate.competitionName,
          kickoffIso: candidate.kickoffIso ?? null,
          dateIso: candidate.dateIso ?? null,
          timeBrasilia: candidate.timeBrasilia ?? null,
          venueName: candidate.venueName ?? null,
          statusLabel: String(candidate.status ?? normalizedStatus),
          observedAtIso: params.generatedAtIso,
          note: 'Dados de andamento/placar reconciliados da API secundária sem sobrescrever a tabela oficial.',
        };
      }
      continue;
    }

    // Check if inverted vs an official match — NEVER merge or duplicate inverted SPFC fixture
    const invertedOfficial = mergedMatches.find(
      (m) =>
        m.dataSourceType === 'official_primary' &&
        m.stageKind === stageKind &&
        m.homeTeam.clubKey === awayTeam.clubKey &&
        m.awayTeam.clubKey === homeTeam.clubKey
    );
    if (invertedOfficial) {
      continue;
    }

    const matchId = `df-2027-${competitionId}-${String(candidate.externalMatchId).replace(/[^a-z0-9_-]/gi, '')}`;
    const evalRes = evaluateMatchEligibility({
      id: matchId,
      roundNumber: candidate.roundNumber ?? null,
      kickoffIso: candidate.kickoffIso ?? null,
      competitionContext,
      status: normalizedStatus,
      homeTeam: {
        canonicalId: homeTeam.canonicalId,
        dadosFutebolId: homeTeam.dadosFutebolId,
        name: homeTeam.name,
      },
      awayTeam: {
        canonicalId: awayTeam.canonicalId,
        dadosFutebolId: awayTeam.dadosFutebolId,
        name: awayTeam.name,
      },
      homeScore: candidate.homeScore,
      awayScore: candidate.awayScore,
      scoreReliable: candidate.scoreReliable,
      walkover: candidate.walkover,
      discipline: candidate.discipline,
    });

    const isSpfcMatch = homeTeam.isOfficialSpfc || awayTeam.isOfficialSpfc;

    mergedMatches.push({
      id: matchId,
      competitionId,
      competitionName: competition.name,
      competitionShortName: competition.shortName,
      season: 2027,
      squadCategory: competition.squadCategory,
      stageKind,
      stageLabel: candidate.stageLabel || 'Rodada 2027',
      groupName,
      roundNumber: extractRoundNumber(candidate.stageLabel, candidate.roundNumber ?? null),
      orderIndex: secondaryOrderCounter,
      homeTeam,
      awayTeam,
      isSpfcMatch,
      isSpfcHome: homeTeam.isOfficialSpfc ? true : awayTeam.isOfficialSpfc ? false : null,
      // Secondary API NEVER promotes a match to official 'confirmed'
      confirmationLevel: 'partial',
      matchStatus: normalizedStatus,
      dateIso: candidate.dateIso ?? null,
      timeBrasilia: candidate.timeBrasilia ?? null,
      kickoffIso: candidate.kickoffIso ?? null,
      venueName: candidate.venueName ?? null,
      venueCity: candidate.venueCity ?? null,
      broadcast: { ...UNANNOUNCED_BROADCAST, channels: [] },
      fieldStatus: { ...UNANNOUNCED_FIELD_STATUS },
      homeScore:
        typeof candidate.homeScore === 'number' && Number.isInteger(candidate.homeScore) && candidate.homeScore >= 0
          ? candidate.homeScore
          : null,
      awayScore:
        typeof candidate.awayScore === 'number' && Number.isInteger(candidate.awayScore) && candidate.awayScore >= 0
          ? candidate.awayScore
          : null,
      scoreReliable: candidate.scoreReliable ?? true,
      eligibleForStandings: evalRes.eligible,
      walkover: candidate.walkover ?? null,
      discipline: candidate.discipline ?? null,
      dataSourceType: 'dados_futebol',
      officialSource: null,
      secondaryApiReference: {
        provider: 'dados-futebol',
        externalMatchId: Number(candidate.externalMatchId) || 0,
        competitionId: candidate.externalCompetitionId,
        competitionName: candidate.competitionName,
        kickoffIso: candidate.kickoffIso ?? null,
        dateIso: candidate.dateIso ?? null,
        timeBrasilia: candidate.timeBrasilia ?? null,
        venueName: candidate.venueName ?? null,
        statusLabel: String(candidate.status ?? normalizedStatus),
        observedAtIso: params.generatedAtIso,
        note: 'Partida obtida da API secundária (Dados Futebol — temporada 2027).',
      },
      notes: null,
    });
    secondaryOrderCounter += 1;
  }

  // Deterministic ordering: chronological when kickoff exists, otherwise by round/orderIndex
  mergedMatches.sort((a, b) => {
    const tsA = a.kickoffIso ? Date.parse(a.kickoffIso) : Number.NaN;
    const tsB = b.kickoffIso ? Date.parse(b.kickoffIso) : Number.NaN;
    if (Number.isFinite(tsA) && Number.isFinite(tsB) && tsA !== tsB) {
      return tsA - tsB;
    }
    if (Number.isFinite(tsA) !== Number.isFinite(tsB)) {
      return Number.isFinite(tsA) ? -1 : 1;
    }
    const roundA = a.roundNumber ?? Number.MAX_SAFE_INTEGER;
    const roundB = b.roundNumber ?? Number.MAX_SAFE_INTEGER;
    if (roundA !== roundB) {
      return roundA - roundB;
    }
    if (a.orderIndex !== b.orderIndex) {
      return a.orderIndex - b.orderIndex;
    }
    return a.id.localeCompare(b.id, 'en');
  });

  const spfcMatches = mergedMatches.filter((m) => m.isSpfcMatch);
  const results = mergedMatches.filter((m) => m.eligibleForStandings);
  const knockoutMatches = mergedMatches.filter((m) => m.stageKind === 'knockout');

  const standings = buildStandingsBlock(
    competitionId,
    mergedMatches,
    clubsRegistry,
    competition.name
  );

  const structure = buildCompetitionStructure(
    competitionId,
    mergedMatches,
    standings,
    knockoutMatches
  );

  const confirmedMatches = mergedMatches.filter((m) => m.confirmationLevel === 'confirmed').length;
  const partialMatches = mergedMatches.filter((m) => m.confirmationLevel === 'partial').length;

  const availabilityStatus = deriveCompetitionAvailabilityStatus({
    hasUpstreamFatalUnavailable: false,
    totalMatches: mergedMatches.length,
    confirmedMatches,
    partialMatches,
    eligibleResultsCount: results.length,
    standingsAvailable: standings.available,
  });

  const { nextSpfcMatch, latestSpfcResult } = selectNextAndLatestSpfcMatches(
    spfcMatches,
    params.nowMs
  );

  const summary: CompetitionSummary2027 = {
    id: competitionId,
    name: competition.name,
    shortName: competition.shortName,
    season: 2027,
    squadCategory: competition.squadCategory,
    availabilityStatus,
    confirmationLevel: competition.confirmationLevel,
    windowStartIso: competition.windowStartIso,
    windowEndIso: competition.windowEndIso,
    windowLabel: competition.windowLabel,
    stageSummary: competition.stageSummary,
    structure,
    counts: {
      totalMatches: mergedMatches.length,
      spfcMatches: spfcMatches.length,
      confirmedMatches,
      partialMatches,
      finishedResults: results.length,
      standingsRows: standings.available ? standings.overall.length : 0,
    },
    standingsAvailable: standings.available,
    standingsOfficialDefinitive: standings.isOfficialDefinitive,
    standingsUnavailableReason: standings.reasonUnavailable,
    nextSpfcMatch,
    latestSpfcResult,
    officialSource: { ...competition.officialSource },
    notes: competition.notes,
  };

  const notices = params.officialUpdateNotices.filter((n) =>
    n.matchedCompetitions.includes(competitionId)
  );
  const references = params.informativeReferences.filter((r) =>
    r.matchedCompetitions.includes(competitionId)
  );
  const divergences = params.divergences.filter((d) => d.competitionId === competitionId);

  const secondarySync: CompetitionSecondarySyncMeta = {
    ...params.secondarySync,
    rejectedNon2027Matches: params.secondarySync.rejectedNon2027Matches + rejectedNon2027Matches,
  };

  return {
    schemaVersion: '1.0',
    season: 2027,
    generatedAtIso: params.generatedAtIso,
    competition: summary,
    matches: mergedMatches,
    spfcMatches,
    results,
    knockoutMatches,
    standings,
    officialUpdateNotices: notices,
    informativeReferences: references,
    divergences,
    historicalBoundaryNote: HISTORICAL_BOUNDARY_NOTE,
    secondarySync,
    meta: {
      fromCache: Boolean(params.fromCache),
      cacheTtlMinutes: params.cacheTtlMinutes ?? Math.round(COMPETITIONS_2027_TTL_MS.standard / 60_000),
      preservedLastValid: Boolean(params.preservedLastValid),
      upstreamCallsMade: secondarySync.upstreamCallsMade,
    },
  };
}

async function defaultFetchSecondary2027Matches(options?: {
  forceRefresh?: boolean;
}): Promise<Secondary2027FetchOutcome> {
  const sourceLabel = 'API Dados Futebol (Plano Gratuito — temporada 2027)';
  if (!process.env.DADOS_FUTEBOL_TOKEN?.trim()) {
    return {
      checked: false,
      has2027Coverage: false,
      status: 'not_configured',
      lastHttpStatus: null,
      errorMessage: null,
      sourceLabel,
      upstreamCallsMade: 0,
      matches: [],
    };
  }

  let upstreamCallsMade = 0;

  const compsRes = await dadosFutebolProvider.requestEndpoint<DadosFutebolRawCompetition[]>(
    'competitions_2027',
    '/campeonatos?temporada=2027',
    COMPETITIONS_2027_TTL_MS.secondaryProbe,
    { forceRefresh: Boolean(options?.forceRefresh), cacheErrors: true }
  );

  if (!compsRes.fromCache) {
    upstreamCallsMade += 1;
  }

  if (!compsRes.ok) {
    return {
      checked: true,
      has2027Coverage: false,
      status: 'error',
      lastHttpStatus: compsRes.httpStatus || null,
      errorMessage:
        compsRes.httpStatus === 429
          ? 'Limite diário da API secundária atingido; mantendo último estado válido e dados oficiais.'
          : compsRes.httpStatus === 403 || compsRes.httpStatus === 404
            ? `API secundária indisponível para temporada 2027 (HTTP ${compsRes.httpStatus}).`
            : 'Falha temporária na consulta secundária da temporada 2027.',
      sourceLabel,
      upstreamCallsMade,
      matches: [],
    };
  }

  if (!Array.isArray(compsRes.data) || compsRes.data.length === 0) {
    return {
      checked: true,
      has2027Coverage: false,
      status: 'no_2027_coverage',
      lastHttpStatus: compsRes.httpStatus || 200,
      errorMessage: null,
      sourceLabel,
      upstreamCallsMade,
      matches: [],
    };
  }

  const targetComps = compsRes.data
    .map((comp) => ({
      comp,
      mappedId: mapSecondaryCompetitionId(comp.slug, comp.nome, Number(comp.temporada) || 0),
    }))
    .filter(
      (item): item is { comp: DadosFutebolRawCompetition; mappedId: Competition2027Id } =>
        item.mappedId !== null
    );

  if (targetComps.length === 0) {
    return {
      checked: true,
      has2027Coverage: false,
      status: 'no_2027_coverage',
      lastHttpStatus: compsRes.httpStatus || 200,
      errorMessage: null,
      sourceLabel,
      upstreamCallsMade,
      matches: [],
    };
  }

  const matches: Secondary2027MatchCandidate[] = [];
  let lastErrorHttpStatus: number | null = null;
  let lastErrorMessage: string | null = null;

  for (const { comp, mappedId } of targetComps) {
    const roundsRes = await dadosFutebolProvider.requestEndpoint<DadosFutebolRawRound[]>(
      `rounds_2027_${comp.id}`,
      `/campeonatos/${comp.id}/rodadas`,
      COMPETITIONS_2027_TTL_MS.standard,
      { forceRefresh: Boolean(options?.forceRefresh), cacheErrors: true }
    );
    if (!roundsRes.fromCache) {
      upstreamCallsMade += 1;
    }
    if (!roundsRes.ok || !Array.isArray(roundsRes.data)) {
      lastErrorHttpStatus = roundsRes.httpStatus || 503;
      lastErrorMessage = `Rodadas 2027 indisponíveis para ${comp.nome} (HTTP ${lastErrorHttpStatus}).`;
      continue;
    }

    const compSeason = Number(comp.temporada) || 0;
    for (const round of roundsRes.data) {
      for (const rawMatch of round.partidas ?? []) {
        if (!rawMatch.time_mandante?.nome || !rawMatch.time_visitante?.nome) {
          continue;
        }
        const parsedTime = extractDateAndTimeFromRawMatch(rawMatch);
        const stageLabel =
          rawMatch.rodada_nome?.trim() ||
          round.nome?.trim() ||
          (rawMatch.rodada_numero ? `${rawMatch.rodada_numero}ª Rodada` : 'Rodada 2027');

        matches.push({
          externalMatchId: rawMatch.id,
          competitionId: mappedId,
          externalCompetitionId: comp.id,
          competitionName: comp.nome,
          season: compSeason,
          stageLabel,
          groupName: mappedId === 'copinha-2027' ? extractCopinhaGroupName(stageLabel) : null,
          roundNumber: rawMatch.rodada_numero ?? round.numero ?? null,
          kickoffIso: parsedTime.kickoffIso,
          dateIso: parsedTime.dateIso,
          timeBrasilia: parsedTime.timeBrasilia,
          venueName: rawMatch.estadio?.trim() || null,
          venueCity: null,
          status: rawMatch.status,
          homeTeam: {
            dadosFutebolId: rawMatch.time_mandante.id,
            name: rawMatch.time_mandante.nome,
            abbr: rawMatch.time_mandante.sigla ?? null,
            escudoUrl: rawMatch.time_mandante.escudo_url ?? null,
          },
          awayTeam: {
            dadosFutebolId: rawMatch.time_visitante.id,
            name: rawMatch.time_visitante.nome,
            abbr: rawMatch.time_visitante.sigla ?? null,
            escudoUrl: rawMatch.time_visitante.escudo_url ?? null,
          },
          homeScore: rawMatch.placar_mandante,
          awayScore: rawMatch.placar_visitante,
          scoreReliable: true,
        });
      }
    }
  }

  return {
    checked: true,
    has2027Coverage: matches.length > 0 || targetComps.length > 0,
    status: lastErrorHttpStatus && matches.length === 0 ? 'error' : 'ok',
    lastHttpStatus: lastErrorHttpStatus ?? 200,
    errorMessage: lastErrorMessage,
    sourceLabel,
    upstreamCallsMade,
    matches,
  };
}

interface InternalCompetitionsBundle {
  generatedAtIso: string;
  fetchedAtMs: number;
  expiresAtMs: number;
  ttlMinutes: number;
  hasSecondaryData: boolean;
  secondarySync: CompetitionSecondarySyncMeta;
  detailsById: Record<Competition2027Id, Competition2027DetailPayload>;
  overview: Competitions2027OverviewPayload;
  overviewEtag: string;
  detailEtags: Record<Competition2027Id, string>;
}

export class Competitions2027Provider {
  private cached: InternalCompetitionsBundle | null = null;
  private lastValid: InternalCompetitionsBundle | null = null;
  private inflight: Promise<{ bundle: InternalCompetitionsBundle; fromCache: boolean; preservedLastValid: boolean }> | null = null;
  private lastManualRefreshMs = 0;

  private readonly cacheFilePath: string;
  private readonly now: () => number;
  private readonly getAgenda2027: (options?: { forceRefresh?: boolean }) => Promise<Agenda2027Payload>;
  private readonly getClubsRegistry: () => Promise<readonly ClubRegistryEntry[]>;
  private readonly fetchSecondary2027: (options?: {
    forceRefresh?: boolean;
  }) => Promise<Secondary2027FetchOutcome>;

  constructor(options?: {
    cacheFilePath?: string;
    disableDiskCache?: boolean;
    now?: () => number;
    agenda2027?: Pick<Agenda2027Provider, 'getAgenda2027'>;
    clubRegistry?: Pick<ClubRegistryService, 'getRegistrySnapshot'>;
    fetchSecondary2027?: (options?: {
      forceRefresh?: boolean;
    }) => Promise<Secondary2027FetchOutcome>;
  }) {
    this.cacheFilePath = options?.disableDiskCache
      ? ''
      : (options?.cacheFilePath ?? COMPETITIONS_2027_CACHE_FILE);
    this.now = options?.now ?? (() => Date.now());
    const agendaSvc = options?.agenda2027 ?? agenda2027Provider;
    this.getAgenda2027 = (opts) => agendaSvc.getAgenda2027(opts);
    const registrySvc = options?.clubRegistry ?? clubRegistryService;
    this.getClubsRegistry = async () => {
      try {
        const snap = await registrySvc.getRegistrySnapshot();
        return snap.payload.clubs;
      } catch {
        return CLUB_REGISTRY_SEED;
      }
    };
    this.fetchSecondary2027 = options?.fetchSecondary2027 ?? defaultFetchSecondary2027Matches;

    this.loadDiskCache();
  }

  invalidateMemoryCache(): void {
    this.cached = null;
  }

  private loadDiskCache(): void {
    if (!this.cacheFilePath) {
      return;
    }
    try {
      if (!fs.existsSync(this.cacheFilePath)) {
        return;
      }
      const parsed = JSON.parse(
        fs.readFileSync(this.cacheFilePath, 'utf8')
      ) as InternalCompetitionsBundle;
      if (
        parsed &&
        parsed.overview?.schemaVersion === '1.0' &&
        parsed.overview?.season === 2027 &&
        parsed.detailsById?.['copinha-2027'] &&
        parsed.detailsById?.['paulistao-2027'] &&
        parsed.detailsById?.['brasileirao-2027'] &&
        typeof parsed.overviewEtag === 'string'
      ) {
        this.lastValid = parsed;
        if (typeof parsed.expiresAtMs === 'number' && parsed.expiresAtMs > this.now()) {
          this.cached = parsed;
        }
      }
    } catch {
      // Ignore corrupt cache files
    }
  }

  private persistDiskCache(bundle: InternalCompetitionsBundle): void {
    if (!this.cacheFilePath) {
      return;
    }
    try {
      fs.writeFileSync(this.cacheFilePath, JSON.stringify(bundle), 'utf8');
    } catch {
      // Non-fatal in read-only environments
    }
  }

  private computeTtlMs(nextMatch: CompetitionMatch2027 | null, nowMs: number): number {
    if (nextMatch?.kickoffIso) {
      const kickoffMs = Date.parse(nextMatch.kickoffIso);
      if (!Number.isNaN(kickoffMs)) {
        const diffMs = kickoffMs - nowMs;
        if (diffMs >= -3 * 60 * 60 * 1000 && diffMs <= NEAR_MATCH_WINDOW_MS) {
          return COMPETITIONS_2027_TTL_MS.nearMatchWindow;
        }
      }
    }
    return COMPETITIONS_2027_TTL_MS.standard;
  }

  private async loadOrBuildBundle(options?: {
    forceRefresh?: boolean;
  }): Promise<{ bundle: InternalCompetitionsBundle; fromCache: boolean; preservedLastValid: boolean }> {
    const nowMs = this.now();
    const forceRequested = Boolean(options?.forceRefresh);
    const withinCooldown = nowMs - this.lastManualRefreshMs < COMPETITIONS_2027_TTL_MS.manualCooldown;

    if (this.cached && this.cached.expiresAtMs > nowMs && (!forceRequested || withinCooldown)) {
      return {
        bundle: this.cached,
        fromCache: true,
        preservedLastValid: false,
      };
    }

    if (this.inflight) {
      return this.inflight;
    }

    if (forceRequested && !withinCooldown) {
      this.lastManualRefreshMs = nowMs;
    }

    const run = (async (): Promise<{
      bundle: InternalCompetitionsBundle;
      fromCache: boolean;
      preservedLastValid: boolean;
    }> => {
      try {
        const generatedAtIso = new Date(nowMs).toISOString();
        const shouldForceSecondary = forceRequested && !withinCooldown;
        const [agendaPayload, clubsRegistry] = await Promise.all([
          this.getAgenda2027({ forceRefresh: false }),
          this.getClubsRegistry(),
        ]);

        let secondaryOutcome: Secondary2027FetchOutcome;
        try {
          secondaryOutcome = await this.fetchSecondary2027({
            forceRefresh: shouldForceSecondary,
          });
        } catch {
          secondaryOutcome = {
            checked: true,
            has2027Coverage: false,
            status: 'error',
            lastHttpStatus: 503,
            errorMessage: 'Falha de rede ao consultar a API secundária para 2027.',
            sourceLabel: 'API Dados Futebol (indisponível)',
            upstreamCallsMade: 0,
            matches: [],
          };
        }

        // Preserve last valid bundle if secondary API failed with 403/404/429/5xx or network error
        // AND we previously had valid secondary 2027 matches/standings so we never wipe live 2027 data!
        if (
          secondaryOutcome.status === 'error' &&
          this.lastValid &&
          this.lastValid.hasSecondaryData
        ) {
          const preservedSync: CompetitionSecondarySyncMeta = {
            ...this.lastValid.secondarySync,
            status: 'error',
            lastHttpStatus: secondaryOutcome.lastHttpStatus,
            errorMessage:
              secondaryOutcome.errorMessage ??
              'Falha na API secundária; último estado válido preservado.',
            upstreamCallsMade: secondaryOutcome.upstreamCallsMade,
          };

          const preservedDetails = {} as Record<Competition2027Id, Competition2027DetailPayload>;
          for (const id of VALID_COMPETITION_2027_IDS) {
            preservedDetails[id] = {
              ...this.lastValid.detailsById[id],
              secondarySync: preservedSync,
              meta: {
                ...this.lastValid.detailsById[id].meta,
                fromCache: true,
                preservedLastValid: true,
                upstreamCallsMade: secondaryOutcome.upstreamCallsMade,
              },
            };
          }

          const preservedOverview: Competitions2027OverviewPayload = {
            ...this.lastValid.overview,
            secondarySync: preservedSync,
            meta: {
              ...this.lastValid.overview.meta,
              fromCache: true,
              preservedLastValid: true,
              upstreamCallsMade: secondaryOutcome.upstreamCallsMade,
            },
          };

          const preservedBundle: InternalCompetitionsBundle = {
            ...this.lastValid,
            secondarySync: preservedSync,
            detailsById: preservedDetails,
            overview: preservedOverview,
          };

          return {
            bundle: preservedBundle,
            fromCache: true,
            preservedLastValid: true,
          };
        }

        const baseSecondarySync: CompetitionSecondarySyncMeta = {
          checked: secondaryOutcome.checked,
          has2027Coverage: secondaryOutcome.has2027Coverage,
          status: secondaryOutcome.status,
          lastHttpStatus: secondaryOutcome.lastHttpStatus,
          errorMessage: secondaryOutcome.errorMessage,
          sourceLabel: secondaryOutcome.sourceLabel,
          upstreamCallsMade: secondaryOutcome.upstreamCallsMade,
          rejectedNon2027Matches: 0,
        };

        const detailsById = {} as Record<Competition2027Id, Competition2027DetailPayload>;
        const detailEtags = {} as Record<Competition2027Id, string>;
        const summaries: CompetitionSummary2027[] = [];

        for (const compId of VALID_COMPETITION_2027_IDS) {
          const agendaComp = agendaPayload.competitions.find((c) => c.id === compId);
          if (!agendaComp) {
            throw new Error(`Competição oficial ${compId} ausente na Agenda 2027.`);
          }

          const detail = buildCompetition2027Detail({
            competition: agendaComp,
            officialMatches: agendaPayload.matches,
            secondaryMatches: secondaryOutcome.matches,
            clubsRegistry,
            officialUpdateNotices: agendaPayload.officialUpdateNotices,
            informativeReferences: agendaPayload.informativeReferences,
            divergences: agendaPayload.divergences,
            secondarySync: baseSecondarySync,
            generatedAtIso,
            nowMs,
            fromCache: false,
            preservedLastValid: false,
          });

          detailsById[compId] = detail;
          summaries.push(detail.competition);
        }

        const totalRejectedNon2027 = VALID_COMPETITION_2027_IDS.reduce(
          (acc, id) => acc + detailsById[id].secondarySync.rejectedNon2027Matches,
          0
        );
        const aggregatedSecondarySync: CompetitionSecondarySyncMeta = {
          ...baseSecondarySync,
          rejectedNon2027Matches: totalRejectedNon2027,
        };

        const confirmedUpcoming = summaries
          .map((s) => s.nextSpfcMatch)
          .filter(
            (m): m is CompetitionMatch2027 =>
              m !== null &&
              m.confirmationLevel === 'confirmed' &&
              m.kickoffIso !== null &&
              !Number.isNaN(Date.parse(m.kickoffIso))
          )
          .sort((a, b) => Date.parse(a.kickoffIso!) - Date.parse(b.kickoffIso!));

        const nextConfirmedSpfcMatch = confirmedUpcoming[0] ?? null;
        const ttlMs = this.computeTtlMs(nextConfirmedSpfcMatch, nowMs);
        const ttlMinutes = Math.round(ttlMs / 60_000);

        for (const compId of VALID_COMPETITION_2027_IDS) {
          detailsById[compId].meta.cacheTtlMinutes = ttlMinutes;
          detailEtags[compId] = computeCompetitionsEtag(`ct-comp27-${compId}-v1`, {
            schemaVersion: detailsById[compId].schemaVersion,
            competition: detailsById[compId].competition,
            matches: detailsById[compId].matches,
            standings: detailsById[compId].standings,
            divergences: detailsById[compId].divergences,
          });
        }

        const overview: Competitions2027OverviewPayload = {
          schemaVersion: '1.0',
          season: 2027,
          generatedAtIso,
          competitions: summaries,
          nextConfirmedSpfcMatch,
          historicalBoundaryNote: HISTORICAL_BOUNDARY_NOTE,
          secondarySync: aggregatedSecondarySync,
          meta: {
            fromCache: false,
            cacheTtlMinutes: ttlMinutes,
            preservedLastValid: false,
            upstreamCallsMade: aggregatedSecondarySync.upstreamCallsMade,
          },
        };

        const overviewEtag = computeCompetitionsEtag('ct-comp27-overview-v1', {
          schemaVersion: overview.schemaVersion,
          competitions: overview.competitions,
          nextConfirmedSpfcMatch: overview.nextConfirmedSpfcMatch,
        });

        const bundle: InternalCompetitionsBundle = {
          generatedAtIso,
          fetchedAtMs: nowMs,
          expiresAtMs: nowMs + ttlMs,
          ttlMinutes,
          hasSecondaryData: secondaryOutcome.matches.some((m) => m.season === 2027),
          secondarySync: aggregatedSecondarySync,
          detailsById,
          overview,
          overviewEtag,
          detailEtags,
        };

        this.cached = bundle;
        this.lastValid = bundle;
        this.persistDiskCache(bundle);

        return {
          bundle,
          fromCache: false,
          preservedLastValid: false,
        };
      } catch (err) {
        if (this.lastValid) {
          return {
            bundle: this.lastValid,
            fromCache: true,
            preservedLastValid: true,
          };
        }
        throw err;
      }
    })();

    this.inflight = run;
    try {
      return await run;
    } finally {
      this.inflight = null;
    }
  }

  async getOverviewSnapshot(options?: {
    forceRefresh?: boolean;
  }): Promise<CompetitionsSnapshotResponse<Competitions2027OverviewPayload>> {
    try {
      const { bundle, fromCache, preservedLastValid } = await this.loadOrBuildBundle(options);
      const payload: Competitions2027OverviewPayload = {
        ...bundle.overview,
        meta: {
          ...bundle.overview.meta,
          fromCache,
          preservedLastValid,
          upstreamCallsMade: fromCache ? 0 : bundle.overview.meta.upstreamCallsMade,
        },
      };
      return {
        httpStatus: 200,
        payload,
        etag: bundle.overviewEtag,
        cacheControl: preservedLastValid
          ? 'public, max-age=120, stale-while-revalidate=3600'
          : 'public, max-age=300, stale-while-revalidate=3600',
      };
    } catch {
      const generatedAtIso = new Date(this.now()).toISOString();
      return {
        httpStatus: 503,
        payload: {
          schemaVersion: '1.0',
          season: 2027,
          generatedAtIso,
          competitions: [],
          nextConfirmedSpfcMatch: null,
          historicalBoundaryNote: HISTORICAL_BOUNDARY_NOTE,
          secondarySync: {
            checked: false,
            has2027Coverage: false,
            status: 'error',
            lastHttpStatus: 503,
            errorMessage: 'Serviço de competições 2027 temporariamente indisponível.',
            sourceLabel: 'Indisponível',
            upstreamCallsMade: 0,
            rejectedNon2027Matches: 0,
          },
          meta: {
            fromCache: false,
            cacheTtlMinutes: 0,
            preservedLastValid: false,
            upstreamCallsMade: 0,
          },
        },
        etag: null,
        cacheControl: 'no-store',
      };
    }
  }

  async getCompetitionDetailSnapshot(
    competitionId: Competition2027Id,
    options?: { forceRefresh?: boolean }
  ): Promise<CompetitionsSnapshotResponse<Competition2027DetailPayload | { status: 'unavailable'; message: string }>> {
    try {
      const { bundle, fromCache, preservedLastValid } = await this.loadOrBuildBundle(options);
      const detail = bundle.detailsById[competitionId];
      const payload: Competition2027DetailPayload = {
        ...detail,
        meta: {
          ...detail.meta,
          fromCache,
          preservedLastValid,
          upstreamCallsMade: fromCache ? 0 : detail.meta.upstreamCallsMade,
        },
      };
      return {
        httpStatus: 200,
        payload,
        etag: bundle.detailEtags[competitionId],
        cacheControl: preservedLastValid
          ? 'public, max-age=120, stale-while-revalidate=3600'
          : 'public, max-age=300, stale-while-revalidate=3600',
      };
    } catch {
      return {
        httpStatus: 503,
        payload: {
          status: 'unavailable',
          message: 'Detalhes da competição 2027 temporariamente indisponíveis.',
        },
        etag: null,
        cacheControl: 'no-store',
      };
    }
  }

  async getMatchDetailSnapshot(
    matchId: string,
    options?: { forceRefresh?: boolean }
  ): Promise<
    CompetitionsSnapshotResponse<
      CompetitionMatch2027DetailPayload | { status: 'not_found' | 'unavailable'; message: string }
    >
  > {
    try {
      const { bundle, fromCache, preservedLastValid } = await this.loadOrBuildBundle(options);

      for (const compId of VALID_COMPETITION_2027_IDS) {
        const detail = bundle.detailsById[compId];
        const match = detail.matches.find((m) => m.id === matchId);
        if (!match) {
          continue;
        }

        const relatedGroupStandings =
          match.groupName
            ? detail.standings.groups.find((g) => g.groupName === match.groupName) ?? null
            : null;

        const payload: CompetitionMatch2027DetailPayload = {
          schemaVersion: '1.0',
          season: 2027,
          generatedAtIso: bundle.generatedAtIso,
          competition: {
            id: detail.competition.id,
            name: detail.competition.name,
            shortName: detail.competition.shortName,
            availabilityStatus: detail.competition.availabilityStatus,
          },
          match,
          relatedStandingsAvailable: detail.standings.available,
          relatedGroupStandings,
          historicalBoundaryNote: HISTORICAL_BOUNDARY_NOTE,
          meta: {
            fromCache,
            cacheTtlMinutes: bundle.ttlMinutes,
            preservedLastValid,
            upstreamCallsMade: fromCache ? 0 : detail.meta.upstreamCallsMade,
          },
        };

        const etag = computeCompetitionsEtag('ct-comp27-match-v1', {
          schemaVersion: payload.schemaVersion,
          competition: payload.competition,
          match: payload.match,
          relatedStandingsAvailable: payload.relatedStandingsAvailable,
          relatedGroupStandings: payload.relatedGroupStandings,
        });

        return {
          httpStatus: 200,
          payload,
          etag,
          cacheControl: preservedLastValid
            ? 'public, max-age=120, stale-while-revalidate=3600'
            : 'public, max-age=300, stale-while-revalidate=3600',
        };
      }

      return {
        httpStatus: 404,
        payload: {
          status: 'not_found',
          message: 'Partida 2027 não encontrada.',
        },
        etag: null,
        cacheControl: 'no-store',
      };
    } catch {
      return {
        httpStatus: 503,
        payload: {
          status: 'unavailable',
          message: 'Detalhes da partida 2027 temporariamente indisponíveis.',
        },
        etag: null,
        cacheControl: 'no-store',
      };
    }
  }
}

export const competitions2027Provider = new Competitions2027Provider();
