import {
  Calendar,
  ChevronRight,
  ExternalLink,
  FileText,
  MapPin,
  RefreshCw,
  Tv,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFootballData } from '../../providers/FootballDataProvider';
import {
  formatCompetitionDatePtBr,
  formatMatchVenue2027,
  getAvailabilityStatusMeta,
  getMatchStatusMeta,
} from '../../services/competitions2027Client';
import { formatSyncTimestamp } from '../../services/dataClient';
import type {
  Competition2027Id,
  CompetitionMatch2027,
  CompetitionSummary2027,
} from '../../types/competitions2027';
import { ClubCrest } from '../common/ClubCrest';
import { DataStatusNotice } from '../common/DataStatusNotice';
import { Standings2027Table } from './Standings2027Table';

type CompetitionDetailTab = 'jogos' | 'classificacao' | 'resultados' | 'mata_mata';

interface Competitions2027HubProps {
  onSelectMatch: (matchId: string) => void;
}

function formatStructureSummary(summary: CompetitionSummary2027): string {
  const { structure } = summary;
  if (summary.id === 'copinha-2027') {
    const groupsLabel =
      structure.availableGroupsCount > 0
        ? `${structure.availableGroupsCount} de ${structure.plannedGroupsCount ?? 32} grupos com jogos`
        : `${structure.plannedGroupsCount ?? 32} grupos previstos`;
    return `${groupsLabel} · ${structure.plannedClubsCount ?? 128} clubes`;
  }
  if (summary.id === 'paulistao-2027') {
    return `${summary.counts.spfcMatches} confrontos do SPFC na 1ª fase · Mata-mata ${
      structure.knockoutStageStatus === 'in_progress'
        ? 'em andamento'
        : structure.knockoutStageStatus === 'finished'
          ? 'encerrado'
          : 'não iniciado'
    }`;
  }
  return `${structure.confirmedParticipantsCount} participantes confirmados · ${
    structure.plannedRoundsCount ?? 38
  } rodadas previstas`;
}

function CompetitionMatchCard2027({
  match,
  onSelectMatch,
}: {
  match: CompetitionMatch2027;
  onSelectMatch: (matchId: string) => void;
}) {
  const statusMeta = getMatchStatusMeta(match.matchStatus, match.confirmationLevel);
  const showScore =
    statusMeta.hasScore && match.homeScore !== null && match.awayScore !== null;

  return (
    <article
      data-testid="competition-2027-match-card"
      data-match-id={match.id}
      className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#121216] p-5"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3 text-xs">
        <span className="font-medium text-zinc-200">
          {match.stageLabel}
          {match.groupName ? ` · ${match.groupName}` : ''}
          {match.roundNumber !== null ? ` · Rodada ${match.roundNumber}` : ''}
        </span>
        <span className={`font-semibold ${statusMeta.toneClass}`}>{statusMeta.label}</span>
      </div>

      {/* Teams & Kickoff/Score */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-5 text-center">
        <div className="flex flex-col items-center gap-2">
          <ClubCrest
            name={match.homeTeam.isOfficialSpfc ? 'São Paulo' : match.homeTeam.name}
            canonicalId={match.homeTeam.canonicalId}
            dadosFutebolId={match.homeTeam.dadosFutebolId}
            apiFootballId={match.homeTeam.apiFootballId}
            state={match.homeTeam.state}
            abbr={match.homeTeam.abbr}
            crestUrl={match.homeTeam.crestUrl}
            competitionContext={match.competitionId}
            isSpfc={match.homeTeam.isOfficialSpfc}
            size={36}
          />
          <span
            className={`text-sm leading-snug ${
              match.homeTeam.isOfficialSpfc
                ? 'font-semibold text-white'
                : 'font-medium text-zinc-300'
            }`}
          >
            {match.homeTeam.isOfficialSpfc ? 'São Paulo' : match.homeTeam.name}
          </span>
          <span className="text-[11px] text-zinc-500">Mandante</span>
        </div>

        <div className="space-y-1 px-1">
          {showScore ? (
            <>
              <p className="font-mono text-2xl font-bold text-white tabular-nums">
                {match.homeScore} × {match.awayScore}
              </p>
              <p className="font-mono text-[11px] text-zinc-400 tabular-nums">
                {formatCompetitionDatePtBr(match.dateIso)}
              </p>
            </>
          ) : match.dateIso && match.timeBrasilia ? (
            <>
              <p className="font-mono text-lg font-semibold text-white tabular-nums">
                {match.timeBrasilia}
              </p>
              <p className="font-mono text-xs text-zinc-300 tabular-nums">
                {formatCompetitionDatePtBr(match.dateIso)}
              </p>
            </>
          ) : (
            <>
              <p className="font-mono text-sm font-semibold text-zinc-300">×</p>
              <p className="text-[11px] font-medium text-amber-300">A definir</p>
            </>
          )}
        </div>

        <div className="flex flex-col items-center gap-2">
          <ClubCrest
            name={match.awayTeam.isOfficialSpfc ? 'São Paulo' : match.awayTeam.name}
            canonicalId={match.awayTeam.canonicalId}
            dadosFutebolId={match.awayTeam.dadosFutebolId}
            apiFootballId={match.awayTeam.apiFootballId}
            state={match.awayTeam.state}
            abbr={match.awayTeam.abbr}
            crestUrl={match.awayTeam.crestUrl}
            competitionContext={match.competitionId}
            isSpfc={match.awayTeam.isOfficialSpfc}
            size={36}
          />
          <span
            className={`text-sm leading-snug ${
              match.awayTeam.isOfficialSpfc
                ? 'font-semibold text-white'
                : 'font-medium text-zinc-300'
            }`}
          >
            {match.awayTeam.isOfficialSpfc ? 'São Paulo' : match.awayTeam.name}
          </span>
          <span className="text-[11px] text-zinc-500">Visitante</span>
        </div>
      </div>

      {/* Compact Venue & Broadcast Strip */}
      <div className="space-y-1.5 rounded-xl border border-white/8 bg-[#0D0D10] px-3.5 py-2.5 text-xs text-zinc-400">
        <div className="flex items-center gap-2">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
          <span className="truncate">{formatMatchVenue2027(match)}</span>
        </div>
        <div className="flex items-center gap-2">
          <Tv className="h-3.5 w-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
          <span
            className={`truncate ${
              match.broadcast.status === 'confirmed_free'
                ? 'font-medium text-emerald-400'
                : match.broadcast.status === 'confirmed_open_tv'
                  ? 'font-medium text-sky-300'
                  : 'text-zinc-400'
            }`}
          >
            {match.broadcast.label}
            {match.broadcast.isConfirmed ? ` · ${match.broadcast.distributionLabel}` : ''}
          </span>
        </div>
      </div>

      {/* Footer CTA to Open Match Details */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3">
        <span className="text-[11px] text-zinc-500">
          {match.officialSource
            ? `Fonte oficial: ${match.officialSource.organization}`
            : 'Fonte: API Dados Futebol (2027)'}
        </span>
        <button
          type="button"
          onClick={() => onSelectMatch(match.id)}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#0D0D10] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:border-[#E10600] hover:bg-[#191418] whitespace-nowrap"
        >
          <span>Detalhes da partida</span>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}

export function Competitions2027Hub({ onSelectMatch }: Competitions2027HubProps) {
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
  } = useFootballData();

  const [selectedCompetitionId, setSelectedCompetitionId] =
    useState<Competition2027Id>('copinha-2027');
  const [activeDetailTab, setActiveDetailTab] = useState<CompetitionDetailTab>('jogos');

  // Step 1: Load overview lazily on first mount of Competições 2027
  useEffect(() => {
    void loadCompetitions2027Overview(false);
  }, [loadCompetitions2027Overview]);

  // Step 2: Lazy-load detail ONLY for the currently selected competition
  useEffect(() => {
    void loadCompetition2027Detail(selectedCompetitionId, false);
  }, [selectedCompetitionId, loadCompetition2027Detail]);

  // Reset sub-tab safely if switching to Brasileirão (no knockout tab)
  useEffect(() => {
    if (selectedCompetitionId === 'brasileirao-2027' && activeDetailTab === 'mata_mata') {
      setActiveDetailTab('jogos');
    }
  }, [selectedCompetitionId, activeDetailTab]);

  const activeDetail = competition2027DetailsById[selectedCompetitionId] ?? null;
  const isLoadingDetail = Boolean(loadingCompetition2027Ids[selectedCompetitionId]);
  const detailError = competition2027DetailErrors[selectedCompetitionId] ?? null;

  const handleManualRefresh = () => {
    void loadCompetitions2027Overview(true);
    void loadCompetition2027Detail(selectedCompetitionId, true);
  };

  if (isLoadingCompetitions2027Overview && !competitions2027Overview) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#121216] p-8 text-center text-sm text-zinc-400">
        Carregando Central de Competições 2027...
      </div>
    );
  }

  if (competitions2027OverviewError && !competitions2027Overview) {
    return (
      <DataStatusNotice
        title="Não foi possível carregar a Central de Competições 2027"
        description={competitions2027OverviewError}
        sourceLabel="Central de Competições 2027 (BFF)"
        status="unavailable"
        checkedAtIso={competitions2027LastCheckedAtIso}
        onRetry={handleManualRefresh}
        isChecking={isLoadingCompetitions2027Overview}
      />
    );
  }

  const competitions = competitions2027Overview?.competitions ?? [];
  const selectedSummary =
    activeDetail?.competition ??
    competitions.find((c) => c.id === selectedCompetitionId) ??
    null;

  const hasKnockoutSupport =
    selectedCompetitionId === 'copinha-2027' || selectedCompetitionId === 'paulistao-2027';

  const detailTabs: { id: CompetitionDetailTab; label: string; count?: number }[] = [
    {
      id: 'jogos',
      label: 'Jogos e confrontos',
      count: activeDetail?.matches.length,
    },
    {
      id: 'resultados',
      label: 'Resultados',
      count: activeDetail?.results.length,
    },
    {
      id: 'classificacao',
      label: selectedCompetitionId === 'copinha-2027' ? 'Grupos e classificação' : 'Classificação',
    },
    ...(hasKnockoutSupport
      ? [
          {
            id: 'mata_mata' as const,
            label: 'Mata-mata',
            count: activeDetail?.knockoutMatches.length,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6" data-testid="competitions-2027-hub">
      {/* Top Boundary & Refresh Strip */}
      <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#121216] px-4 py-3 text-xs md:flex-row md:items-center md:justify-between">
        <div className="min-w-0 flex-1 space-y-0.5 text-zinc-400">
          <p>
            <span className="font-semibold text-zinc-200">Central de Competições 2027:</span>{' '}
            {competitions2027Overview?.historicalBoundaryNote ??
              'Temporada 2027 estritamente separada do acervo encerrado de 2026.'}
          </p>
          {competitions2027RefreshStatus === 'not_modified' && (
            <p className="text-[11px] text-emerald-400">
              Dados verificados — conteúdo já está atualizado (reaproveitado sem retransferência).
            </p>
          )}
          {competitions2027RefreshStatus === 'updated' && (
            <p className="text-[11px] text-emerald-400">
              Atualização concluída com os dados mais recentes disponíveis.
            </p>
          )}
          {(competitions2027OverviewError || detailError) && (
            <p role="alert" className="text-[11px] text-amber-300">
              Falha temporária na atualização ({competitions2027OverviewError ?? detailError}).
              Exibindo os últimos dados válidos carregados.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleManualRefresh}
          disabled={isLoadingCompetitions2027Overview || isLoadingDetail}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#0D0D10] px-4 py-2 text-xs font-semibold text-zinc-100 transition-colors hover:border-white/30 hover:text-white disabled:opacity-60 whitespace-nowrap"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${
              isLoadingCompetitions2027Overview || isLoadingDetail ? 'animate-spin' : ''
            }`}
            aria-hidden="true"
          />
          <span>
            {isLoadingCompetitions2027Overview || isLoadingDetail
              ? 'Verificando...'
              : 'Atualizar competições'}
          </span>
        </button>
      </div>

      {/* 3 Competition Selector Cards */}
      <div
        role="tablist"
        aria-label="Selecionar competição de 2027"
        className="grid grid-cols-1 gap-3 md:grid-cols-3"
      >
        {competitions.map((comp) => {
          const active = comp.id === selectedCompetitionId;
          const statusMeta = getAvailabilityStatusMeta(comp.availabilityStatus);

          return (
            <button
              key={comp.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`competition-selector-${comp.id}`}
              onClick={() => setSelectedCompetitionId(comp.id)}
              className={`flex min-h-[132px] flex-col justify-between rounded-2xl border p-4 text-left transition-colors ${
                active
                  ? 'border-[#E10600] bg-[#181216]'
                  : 'border-white/10 bg-[#121216] hover:border-white/25 hover:bg-[#17171E]'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-zinc-300">
                    {comp.squadCategory === 'sub20' ? 'Base · Sub-20' : 'Profissional'}
                  </span>
                  <span className={`font-semibold ${statusMeta.toneClass}`}>
                    {statusMeta.label}
                  </span>
                </div>
                <p className="font-display-tricolor text-xl font-bold text-white">
                  {comp.shortName}
                </p>
                <p className="text-xs leading-relaxed text-zinc-400">
                  {formatStructureSummary(comp)}
                </p>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-2.5 text-[11px] text-zinc-400">
                <span className="font-mono text-zinc-300 tabular-nums">{comp.windowLabel}</span>
                <span className="text-zinc-500">Fonte: {comp.officialSource.organization}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Competition Header & Detail View */}
      {selectedSummary && (
        <section
          aria-label={`Detalhes de ${selectedSummary.name}`}
          data-testid={`competition-detail-${selectedSummary.id}`}
          className="space-y-5"
        >
          <div className="rounded-2xl border border-white/10 bg-[#121216] p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-medium text-zinc-400">
                  {selectedSummary.squadCategory === 'sub20' ? 'Base · Sub-20' : 'Profissional'} ·{' '}
                  {selectedSummary.windowLabel}
                </p>
                <h2 className="font-display-tricolor text-2xl font-bold text-white">
                  {selectedSummary.name}
                </h2>
                <p className="text-xs leading-relaxed text-zinc-300">
                  {selectedSummary.stageSummary}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <a
                  href={selectedSummary.officialSource.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#0D0D10] px-3.5 py-2 font-semibold text-zinc-200 transition-colors hover:border-[#E10600] hover:text-white whitespace-nowrap"
                >
                  <span>Fonte oficial ({selectedSummary.officialSource.organization})</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
                {selectedSummary.officialSource.documentUrl && (
                  <a
                    href={selectedSummary.officialSource.documentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#0D0D10] px-3.5 py-2 font-semibold text-zinc-200 transition-colors hover:border-[#E10600] hover:text-white whitespace-nowrap"
                  >
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>PDF FPF</span>
                  </a>
                )}
              </div>
            </div>

            {/* Competition Structure Strip */}
            <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-white/8 pt-4 text-xs sm:grid-cols-4">
              <div className="rounded-xl border border-white/8 bg-[#0D0D10] p-3">
                <dt className="text-[11px] text-zinc-500">Situação</dt>
                <dd
                  className={`mt-1 font-semibold ${
                    getAvailabilityStatusMeta(selectedSummary.availabilityStatus).toneClass
                  }`}
                >
                  {getAvailabilityStatusMeta(selectedSummary.availabilityStatus).label}
                </dd>
              </div>
              <div className="rounded-xl border border-white/8 bg-[#0D0D10] p-3">
                <dt className="text-[11px] text-zinc-500">Jogos do São Paulo</dt>
                <dd className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
                  {selectedSummary.counts.spfcMatches}
                  {selectedSummary.counts.confirmedMatches > 0
                    ? ` (${selectedSummary.counts.confirmedMatches} confirm.)`
                    : ''}
                </dd>
              </div>
              <div className="rounded-xl border border-white/8 bg-[#0D0D10] p-3">
                <dt className="text-[11px] text-zinc-500">Resultados encerrados</dt>
                <dd className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
                  {selectedSummary.counts.finishedResults}
                </dd>
              </div>
              <div className="rounded-xl border border-white/8 bg-[#0D0D10] p-3">
                <dt className="text-[11px] text-zinc-500">
                  {selectedSummary.id === 'brasileirao-2027'
                    ? 'Participantes confirmados'
                    : 'Classificação'}
                </dt>
                <dd className="mt-1 font-mono text-sm font-semibold text-zinc-200 tabular-nums">
                  {selectedSummary.id === 'brasileirao-2027'
                    ? `${selectedSummary.structure.confirmedParticipantsCount} de ${selectedSummary.structure.plannedClubsCount ?? 20}`
                    : selectedSummary.standingsAvailable
                      ? 'Disponível'
                      : 'Indisponível'}
                </dd>
              </div>
            </dl>

            <p className="mt-3 text-xs leading-relaxed text-zinc-400">{selectedSummary.notes}</p>
          </div>

          {/* Competition Sub-Navigation */}
          <div
            role="tablist"
            aria-label={`Seções de ${selectedSummary.shortName}`}
            className="flex items-center gap-1.5 overflow-x-auto pb-1"
          >
            {detailTabs.map((tab) => {
              const active = activeDetailTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveDetailTab(tab.id)}
                  className={`min-h-[44px] shrink-0 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'border-[#E10600] bg-[#E10600] text-white'
                      : 'border-white/10 bg-[#121216] text-zinc-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {tab.label}
                  {typeof tab.count === 'number' && (
                    <span className="ml-1.5 font-mono text-[11px] opacity-80 tabular-nums">
                      ({tab.count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Detail Loading State */}
          {isLoadingDetail && !activeDetail && (
            <div className="rounded-2xl border border-white/10 bg-[#121216] p-8 text-center text-sm text-zinc-400">
              Carregando jogos e situação de {selectedSummary.shortName}...
            </div>
          )}

          {/* Detail Fatal Error (only when no cached detail exists) */}
          {!isLoadingDetail && detailError && !activeDetail && (
            <DataStatusNotice
              title={`Não foi possível carregar ${selectedSummary.shortName}`}
              description={detailError}
              sourceLabel="Central de Competições 2027 (BFF)"
              status="unavailable"
              checkedAtIso={competitions2027LastCheckedAtIso}
              onRetry={() => void loadCompetition2027Detail(selectedCompetitionId, true)}
              isChecking={isLoadingDetail}
            />
          )}

          {/* Active Detail Content */}
          {activeDetail && (
            <>
              {activeDetailTab === 'jogos' && (
                <div className="space-y-4">
                  {activeDetail.matches.length === 0 ? (
                    <div
                      data-testid="competition-2027-empty-matches"
                      className="rounded-2xl border border-white/10 bg-[#121216] p-6 sm:p-8"
                    >
                      <div className="mx-auto max-w-2xl space-y-3 text-center">
                        <Calendar
                          className="mx-auto h-7 w-7 text-zinc-500"
                          aria-hidden="true"
                        />
                        <p className="text-base font-semibold text-white">
                          Nenhuma partida oficial divulgada até o momento
                        </p>
                        <p className="text-xs leading-relaxed text-zinc-400">
                          {activeDetail.competition.id === 'brasileirao-2027'
                            ? `A CBF publicou apenas a janela oficial do Brasileirão 2027 (${activeDetail.competition.windowLabel}). A lista oficial de participantes de 2027 e as 38 rodadas ainda não foram homologadas — nenhum clube ou confronto fictício é exibido.`
                            : 'Ainda não há partidas oficiais disponíveis para esta competição.'}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                      {activeDetail.matches.map((match) => (
                        <CompetitionMatchCard2027
                          key={match.id}
                          match={match}
                          onSelectMatch={onSelectMatch}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeDetailTab === 'resultados' && (
                <div className="space-y-4">
                  {activeDetail.results.length === 0 ? (
                    <div className="rounded-2xl border border-white/10 bg-[#121216] p-8 text-center">
                      <p className="text-base font-semibold text-white">
                        Ainda não há resultados encerrados em {activeDetail.competition.shortName}
                      </p>
                      <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-zinc-400">
                        Os placares oficiais aparecerão automaticamente aqui assim que as partidas
                        de 2027 forem disputadas e encerradas.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                      {activeDetail.results.map((match) => (
                        <CompetitionMatchCard2027
                          key={match.id}
                          match={match}
                          onSelectMatch={onSelectMatch}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeDetailTab === 'classificacao' && (
                <Standings2027Table
                  competitionId={activeDetail.competition.id}
                  competitionName={activeDetail.competition.name}
                  competitionShortName={activeDetail.competition.shortName}
                  standings={activeDetail.standings}
                  isLoading={isLoadingDetail}
                />
              )}

              {activeDetailTab === 'mata_mata' && hasKnockoutSupport && (
                <div className="space-y-4">
                  {activeDetail.knockoutMatches.length === 0 ? (
                    <div className="rounded-2xl border border-white/10 bg-[#121216] p-8 text-center">
                      <p className="text-base font-semibold text-white">
                        Fase eliminatória ainda não iniciada oficialmente
                      </p>
                      <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-zinc-400">
                        {activeDetail.competition.id === 'copinha-2027'
                          ? 'A Copinha 2027 encontra-se na definição da fase de grupos (32 grupos). Os confrontos de mata-mata serão exibidos somente após confirmação oficial da FPF.'
                          : 'Os confrontos das fases eliminatórias do Paulistão 2027 serão exibidos somente após o encerramento da 1ª fase e homologação oficial da FPF.'}
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                      {activeDetail.knockoutMatches.map((match) => (
                        <CompetitionMatchCard2027
                          key={match.id}
                          match={match}
                          onSelectMatch={onSelectMatch}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Sync Metadata Footnote */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
                <span>
                  Snapshot gerado em{' '}
                  <span className="font-mono tabular-nums">
                    {formatSyncTimestamp(activeDetail.generatedAtIso)}
                  </span>
                </span>
                <span>
                  Sincronização secundária: {activeDetail.secondarySync.sourceLabel} (
                  {activeDetail.secondarySync.has2027Coverage
                    ? 'cobertura 2027 ativa'
                    : 'sem cobertura 2027 publicada'}
                  )
                </span>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
