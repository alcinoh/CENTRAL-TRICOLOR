import { AlertTriangle, Info } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  formatGoalDiff2027,
  formatTiebreakCriterionPtBr,
  formatWinRatePtBr,
  getStandingsUnavailableMessage,
  hasProvisionalStandingsWarning,
} from '../../services/competitions2027Client';
import type {
  Competition2027Id,
  CompetitionGroupStandings2027,
  CompetitionStandingsBlock2027,
  EnrichedStandingsRow2027,
  FormOutcome2027,
} from '../../types/competitions2027';
import { ClubCrest } from '../common/ClubCrest';

export type Standings2027ViewMode = 'overall' | 'home' | 'away' | 'groups';

interface Standings2027TableProps {
  competitionId: Competition2027Id;
  competitionName: string;
  competitionShortName: string;
  standings: CompetitionStandingsBlock2027 | null | undefined;
  isLoading?: boolean;
  initialViewMode?: Standings2027ViewMode;
}

function getFormOutcomeTone(outcome: FormOutcome2027): {
  label: string;
  className: string;
} {
  switch (outcome) {
    case 'V':
      return {
        label: 'Vitória',
        className: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
      };
    case 'E':
      return {
        label: 'Empate',
        className: 'border-zinc-500/40 bg-zinc-500/15 text-zinc-200',
      };
    case 'D':
    default:
      return {
        label: 'Derrota',
        className: 'border-[#E10600]/40 bg-[#E10600]/15 text-red-300',
      };
  }
}

function StandingsRowsTable({
  rows,
  competitionContext,
  caption,
}: {
  rows: readonly EnrichedStandingsRow2027[];
  competitionContext: string;
  caption: string;
}) {
  if (rows.length === 0) {
    return (
      <div className="px-5 py-8 text-center text-xs text-zinc-400">
        Nenhum clube com partidas encerradas elegíveis neste recorte.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] border-collapse text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-white/10 bg-[#0D0D10] font-mono text-xs text-zinc-400">
            <th scope="col" className="px-3.5 py-3 font-medium">
              Pos
            </th>
            <th scope="col" className="px-3.5 py-3 font-medium">
              Clube
            </th>
            <th scope="col" className="px-2.5 py-3 text-right font-medium text-white">
              P
            </th>
            <th scope="col" className="px-2.5 py-3 text-right font-medium">
              J
            </th>
            <th scope="col" className="px-2.5 py-3 text-right font-medium">
              V
            </th>
            <th scope="col" className="px-2.5 py-3 text-right font-medium">
              E
            </th>
            <th scope="col" className="px-2.5 py-3 text-right font-medium">
              D
            </th>
            <th scope="col" className="px-2.5 py-3 text-right font-medium">
              GP
            </th>
            <th scope="col" className="px-2.5 py-3 text-right font-medium">
              GC
            </th>
            <th scope="col" className="px-2.5 py-3 text-right font-medium">
              SG
            </th>
            <th scope="col" className="px-2.5 py-3 text-right font-medium">
              Aprov.
            </th>
            <th scope="col" className="px-3.5 py-3 text-right font-medium">
              Últimos 5
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/6">
          {rows.map((row) => (
            <tr
              key={`${row.clubKey}-${row.position}`}
              className={
                row.isSpfc
                  ? 'bg-[#E10600]/12 text-white'
                  : 'text-zinc-300 hover:bg-white/[0.02]'
              }
            >
              <td className="px-3.5 py-3 font-mono text-xs tabular-nums">
                <span>{row.position}º</span>
                {row.unresolvedTie && (
                  <span
                    title="Empate técnico pendente de critério oficial adicional"
                    className="ml-1 text-[10px] font-semibold text-amber-300"
                  >
                    *
                  </span>
                )}
              </td>
              <td className="px-3.5 py-3">
                <div className="flex items-center gap-2.5">
                  <ClubCrest
                    name={row.isSpfc ? 'São Paulo' : row.clubName}
                    canonicalId={row.canonicalId}
                    dadosFutebolId={row.dadosFutebolId}
                    apiFootballId={row.apiFootballId}
                    state={row.state}
                    abbr={row.abbr}
                    crestUrl={row.crestUrl}
                    competitionContext={competitionContext}
                    isSpfc={row.isSpfc || row.isOfficialSpfc}
                    size={22}
                  />
                  <span className={row.isSpfc ? 'font-semibold text-white' : 'font-medium'}>
                    {row.isSpfc ? 'São Paulo' : row.clubName}
                  </span>
                </div>
              </td>
              <td className="px-2.5 py-3 text-right font-mono font-semibold text-white tabular-nums">
                {row.points}
              </td>
              <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums">
                {row.played}
              </td>
              <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums">{row.won}</td>
              <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums">
                {row.drawn}
              </td>
              <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums">{row.lost}</td>
              <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums">
                {row.goalsFor}
              </td>
              <td className="px-2.5 py-3 text-right font-mono text-xs tabular-nums">
                {row.goalsAgainst}
              </td>
              <td
                className={`px-2.5 py-3 text-right font-mono text-xs tabular-nums ${
                  row.goalDifference > 0
                    ? 'text-emerald-400'
                    : row.goalDifference < 0
                      ? 'text-zinc-400'
                      : 'text-zinc-300'
                }`}
              >
                {formatGoalDiff2027(row.goalDifference)}
              </td>
              <td className="px-2.5 py-3 text-right font-mono text-xs text-zinc-300 tabular-nums">
                {formatWinRatePtBr(row.winRatePercent)}
              </td>
              <td className="px-3.5 py-3">
                <div className="flex items-center justify-end gap-1">
                  {row.lastFive.length === 0 ? (
                    <span className="font-mono text-xs text-zinc-500">—</span>
                  ) : (
                    row.lastFive.map((outcome, idx) => {
                      const tone = getFormOutcomeTone(outcome);
                      return (
                        <span
                          key={`${row.clubKey}-form-${idx}`}
                          title={tone.label}
                          aria-label={tone.label}
                          className={`inline-flex h-5 w-5 items-center justify-center rounded border font-mono text-[10px] font-semibold ${tone.className}`}
                        >
                          {outcome}
                        </span>
                      );
                    })
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Standings2027Table({
  competitionId,
  competitionName,
  competitionShortName,
  standings,
  isLoading = false,
  initialViewMode,
}: Standings2027TableProps) {
  const hasGroups = Boolean(standings?.available && standings.groups.length > 0);
  const defaultMode: Standings2027ViewMode =
    initialViewMode ?? (competitionId === 'copinha-2027' && hasGroups ? 'groups' : 'overall');

  const [viewMode, setViewMode] = useState<Standings2027ViewMode>(defaultMode);
  const [selectedGroupName, setSelectedGroupName] = useState<string>('todos');

  useEffect(() => {
    setViewMode(
      initialViewMode ?? (competitionId === 'copinha-2027' && hasGroups ? 'groups' : 'overall')
    );
    setSelectedGroupName('todos');
  }, [competitionId, hasGroups, initialViewMode]);

  const provisionalWarning = hasProvisionalStandingsWarning(standings);

  const visibleGroups = useMemo<readonly CompetitionGroupStandings2027[]>(() => {
    if (!standings?.groups.length) {
      return [];
    }
    if (selectedGroupName === 'todos') {
      return standings.groups;
    }
    return standings.groups.filter((g) => g.groupName === selectedGroupName);
  }, [standings, selectedGroupName]);

  if (isLoading && !standings) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#121216] p-8 text-center text-sm text-zinc-400">
        Consultando classificação de {competitionShortName} no backend...
      </div>
    );
  }

  if (!standings || !standings.available) {
    const unavailableReason = getStandingsUnavailableMessage(standings, competitionShortName);
    return (
      <div
        data-testid="standings-2027-unavailable"
        className="rounded-2xl border border-white/10 bg-[#121216] p-6 sm:p-8"
      >
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-base font-semibold text-white">
            A classificação ainda não está disponível
          </p>
          <p className="mt-2 text-xs leading-relaxed text-zinc-400">
            Os jogos desta competição ainda não possuem resultados suficientes. Nenhum clube com 0
            jogos ou dado de temporadas anteriores é exibido como tabela oficial de 2027.
          </p>
          {unavailableReason && (
            <p className="mt-3 rounded-xl border border-white/8 bg-[#0D0D10] px-4 py-3 text-xs leading-relaxed text-zinc-300">
              {unavailableReason}
            </p>
          )}
          {standings?.tiebreakAudit.regulationNotice && (
            <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
              {standings.tiebreakAudit.regulationNotice}
            </p>
          )}
        </div>
      </div>
    );
  }

  const activeRows =
    viewMode === 'home'
      ? standings.home
      : viewMode === 'away'
        ? standings.away
        : standings.overall;

  const viewOptions: { id: Standings2027ViewMode; label: string }[] = [
    { id: 'overall', label: 'Geral' },
    { id: 'home', label: 'Mandantes' },
    { id: 'away', label: 'Visitantes' },
    ...(hasGroups ? [{ id: 'groups' as const, label: `Grupos (${standings.groups.length})` }] : []),
  ];

  return (
    <div
      data-testid="standings-2027-ready"
      className="overflow-hidden rounded-2xl border border-white/10 bg-[#121216]"
    >
      {/* Header & View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
        <div>
          <h3 className="font-display-tricolor text-xl font-bold text-white">
            Classificação · {competitionShortName}
          </h3>
          <p className="mt-0.5 text-xs text-zinc-400">
            Calculada no backend a partir de{' '}
            <span className="font-mono text-zinc-200 tabular-nums">
              {standings.audit.eligibleMatches}
            </span>{' '}
            {standings.audit.eligibleMatches === 1 ? 'jogo encerrado elegível' : 'jogos encerrados elegíveis'}
            {' · '}
            {standings.isOfficialDefinitive ? 'Ordem validada' : 'Ordem provisória'}
          </p>
        </div>

        <div
          role="tablist"
          aria-label={`Recorte da classificação — ${competitionName}`}
          className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-[#0D0D10] p-1"
        >
          {viewOptions.map((option) => {
            const active = viewMode === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setViewMode(option.id)}
                className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active ? 'bg-[#E10600] text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Explicit Provisional / Non-Definitive Warning */}
      {provisionalWarning && (
        <div
          role="status"
          data-testid="standings-2027-provisional-warning"
          className="flex items-start gap-3 border-b border-amber-500/20 bg-amber-500/8 px-5 py-3.5 text-xs text-amber-100"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <p className="font-semibold text-amber-200">
              Classificação provisória — não definitiva para critérios de desempate oficiais
            </p>
            <p className="leading-relaxed text-amber-100/90">{standings.definitivenessNote}</p>
            {standings.tiebreakAudit.unavailableCriteria.length > 0 && (
              <p className="text-[11px] text-amber-200/80">
                Critérios ainda indisponíveis nos dados atuais:{' '}
                {standings.tiebreakAudit.unavailableCriteria
                  .map(formatTiebreakCriterionPtBr)
                  .join(', ')}
                .
              </p>
            )}
            {standings.tiebreakAudit.unresolvedTiesOverall.length > 0 && (
              <p className="text-[11px] text-amber-200/80">
                Empates técnicos sinalizados com *: a ordenação alfabética serve apenas como
                desempate visual temporário e não representa posição oficial definitiva.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Groups View (Copinha 2027) */}
      {viewMode === 'groups' && hasGroups ? (
        <div className="divide-y divide-white/10">
          {standings.groups.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 bg-[#0D0D10] px-5 py-3">
              <button
                type="button"
                aria-pressed={selectedGroupName === 'todos'}
                onClick={() => setSelectedGroupName('todos')}
                className={`min-h-[38px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  selectedGroupName === 'todos'
                    ? 'border-white/40 bg-white/10 text-white'
                    : 'border-white/10 bg-[#121216] text-zinc-400 hover:text-white'
                }`}
              >
                Todos os grupos ({standings.groups.length})
              </button>
              {standings.groups.map((group) => {
                const active = selectedGroupName === group.groupName;
                return (
                  <button
                    key={group.groupName}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedGroupName(group.groupName)}
                    className={`min-h-[38px] rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'border-white/40 bg-white/10 text-white'
                        : 'border-white/10 bg-[#121216] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {group.groupName}
                  </button>
                );
              })}
            </div>
          )}

          {visibleGroups.map((group) => (
            <div key={group.groupName}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 bg-[#0D0D10] px-5 py-2.5 text-xs">
                <span className="font-semibold text-zinc-200">{group.groupName}</span>
                <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                  {group.eligibleMatches}{' '}
                  {group.eligibleMatches === 1 ? 'jogo computado' : 'jogos computados'}
                  {!group.isOfficialDefinitive ? ' · Provisório' : ''}
                </span>
              </div>
              <StandingsRowsTable
                rows={group.rows}
                competitionContext={competitionName}
                caption={`Classificação ${group.groupName} — ${competitionName}`}
              />
            </div>
          ))}
        </div>
      ) : (
        <StandingsRowsTable
          rows={activeRows}
          competitionContext={competitionName}
          caption={`Classificação ${viewMode} — ${competitionName}`}
        />
      )}

      {/* Ruleset & Criteria Footer */}
      <div className="flex items-start gap-2.5 border-t border-white/10 bg-[#0D0D10] px-5 py-3.5 text-[11px] leading-relaxed text-zinc-400">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
        <div className="space-y-1">
          <p>{standings.tiebreakAudit.regulationNotice}</p>
          <p className="text-zinc-500">
            Critérios avaliados: {standings.tiebreakAudit.evaluableCriteria.map(formatTiebreakCriterionPtBr).join(' · ')}.
          </p>
        </div>
      </div>
    </div>
  );
}
