import type {
  AgendaBroadcastDistribution,
  AgendaConfirmationLevel,
  AgendaSquadCategory,
} from './agenda';
import type { ModuleId } from './modules';

export type GlanceWidgetSize = '2x2' | '4x2' | '4x4';

export type WidgetThemeVariant = 'tricolor-dark' | 'oled-black';

export type RefreshIntervalMinutes = 0 | 5 | 15 | 30;

export interface WidgetPreferences {
  size: GlanceWidgetSize;
  theme: WidgetThemeVariant;
  refreshIntervalMinutes: RefreshIntervalMinutes;
  showBroadcastSlot: boolean;
  showStandingsSlot: boolean;
}

export type WidgetSlotStatus =
  | 'ready'
  | 'scheduled'
  | 'finished'
  | 'awaiting_integration'
  | 'unavailable';

export interface GlanceSnapshotPayload {
  schemaVersion: string;
  clubCode: 'SPFC';
  generatedAtIso: string | null;
  season: number | null;
  sourceLabel: string | null;
  dataStatus: 'awaiting_integration' | 'unavailable' | 'ready';
  preferences: WidgetPreferences;
  nextMatch: {
    status: WidgetSlotStatus;
    label: string;
    competition: string | null;
    round: string | null;
    kickoffIso: string | null;
    scoreLabel: string | null;
    venueLabel: string | null;
    broadcastLabel: string | null;
    confirmationLevel?: AgendaConfirmationLevel | null;
    squadCategory?: AgendaSquadCategory | null;
    sourceLabel?: string | null;
  };
  liveMatch: {
    isActive: boolean;
    status: WidgetSlotStatus;
    summaryLabel: string;
  };
  standingsSummary: {
    status: WidgetSlotStatus;
    position: number | null;
    points: number | null;
    played: number | null;
    label: string;
  };
  deepLinks: Record<ModuleId, string>;
}

export interface AndroidBridgeContract {
  isNativeAndroidHost: boolean;
  hostKind: 'web-browser' | 'android-webview' | 'android-twa';
  pushWidgetSnapshot: (payload: GlanceSnapshotPayload) => {
    dispatched: boolean;
    channel: string;
  };
}

export type SeasonPhase =
  | 'live_match'
  | 'active_season'
  | 'pre_season'
  | 'off_season'
  | 'unavailable';

export interface WidgetMatchSummary {
  fixtureId: number | null;
  status: WidgetSlotStatus;
  label: string;
  homeTeam: string | null;
  awayTeam: string | null;
  homeScore: number | null;
  awayScore: number | null;
  scoreLabel: string | null;
  competition: string | null;
  round: string | null;
  kickoffIso: string | null;
  venueLabel: string | null;
  statusLabel: string | null;
  isSpfcHome: boolean | null;
  confirmationLevel?: AgendaConfirmationLevel;
  squadCategory?: AgendaSquadCategory;
  broadcastLabel?: string | null;
  broadcastDistribution?: AgendaBroadcastDistribution | null;
  sourceLabel?: string | null;
}

export interface WidgetNewsItem {
  id: string;
  title: string;
  summary: string;
  sourceId: string;
  sourceName: string;
  publishedAtIso: string;
  url: string;
  imageUrl: string | null;
  primaryCategory: string;
  marketStatus: string | null;
}

export interface WidgetVideoHighlight {
  id: string;
  videoId: string;
  title: string;
  channelId: string;
  channelName: string;
  isOfficial: boolean;
  publishedAtIso: string;
  url: string;
  thumbnailUrl: string;
}

export interface WidgetSourceState {
  status: 'ready' | 'stale' | 'unavailable';
  provider: string;
  updatedAtIso: string | null;
}

export interface GlanceSnapshotPayloadV2 {
  schemaVersion: '2.0';
  clubCode: 'SPFC';
  clubName: 'São Paulo Futebol Clube';
  dataStatus: 'ready' | 'partial' | 'stale' | 'unavailable';
  seasonPhase: SeasonPhase;
  seasonPhaseLabel: string;
  season: number | null;
  isSeasonEnded: boolean | null;
  updatedAtIso: string | null;
  liveMatch: {
    isActive: boolean;
    status: WidgetSlotStatus;
    summaryLabel: string;
    fixture: WidgetMatchSummary | null;
    detailsLimited: boolean;
  };
  nextMatch: WidgetMatchSummary | null;
  lastResult: WidgetMatchSummary | null;
  standingsSummary: {
    status: WidgetSlotStatus;
    leagueName: string | null;
    season: number | null;
    position: number | null;
    points: number | null;
    played: number | null;
    label: string;
  };
  headlineNews: WidgetNewsItem | null;
  secondaryNews: WidgetNewsItem[];
  featuredVideo: WidgetVideoHighlight | null;
  agenda2027Summary?: {
    nextConfirmedMatch: WidgetMatchSummary | null;
    nextProfessionalMatch: WidgetMatchSummary | null;
    nextSub20Match: WidgetMatchSummary | null;
    confirmedCount: number;
    partialCount: number;
    competitionsCount: number;
  };
  sources: {
    sports: WidgetSourceState;
    news: WidgetSourceState;
    videos: WidgetSourceState;
    agenda2027?: WidgetSourceState;
  };
  meta: {
    fromCache: boolean;
    preservedLastValid: boolean;
    recommendedRefreshSeconds: number;
  };
  deepLinks: Record<ModuleId, string>;
}

