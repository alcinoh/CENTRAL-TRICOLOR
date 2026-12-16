export type DataAvailabilityStatus =
  | 'awaiting_integration'
  | 'unavailable'
  | 'ready';

export interface DataEnvelope<T> {
  status: DataAvailabilityStatus;
  data: T;
  sourceLabel: string;
  message: string;
  checkedAtIso: string | null;
}

export type NewsCategoryId =
  | 'todas'
  | 'profissional'
  | 'mercado'
  | 'base'
  | 'clube';

export interface NewsSourceConfig {
  id: string;
  name: string;
  scope: string;
  category: Exclude<NewsCategoryId, 'todas'>;
  integrationMethod: string;
}

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  sourceName: string;
  category: Exclude<NewsCategoryId, 'todas'>;
  publishedAtIso: string;
  url: string;
}

export type VideoChannelId =
  | 'todos'
  | 'spfctv'
  | 'nicola'
  | 'gabriel-sa'
  | 'uol'
  | 'espn';

export interface VideoChannelConfig {
  id: Exclude<VideoChannelId, 'todos'>;
  name: string;
  handle: string;
  editorialFocus: string;
  isOfficial: boolean;
  platform: 'YouTube';
}

export interface VideoItem {
  id: string;
  channelId: Exclude<VideoChannelId, 'todos'>;
  title: string;
  publishedAtIso: string;
  durationSeconds: number;
  url: string;
}

export type CompetitionId =
  | 'todos'
  | 'brasileirao'
  | 'libertadores'
  | 'copa-do-brasil'
  | 'paulistao';

export interface CompetitionConfig {
  id: Exclude<CompetitionId, 'todos'>;
  name: string;
  shortName: string;
  format: 'pontos-corridos' | 'grupos-e-mata-mata' | 'mata-mata' | 'estadual';
  standingsSupported: boolean;
}

export type MatchesTabId = 'proximos' | 'resultados' | 'calendario';

export interface MatchFixture {
  id: string;
  competitionId: Exclude<CompetitionId, 'todos'>;
  homeTeam: string;
  awayTeam: string;
  kickoffIso: string;
  venue: string;
  status: 'scheduled' | 'live' | 'finished';
  homeScore: number | null;
  awayScore: number | null;
}

export type LiveDetailTabId = 'lances' | 'estatisticas' | 'escalacoes';

export interface LiveMatchSnapshot {
  fixture: MatchFixture | null;
  elapsedMinutes: number | null;
  periodLabel: string | null;
  events: Array<{
    id: string;
    minute: number;
    type: string;
    description: string;
  }>;
  stats: Array<{
    key: string;
    label: string;
    spfcValue: string | null;
    opponentValue: string | null;
  }>;
}

export type BroadcastCategoryId =
  | 'todos'
  | 'tv-aberta'
  | 'tv-fechada'
  | 'streaming'
  | 'youtube';

export interface BroadcastPlatformConfig {
  id: string;
  name: string;
  category: Exclude<BroadcastCategoryId, 'todos'>;
  categoryLabel: string;
  typicalCompetitions: string;
}

export interface StandingsZoneRule {
  label: string;
  positions: string;
  indicatorClass: string;
}

export interface StandingsRow {
  position: number;
  clubName: string;
  isSpfc: boolean;
  points: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
}
