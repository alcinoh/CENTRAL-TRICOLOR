import { useEffect, useMemo, useState } from 'react';
import { MODULE_BY_ID } from '../config/navigation';
import type { AutoRefreshState } from '../hooks/useAutoRefresh';
import { useFootballData } from '../providers/FootballDataProvider';
import { getAvailabilityStatusMeta } from '../services/competitions2027Client';
import {
  formatCompetitionNamePtBr,
  formatGoalDiff,
  formatSeasonLabelPtBr,
} from '../services/footballFormatters';
import type { Competition2027Id } from '../types/competitions2027';
import { ClubCrest } from '../components/common/ClubCrest';
import { DataStatusNotice } from '../components/common/DataStatusNotice';
import { ModuleHeader } from '../components/common/ModuleHeader';
import { Standings2027Table } from '../components/competitions/Standings2027Table';

interface ClassificacaoModuleProps {
  syncState: AutoRefreshState;
}

type ClassificacaoDatasetMode = 'competicoes2027' | 'atual' | 'historico';

const COMPETITIONS_2027_FALLBACK_TABS: readonly {
  id: Competition2027Id;
  shortName: string;
  name: string;
}[] = [
  { id: 'copinha-2027', shortName: 'Copinha 2027', name: 'Copa São Paulo de Futebol Júnior 2027' },
  { id: 'paulistao-2027', shortName: 'Paulistão 2027', name: 'Campeonato Paulista 2027' },
  {
    id: 'brasileirao-2027',
    shortName: 'Brasileirão 2027',
    name: 'Campeonato Brasileiro Série A 2027',
  },
];

export function ClassificacaoModule({ syncState }: ClassificacaoModuleProps) {
  const {
    competitions2027Overview,
    isLoadingCompetitions2027Overview,
    competitions2027OverviewError,
    competitions2027RefreshStatus,
    competitions2027LastCheckedAtIso,
    competition2027DetailsById,
    loadingCompetition2027Ids,
    competition2027DetailErrors,
    loadCompetitions2027Overview,
    loadCompetition2027Detail,
    overview: currentOverview,
    isLoadingOverview: isLoadingCurrentOverview,
    overviewError: currentOverviewError,
    standingsByKey: currentStandingsByKey,
    loadingStandingsKeys: loadingCurrentStandingsKeys,
    standingsErrorByKey: currentStandingsErrorByKey,
    loadStandings: loadCurrentStandings,
    refreshOverview,
    historicalOverview,
    isLoadingHistoricalOverview,
    historicalOverviewError,
    historicalStandingsByKey,
    loadingHistoricalStandingsKeys,
    historicalStandingsErrorByKey,
    loadHistoricalOverview,
    loadHistoricalStandings,
  } = useFootballData();

  const [datasetMode, setDatasetMode] = useState<ClassificacaoDatasetMode>('atual');
  const [selected2027Id, setSelected2027Id] = useState<Competition2027Id>('copinha-2027');
  const [selectedLeagueId, setSelectedLeagueId] = useState<number | null>(null);

  const is2027Mode = datasetMode === 'competicoes2027';
  const isHistoricalMode = datasetMode === 'historico';
  const overview = isHistoricalMode ? historicalOverview : currentOverview;
  const isLoadingOverview = is2027Mode
    ? isLoadingCompetitions2027Overview
    : isHistoricalMode
      ? isLoadingHistoricalOverview
      : isLoadingCurrentOverview;
  const overviewError = isHistoricalMode ? historicalOverviewError : currentOverviewError;
  const standingsByKey = isHistoricalMode ? historicalStandingsByKey : currentStandingsByKey;
  const loadingStandingsKeys = isHistoricalMode
    ? loadingHistoricalStandingsKeys
    : loadingCurrentStandingsKeys;
  const standingsErrorByKey = isHistoricalMode
    ? historicalStandingsErrorByKey
    : currentStandingsErrorByKey;
  const loadStandings = isHistoricalMode ? loadHistoricalStandings : loadCurrentStandings;

  const mod = MODULE_BY_ID.classificacao;
  const competitions = overview?.competitions ?? [];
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

  // Lazy-load 2027 overview and selected competition detail ONLY when user enters 2027 mode
  useEffect(() => {
    if (!is2027Mode) {
      return;
    }
    void loadCompetitions2027Overview(false);
    void loadCompetition2027Detail(selected2027Id, false);
  }, [is2027Mode, selected2027Id, loadCompetitions2027Overview, loadCompetition2027Detail]);

  // Lazy-load historical archive ONLY when the user explicitly clicks it
  useEffect(() => {
    if (isHistoricalMode && !historicalOverview && !isLoadingHistoricalOverview) {
      void loadHistoricalOverview(false);
    }
  }, [isHistoricalMode, historicalOverview, isLoadingHistoricalOverview, loadHistoricalOverview]);

  // Reset selected league when toggling between seasons
  useEffect(() => {
    setSelectedLeagueId(null);
  }, [datasetMode]);

  // Pick first real competition with standings when overview loads
  useEffect(() => {
    if (!is2027Mode && selectedLeagueId === null && competitions.length > 0) {
      const preferred = competitions.find((c) => c.hasStandings) ?? competitions[0];
      setSelectedLeagueId(preferred.id);
    }
  }, [is2027Mode, competitions, selectedLeagueId]);

  const activeComp = useMemo(
    () => competitions.find((c) => c.id === selectedLeagueId) ?? competitions[0] ?? null,
    [competitions, selectedLeagueId]
  );

  const standingsKey = activeComp ? `${activeComp.id}_${activeComp.season}` : null;
  const standingsPayload = standingsKey ? standingsByKey[standingsKey] ?? null : null;
  const isLoadingStandings = standingsKey ? Boolean(loadingStandingsKeys[standingsKey]) : false;
  const standingsError = standingsKey ? standingsErrorByKey[standingsKey] ?? null : null;

  const active2027Detail = competition2027DetailsById[selected2027Id] ?? null;
  const isLoading2027Detail = Boolean(loadingCompetition2027Ids[selected2027Id]);
  const error2027Detail = competition2027DetailErrors[selected2027Id] ?? null;
  const active2027Summary =
    active2027Detail?.competition ??
    competitions2027Overview?.competitions.find((c) => c.id === selected2027Id) ??
    null;
  const active2027Fallback =
    COMPETITIONS_2027_FALLBACK_TABS.find((c) => c.id === selected2027Id) ??
    COMPETITIONS_2027_FALLBACK_TABS[0];

  // Lazy load real standings ONLY when a 2026/2024 competition with standings is selected
  useEffect(() => {
    if (is2027Mode || !activeComp || !activeComp.hasStandings || !standingsKey) {
      return;
    }
    if (!standingsByKey[standingsKey] && !loadingStandingsKeys[standingsKey]) {
      void loadStandings(activeComp.id, activeComp.season);
    }
  }, [is2027Mode, activeComp, standingsKey, standingsByKey, loadingStandingsKeys, loadStandings]);

  // Extract unique real zone descriptions present in the loaded table
  const realDescriptions = useMemo(() => {
    if (!standingsPayload?.groups.length) {
      return [];
    }
    const seen = new Set<string>();
    const list: string[] = [];
    for (const group of standingsPayload.groups) {
      for (const row of group.rows) {
        if (row.description && !seen.has(row.description)) {
          seen.add(row.description);
          list.push(row.description);
        }
      }
    }
    return list;
  }, [standingsPayload]);

  const handleRefreshTable = () => {
    if (is2027Mode) {
      void loadCompetitions2027Overview(true);
      void loadCompetition2027Detail(selected2027Id, true);
    } else if (activeComp && activeComp.hasStandings) {
      void loadStandings(activeComp.id, activeComp.season, true);
    } else if (isHistoricalMode) {
      void loadHistoricalOverview(true);
    } else {
      void refreshOverview(true);
    }
  };

  const providerBadge = isHistoricalMode ? 'API-Football' : 'API Dados Futebol';

  return (
    <div className="space-y-8">
      <ModuleHeader
        title={mod.title}
        subtitle={
          is2027Mode
            ? 'Classificações 2027 (Copinha, Paulistão e Brasileirão) calculadas no backend somente a partir de resultados encerrados'
            : overview?.activeSeason
              ? isHistoricalSeason
                ? `Arquivo histórico separado (API-Football) — Temporada ${overview.activeSeason} (não misturado com 2026)`
                : `Classificação ${isSeasonEnded ? 'final' : 'real'} da temporada ${activeSeasonLabel} · API Dados Futebol (Plano Gratuito)`
              : mod.subtitle
        }
        plannedIntegration={
          is2027Mode
            ? 'Central de Competições 2027 · BFF (ETag/304)'
            : isHistoricalMode
              ? 'API-Football · Arquivo histórico (2022–2024)'
              : `API Dados Futebol · Temporada ${currentSeasonLabel} (cache 24h)`
        }
        syncState={{
          ...syncState,
          isChecking: is2027Mode
            ? isLoadingCompetitions2027Overview || isLoading2027Detail
            : isLoadingOverview || isLoadingStandings,
          lastCheckedAtIso: is2027Mode
            ? (active2027Detail?.generatedAtIso ??
              competitions2027LastCheckedAtIso ??
              syncState.lastCheckedAtIso)
            : (standingsPayload?.meta.fetchedAtIso ??
              overview?.meta.fetchedAtIso ??
              syncState.lastCheckedAtIso),
          triggerManualCheck: handleRefreshTable,
        }}
      />

      {/* Strict Separation Switch: Competições 2027 | Temporada 2026 (encerrada) | Arquivo histórico (2024) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#121216] p-3">
        <div
          role="group"
          aria-label="Selecionar base de temporadas"
          className="grid w-full grid-cols-1 gap-1 rounded-xl bg-[#0D0D10] p-1 sm:inline-flex sm:w-auto"
        >
          <button
            type="button"
            aria-pressed={is2027Mode}
            data-testid="classificacao-mode-2027"
            onClick={() => setDatasetMode('competicoes2027')}
            className={`min-h-[44px] rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              is2027Mode ? 'bg-[#E10600] text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Competições 2027
          </button>
          <button
            type="button"
            aria-pressed={datasetMode === 'atual'}
            onClick={() => setDatasetMode('atual')}
            className={`min-h-[44px] rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              datasetMode === 'atual'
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
            className={`min-h-[44px] rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              isHistoricalMode
                ? 'bg-white/15 text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Arquivo histórico (2024)
          </button>
        </div>
        <span className="text-xs text-zinc-400">
          {is2027Mode
            ? 'Motor determinístico do backend · Copinha, Paulistão e Brasileirão 2027'
            : isHistoricalMode
              ? 'Fonte separada: API-Football (temporadas históricas 2022–2024)'
              : `Fonte atual: API Dados Futebol (Plano Gratuito · ${currentSeasonLabel})`}
        </span>
      </div>

      {is2027Mode ? (
        <div className="space-y-5" data-testid="classificacao-2027-panel">
          <div className="rounded-2xl border border-white/10 bg-[#121216] px-4 py-3 text-xs leading-relaxed text-zinc-400">
            <span className="font-semibold text-zinc-200">Classificações 2027:</span>{' '}
            {competitions2027Overview?.historicalBoundaryNote ??
              'Temporada 2027 estritamente separada de 2026: exibimos apenas tabelas calculadas a partir de jogos oficiais encerrados em 2027.'}
            {competitions2027RefreshStatus === 'not_modified' && (
              <span className="mt-1 block text-[11px] text-emerald-400">
                Dados verificados — tabela já está atualizada (reaproveitada via ETag/304).
              </span>
            )}
            {(competitions2027OverviewError || error2027Detail) && (
              <span role="alert" className="mt-1 block text-[11px] text-amber-300">
                Falha temporária na verificação ({competitions2027OverviewError ?? error2027Detail}
                ). Mantendo os últimos dados válidos disponíveis.
              </span>
            )}
          </div>

          {/* 2027 Competition Switcher */}
          <div
            role="tablist"
            aria-label="Selecionar competição de 2027"
            className="flex items-center gap-1.5 overflow-x-auto pb-1"
          >
            {COMPETITIONS_2027_FALLBACK_TABS.map((tab) => {
              const summary = competitions2027Overview?.competitions.find((c) => c.id === tab.id);
              const isActive = selected2027Id === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`classificacao-2027-tab-${tab.id}`}
                  onClick={() => setSelected2027Id(tab.id)}
                  className={`min-h-[44px] shrink-0 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#E10600] ${
                    isActive
                      ? 'bg-[#E10600] text-white'
                      : 'bg-[#121216] text-zinc-400 hover:bg-[#19191F] hover:text-white'
                  }`}
                >
                  {summary?.shortName ?? tab.shortName}
                </button>
              );
            })}
          </div>

          {active2027Summary && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#121216] px-5 py-3.5 text-xs">
              <div className="space-y-0.5">
                <p className="font-semibold text-white">{active2027Summary.name}</p>
                <p className="text-zinc-400">
                  {active2027Summary.windowLabel} · {active2027Summary.stageSummary}
                </p>
              </div>
              <span
                className={`font-semibold ${
                  getAvailabilityStatusMeta(active2027Summary.availabilityStatus).toneClass
                }`}
              >
                {getAvailabilityStatusMeta(active2027Summary.availabilityStatus).label}
              </span>
            </div>
          )}

          {error2027Detail && !active2027Detail ? (
            <DataStatusNotice
              title={`Não foi possível consultar a classificação de ${active2027Fallback.shortName}`}
              description={error2027Detail}
              sourceLabel="Central de Competições 2027 (BFF)"
              status="unavailable"
              checkedAtIso={competitions2027LastCheckedAtIso}
              onRetry={handleRefreshTable}
              isChecking={isLoading2027Detail}
            />
          ) : (
            <Standings2027Table
              competitionId={selected2027Id}
              competitionName={active2027Summary?.name ?? active2027Fallback.name}
              competitionShortName={active2027Summary?.shortName ?? active2027Fallback.shortName}
              standings={active2027Detail?.standings}
              isLoading={isLoading2027Detail || isLoadingCompetitions2027Overview}
            />
          )}
        </div>
      ) : (
        <>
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

          {/* Real Competition Switcher */}
          {competitions.length > 0 && (
            <div
              role="tablist"
              aria-label="Selecionar campeonato"
              className="flex items-center gap-1.5 overflow-x-auto pb-1"
            >
              {competitions.map((comp) => {
                const isActive = activeComp?.id === comp.id;
                return (
                  <button
                    key={comp.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setSelectedLeagueId(comp.id)}
                    className={`min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#E10600] ${
                      isActive
                        ? 'bg-[#E10600] text-white'
                        : 'bg-[#121216] text-zinc-400 hover:bg-[#19191F] hover:text-white'
                    }`}
                  >
                    {formatCompetitionNamePtBr(comp.name)} {comp.season}
                  </button>
                );
              })}
            </div>
          )}

          {/* Initial Overview Loading / Error */}
          {isLoadingOverview && !overview && (
            <div className="rounded-2xl border border-white/10 bg-[#121216] p-8 text-center text-sm text-zinc-400">
              {isHistoricalMode
                ? 'Carregando competições históricas na API-Football...'
                : 'Carregando competições de 2026 na API Dados Futebol...'}
            </div>
          )}

          {!isLoadingOverview && (overviewError || overview?.status === 'unavailable') && (
            <DataStatusNotice
              title="Não foi possível carregar as competições"
              description={overviewError ?? overview?.message ?? 'Serviço indisponível.'}
              sourceLabel={providerBadge}
              status="unavailable"
              checkedAtIso={overview?.meta.fetchedAtIso ?? null}
              onRetry={handleRefreshTable}
              isChecking={isLoadingOverview}
            />
          )}

          {/* Active Competition Standings Section */}
          {activeComp && (
            <section
              aria-label={`Tabela — ${formatCompetitionNamePtBr(activeComp.name)}`}
              className="overflow-hidden rounded-2xl border border-white/10 bg-[#121216]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-4">
            <h2 className="font-display-tricolor text-2xl font-bold text-white">
              {isHistoricalSeason
                ? 'Tabela histórica · '
                : isSeasonEnded && activeComp.hasStandings
                  ? 'Classificação final · '
                  : ''}
              {formatCompetitionNamePtBr(activeComp.name)} ·{' '}
              {formatSeasonLabelPtBr(activeComp.season, isSeasonEnded)}
            </h2>
            <span className="text-xs text-zinc-400">
              {!activeComp.hasStandings
                ? 'Formato eliminatório · Sem tabela'
                : isLoadingStandings
                  ? 'Carregando tabela...'
                  : standingsPayload?.hasStandings
                    ? isHistoricalSeason
                      ? `${providerBadge} · Histórico ${activeComp.season}`
                      : `${providerBadge} · ${formatSeasonLabelPtBr(activeComp.season, isSeasonEnded)}`
                    : 'Tabela indisponível'}
            </span>
          </div>

          {/* Competition without standings (e.g. Copa do Brasil) — zero wasted API call */}
          {!activeComp.hasStandings && (
            <div className="px-5 py-10 text-center text-sm text-zinc-400">
              <p className="font-medium text-zinc-200">
                Esta competição não possui tabela de classificação disponível
              </p>
              <p className="mx-auto mt-1.5 max-w-2xl text-xs leading-relaxed text-zinc-400">
                {activeComp.accessNote ??
                  `${formatCompetitionNamePtBr(activeComp.name)} (${activeComp.season}) é disputada em formato eliminatório (${activeComp.type}) e não disponibiliza tabela de pontos.`}
              </p>
            </div>
          )}

          {/* Loading state for a standings-enabled competition */}
          {activeComp.hasStandings && isLoadingStandings && !standingsPayload && (
            <div className="px-5 py-10 text-center text-sm text-zinc-400">
              Consultando classificação real de {formatCompetitionNamePtBr(activeComp.name)}{' '}
              {activeComp.season}...
            </div>
          )}

          {/* Error or empty standings response */}
          {activeComp.hasStandings &&
            !isLoadingStandings &&
            (standingsError || (standingsPayload && !standingsPayload.hasStandings)) && (
              <div className="px-5 py-10 text-center text-sm text-zinc-400">
                <p className="font-medium text-zinc-200">
                  Classificação indisponível para esta competição
                </p>
                <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-zinc-500">
                  {standingsError ?? standingsPayload?.message}
                </p>
              </div>
            )}

          {/* Real Standings Groups & Rows */}
          {activeComp.hasStandings && standingsPayload?.hasStandings && (
            <div className="divide-y divide-white/10">
              {standingsPayload.groups.map((group) => (
                <div key={group.groupName}>
                  {standingsPayload.groups.length > 1 && (
                    <div className="border-b border-white/8 bg-[#0D0D10] px-5 py-2.5 text-xs font-semibold text-zinc-300">
                      {group.groupName}
                    </div>
                  )}

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-white/10 bg-[#0D0D10] font-mono text-xs text-zinc-400">
                          <th scope="col" className="px-4 py-3 font-medium">
                            Pos
                          </th>
                          <th scope="col" className="px-4 py-3 font-medium">
                            Clube
                          </th>
                          <th scope="col" className="px-3 py-3 text-right font-medium text-white">
                            P
                          </th>
                          <th scope="col" className="px-3 py-3 text-right font-medium">
                            J
                          </th>
                          <th scope="col" className="px-3 py-3 text-right font-medium">
                            V
                          </th>
                          <th scope="col" className="px-3 py-3 text-right font-medium">
                            E
                          </th>
                          <th scope="col" className="px-3 py-3 text-right font-medium">
                            D
                          </th>
                          <th scope="col" className="px-3 py-3 text-right font-medium">
                            GP
                          </th>
                          <th scope="col" className="px-3 py-3 text-right font-medium">
                            GC
                          </th>
                          <th scope="col" className="px-4 py-3 text-right font-medium">
                            SG
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/6">
                        {group.rows.map((row) => (
                          <tr
                            key={`${group.groupName}-${row.teamId}`}
                            className={
                              row.isSpfc
                                ? 'bg-[#E10600]/12 text-white'
                                : 'text-zinc-300 hover:bg-white/[0.02]'
                            }
                          >
                            <td className="px-4 py-3 font-mono text-xs tabular-nums">
                              {row.position}º
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2.5">
                                <ClubCrest
                                  name={row.isSpfc ? 'São Paulo' : row.clubName}
                                  dadosFutebolId={isHistoricalMode ? null : row.teamId}
                                  apiFootballId={isHistoricalMode ? row.teamId : null}
                                  abbr={row.teamAbbr}
                                  crestUrl={row.clubCrestUrl}
                                  competitionContext={activeComp.name}
                                  isSpfc={row.isSpfc}
                                  size={22}
                                />
                                <span
                                  className={
                                    row.isSpfc ? 'font-semibold text-white' : 'font-medium'
                                  }
                                >
                                  {row.isSpfc ? 'São Paulo' : row.clubName}
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-3 text-right font-mono font-semibold text-white tabular-nums">
                              {row.points}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                              {row.played}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                              {row.won}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                              {row.drawn}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                              {row.lost}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                              {row.goalsFor}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                              {row.goalsAgainst}
                            </td>
                            <td
                              className={`px-4 py-3 text-right font-mono text-xs tabular-nums ${
                                row.goalDifference > 0
                                  ? 'text-emerald-400'
                                  : row.goalDifference < 0
                                    ? 'text-zinc-400'
                                    : 'text-zinc-300'
                              }`}
                            >
                              {formatGoalDiff(row.goalDifference)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}

              {/* Real Zone Descriptions when available */}
              {realDescriptions.length > 0 && (
                <div className="bg-[#0D0D10] px-5 py-4">
                  <p className="mb-2 text-xs font-medium text-zinc-400">
                    Zonas registradas nesta tabela ({providerBadge})
                  </p>
                  <p className="text-xs leading-relaxed text-zinc-400">
                    {realDescriptions.join(' · ')}
                  </p>
                </div>
              )}
            </div>
          )}
        </section>
      )}
        </>
      )}
    </div>
  );
}
