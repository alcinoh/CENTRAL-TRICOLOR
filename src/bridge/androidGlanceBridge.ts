import { MODULES } from '../config/navigation';
import {
  formatCompetitionNamePtBr,
  formatMatchDatePtBr,
  formatSeasonLabelPtBr,
  formatStatusPtBr,
  formatVenue,
} from '../services/footballFormatters';
import type { FootballOverviewPayload } from '../types/football';
import type { ModuleId } from '../types/modules';
import type {
  AndroidBridgeContract,
  GlanceSnapshotPayload,
  WidgetPreferences,
} from '../types/widget';

declare global {
  interface Window {
    CentralTricolorAndroidBridge?: {
      pushWidgetSnapshotJson?: (payloadJson: string) => void;
    };
  }
}

export function buildDeepLinksMap(): Record<ModuleId, string> {
  return MODULES.reduce((acc, mod) => {
    acc[mod.id] = mod.androidDeepLink;
    return acc;
  }, {} as Record<ModuleId, string>);
}

/**
 * Builds the canonical JSON payload intended for Android Kotlin / Jetpack Glance
 * AppWidget persistence (DataStore / SharedPreferences via WorkManager).
 * Uses real 2026 football data when provided and falls back honestly when unavailable.
 */
export function buildGlanceWidgetSnapshot(
  preferences: WidgetPreferences,
  nowIso: string | null = null,
  overview: FootballOverviewPayload | null = null
): GlanceSnapshotPayload {
  const deepLinks = buildDeepLinksMap();

  if (!overview) {
    return {
      schemaVersion: '1.1',
      clubCode: 'SPFC',
      generatedAtIso: nowIso,
      season: null,
      sourceLabel: null,
      dataStatus: 'awaiting_integration',
      preferences,
      nextMatch: {
        status: 'awaiting_integration',
        label: 'Próximo jogo aguardando integração',
        competition: null,
        round: null,
        kickoffIso: null,
        scoreLabel: null,
        venueLabel: null,
        broadcastLabel: preferences.showBroadcastSlot
          ? 'Transmissão indisponível'
          : null,
      },
      liveMatch: {
        isActive: false,
        status: 'awaiting_integration',
        summaryLabel: 'Sem partida em tempo real conectada',
      },
      standingsSummary: {
        status: 'awaiting_integration',
        position: null,
        points: null,
        played: null,
        label: preferences.showStandingsSlot
          ? 'Posição na tabela indisponível'
          : 'Oculto nas preferências do widget',
      },
      deepLinks,
    };
  }

  if (overview.status === 'unavailable') {
    return {
      schemaVersion: '1.1',
      clubCode: 'SPFC',
      generatedAtIso: nowIso ?? overview.meta.fetchedAtIso,
      season: overview.activeSeason,
      sourceLabel: overview.sourceLabel ?? 'API Dados Futebol (Plano Gratuito)',
      dataStatus: 'unavailable',
      preferences,
      nextMatch: {
        status: 'unavailable',
        label: 'Calendário temporariamente indisponível',
        competition: null,
        round: null,
        kickoffIso: null,
        scoreLabel: null,
        venueLabel: null,
        broadcastLabel: preferences.showBroadcastSlot
          ? 'Grade de emissoras indisponível'
          : null,
      },
      liveMatch: {
        isActive: false,
        status: 'unavailable',
        summaryLabel: 'Consulta ao vivo indisponível no momento',
      },
      standingsSummary: {
        status: 'unavailable',
        position: null,
        points: null,
        played: null,
        label: preferences.showStandingsSlot
          ? 'Classificação indisponível no momento'
          : 'Oculto nas preferências do widget',
      },
      deepLinks,
    };
  }

  const liveFixture = overview.live.isLive ? overview.live.fixture : null;
  const upcomingFixture = overview.upcomingFixtures[0] ?? null;
  const latestResult = overview.recentResults[0] ?? null;
  const featured = liveFixture ?? upcomingFixture ?? latestResult;

  const isSeasonEnded =
    Boolean(overview.isSeasonEnded) ||
    (!liveFixture && !upcomingFixture && Boolean(latestResult));

  const competitionLabel = featured
    ? `${formatCompetitionNamePtBr(featured.leagueName)} ${formatSeasonLabelPtBr(featured.season, isSeasonEnded)}`
    : null;

  const featuredScoreLabel =
    featured && featured.category !== 'scheduled'
      ? `${featured.homeScore ?? 0} × ${featured.awayScore ?? 0}`
      : null;

  const featuredLabel = featured
    ? featuredScoreLabel
      ? `${featured.homeTeamName} ${featuredScoreLabel} ${featured.awayTeamName}`
      : `${featured.homeTeamName} × ${featured.awayTeamName}`
    : 'Nenhuma partida registrada na temporada atual';

  const nextMatchStatus = liveFixture
    ? 'ready'
    : upcomingFixture
      ? 'scheduled'
      : latestResult
        ? 'finished'
        : 'unavailable';

  const broadcastLabel = preferences.showBroadcastSlot
    ? 'Grade de emissoras não fornecida pela API gratuita'
    : null;

  const liveSummaryLabel = liveFixture
    ? `${liveFixture.homeTeamName} ${liveFixture.homeScore ?? 0} × ${liveFixture.awayScore ?? 0} ${liveFixture.awayTeamName} (${formatStatusPtBr(liveFixture.statusShort, liveFixture.elapsedMinutes)})`
    : 'Sem partida do SPFC ao vivo';

  const standing = overview.spfcPrimaryStanding;
  const standingLabel = !preferences.showStandingsSlot
    ? 'Oculto nas preferências do widget'
    : standing
      ? `${standing.position}º lugar · ${standing.points} pts · ${standing.played} J (${formatCompetitionNamePtBr(standing.leagueName)} ${formatSeasonLabelPtBr(standing.season, isSeasonEnded)})`
      : 'Classificação indisponível no momento';

  const generatedAt = nowIso ?? overview.meta.fetchedAtIso;

  return {
    schemaVersion: '1.1',
    clubCode: 'SPFC',
    generatedAtIso: generatedAt,
    season: overview.activeSeason,
    sourceLabel: overview.sourceLabel ?? 'API Dados Futebol (Plano Gratuito)',
    dataStatus: 'ready',
    preferences,
    nextMatch: {
      status: nextMatchStatus,
      label: featuredLabel,
      competition: competitionLabel,
      round: featured?.leagueRound
        ? `${featured.leagueRound}${featured.kickoffIso ? ` · ${formatMatchDatePtBr(featured.kickoffIso)}` : ''}`
        : featured?.kickoffIso
          ? formatMatchDatePtBr(featured.kickoffIso)
          : null,
      kickoffIso: featured?.kickoffIso ?? null,
      scoreLabel: featuredScoreLabel,
      venueLabel: featured ? formatVenue(featured.venueName, featured.venueCity) : null,
      broadcastLabel,
    },
    liveMatch: {
      isActive: Boolean(liveFixture),
      status: 'ready',
      summaryLabel: liveSummaryLabel,
    },
    standingsSummary: {
      status: standing ? 'ready' : 'unavailable',
      position: standing?.position ?? null,
      points: standing?.points ?? null,
      played: standing?.played ?? null,
      label: standingLabel,
    },
    deepLinks,
  };
}

/**
 * Resolves an incoming Android Intent / Deep Link (e.g. "centraltricolor://ao-vivo"
 * or query param "?modulo=ao-vivo") into a valid ModuleId.
 */
export function resolveAndroidDeepLink(rawTarget: string | null | undefined): ModuleId {
  if (!rawTarget) {
    return 'inicio';
  }
  const cleaned = rawTarget
    .trim()
    .toLowerCase()
    .replace(/^centraltricolor:\/\//, '')
    .replace(/^\/+/, '')
    .split(/[?#]/)[0];

  const found = MODULES.find((m) => m.id === cleaned);
  return found ? found.id : 'inicio';
}

export function createAndroidBridge(): AndroidBridgeContract {
  const hasNativeBridge =
    typeof window !== 'undefined' &&
    typeof window.CentralTricolorAndroidBridge?.pushWidgetSnapshotJson === 'function';

  return {
    isNativeAndroidHost: hasNativeBridge,
    hostKind: hasNativeBridge ? 'android-webview' : 'web-browser',
    pushWidgetSnapshot(payload: GlanceSnapshotPayload) {
      if (hasNativeBridge && window.CentralTricolorAndroidBridge?.pushWidgetSnapshotJson) {
        window.CentralTricolorAndroidBridge.pushWidgetSnapshotJson(JSON.stringify(payload));
        return {
          dispatched: true,
          channel: 'AndroidJavascriptInterface (Jetpack Glance)',
        };
      }
      return {
        dispatched: false,
        channel: 'Web Preview (contrato pronto para WebView / TWA)',
      };
    },
  };
}
