export type AgendaCompetitionId = 'copinha-2027' | 'paulistao-2027' | 'brasileirao-2027';

export type AgendaSquadCategory = 'profissional' | 'sub20';

/**
 * Confirmation semantics:
 * - 'confirmed': date AND time officially confirmed by the primary official authority (FPF, SPFC, CBF).
 * - 'partial': confirmed official information exists (e.g., matchup/home-away/venue),
 *   but date or time is not yet officially defined.
 * - 'unannounced': insufficient official information to present the item as partially confirmed.
 */
export type AgendaConfirmationLevel = 'confirmed' | 'partial' | 'unannounced';

export type AgendaFieldConfirmation = 'confirmed' | 'unannounced';

export type AgendaBroadcastStatus =
  | 'confirmed_free'
  | 'confirmed_open_tv'
  | 'confirmed_pay_tv'
  | 'confirmed_streaming'
  | 'unannounced';

export type AgendaBroadcastDistribution =
  | 'free_streaming'
  | 'open_tv'
  | 'pay_tv'
  | 'paid_streaming'
  | 'unannounced';

export type AgendaSourceOrganization = 'FPF' | 'SPFC' | 'CBF';

export type AgendaSourcePriority = 'official_primary' | 'secondary_api' | 'informative_rss';

export interface AgendaOfficialSource {
  organization: AgendaSourceOrganization;
  label: string;
  url: string;
  documentUrl: string | null;
  publishedAtIso: string | null;
  verifiedAtIso: string;
  priority: 'official_primary';
}

export interface AgendaFieldStatus {
  date: AgendaFieldConfirmation;
  time: AgendaFieldConfirmation;
  venue: AgendaFieldConfirmation;
  broadcast: AgendaFieldConfirmation;
}

export interface AgendaBroadcastInfo {
  status: AgendaBroadcastStatus;
  distributionType: AgendaBroadcastDistribution;
  isConfirmed: boolean;
  label: string;
  distributionLabel: string;
  channels: string[];
}

export interface AgendaSecondaryApiReference {
  provider: 'dados-futebol';
  externalMatchId: number;
  competitionId: number;
  competitionName: string;
  kickoffIso: string | null;
  dateIso: string | null;
  timeBrasilia: string | null;
  venueName: string | null;
  statusLabel: string;
  observedAtIso: string;
  note: string;
}

export interface AgendaDivergenceRecord {
  matchId: string;
  competitionId: AgendaCompetitionId;
  field: 'date' | 'time' | 'venue' | 'home_away' | 'broadcast';
  officialValue: string | null;
  secondaryValue: string | null;
  secondarySource: 'dados-futebol';
  resolution: 'kept_official';
  note: string;
  detectedAtIso: string;
}

export interface AgendaMatch2027 {
  id: string;
  competitionId: AgendaCompetitionId;
  competitionName: string;
  competitionShortName: string;
  season: 2027;
  squadCategory: AgendaSquadCategory;
  stageLabel: string;
  orderIndex: number;
  homeTeamName: string;
  awayTeamName: string;
  isSpfcHome: boolean;
  confirmationLevel: AgendaConfirmationLevel;
  dateIso: string | null;
  timeBrasilia: string | null;
  kickoffIso: string | null;
  venueName: string | null;
  venueCity: string | null;
  broadcast: AgendaBroadcastInfo;
  fieldStatus: AgendaFieldStatus;
  officialSource: AgendaOfficialSource;
  secondaryApiReference: AgendaSecondaryApiReference | null;
  notes: string | null;
}

export interface AgendaCompetition2027 {
  id: AgendaCompetitionId;
  name: string;
  shortName: string;
  season: 2027;
  squadCategory: AgendaSquadCategory;
  confirmationLevel: AgendaConfirmationLevel;
  windowStartIso: string | null;
  windowEndIso: string | null;
  windowLabel: string;
  stageSummary: string;
  matchCount: number;
  confirmedMatchCount: number;
  partialMatchCount: number;
  officialSource: AgendaOfficialSource;
  notes: string;
}

export interface AgendaOfficialNotice {
  id: string;
  organization: AgendaSourceOrganization;
  sourceId: string;
  sourceName: string;
  title: string;
  url: string;
  publishedAtIso: string;
  matchedCompetitions: AgendaCompetitionId[];
  priority: 'official_primary';
}

export interface AgendaInformativeReference {
  id: string;
  sourceId: string;
  sourceName: string;
  title: string;
  url: string;
  publishedAtIso: string;
  matchedCompetitions: AgendaCompetitionId[];
  priority: 'informative_rss';
  disclaimer: string;
}

export interface Agenda2027Payload {
  status: 'ready';
  season: 2027;
  generatedAtIso: string;
  verifiedAtIso: string;
  competitions: AgendaCompetition2027[];
  matches: AgendaMatch2027[];
  nextConfirmedMatch: AgendaMatch2027 | null;
  nextProfessionalMatch: AgendaMatch2027 | null;
  nextSub20Match: AgendaMatch2027 | null;
  officialUpdateNotices: AgendaOfficialNotice[];
  informativeReferences: AgendaInformativeReference[];
  divergences: AgendaDivergenceRecord[];
  syncStatus: {
    officialSeedActive: true;
    secondaryApiChecked: boolean;
    secondaryApiHas2027Coverage: boolean;
    secondaryApiEnrichedMatches: number;
    secondaryApiSourceLabel: string;
    officialNoticesCount: number;
    informativeReferencesCount: number;
    divergencesCount: number;
    lastCheckedAtIso: string;
  };
  meta: {
    fromCache: boolean;
    cacheTtlMinutes: number;
    policySummary: string;
  };
}
