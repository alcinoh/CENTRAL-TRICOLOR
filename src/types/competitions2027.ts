import type { ClubCrestSource } from '../config/clubRegistrySeed';
import type {
  AgendaBroadcastInfo,
  AgendaCompetitionId,
  AgendaConfirmationLevel,
  AgendaDivergenceRecord,
  AgendaFieldStatus,
  AgendaInformativeReference,
  AgendaOfficialNotice,
  AgendaOfficialSource,
  AgendaSecondaryApiReference,
  AgendaSquadCategory,
} from './agenda';

export type Competition2027Id = AgendaCompetitionId;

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

export type CompetitionStageKind = 'group' | 'first_phase' | 'league' | 'knockout';

export type CompetitionMatchSourceType =
  | 'official_primary'
  | 'dados_futebol'
  | 'official_plus_dados_futebol';

export type StandingsMatchStatus2027 =
  | 'finished'
  | 'walkover'
  | 'scheduled'
  | 'live'
  | 'postponed'
  | 'suspended'
  | 'cancelled'
  | 'unknown';

export type FormOutcome2027 = 'V' | 'E' | 'D';

export type TiebreakCriterionId2027 =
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

export interface StandingsWalkoverInfo2027 {
  officialConfirmed: boolean;
  winnerSide?: 'home' | 'away' | null;
  awardedHomeScore?: number | null;
  awardedAwayScore?: number | null;
  officialNote?: string | null;
}

export interface StandingsDisciplineInfo2027 {
  homeRedCards?: number | null;
  awayRedCards?: number | null;
  homeYellowCards?: number | null;
  awayYellowCards?: number | null;
}

export interface StandingsRulesetConfig2027 {
  id: string;
  competitionName: string;
  season: number | null;
  pointsForWin: number;
  pointsForDraw: number;
  pointsForLoss: number;
  tiebreakers: readonly TiebreakCriterionId2027[];
  headToHeadMaxTiedTeams?: number | null;
  officialRegulationValidated: boolean;
  regulationSourceNote: string;
}

export interface UnresolvedTieGroup2027 {
  positions: readonly number[];
  clubKeys: readonly string[];
  clubNames: readonly string[];
  missingCriteria: readonly TiebreakCriterionId2027[];
  note: string;
}

export interface StandingsMatchAudit2027 {
  totalInputMatches: number;
  eligibleMatches: number;
  eligibleWalkoverMatches: number;
  excludedMatches: number;
  excludedByReason: Record<string, number>;
}

export interface CompetitionClubPresentation2027 {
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
  homeTeam: CompetitionClubPresentation2027;
  awayTeam: CompetitionClubPresentation2027;
  isSpfcMatch: boolean;
  isSpfcHome: boolean | null;
  confirmationLevel: AgendaConfirmationLevel;
  matchStatus: StandingsMatchStatus2027;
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
  walkover: StandingsWalkoverInfo2027 | null;
  discipline: StandingsDisciplineInfo2027 | null;
  dataSourceType: CompetitionMatchSourceType;
  officialSource: AgendaOfficialSource | null;
  secondaryApiReference: AgendaSecondaryApiReference | null;
  notes: string | null;
}

export interface EnrichedStandingsRow2027 {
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
  lastFive: readonly FormOutcome2027[];
  lastFiveLabel: string;
  redCards: number | null;
  yellowCards: number | null;
  unresolvedTie: boolean;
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
  unresolvedTies: readonly UnresolvedTieGroup2027[];
}

export interface CompetitionStandingsBlock2027 {
  available: boolean;
  isOfficialDefinitive: boolean;
  reasonUnavailable: string | null;
  definitivenessNote: string;
  ruleset: StandingsRulesetConfig2027;
  tiebreakAudit: {
    officialRegulationValidated: boolean;
    configuredCriteria: readonly TiebreakCriterionId2027[];
    evaluableCriteria: readonly TiebreakCriterionId2027[];
    unavailableCriteria: readonly TiebreakCriterionId2027[];
    unresolvedTiesOverall: readonly UnresolvedTieGroup2027[];
    regulationNotice: string;
  };
  audit: StandingsMatchAudit2027;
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

export interface CompetitionSecondarySyncMeta2027 {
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
  secondarySync: CompetitionSecondarySyncMeta2027;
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
  secondarySync: CompetitionSecondarySyncMeta2027;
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

export type Competitions2027RefreshStatus = 'idle' | 'updated' | 'not_modified' | 'error';
