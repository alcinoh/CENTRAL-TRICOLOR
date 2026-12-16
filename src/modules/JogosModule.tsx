import { useEffect, useMemo, useState } from 'react';
import { MODULE_BY_ID } from '../config/navigation';
import type { AutoRefreshState } from '../hooks/useAutoRefresh';
import { useFootballData } from '../providers/FootballDataProvider';
import {
  formatCompetitionNamePtBr,
  formatCompetitionRoundPtBr,
  formatMatchDatePtBr,
  formatMatchTimePtBr,
  formatSeasonLabelPtBr,
  formatStatusPtBr,
  formatVenue,
} from '../services/footballFormatters';
import type { MatchesTabId } from '../types/domain';
import type { RealMatchFixture } from '../types/football';
import { SpfcCrest } from '../components/brand/SpfcCrest';
import { DataStatusNotice } from '../components/common/DataStatusNotice';
import { ModuleHeader } from '../components/common/ModuleHeader';

interface JogosModuleProps {
  syncState: AutoRefreshState;
}

const INITIAL_VISIBLE_COUNT = 15;

function getTeamMonogram(teamName: string): string {
  const parts = teamName
    .replace(/[^A-Za-zÀ-ÿ0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return teamName.slice(0, 3).toUpperCase();
}

function getSpfcOutcomeLabel(match: RealMatchFixture, clubId: number | null): string | null {
  if (match.category !== 'finished' || match.homeScore === null || match.awayScore === null) {
    return null;
  }
  if (clubId === null) {
    return null;
  }
  const spfcGoals = match.homeTeamId === clubId ? match.homeScore : match.awayScore;
  const oppGoals = match.homeTeamId === clubId ? match.awayScore : match.homeScore;
  if (spfcGoals > oppGoals) {
    return 'Vitória do São Paulo';
  }
  if (spfcGoals < oppGoals) {
    return 'Derrota do São Paulo';
  }
  return 'Empate';
}

export function JogosModule({ syncState }: JogosModuleProps) {
  const {
    overview: currentOverview,
    isLoadingOverview: isLoadingCurrent,
    overviewError: currentError,
    refreshOverview,
    historicalOverview,
    isLoadingHistoricalOverview,
    historicalOverviewError,
    loadHistoricalOverview,
  } = useFootballData();

  const [datasetMode, setDatasetMode] = useState<'atual' | 'historico'>('atual');
  const [activeTab, setActiveTab] = useState<MatchesTabId>('proximos');
  const [userChangedTab, setUserChangedTab] = useState(false);
  const [selectedLeagueId, setSelectedLeagueId] = useState<number | 'todos'>('todos');
  const [showAllMatches, setShowAllMatches] = useState(false);

  const isHistoricalMode = datasetMode === 'historico';
  const overview = isHistoricalMode ? historicalOverview : currentOverview;
  const isLoadingOverview = isHistoricalMode ? isLoadingHistoricalOverview : isLoadingCurrent;
  const overviewError = isHistoricalMode ? historicalOverviewError : currentError;

  const mod = MODULE_BY_ID.jogos;
  const clubId = overview?.club?.id ?? null;
  const currentYear = new Date().getFullYear();
  const isHistoricalSeason =
    isHistoricalMode ||
    Boolean(overview?.isHistoricalArchive) ||
    (overview?.activeSeason !== null &&
      overview?.activeSeason !== undefined &&
      overview.activeSeason < currentYear);
  const isSeasonEnded =
    !isHistoricalSeason &&
    (Boolean(overview?.isSeasonEnded) ||
      Boolean(
        overview?.status === 'ready' &&
          overview.upcomingFixtures.length === 0 &&
          overview.recentResults.length > 0 &&
          !overview.live.isLive
      ));
  const currentSeasonLabel = formatSeasonLabelPtBr(
    currentOverview?.activeSeason ?? 2026,
    Boolean(currentOverview?.isSeasonEnded) ||
      Boolean(
        currentOverview?.status === 'ready' &&
          currentOverview.upcomingFixtures.length === 0 &&
          currentOverview.recentResults.length > 0
      )
  );
  const activeSeasonLabel = isHistoricalSeason
    ? String(overview?.activeSeason ?? 2024)
    : formatSeasonLabelPtBr(overview?.activeSeason ?? 2026, isSeasonEnded);

  // Lazy-load historical archive ONLY when the user explicitly switches to it
  useEffect(() => {
    if (isHistoricalMode && !historicalOverview && !isLoadingHistoricalOverview) {
      void loadHistoricalOverview(false);
    }
  }, [isHistoricalMode, historicalOverview, isLoadingHistoricalOverview, loadHistoricalOverview]);

  // Reset competition filter & pagination when switching between 2026 and historical archive
  useEffect(() => {
    setSelectedLeagueId('todos');
    setUserChangedTab(false);
    setShowAllMatches(false);
  }, [datasetMode]);

  // If the selected season has no upcoming fixtures (e.g. completed 2026 Brasileirão),
  // start on Resultados recentes so real matches appear immediately, while keeping Próximos accessible.
  useEffect(() => {
    if (
      !userChangedTab &&
      overview?.status === 'ready' &&
      overview.upcomingFixtures.length === 0 &&
      overview.recentResults.length > 0
    ) {
      setActiveTab('resultados');
    }
  }, [overview, userChangedTab]);

  useEffect(() => {
    setShowAllMatches(false);
  }, [activeTab, selectedLeagueId]);

  const competitions = overview?.competitions ?? [];
  const selectedCompetition = useMemo(
    () =>
      selectedLeagueId === 'todos'
        ? null
        : competitions.find((c) => c.id === selectedLeagueId) ?? null,
    [competitions, selectedLeagueId]
  );

  const tabCounts = useMemo(
    () => ({
      proximos: overview?.upcomingFixtures.length ?? 0,
      resultados: overview?.recentResults.length ?? 0,
      calendario: overview?.allFixtures.length ?? 0,
    }),
    [overview]
  );

  const filteredMatches = useMemo(() => {
    if (!overview || overview.status !== 'ready') {
      return [];
    }
    const baseList =
      activeTab === 'proximos'
        ? overview.upcomingFixtures
        : activeTab === 'resultados'
          ? overview.recentResults
          : overview.allFixtures;

    if (selectedLeagueId === 'todos') {
      return baseList;
    }
    return baseList.filter((fixture) => fixture.leagueId === selectedLeagueId);
  }, [overview, activeTab, selectedLeagueId]);

  const visibleMatches = showAllMatches
    ? filteredMatches
    : filteredMatches.slice(0, INITIAL_VISIBLE_COUNT);

  const tabs: readonly { id: MatchesTabId; label: string; shortLabel: string; count: number }[] = [
    { id: 'proximos', label: 'Próximos confrontos', shortLabel: 'Próximos', count: tabCounts.proximos },
    { id: 'resultados', label: 'Resultados recentes', shortLabel: 'Resultados', count: tabCounts.resultados },
    { id: 'calendario', label: 'Calendário da temporada', shortLabel: 'Calendário', count: tabCounts.calendario },
  ];

  const handleManualRefresh = () => {
    if (isHistoricalMode) {
      void loadHistoricalOverview(true);
    } else {
      void refreshOverview(true);
    }
  };

  return (
    <div className="space-y-8">
      <ModuleHeader
        title={mod.title}
        subtitle={
          overview?.activeSeason
            ? isHistoricalSeason
              ? `Arquivo histórico separado (API-Football) — Temporada ${overview.activeSeason} (não misturado com 2026)`
              : `Jogos reais do São Paulo FC na temporada ${activeSeasonLabel} · API Dados Futebol (Plano Gratuito)`
            : mod.subtitle
        }
        plannedIntegration={
          isHistoricalMode
            ? 'API-Football · Arquivo histórico (2022–2024)'
            : `API Dados Futebol · Temporada ${currentSeasonLabel} (cache 24h)`
        }
        syncState={{
          ...syncState,
          isChecking: isLoadingOverview,
          lastCheckedAtIso: overview?.meta.fetchedAtIso ?? syncState.lastCheckedAtIso,
          triggerManualCheck: handleManualRefresh,
        }}
      />

      {/* Strict Separation Switch: Current 2026 Season vs Historical Archive (2022–2024) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#121216] p-3">
        <div
          role="group"
          aria-label="Selecionar base de temporadas"
          className="inline-flex w-full rounded-xl bg-[#0D0D10] p-1 sm:w-auto"
        >
          <button
            type="button"
            aria-pressed={!isHistoricalMode}
            onClick={() => setDatasetMode('atual')}
            className={`min-h-[40px] flex-1 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors sm:flex-none ${
              !isHistoricalMode
                ? 'bg-[#E10600] text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Temporada {currentSeasonLabel}
          </button>
          <button
            type="button"
            aria-pressed={isHistoricalMode}
            onClick={() => setDatasetMode('historico')}
            className={`min-h-[40px] flex-1 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors sm:flex-none ${
              isHistoricalMode
                ? 'bg-white/15 text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Arquivo histórico (2024)
          </button>
        </div>
        <span className="text-xs text-zinc-400">
          {isHistoricalMode
            ? 'Fonte separada: API-Football (temporadas históricas 2022–2024)'
            : `Fonte atual: API Dados Futebol (Plano Gratuito · ${currentSeasonLabel})`}
        </span>
      </div>

      {overview?.planLimitationNote && (
        <p className="rounded-2xl border border-white/10 bg-[#121216] px-4 py-3 text-xs leading-relaxed text-zinc-400">
          <span className="font-semibold text-zinc-200">
            {isHistoricalSeason
              ? `Dados históricos · Temporada ${overview.activeSeason}:`
              : `Escopo gratuito · Temporada ${activeSeasonLabel}:`}
          </span>{' '}
          {overview.planLimitationNote}
        </p>
      )}

      {/* Primary View Tabs */}
      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="Seções de jogos"
          className="grid w-full grid-cols-3 rounded-2xl border border-white/10 bg-[#121216] p-1 sm:inline-flex sm:w-auto"
        >
          {tabs.map((tab) => {
            const isActive = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setUserChangedTab(true);
                  setActiveTab(tab.id);
                }}
                className={`min-h-[44px] rounded-xl px-2 py-2 text-xs font-semibold transition-colors whitespace-nowrap sm:px-4 ${
                  isActive
                    ? 'bg-[#E10600] text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <span className="sm:hidden">{tab.shortLabel}</span>
                <span className="hidden sm:inline">{tab.label}</span>
                {overview?.status === 'ready' && (
                  <span className="ml-1 font-mono text-[11px] opacity-80 tabular-nums">
                    ({tab.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Dynamic Competition Filter Row */}
        {competitions.length > 0 && (
          <div
            role="group"
            aria-label="Filtrar por competição"
            className="flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              aria-pressed={selectedLeagueId === 'todos'}
              onClick={() => setSelectedLeagueId('todos')}
              className={`min-h-[40px] rounded-xl border px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedLeagueId === 'todos'
                  ? 'border-white/40 bg-white/10 text-white'
                  : 'border-white/10 bg-[#121216] text-zinc-400 hover:text-white'
              }`}
            >
              Todas as competições
            </button>

            {competitions.map((comp) => {
              const isSelected = selectedLeagueId === comp.id;
              return (
                <button
                  key={comp.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedLeagueId(comp.id)}
                  className={`min-h-[40px] rounded-xl border px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    isSelected
                      ? 'border-white/40 bg-white/10 text-white'
                      : 'border-white/10 bg-[#121216] text-zinc-400 hover:text-white'
                  }`}
                >
                  {formatCompetitionNamePtBr(comp.name)} {comp.season}
                  {comp.accessStatus === 'plan_restricted' ? ' · Plano Pro' : ''}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Loading / Error / Empty / Plan-Restricted States */}
      {isLoadingOverview && !overview && (
        <div className="rounded-2xl border border-white/10 bg-[#121216] p-8 text-center text-sm text-zinc-400">
          {isHistoricalMode
            ? 'Carregando arquivo histórico (2024) da API-Football...'
            : 'Carregando jogos reais de 2026 na API Dados Futebol...'}
        </div>
      )}

      {!isLoadingOverview && (overviewError || overview?.status === 'unavailable') && (
        <DataStatusNotice
          title="Não foi possível carregar os jogos"
          description={overviewError ?? overview?.message ?? 'Serviço temporariamente indisponível.'}
          sourceLabel={isHistoricalMode ? 'API-Football (Histórico)' : 'API Dados Futebol (2026)'}
          status="unavailable"
          checkedAtIso={overview?.meta.fetchedAtIso ?? null}
          onRetry={handleManualRefresh}
          isChecking={isLoadingOverview}
        />
      )}

      {overview?.status === 'ready' &&
        selectedCompetition?.accessStatus === 'plan_restricted' && (
          <div className="rounded-2xl border border-white/10 bg-[#121216] p-8 text-center">
            <p className="text-base font-semibold text-white">
              {formatCompetitionNamePtBr(selectedCompetition.name)} {selectedCompetition.season} —
              acesso indisponível no plano gratuito
            </p>
            <p className="mx-auto mt-2 max-w-2xl text-xs leading-relaxed text-zinc-400">
              {selectedCompetition.accessNote}
            </p>
            <button
              type="button"
              onClick={() => setSelectedLeagueId('todos')}
              className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#E10600] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#C40500]"
            >
              Ver jogos liberados da temporada {overview.activeSeason}
            </button>
          </div>
        )}

      {overview?.status === 'ready' &&
        selectedCompetition?.accessStatus !== 'plan_restricted' &&
        filteredMatches.length === 0 && (
          <div className="rounded-2xl border border-white/10 bg-[#121216] p-8 text-center">
            <p className="text-base font-semibold text-white">
              {activeTab === 'proximos'
                ? `Nenhum próximo jogo agendado na temporada ${overview.activeSeason}`
                : 'Nenhuma partida encontrada para o filtro selecionado'}
            </p>
            <p className="mx-auto mt-2 max-w-lg text-xs leading-relaxed text-zinc-400">
              {activeTab === 'proximos' && overview.recentResults.length > 0
                ? `Todas as ${overview.recentResults.length} partidas disponíveis da temporada ${overview.activeSeason} já foram encerradas. Consulte "Resultados recentes" ou "Calendário da temporada".`
                : 'Não existem partidas registradas para esta seleção. Nenhum confronto fictício é exibido.'}
            </p>
            {activeTab === 'proximos' && overview.recentResults.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setUserChangedTab(true);
                  setActiveTab('resultados');
                }}
                className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#E10600] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#C40500]"
              >
                Ver {overview.recentResults.length} resultados reais de {overview.activeSeason}
              </button>
            )}
          </div>
        )}

      {/* Real Fixtures List */}
      {overview?.status === 'ready' &&
        selectedCompetition?.accessStatus !== 'plan_restricted' &&
        visibleMatches.length > 0 && (
          <section aria-label="Lista de partidas do São Paulo FC" className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display-tricolor text-2xl font-bold text-white">
                {activeTab === 'proximos'
                  ? `Próximos confrontos · Temporada ${activeSeasonLabel}`
                  : activeTab === 'resultados'
                    ? isHistoricalSeason
                      ? `Resultados históricos · Temporada ${overview.activeSeason}`
                      : isSeasonEnded
                        ? `Resultados finais · Temporada ${activeSeasonLabel}`
                        : `Resultados recentes · Temporada ${activeSeasonLabel}`
                    : isHistoricalSeason
                      ? `Calendário histórico · Temporada ${overview.activeSeason}`
                      : `Calendário · Temporada ${activeSeasonLabel}`}
              </h2>
              <span className="font-mono text-xs text-zinc-400 tabular-nums">
                Exibindo {visibleMatches.length} de {filteredMatches.length} partidas
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {visibleMatches.map((match) => {
                const homeIsSpfc =
                  match.isSpfcHome || (clubId !== null && match.homeTeamId === clubId);
                const awayIsSpfc =
                  !match.isSpfcHome && (clubId !== null ? match.awayTeamId === clubId : true);
                const roundLabel = formatCompetitionRoundPtBr(match.leagueRound);
                const outcome = getSpfcOutcomeLabel(match, clubId);

                return (
                  <article
                    key={`${match.season}-${match.id}`}
                    className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#121216] p-5"
                  >
                    {/* Competition, Season, Round, Date & Time */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3 text-xs text-zinc-400">
                      <span className="font-medium text-zinc-200">
                        {formatCompetitionNamePtBr(match.leagueName)} {match.season}
                        {roundLabel ? ` · ${roundLabel}` : ''}
                      </span>
                      <span className="font-mono tabular-nums text-zinc-400">
                        {formatMatchDatePtBr(match.kickoffIso)} ·{' '}
                        {formatMatchTimePtBr(match.kickoffIso)}
                      </span>
                    </div>

                    {/* Teams & Scoreboard */}
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-5 text-center">
                      <div className="flex flex-col items-center gap-2">
                        {homeIsSpfc ? (
                          <SpfcCrest size={36} />
                        ) : (
                          <div
                            aria-hidden="true"
                            className="flex h-[36px] w-[36px] items-center justify-center rounded-full border border-white/15 bg-white/[0.04] font-mono text-[11px] font-medium text-zinc-300"
                          >
                            {getTeamMonogram(match.homeTeamName)}
                          </div>
                        )}
                        <span
                          className={`text-sm leading-snug ${
                            homeIsSpfc ? 'font-semibold text-white' : 'font-medium text-zinc-300'
                          }`}
                        >
                          {homeIsSpfc ? 'São Paulo' : match.homeTeamName}
                        </span>
                        <span className="text-[11px] text-zinc-500">Mandante</span>
                      </div>

                      <div className="space-y-1 px-1">
                        {match.category === 'scheduled' ? (
                          <>
                            <p className="font-mono text-xl font-medium text-white tabular-nums">
                              {formatMatchTimePtBr(match.kickoffIso)}
                            </p>
                            <p className="text-[11px] text-zinc-400">
                              {formatStatusPtBr(match.statusShort, match.elapsedMinutes)}
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="font-mono text-2xl font-semibold text-white tabular-nums">
                              {match.homeScore ?? 0} × {match.awayScore ?? 0}
                            </p>
                            <p
                              className={`text-[11px] ${
                                match.category === 'live'
                                  ? 'font-semibold text-[#E10600]'
                                  : 'text-zinc-400'
                              }`}
                            >
                              {formatStatusPtBr(match.statusShort, match.elapsedMinutes)}
                            </p>
                          </>
                        )}
                      </div>

                      <div className="flex flex-col items-center gap-2">
                        {awayIsSpfc ? (
                          <SpfcCrest size={36} />
                        ) : (
                          <div
                            aria-hidden="true"
                            className="flex h-[36px] w-[36px] items-center justify-center rounded-full border border-white/15 bg-white/[0.04] font-mono text-[11px] font-medium text-zinc-300"
                          >
                            {getTeamMonogram(match.awayTeamName)}
                          </div>
                        )}
                        <span
                          className={`text-sm leading-snug ${
                            awayIsSpfc ? 'font-semibold text-white' : 'font-medium text-zinc-300'
                          }`}
                        >
                          {awayIsSpfc ? 'São Paulo' : match.awayTeamName}
                        </span>
                        <span className="text-[11px] text-zinc-500">Visitante</span>
                      </div>
                    </div>

                    {/* Venue & Outcome Metadata */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3 text-xs text-zinc-400">
                      <span className="truncate">
                        {formatVenue(match.venueName, match.venueCity)}
                      </span>
                      {outcome && (
                        <span
                          className={`shrink-0 font-medium ${
                            outcome.startsWith('Vitória')
                              ? 'text-emerald-400'
                              : outcome.startsWith('Derrota')
                                ? 'text-zinc-400'
                                : 'text-zinc-300'
                          }`}
                        >
                          {outcome}
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {!showAllMatches && filteredMatches.length > INITIAL_VISIBLE_COUNT && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setShowAllMatches(true)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-white/15 bg-[#121216] px-6 py-2.5 text-xs font-semibold text-white transition-colors hover:border-white/30 hover:bg-[#19191F]"
                >
                  Mostrar todas as {filteredMatches.length} partidas
                </button>
              </div>
            )}
          </section>
        )}
    </div>
  );
}
