import { RotateCcw, Send } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  buildGlanceWidgetSnapshot,
  createAndroidBridge,
} from '../bridge/androidGlanceBridge';
import { BRAND_CONFIG } from '../config/brand';
import { MODULES, MODULE_BY_ID } from '../config/navigation';
import type { AutoRefreshState } from '../hooks/useAutoRefresh';
import { useWidgetPreferences } from '../hooks/useWidgetPreferences';
import { useFootballData } from '../providers/FootballDataProvider';
import {
  formatMatchTimePtBr,
  formatSeasonLabelPtBr,
} from '../services/footballFormatters';
import type {
  GlanceWidgetSize,
  RefreshIntervalMinutes,
  WidgetThemeVariant,
} from '../types/widget';
import { SpfcCrest } from '../components/brand/SpfcCrest';
import { TricolorStripe } from '../components/brand/TricolorStripe';
import { ModuleHeader } from '../components/common/ModuleHeader';

interface WidgetModuleProps {
  syncState: AutoRefreshState;
}

const SIZE_OPTIONS: readonly { id: GlanceWidgetSize; label: string; desc: string }[] = [
  { id: '2x2', label: '2×2 Compacto', desc: 'Escudo e status rápido' },
  { id: '4x2', label: '4×2 Clássico', desc: 'Jogo atual e transmissão' },
  { id: '4x4', label: '4×4 Completo', desc: 'Jogo, ao vivo e tabela' },
];

const INTERVAL_OPTIONS: readonly { value: RefreshIntervalMinutes; label: string }[] = [
  { value: 0, label: 'Manual' },
  { value: 5, label: '5 min' },
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
];

const THEME_OPTIONS: readonly { id: WidgetThemeVariant; label: string }[] = [
  { id: 'tricolor-dark', label: 'Tricolor escuro' },
  { id: 'oled-black', label: 'Preto OLED' },
];

export function WidgetModule({ syncState }: WidgetModuleProps) {
  const { preferences, updatePreferences, resetPreferences } = useWidgetPreferences();
  const { agenda2027, overview, isLoadingOverview } = useFootballData();
  const [bridgeFeedback, setBridgeFeedback] = useState<string | null>(null);

  const mod = MODULE_BY_ID.widget;
  const bridge = useMemo(() => createAndroidBridge(), []);

  const snapshotPayload = useMemo(
    () => buildGlanceWidgetSnapshot(preferences, syncState.lastCheckedAtIso, overview, agenda2027),
    [preferences, syncState.lastCheckedAtIso, overview, agenda2027]
  );

  const liveFixture = overview?.live.isLive ? overview.live.fixture : null;
  const upcoming2026 = overview?.upcomingFixtures[0] ?? null;
  const confirmed2027 = !liveFixture && !upcoming2026 ? (agenda2027?.nextConfirmedMatch ?? null) : null;
  const featuredFixture = liveFixture ?? upcoming2026 ?? overview?.recentResults[0] ?? null;

  const primaryStanding = overview?.spfcPrimaryStanding ?? null;
  const isSeasonEnded =
    Boolean(overview?.isSeasonEnded) ||
    (overview?.status === 'ready' &&
      !overview.live.isLive &&
      overview.upcomingFixtures.length === 0 &&
      overview.recentResults.length > 0);
  const seasonDisplayLabel = formatSeasonLabelPtBr(
    overview?.activeSeason ?? 2026,
    isSeasonEnded
  );

  const matchHeadingLabel =
    snapshotPayload.nextMatch.status === 'ready'
      ? 'Ao vivo'
      : snapshotPayload.nextMatch.status === 'scheduled'
        ? confirmed2027
          ? `Próximo jogo · ${confirmed2027.squadCategory === 'sub20' ? 'Sub-20' : '2027'}`
          : 'Próximo jogo'
        : snapshotPayload.nextMatch.status === 'finished'
          ? `Último jogo · ${seasonDisplayLabel}`
          : 'Próximo jogo';

  const compactMatchOpponent = confirmed2027
    ? confirmed2027.isSpfcHome
      ? `SPFC × ${confirmed2027.awayTeamName}`
      : `${confirmed2027.homeTeamName} × SPFC`
    : featuredFixture
      ? featuredFixture.isSpfcHome
        ? `SPFC × ${featuredFixture.awayTeamName}`
        : `${featuredFixture.homeTeamName} × SPFC`
      : 'SPFC × Adversário';

  const compactRightValue = confirmed2027
    ? (confirmed2027.timeBrasilia ?? '— : —')
    : featuredFixture
      ? featuredFixture.category === 'scheduled'
        ? formatMatchTimePtBr(featuredFixture.kickoffIso)
        : `${featuredFixture.homeScore ?? 0} × ${featuredFixture.awayScore ?? 0}`
      : '— : —';

  const handleDispatchTest = () => {
    const result = bridge.pushWidgetSnapshot(snapshotPayload);
    setBridgeFeedback(
      result.dispatched
        ? `Snapshot enviado ao host nativo via ${result.channel}.`
        : `Execução em navegador web: ${result.channel}. O payload JSON abaixo está pronto para o AppWidget Jetpack Glance.`
    );
  };

  const widgetSurfaceClass =
    preferences.theme === 'oled-black'
      ? 'bg-[#000000] border-white/15'
      : 'bg-[#141419] border-white/12';

  const widgetWidthClass =
    preferences.size === '2x2'
      ? 'max-w-[200px]'
      : preferences.size === '4x2'
        ? 'max-w-[340px]'
        : 'max-w-[340px]';

  return (
    <div className="space-y-8">
      <ModuleHeader
        title={mod.title}
        subtitle={mod.subtitle}
        plannedIntegration={mod.plannedIntegration}
        syncState={syncState}
      />

      {/* Configuration + Live Android Home Screen Preview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Widget Controls */}
        <section
          aria-label="Configurações do Widget Android"
          className="space-y-6 rounded-2xl border border-white/10 bg-[#121216] p-6 lg:col-span-6"
        >
          <div className="flex items-center justify-between gap-4 border-b border-white/8 pb-4">
            <div>
              <h2 className="font-display-tricolor text-2xl font-bold text-white">
                Preferências Jetpack Glance
              </h2>
              <p className="text-xs text-zinc-400">
                Persistidas localmente · Agenda Oficial 2027 e resumo final de {seasonDisplayLabel}
              </p>
            </div>
            <button
              type="button"
              onClick={resetPreferences}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/10 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-white/25 hover:text-white whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Restaurar</span>
            </button>
          </div>

          {/* Size selector */}
          <fieldset className="space-y-2.5">
            <legend className="text-xs font-semibold text-zinc-300">
              Grade do widget na tela inicial Android
            </legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {SIZE_OPTIONS.map((opt) => {
                const isSelected = preferences.size === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => updatePreferences({ size: opt.id })}
                    className={`flex min-h-[52px] flex-col items-start justify-center rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-[#E10600] bg-[#E10600]/15 text-white'
                        : 'border-white/10 bg-[#0D0D10] text-zinc-400 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <span className="text-xs font-semibold">{opt.label}</span>
                    <span className="text-[11px] text-zinc-400">{opt.desc}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Theme selector */}
          <fieldset className="space-y-2.5">
            <legend className="text-xs font-semibold text-zinc-300">
              Superfície visual
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {THEME_OPTIONS.map((opt) => {
                const isSelected = preferences.theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => updatePreferences({ theme: opt.id })}
                    className={`min-h-[44px] rounded-xl border px-4 py-2 text-xs font-semibold transition-colors ${
                      isSelected
                        ? 'border-[#E10600] bg-[#E10600]/15 text-white'
                        : 'border-white/10 bg-[#0D0D10] text-zinc-400 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* WorkManager interval */}
          <fieldset className="space-y-2.5">
            <legend className="text-xs font-semibold text-zinc-300">
              Intervalo previsto do WorkManager
            </legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {INTERVAL_OPTIONS.map((opt) => {
                const isSelected = preferences.refreshIntervalMinutes === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() =>
                      updatePreferences({ refreshIntervalMinutes: opt.value })
                    }
                    className={`min-h-[44px] rounded-xl border px-3 py-2 font-mono text-xs font-medium transition-colors tabular-nums ${
                      isSelected
                        ? 'border-[#E10600] bg-[#E10600]/15 text-white'
                        : 'border-white/10 bg-[#0D0D10] text-zinc-400 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Optional blocks */}
          <div className="space-y-2.5 border-t border-white/8 pt-4">
            <p className="text-xs font-semibold text-zinc-300">
              Blocos incluídos no snapshot
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={preferences.showBroadcastSlot}
                onClick={() =>
                  updatePreferences({
                    showBroadcastSlot: !preferences.showBroadcastSlot,
                  })
                }
                className={`min-h-[44px] rounded-xl border px-4 py-2 text-xs font-medium transition-colors ${
                  preferences.showBroadcastSlot
                    ? 'border-white/35 bg-white/10 text-white'
                    : 'border-white/10 bg-[#0D0D10] text-zinc-400'
                }`}
              >
                Transmissão (Onde assistir): {preferences.showBroadcastSlot ? 'Sim' : 'Não'}
              </button>

              <button
                type="button"
                aria-pressed={preferences.showStandingsSlot}
                onClick={() =>
                  updatePreferences({
                    showStandingsSlot: !preferences.showStandingsSlot,
                  })
                }
                className={`min-h-[44px] rounded-xl border px-4 py-2 text-xs font-medium transition-colors ${
                  preferences.showStandingsSlot
                    ? 'border-white/35 bg-white/10 text-white'
                    : 'border-white/10 bg-[#0D0D10] text-zinc-400'
                }`}
              >
                Resumo da tabela: {preferences.showStandingsSlot ? 'Sim' : 'Não'}
              </button>
            </div>
          </div>
        </section>

        {/* Right: Simulated Android Launcher Surface Preview */}
        <section
          aria-label="Prévia do Widget Android"
          className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0D0D10] p-6 lg:col-span-6"
        >
          <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display-tricolor text-2xl font-bold text-white">
              Prévia na tela inicial Android
            </h2>
            <span className="font-mono text-xs text-zinc-400 tabular-nums">
              Grade {preferences.size} ·{' '}
              {preferences.refreshIntervalMinutes === 0
                ? 'Manual'
                : `${preferences.refreshIntervalMinutes} min`}
            </span>
          </div>

          <div className="flex flex-1 items-center justify-center rounded-2xl border border-white/8 bg-gradient-to-b from-[#17171D] to-[#09090B] p-6 sm:p-8">
            <div
              data-testid="glance-widget-preview"
              data-widget-size={preferences.size}
              className={`w-full overflow-hidden rounded-[26px] border shadow-2xl transition-all ${widgetSurfaceClass} ${widgetWidthClass}`}
            >
              <TricolorStripe />
              <div className="space-y-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SpfcCrest size={22} showStars={false} />
                    <span className="font-display-tricolor text-sm font-bold tracking-wide text-white">
                      SPFC
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-zinc-400">
                    {confirmed2027
                      ? 'Agenda 2027'
                      : overview?.activeSeason
                        ? formatSeasonLabelPtBr(overview.activeSeason, isSeasonEnded)
                        : preferences.size}
                  </span>
                </div>

                {preferences.size === '2x2' ? (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-medium text-zinc-400">
                      {matchHeadingLabel}
                    </p>
                    <p className="truncate text-xs font-semibold text-white">
                      {isLoadingOverview && !featuredFixture
                        ? 'Carregando...'
                        : compactMatchOpponent}
                    </p>
                    <div className="flex items-baseline justify-between gap-2 pt-0.5">
                      <span className="font-mono text-sm font-semibold text-white tabular-nums">
                        {compactRightValue}
                      </span>
                      {preferences.showStandingsSlot && primaryStanding && (
                        <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                          {primaryStanding.position}º · {primaryStanding.points} pts
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3 border-y border-white/8 py-2.5">
                      <div className="min-w-0">
                        <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
                          {matchHeadingLabel}
                        </p>
                        <p className="mt-0.5 truncate text-xs font-semibold text-white">
                          {isLoadingOverview && !featuredFixture
                            ? 'Carregando dados de 2026...'
                            : compactMatchOpponent}
                        </p>
                        <p className="truncate text-[11px] text-zinc-400">
                          {snapshotPayload.nextMatch.competition
                            ? `${snapshotPayload.nextMatch.competition}${
                                snapshotPayload.nextMatch.round
                                  ? ` · ${snapshotPayload.nextMatch.round}`
                                  : ''
                              }`
                            : 'Sem dados da temporada disponíveis'}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-sm font-semibold text-white tabular-nums">
                        {compactRightValue}
                      </span>
                    </div>

                    {preferences.showBroadcastSlot && (
                      <p className="text-[11px] leading-snug text-zinc-400">
                        Onde assistir: {snapshotPayload.nextMatch.broadcastLabel ?? 'Indisponível'}
                      </p>
                    )}

                    {preferences.size === '4x4' && (
                      <div className="space-y-2 border-t border-white/8 pt-2.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2 text-zinc-300">
                          <span>Ao vivo</span>
                          <span
                            className={`truncate text-right ${
                              snapshotPayload.liveMatch.isActive
                                ? 'font-semibold text-[#E10600]'
                                : 'text-zinc-400'
                            }`}
                          >
                            {snapshotPayload.liveMatch.isActive
                              ? snapshotPayload.liveMatch.summaryLabel
                              : 'Sem partida do SPFC'}
                          </span>
                        </div>
                        {preferences.showStandingsSlot && (
                          <div className="flex items-center justify-between gap-2 text-zinc-300">
                            <span>
                              {isSeasonEnded ? 'Tabela final' : 'Brasileirão'}{' '}
                              {formatSeasonLabelPtBr(
                                primaryStanding?.season ?? 2026,
                                isSeasonEnded
                              )}
                            </span>
                            <span className="font-mono text-white tabular-nums">
                              {primaryStanding
                                ? `${primaryStanding.position}º · ${primaryStanding.points} pts · ${primaryStanding.played} J`
                                : 'Indisponível'}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-zinc-400">
              Pacote previsto:{' '}
              <span className="font-mono text-zinc-200">{BRAND_CONFIG.androidPackageName}</span>
            </p>
            <button
              type="button"
              onClick={handleDispatchTest}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#E10600] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#C40500] whitespace-nowrap"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Testar ponte Android</span>
            </button>
          </div>

          {bridgeFeedback && (
            <p
              role="status"
              className="mt-3 text-xs leading-relaxed text-zinc-300"
            >
              {bridgeFeedback}
            </p>
          )}
        </section>
      </div>

      {/* Technical Contract: JSON Payload & Deep Links */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section
          aria-label="Contrato JSON para Jetpack Glance"
          className="rounded-2xl border border-white/10 bg-[#121216] p-6"
        >
          <h2 className="font-display-tricolor text-2xl font-bold text-white">
            Payload JSON para Kotlin / Glance
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            Estrutura enviada à camada nativa via DataStore ou JavascriptInterface
          </p>
          <pre
            data-testid="glance-json-payload"
            className="mt-4 max-h-72 overflow-auto rounded-xl border border-white/8 bg-[#09090B] p-4 font-mono text-xs leading-relaxed text-zinc-300"
          >
            {JSON.stringify(snapshotPayload, null, 2)}
          </pre>
        </section>

        <section
          aria-label="Deep links Android mapeados"
          className="rounded-2xl border border-white/10 bg-[#121216] p-6"
        >
          <h2 className="font-display-tricolor text-2xl font-bold text-white">
            Rotas de Deep Link Android
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            Toques no widget abrem diretamente o módulo correspondente no APK
          </p>
          <ul className="mt-4 divide-y divide-white/8">
            {MODULES.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-4 py-2.5 text-xs"
              >
                <span className="font-medium text-white">{item.label}</span>
                <span className="font-mono text-zinc-400">{item.androidDeepLink}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
