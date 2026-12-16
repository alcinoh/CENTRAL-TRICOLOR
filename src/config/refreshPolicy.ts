import type { ModuleId } from '../types/modules';
import type { RefreshIntervalMinutes, WidgetPreferences } from '../types/widget';

export interface ModuleRefreshSchedule {
  moduleId: ModuleId;
  recommendedIntervalSeconds: number;
  backgroundSyncEligible: boolean;
  strategyLabel: string;
}

export const MODULE_REFRESH_SCHEDULES: Record<ModuleId, ModuleRefreshSchedule> = {
  inicio: {
    moduleId: 'inicio',
    recommendedIntervalSeconds: 86400,
    backgroundSyncEligible: true,
    strategyLabel: 'Cache 24h (2026 encerrada) · Sem polling contínuo',
  },
  'ao-vivo': {
    moduleId: 'ao-vivo',
    recommendedIntervalSeconds: 90,
    backgroundSyncEligible: false,
    strategyLabel: 'Tempo real exclusivo da aba Ao Vivo (/partidas/ao-vivo)',
  },
  jogos: {
    moduleId: 'jogos',
    recommendedIntervalSeconds: 86400,
    backgroundSyncEligible: true,
    strategyLabel: 'Cache 24h (Brasileirão 2026 encerrado)',
  },
  noticias: {
    moduleId: 'noticias',
    recommendedIntervalSeconds: 900,
    backgroundSyncEligible: true,
    strategyLabel: 'Cache de 15 min · RSS gratuito oficial',
  },
  videos: {
    moduleId: 'videos',
    recommendedIntervalSeconds: 1500,
    backgroundSyncEligible: true,
    strategyLabel: 'Cache de 25 min · YouTube Atom + player integrado',
  },
  'onde-assistir': {
    moduleId: 'onde-assistir',
    recommendedIntervalSeconds: 86400,
    backgroundSyncEligible: true,
    strategyLabel: 'Referência 2026 · Player oficial preparado',
  },
  classificacao: {
    moduleId: 'classificacao',
    recommendedIntervalSeconds: 86400,
    backgroundSyncEligible: true,
    strategyLabel: 'Cache 24h (Brasileirão 2026 encerrado)',
  },
  widget: {
    moduleId: 'widget',
    recommendedIntervalSeconds: 900,
    backgroundSyncEligible: true,
    strategyLabel: 'WorkManager Android · Snapshot 2026 (encerrada)',
  },
};

export const DEFAULT_WIDGET_PREFERENCES: WidgetPreferences = {
  size: '4x2',
  theme: 'tricolor-dark',
  refreshIntervalMinutes: 15,
  showBroadcastSlot: true,
  showStandingsSlot: true,
};

const VALID_INTERVALS: readonly RefreshIntervalMinutes[] = [0, 5, 15, 30];

export function normalizeWidgetPreferences(
  input: Partial<WidgetPreferences> | null | undefined
): WidgetPreferences {
  if (!input) {
    return { ...DEFAULT_WIDGET_PREFERENCES };
  }

  const size =
    input.size === '2x2' || input.size === '4x2' || input.size === '4x4'
      ? input.size
      : DEFAULT_WIDGET_PREFERENCES.size;

  const theme =
    input.theme === 'tricolor-dark' || input.theme === 'oled-black'
      ? input.theme
      : DEFAULT_WIDGET_PREFERENCES.theme;

  const refreshIntervalMinutes = VALID_INTERVALS.includes(
    input.refreshIntervalMinutes as RefreshIntervalMinutes
  )
    ? (input.refreshIntervalMinutes as RefreshIntervalMinutes)
    : DEFAULT_WIDGET_PREFERENCES.refreshIntervalMinutes;

  return {
    size,
    theme,
    refreshIntervalMinutes,
    showBroadcastSlot:
      typeof input.showBroadcastSlot === 'boolean'
        ? input.showBroadcastSlot
        : DEFAULT_WIDGET_PREFERENCES.showBroadcastSlot,
    showStandingsSlot:
      typeof input.showStandingsSlot === 'boolean'
        ? input.showStandingsSlot
        : DEFAULT_WIDGET_PREFERENCES.showStandingsSlot,
  };
}
