import { ExternalLink, FileText, Tv } from 'lucide-react';
import { useMemo, useState } from 'react';
import { MODULE_BY_ID } from '../config/navigation';
import { BROADCAST_CATEGORIES } from '../config/sources';
import type { AutoRefreshState } from '../hooks/useAutoRefresh';
import { useFootballData } from '../providers/FootballDataProvider';
import {
  buildBroadcastMatchContext,
  extractConfirmedAgenda2027Broadcasts,
  isTypicalRightsHolderForCompetition,
  resolveOfficialBroadcastCatalog,
} from '../services/broadcastGuide';
import {
  formatMatchDateTimePtBr,
  formatStatusPtBr,
  formatVenue,
} from '../services/footballFormatters';
import { filterBroadcastPlatforms } from '../services/tricolorRepository';
import type { BroadcastCategoryId } from '../types/domain';
import { formatAgendaDatePtBr } from '../components/agenda/Agenda2027Section';
import { SpfcCrest } from '../components/brand/SpfcCrest';
import { DataStatusNotice } from '../components/common/DataStatusNotice';
import { ModuleHeader } from '../components/common/ModuleHeader';
import { BroadcastPlayerSection } from '../components/media/BroadcastPlayerSection';

interface OndeAssistirModuleProps {
  syncState: AutoRefreshState;
}

export function OndeAssistirModule({ syncState }: OndeAssistirModuleProps) {
  const [selectedCategory, setSelectedCategory] = useState<BroadcastCategoryId>('todos');
  const { agenda2027, overview, isLoadingOverview, overviewError, refreshOverview } =
    useFootballData();
  const mod = MODULE_BY_ID['onde-assistir'];

  const visiblePlatforms = useMemo(
    () => filterBroadcastPlatforms(selectedCategory),
    [selectedCategory]
  );

  const confirmed2027Broadcasts = useMemo(
    () => extractConfirmedAgenda2027Broadcasts(agenda2027),
    [agenda2027]
  );
  const matchContext = useMemo(() => buildBroadcastMatchContext(overview), [overview]);
  const broadcastCatalog = useMemo(
    () => resolveOfficialBroadcastCatalog(overview),
    [overview]
  );
  const refMatch = matchContext.match;
  const sourceLabel = overview?.sourceLabel ?? 'API Dados Futebol (Plano Gratuito)';

  return (
    <div className="space-y-8">
      <ModuleHeader
        title={mod.title}
        subtitle={mod.subtitle}
        plannedIntegration={mod.plannedIntegration}
        syncState={syncState}
      />

      {/* Officially Confirmed 2027 Broadcasts (Copinha 2027 · FPF) */}
      {confirmed2027Broadcasts.length > 0 && (
        <section
          aria-label="Transmissões confirmadas da Agenda 2027"
          data-testid="onde-assistir-agenda-2027"
          className="space-y-4 rounded-2xl border border-white/10 bg-[#121216] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/8 pb-3">
            <div>
              <h2 className="font-display-tricolor text-2xl font-bold text-white">
                Transmissões confirmadas · Agenda 2027
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Grade oficial publicada pela FPF para a Copinha 2027 (Sub-20) · Paulistão 2027 e
                Brasileirão 2027 ainda sem transmissões divulgadas
              </p>
            </div>
            <span className="font-mono text-xs text-emerald-400 tabular-nums">
              {confirmed2027Broadcasts.length} jogos confirmados
            </span>
          </div>

          <ul className="divide-y divide-white/8">
            {confirmed2027Broadcasts.map((item) => (
              <li
                key={item.matchId}
                className="flex flex-col gap-3 py-4 first:pt-1 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-zinc-400">
                    <span className="font-medium text-zinc-200">
                      {item.competitionShortName} (Sub-20)
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.stageLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-zinc-300 tabular-nums">
                      {formatAgendaDatePtBr(item.dateIso)} · {item.timeBrasilia}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-white">
                    {item.homeTeamName} × {item.awayTeamName}
                  </p>
                  {item.venueLabel && <p className="text-xs text-zinc-400">{item.venueLabel}</p>}
                </div>

                <div className="flex flex-col items-start gap-1.5 sm:items-end">
                  <p
                    className={`text-sm font-semibold ${
                      item.distributionType === 'free_streaming'
                        ? 'text-emerald-400'
                        : 'text-sky-300'
                    }`}
                  >
                    {item.broadcastLabel}
                  </p>
                  <p className="text-xs text-zinc-400">{item.distributionLabel}</p>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-[#E10600]"
                    >
                      <span>Fonte: {item.sourceOrganization}</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                    {item.documentUrl && (
                      <a
                        href={item.documentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 hover:text-[#E10600]"
                      >
                        <FileText className="h-3 w-3" aria-hidden="true" />
                        <span>PDF oficial</span>
                      </a>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Real 2026 Match Reference + Honest Broadcast Availability */}
      {refMatch ? (
        <section
          aria-label="Partida de referência para transmissão"
          className="space-y-4 rounded-2xl border border-white/10 bg-[#121216] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3">
            <div className="flex items-center gap-2 text-xs font-medium text-zinc-300">
              <Tv className="h-4 w-4 text-[#E10600]" aria-hidden="true" />
              <span>{matchContext.headline}</span>
            </div>
            <span className="font-mono text-xs text-zinc-400 tabular-nums">
              {formatMatchDateTimePtBr(refMatch.kickoffIso)}
            </span>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              {refMatch.isSpfcHome && <SpfcCrest size={28} />}
              <span className="text-base font-semibold text-white">
                {refMatch.homeTeamName}
              </span>
              <span className="font-mono text-lg font-bold text-white tabular-nums">
                {refMatch.category === 'scheduled'
                  ? '×'
                  : `${refMatch.homeScore ?? 0} × ${refMatch.awayScore ?? 0}`}
              </span>
              <span className="text-base font-semibold text-white">
                {refMatch.awayTeamName}
              </span>
              {!refMatch.isSpfcHome && <SpfcCrest size={28} />}
            </div>

            <div className="text-xs text-zinc-400 sm:text-right">
              <p className="font-medium text-zinc-200">
                {matchContext.competitionLabel}
                {refMatch.leagueRound ? ` · ${refMatch.leagueRound}` : ''}
              </p>
              <p className="mt-0.5">
                {formatVenue(refMatch.venueName, refMatch.venueCity)} ·{' '}
                {formatStatusPtBr(refMatch.statusShort, refMatch.elapsedMinutes)}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-white/8 bg-[#0D0D10] px-4 py-3 text-xs leading-relaxed text-zinc-400">
            <span className="font-semibold text-zinc-200">
              Transmissão oficial ({sourceLabel}):
            </span>{' '}
            {matchContext.transparencyNote}
          </div>
        </section>
      ) : (
        <DataStatusNotice
          title={
            isLoadingOverview
              ? 'Consultando calendário 2026 do São Paulo FC...'
              : overviewError
                ? 'Calendário indisponível no momento'
                : matchContext.headline
          }
          description={overviewError ?? matchContext.transparencyNote}
          sourceLabel={sourceLabel}
          checkedAtIso={syncState.lastCheckedAtIso}
          onRetry={() => void refreshOverview(true)}
          isChecking={isLoadingOverview}
        />
      )}

      {/* Official Sports Broadcast Player & 4-State Availability Matrix */}
      <BroadcastPlayerSection catalog={broadcastCatalog} />

      {/* Category Filter Tabs */}
      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="Filtrar plataformas de transmissão"
          className="flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          {BROADCAST_CATEGORIES.map((category) => {
            const isActive = selectedCategory === category.id;
            return (
              <button
                key={category.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSelectedCategory(category.id)}
                className={`min-h-[44px] rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#E10600] ${
                  isActive
                    ? 'bg-[#E10600] text-white'
                    : 'bg-[#121216] text-zinc-400 hover:bg-[#19191F] hover:text-white'
                }`}
              >
                {category.label}
              </button>
            );
          })}
        </div>

        {/* Platform Reference Directory */}
        <section aria-label="Plataformas mapeadas" className="space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="font-display-tricolor text-2xl font-bold text-white">
              Detentores oficiais de transmissão
            </h2>
            <span className="font-mono text-xs text-zinc-500 tabular-nums">
              {visiblePlatforms.length} plataformas
            </span>
          </div>

          <ul className="divide-y divide-white/8 rounded-2xl border border-white/10 bg-[#121216]">
            {visiblePlatforms.map((platform) => {
              const isTypicalForRef = isTypicalRightsHolderForCompetition(
                platform,
                matchContext.competitionKeyword
              );

              return (
                <li
                  key={platform.id}
                  className="flex flex-col gap-1.5 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-sm font-semibold text-white">{platform.name}</p>
                    <p className="text-xs text-zinc-400">
                      {platform.typicalCompetitions}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 sm:shrink-0">
                    <span className="text-zinc-300">{platform.categoryLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span className={isTypicalForRef ? 'text-zinc-200' : 'text-zinc-500'}>
                      {isTypicalForRef
                        ? 'Detentor habitual da competição · confirmar na rodada'
                        : 'Guia de referência'}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
