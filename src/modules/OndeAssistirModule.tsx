import { Tv } from 'lucide-react';
import { useMemo, useState } from 'react';
import { MODULE_BY_ID } from '../config/navigation';
import { BROADCAST_CATEGORIES } from '../config/sources';
import type { AutoRefreshState } from '../hooks/useAutoRefresh';
import { useFootballData } from '../providers/FootballDataProvider';
import {
  buildBroadcastMatchContext,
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
import { SpfcCrest } from '../components/brand/SpfcCrest';
import { DataStatusNotice } from '../components/common/DataStatusNotice';
import { ModuleHeader } from '../components/common/ModuleHeader';
import { BroadcastPlayerSection } from '../components/media/BroadcastPlayerSection';

interface OndeAssistirModuleProps {
  syncState: AutoRefreshState;
}

export function OndeAssistirModule({ syncState }: OndeAssistirModuleProps) {
  const [selectedCategory, setSelectedCategory] = useState<BroadcastCategoryId>('todos');
  const { overview, isLoadingOverview, overviewError, refreshOverview } = useFootballData();
  const mod = MODULE_BY_ID['onde-assistir'];

  const visiblePlatforms = useMemo(
    () => filterBroadcastPlatforms(selectedCategory),
    [selectedCategory]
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
