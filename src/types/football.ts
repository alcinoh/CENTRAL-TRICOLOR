export interface FootballClubInfo {
  id: number;
  name: string;
  code: string | null;
  country: string;
  founded: number | null;
  venueName: string | null;
  venueCity: string | null;
}

export interface FootballCompetitionInfo {
  id: number;
  name: string;
  type: string;
  country: string;
  season: number;
  hasStandings: boolean;
  hasEvents: boolean;
  hasStatistics: boolean;
  hasLineups: boolean;
  isFinished?: boolean;
  accessStatus?: 'authorized' | 'plan_restricted' | 'no_data';
  accessNote?: string | null;
}

export interface RealMatchFixture {
  id: number;
  leagueId: number;
  leagueName: string;
  leagueRound: string | null;
  season: number;
  kickoffIso: string;
  venueName: string | null;
  venueCity: string | null;
  statusShort: string;
  statusLong: string;
  elapsedMinutes: number | null;
  category: 'scheduled' | 'live' | 'finished';
  homeTeamId: number;
  homeTeamName: string;
  homeTeamAbbr?: string | null;
  homeTeamCrestUrl?: string | null;
  awayTeamId: number;
  awayTeamName: string;
  awayTeamAbbr?: string | null;
  awayTeamCrestUrl?: string | null;
  homeScore: number | null;
  awayScore: number | null;
  isSpfcHome: boolean;
}

export interface RealLiveEvent {
  id: string;
  minute: number;
  extraMinute: number | null;
  teamId: number;
  teamName: string;
  playerName: string | null;
  assistName: string | null;
  type: 'Goal' | 'Card' | 'subst' | 'Var' | string;
  detail: string;
}

export interface RealLiveStatMetric {
  key: string;
  label: string;
  spfcValue: string | null;
  opponentValue: string | null;
}

export interface RealLiveLineupSide {
  teamName: string;
  formation: string | null;
  coachName: string | null;
  starters: Array<{ number: number | null; name: string; pos: string | null }>;
  substitutes: Array<{ number: number | null; name: string; pos: string | null }>;
}

export interface RealLiveMatchData {
  isLive: boolean;
  fixture: RealMatchFixture | null;
  events: RealLiveEvent[];
  stats: RealLiveStatMetric[];
  lineups: {
    spfc: RealLiveLineupSide | null;
    opponent: RealLiveLineupSide | null;
  };
  message: string;
  freePlanDetailsLimited?: boolean;
  detailsLimitationNote?: string | null;
  totalLiveTrackedMatches?: number;
}

export interface RealStandingsRow {
  position: number;
  teamId: number;
  clubName: string;
  teamAbbr?: string | null;
  clubCrestUrl?: string | null;
  isSpfc: boolean;
  points: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  winRate?: number | null;
  positionChange?: number | null;
  form: string | null;
  description: string | null;
}

export interface RealStandingsGroup {
  groupName: string;
  rows: RealStandingsRow[];
}

export interface FootballQuotaMeta {
  fromCache: boolean;
  fetchedAtIso: string;
  requestsRemaining: number | null;
  requestsLimit: number | null;
  sessionUpstreamCalls: number;
  endpointsUsed: string[];
}

export interface FootballCompetitionLimitation {
  competitionId: number;
  competitionName: string;
  season: number;
  note: string;
}

export interface FootballOverviewPayload {
  status: 'ready' | 'unavailable';
  sourceProvider?: 'dados-futebol' | 'api-football';
  sourceLabel?: string;
  isHistoricalArchive?: boolean;
  isSeasonEnded?: boolean;
  club: FootballClubInfo | null;
  activeSeason: number | null;
  availableSeasons: number[];
  planLimitationNote: string | null;
  competitionLimitations?: FootballCompetitionLimitation[];
  competitions: FootballCompetitionInfo[];
  upcomingFixtures: RealMatchFixture[];
  recentResults: RealMatchFixture[];
  allFixtures: RealMatchFixture[];
  live: RealLiveMatchData;
  spfcPrimaryStanding: {
    leagueId: number;
    leagueName: string;
    season: number;
    position: number;
    points: number;
    played: number;
  } | null;
  message: string;
  meta: FootballQuotaMeta;
}

export interface FootballStandingsPayload {
  status: 'ready' | 'unavailable';
  sourceProvider?: 'dados-futebol' | 'api-football';
  sourceLabel?: string;
  isHistoricalArchive?: boolean;
  isSeasonEnded?: boolean;
  leagueId: number;
  leagueName: string;
  season: number;
  hasStandings: boolean;
  groups: RealStandingsGroup[];
  message: string;
  meta: FootballQuotaMeta;
}
