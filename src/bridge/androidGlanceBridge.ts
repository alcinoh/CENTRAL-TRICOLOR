import { MODULES } from '../config/navigation';
import {
  formatCompetitionNamePtBr,
  formatMatchDatePtBr,
  formatSeasonLabelPtBr,
  formatStatusPtBr,
  formatVenue,
} from '../services/footballFormatters';
import type { Agenda2027Payload } from '../types/agenda';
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
  overview: FootballOverviewPayload | null = null,
  agenda2027: Agenda2027Payload | null = null
): GlanceSnapshotPayload {
  const deepLinks = buildDeepLinksMap();

  if (!overview && !agenda2027) {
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

  if (overview && overview.status === 'unavailable' && !agenda2027) {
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

  const liveFixture = overview?.status === 'ready' && overview.live.isLive ? overview.live.fixture : null;
  const upcomingFixture = overview?.status === 'ready' ? (overview.upcomingFixtures[0] ?? null) : null;
  const latestResult = overview?.status === 'ready' ? (overview.recentResults[0] ?? null) : null;
  const confirmedAgendaMatch = agenda2027?.nextConfirmedMatch ?? null;

  const useAgenda2027ForNextMatch = Boolean(!liveFixture && !upcomingFixture && confirmedAgendaMatch);
  const featured = liveFixture ?? upcomingFixture ?? latestResult;

  const isSeasonEnded =
    Boolean(overview?.isSeasonEnded) ||
    (!liveFixture && !upcomingFixture && Boolean(latestResult));

  const competitionLabel = useAgenda2027ForNextMatch && confirmedAgendaMatch
    ? confirmedAgendaMatch.competitionShortName
    : featured
      ? `${formatCompetitionNamePtBr(featured.leagueName)} ${formatSeasonLabelPtBr(featured.season, isSeasonEnded)}`
      : null;

  const featuredScoreLabel =
    !useAgenda2027ForNextMatch && featured && featured.category !== 'scheduled'
      ? `${featured.homeScore ?? 0} × ${featured.awayScore ?? 0}`
      : null;

  const featuredLabel = useAgenda2027ForNextMatch && confirmedAgendaMatch
    ? `${confirmedAgendaMatch.homeTeamName} × ${confirmedAgendaMatch.awayTeamName}`
    : featured
      ? featuredScoreLabel
        ? `${featured.homeTeamName} ${featuredScoreLabel} ${featured.awayTeamName}`
        : `${featured.homeTeamName} × ${featured.awayTeamName}`
      : 'Nenhuma partida registrada na temporada atual';

  const nextMatchStatus = liveFixture
    ? 'ready'
    : upcomingFixture || useAgenda2027ForNextMatch
      ? 'scheduled'
      : latestResult
        ? 'finished'
        : 'unavailable';

  const broadcastLabel = !preferences.showBroadcastSlot
    ? null
    : useAgenda2027ForNextMatch && confirmedAgendaMatch
      ? confirmedAgendaMatch.broadcast.isConfirmed
        ? `${confirmedAgendaMatch.broadcast.label} (${confirmedAgendaMatch.broadcast.distributionLabel})`
        : 'Transmissão ainda não divulgada'
      : 'Grade de emissoras não fornecida pela API gratuita';

  const liveSummaryLabel = liveFixture
    ? `${liveFixture.homeTeamName} ${liveFixture.homeScore ?? 0} × ${liveFixture.awayScore ?? 0} ${liveFixture.awayTeamName} (${formatStatusPtBr(liveFixture.statusShort, liveFixture.elapsedMinutes)})`
    : 'Sem partida do SPFC ao vivo';

  const standing = overview?.status === 'ready' ? overview.spfcPrimaryStanding : null;
  const standingLabel = !preferences.showStandingsSlot
    ? 'Oculto nas preferências do widget'
    : standing
      ? `${standing.position}º lugar · ${standing.points} pts · ${standing.played} J (${formatCompetitionNamePtBr(standing.leagueName)} ${formatSeasonLabelPtBr(standing.season, isSeasonEnded)})`
      : 'Classificação indisponível no momento';

  const generatedAt = nowIso ?? overview?.meta.fetchedAtIso ?? agenda2027?.generatedAtIso ?? null;

  return {
    schemaVersion: '1.1',
    clubCode: 'SPFC',
    generatedAtIso: generatedAt,
    season: useAgenda2027ForNextMatch ? 2027 : (overview?.activeSeason ?? 2027),
    sourceLabel: useAgenda2027ForNextMatch
      ? 'Agenda Oficial 2027 (FPF / SPFC / CBF) + API Dados Futebol'
      : (overview?.sourceLabel ?? 'API Dados Futebol (Plano Gratuito)'),
    dataStatus: 'ready',
    preferences,
    nextMatch: {
      status: nextMatchStatus,
      label: featuredLabel,
      competition: competitionLabel,
      round: useAgenda2027ForNextMatch && confirmedAgendaMatch
        ? `${confirmedAgendaMatch.stageLabel}${
            confirmedAgendaMatch.kickoffIso
              ? ` · ${formatMatchDatePtBr(confirmedAgendaMatch.kickoffIso)}`
              : ''
          }`
        : featured?.leagueRound
          ? `${featured.leagueRound}${featured.kickoffIso ? ` · ${formatMatchDatePtBr(featured.kickoffIso)}` : ''}`
          : featured?.kickoffIso
            ? formatMatchDatePtBr(featured.kickoffIso)
            : null,
      kickoffIso: useAgenda2027ForNextMatch && confirmedAgendaMatch
        ? confirmedAgendaMatch.kickoffIso
        : (featured?.kickoffIso ?? null),
      scoreLabel: featuredScoreLabel,
      venueLabel: useAgenda2027ForNextMatch && confirmedAgendaMatch
        ? formatVenue(confirmedAgendaMatch.venueName, confirmedAgendaMatch.venueCity)
        : featured
          ? formatVenue(featured.venueName, featured.venueCity)
          : null,
      broadcastLabel,
      ...(useAgenda2027ForNextMatch && confirmedAgendaMatch
        ? {
            confirmationLevel: confirmedAgendaMatch.confirmationLevel,
            squadCategory: confirmedAgendaMatch.squadCategory,
            sourceLabel: `${confirmedAgendaMatch.officialSource.organization} (Oficial)`,
          }
        : {}),
    },
    liveMatch: {
      isActive: Boolean(liveFixture),
      status: overview?.status === 'ready' ? 'ready' : 'unavailable',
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
