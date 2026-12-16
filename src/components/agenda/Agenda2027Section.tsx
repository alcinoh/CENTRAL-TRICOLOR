import {
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  MapPin,
  Tv,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatSyncTimestamp } from '../../services/dataClient';
import type {
  Agenda2027Payload,
  AgendaCompetitionId,
  AgendaConfirmationLevel,
  AgendaMatch2027,
} from '../../types/agenda';
import { ClubCrest } from '../common/ClubCrest';
import { DataStatusNotice } from '../common/DataStatusNotice';

interface Agenda2027SectionProps {
  agenda: Agenda2027Payload | null;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onSelectMatch?: (matchId: string) => void;
}

type CompetitionFilterId = 'todos' | AgendaCompetitionId;
type ConfirmationFilterId = 'todos' | AgendaConfirmationLevel;

export function formatAgendaDatePtBr(dateIso: string | null): string {
  if (!dateIso) {
    return 'A definir';
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!match) {
    return dateIso;
  }
  const [, yyyy, mm, dd] = match;
  return `${dd}/${mm}/${yyyy}`;
}

export function getConfirmationMeta(level: AgendaConfirmationLevel): {
  label: string;
  toneClass: string;
} {
  switch (level) {
    case 'confirmed':
      return {
        label: 'Confirmado oficialmente',
        toneClass: 'text-emerald-400',
      };
    case 'partial':
      return {
        label: 'Parcialmente confirmado',
        toneClass: 'text-amber-300',
      };
    case 'unannounced':
    default:
      return {
        label: 'Ainda não divulgado',
        toneClass: 'text-zinc-400',
      };
  }
}

function getBroadcastToneClass(match: AgendaMatch2027): string {
  if (match.broadcast.status === 'confirmed_free') {
    return 'text-emerald-400';
  }
  if (match.broadcast.status === 'confirmed_open_tv') {
    return 'text-sky-300';
  }
  if (match.broadcast.isConfirmed) {
    return 'text-zinc-100';
  }
  return 'text-zinc-500';
}

export function Agenda2027Section({
  agenda,
  isLoading,
  error,
  onRetry,
  onSelectMatch,
}: Agenda2027SectionProps) {
  const [selectedCompetition, setSelectedCompetition] = useState<CompetitionFilterId>('todos');
  const [selectedConfirmation, setSelectedConfirmation] = useState<ConfirmationFilterId>('todos');

  const filteredMatches = useMemo(() => {
    if (!agenda) {
      return [];
    }
    return agenda.matches.filter((match) => {
      if (selectedCompetition !== 'todos' && match.competitionId !== selectedCompetition) {
        return false;
      }
      if (selectedConfirmation !== 'todos' && match.confirmationLevel !== selectedConfirmation) {
        return false;
      }
      return true;
    });
  }, [agenda, selectedCompetition, selectedConfirmation]);

  const brasileiraoComp = useMemo(
    () => agenda?.competitions.find((c) => c.id === 'brasileirao-2027') ?? null,
    [agenda]
  );

  const showBrasileiraoWindow =
    Boolean(brasileiraoComp) &&
    (selectedCompetition === 'todos' || selectedCompetition === 'brasileirao-2027') &&
    (selectedConfirmation === 'todos' || selectedConfirmation === 'unannounced');

  if (isLoading && !agenda) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#121216] p-8 text-center text-sm text-zinc-400">
        Carregando Agenda Oficial Tricolor 2027 (FPF, SPFC e CBF)...
      </div>
    );
  }

  if (error && !agenda) {
    return (
      <DataStatusNotice
        title="Não foi possível carregar a Agenda Tricolor 2027"
        description={error}
        sourceLabel="Agenda Oficial 2027 (FPF / SPFC / CBF)"
        status="unavailable"
        checkedAtIso={null}
        onRetry={onRetry}
        isChecking={isLoading}
      />
    );
  }

  if (!agenda) {
    return null;
  }

  const confirmedTotal = agenda.matches.filter((m) => m.confirmationLevel === 'confirmed').length;
  const partialTotal = agenda.matches.filter((m) => m.confirmationLevel === 'partial').length;
  const unannouncedCompetitionsTotal = agenda.competitions.filter(
    (c) => c.confirmationLevel === 'unannounced'
  ).length;

  return (
    <div className="space-y-6" data-testid="agenda-2027-section">
      {/* Official Policy Summary */}
      <div className="rounded-2xl border border-white/10 bg-[#121216] px-4 py-3 text-xs leading-relaxed text-zinc-400">
        <span className="font-semibold text-zinc-200">
          Agenda Oficial 2027 · FPF, SPFC e CBF:
        </span>{' '}
        {agenda.meta.policySummary} Verificação oficial registrada em{' '}
        <span className="font-mono text-zinc-300 tabular-nums">
          {formatSyncTimestamp(agenda.verifiedAtIso)}
        </span>
        .
      </div>

      {/* Competitions Summary Strip */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {agenda.competitions.map((comp) => {
          const confMeta = getConfirmationMeta(comp.confirmationLevel);
          const isSelected = selectedCompetition === comp.id;
          return (
            <button
              key={comp.id}
              type="button"
              aria-pressed={isSelected}
              onClick={() =>
                setSelectedCompetition((prev) => (prev === comp.id ? 'todos' : comp.id))
              }
              className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition-colors ${
                isSelected
                  ? 'border-[#E10600] bg-[#171216]'
                  : 'border-white/10 bg-[#121216] hover:border-white/25 hover:bg-[#16161C]'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-zinc-300">
                    {comp.squadCategory === 'sub20' ? 'Base · Sub-20' : 'Profissional'}
                  </span>
                  <span className={`font-semibold ${confMeta.toneClass}`}>{confMeta.label}</span>
                </div>
                <p className="font-display-tricolor text-lg font-bold text-white">
                  {comp.shortName}
                </p>
                <p className="text-xs leading-relaxed text-zinc-400">{comp.stageSummary}</p>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-2.5 text-[11px] text-zinc-400">
                <span className="font-mono tabular-nums text-zinc-300">{comp.windowLabel}</span>
                <span className="text-zinc-500">Fonte: {comp.officialSource.organization}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Filters: Competition + Confirmation Level */}
      <div className="space-y-3">
        <div
          role="group"
          aria-label="Filtrar Agenda 2027 por competição"
          className="flex flex-wrap items-center gap-2"
        >
          {(
            [
              { id: 'todos', label: 'Todas (2027)' },
              { id: 'copinha-2027', label: 'Copinha 2027 (Sub-20)' },
              { id: 'paulistao-2027', label: 'Paulistão 2027' },
              { id: 'brasileirao-2027', label: 'Brasileirão 2027' },
            ] as const
          ).map((item) => {
            const active = selectedCompetition === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedCompetition(item.id)}
                className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[#E10600] bg-[#E10600] text-white'
                    : 'border-white/10 bg-[#121216] text-zinc-300 hover:border-white/25 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="Filtrar Agenda 2027 por nível de confirmação"
          className="flex flex-wrap items-center gap-2"
        >
          {(
            [
              {
                id: 'todos',
                label: `Todos os status (${agenda.matches.length + unannouncedCompetitionsTotal})`,
              },
              { id: 'confirmed', label: `Confirmados (${confirmedTotal})` },
              { id: 'partial', label: `Parcialmente confirmados (${partialTotal})` },
              {
                id: 'unannounced',
                label: `Ainda não divulgados (${unannouncedCompetitionsTotal})`,
              },
            ] as const
          ).map((item) => {
            const active = selectedConfirmation === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedConfirmation(item.id)}
                className={`min-h-[40px] rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'border-white/40 bg-white/10 text-white'
                    : 'border-white/10 bg-[#121216] text-zinc-400 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Matches Grid */}
      {filteredMatches.length > 0 && (
        <section aria-label="Partidas oficiais da Agenda 2027" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display-tricolor text-2xl font-bold text-white">
              Jogos oficiais · Temporada 2027
            </h2>
            <span className="font-mono text-xs text-zinc-400 tabular-nums">
              {filteredMatches.length} {filteredMatches.length === 1 ? 'jogo' : 'jogos'} exibidos
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {filteredMatches.map((match) => {
              const confMeta = getConfirmationMeta(match.confirmationLevel);
              const venueDisplay =
                match.fieldStatus.venue === 'confirmed' && match.venueName
                  ? match.venueCity
                    ? `${match.venueName} · ${match.venueCity}`
                    : match.venueName
                  : 'Ainda não divulgado';

              return (
                <article
                  key={match.id}
                  data-testid="agenda-2027-match-card"
                  data-confirmation-level={match.confirmationLevel}
                  className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#121216] p-5"
                >
                  {/* Top Bar: Competition + Squad + Confirmation Level */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3 text-xs">
                    <span className="font-medium text-zinc-200">
                      {match.competitionShortName}
                      <span className="text-zinc-500"> · </span>
                      <span className="text-zinc-400">
                        {match.squadCategory === 'sub20' ? 'Sub-20' : 'Profissional'}
                      </span>
                      <span className="text-zinc-500"> · </span>
                      <span className="text-zinc-400">{match.stageLabel}</span>
                    </span>
                    <span className={`font-semibold ${confMeta.toneClass}`}>{confMeta.label}</span>
                  </div>

                  {/* Teams & Kickoff */}
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-5 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <ClubCrest
                        name={match.homeTeamName}
                        isSpfc={match.isSpfcHome}
                        competitionContext={match.competitionId}
                        size={34}
                      />
                      <span
                        className={`text-sm leading-snug ${
                          match.isSpfcHome ? 'font-semibold text-white' : 'font-medium text-zinc-300'
                        }`}
                      >
                        {match.homeTeamName}
                      </span>
                      <span className="text-[11px] text-zinc-500">Mandante</span>
                    </div>

                    <div className="space-y-1 px-1">
                      {match.confirmationLevel === 'confirmed' && match.dateIso && match.timeBrasilia ? (
                        <>
                          <p className="font-mono text-lg font-semibold text-white tabular-nums">
                            {match.timeBrasilia}
                          </p>
                          <p className="font-mono text-xs text-zinc-300 tabular-nums">
                            {formatAgendaDatePtBr(match.dateIso)}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="font-mono text-sm font-semibold text-zinc-300">× </p>
                          <p className="text-[11px] font-medium text-amber-300">
                            Data e horário a definir
                          </p>
                        </>
                      )}
                    </div>

                    <div className="flex flex-col items-center gap-2">
                      <ClubCrest
                        name={match.awayTeamName}
                        isSpfc={!match.isSpfcHome}
                        competitionContext={match.competitionId}
                        size={34}
                      />
                      <span
                        className={`text-sm leading-snug ${
                          !match.isSpfcHome ? 'font-semibold text-white' : 'font-medium text-zinc-300'
                        }`}
                      >
                        {match.awayTeamName}
                      </span>
                      <span className="text-[11px] text-zinc-500">Visitante</span>
                    </div>
                  </div>

                  {/* Independent fieldStatus Breakdown */}
                  <dl className="grid grid-cols-1 gap-2 rounded-xl border border-white/8 bg-[#0D0D10] p-3.5 text-xs sm:grid-cols-2">
                    <div className="flex items-start gap-2">
                      <Calendar
                        className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                          match.fieldStatus.date === 'confirmed'
                            ? 'text-emerald-400'
                            : 'text-zinc-500'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <dt className="text-[11px] text-zinc-500">
                          Data ({match.fieldStatus.date === 'confirmed' ? 'Confirmada' : 'Pendente'})
                        </dt>
                        <dd className="font-mono text-zinc-200 tabular-nums">
                          {match.fieldStatus.date === 'confirmed'
                            ? formatAgendaDatePtBr(match.dateIso)
                            : 'Ainda não divulgada'}
                        </dd>
                      </div>
                    </div>

                    <div className="flex items-start gap-2">
                      <Clock
                        className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                          match.fieldStatus.time === 'confirmed'
                            ? 'text-emerald-400'
                            : 'text-zinc-500'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <dt className="text-[11px] text-zinc-500">
                          Horário ({match.fieldStatus.time === 'confirmed' ? 'Confirmado' : 'Pendente'})
                        </dt>
                        <dd className="font-mono text-zinc-200 tabular-nums">
                          {match.fieldStatus.time === 'confirmed' && match.timeBrasilia
                            ? `${match.timeBrasilia} (Brasília)`
                            : 'Ainda não divulgado'}
                        </dd>
                      </div>
                    </div>

                    <div className="flex items-start gap-2">
                      <MapPin
                        className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                          match.fieldStatus.venue === 'confirmed'
                            ? 'text-emerald-400'
                            : 'text-zinc-500'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <dt className="text-[11px] text-zinc-500">
                          Estádio ({match.fieldStatus.venue === 'confirmed' ? 'Confirmado' : 'Pendente'})
                        </dt>
                        <dd className="text-zinc-200">{venueDisplay}</dd>
                      </div>
                    </div>

                    <div className="flex items-start gap-2">
                      <Tv
                        className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                          match.fieldStatus.broadcast === 'confirmed'
                            ? 'text-emerald-400'
                            : 'text-zinc-500'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <dt className="text-[11px] text-zinc-500">
                          Transmissão (
                          {match.fieldStatus.broadcast === 'confirmed' ? 'Confirmada' : 'Pendente'})
                        </dt>
                        <dd className={`font-medium ${getBroadcastToneClass(match)}`}>
                          {match.broadcast.label}
                          {match.broadcast.isConfirmed && (
                            <span className="block text-[11px] font-normal text-zinc-400">
                              {match.broadcast.distributionLabel}
                            </span>
                          )}
                        </dd>
                      </div>
                    </div>
                  </dl>

                  {/* Optional non-promotional secondary API reference */}
                  {match.secondaryApiReference && (
                    <p className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] leading-relaxed text-amber-200/90">
                      <span className="font-semibold">Referência secundária (não oficial):</span>{' '}
                      API Dados Futebol indica{' '}
                      {formatAgendaDatePtBr(match.secondaryApiReference.dateIso)}
                      {match.secondaryApiReference.timeBrasilia
                        ? ` às ${match.secondaryApiReference.timeBrasilia}`
                        : ''}
                      . Aguardando confirmação oficial da {match.officialSource.organization}.
                    </p>
                  )}

                  {/* Official Source Traceability */}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3 text-[11px] text-zinc-400">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2
                        className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                        aria-hidden="true"
                      />
                      <span>
                        Fonte oficial: {match.officialSource.organization}
                        {match.officialSource.publishedAtIso
                          ? ` (${formatSyncTimestamp(match.officialSource.publishedAtIso)})`
                          : ''}
                      </span>
                    </span>
                    <div className="flex flex-wrap items-center gap-3">
                      <a
                        href={match.officialSource.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-zinc-200 hover:text-[#E10600]"
                      >
                        <span>Nota oficial</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                      {match.officialSource.documentUrl && (
                        <a
                          href={match.officialSource.documentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-zinc-200 hover:text-[#E10600]"
                        >
                          <FileText className="h-3 w-3" aria-hidden="true" />
                          <span>PDF FPF</span>
                        </a>
                      )}
                      {onSelectMatch && (
                        <button
                          type="button"
                          onClick={() => onSelectMatch(match.id)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/15 bg-[#0D0D10] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:border-[#E10600] whitespace-nowrap"
                        >
                          <span>Detalhes</span>
                          <ChevronRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Brasileirão 2027 Official Calendar Window (Zero Fabricated Fixtures) */}
      {showBrasileiraoWindow && brasileiraoComp && (
        <section
          aria-label="Calendário oficial do Brasileirão 2027"
          data-testid="brasileirao-2027-window-card"
          className="rounded-2xl border border-white/10 bg-[#121216] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/8 pb-3">
            <div>
              <p className="text-xs font-semibold text-zinc-400">
                Profissional · Janela oficial da CBF
              </p>
              <h3 className="font-display-tricolor text-2xl font-bold text-white">
                {brasileiraoComp.name}
              </h3>
            </div>
            <span className="text-xs font-semibold text-zinc-400">
              Confrontos ainda não divulgados
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-white/8 bg-[#0D0D10] p-3.5">
              <p className="text-[11px] text-zinc-500">Janela oficial CBF</p>
              <p className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
                {brasileiraoComp.windowLabel}
              </p>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#0D0D10] p-3.5">
              <p className="text-[11px] text-zinc-500">Partidas individuais divulgadas</p>
              <p className="mt-1 font-mono text-sm font-semibold text-zinc-300 tabular-nums">
                0 jogos (tabela pendente)
              </p>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#0D0D10] p-3.5">
              <p className="text-[11px] text-zinc-500">Fonte oficial responsável</p>
              <a
                href={brasileiraoComp.officialSource.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200 hover:text-[#E10600]"
              >
                <span>Calendário CBF 2027</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-zinc-400">{brasileiraoComp.notes}</p>
        </section>
      )}

      {/* Empty filter feedback */}
      {filteredMatches.length === 0 && !showBrasileiraoWindow && (
        <div className="rounded-2xl border border-white/10 bg-[#121216] p-8 text-center">
          <p className="text-base font-semibold text-white">
            Nenhuma partida encontrada para esta combinação de filtros
          </p>
          <p className="mx-auto mt-2 max-w-lg text-xs leading-relaxed text-zinc-400">
            Altere a competição ou o nível de confirmação acima para visualizar os compromissos
            oficiais do São Paulo FC em 2027.
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedCompetition('todos');
              setSelectedConfirmation('todos');
            }}
            className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#E10600] px-5 py-2 text-xs font-semibold text-white hover:bg-[#C40500]"
          >
            Mostrar toda a Agenda 2027
          </button>
        </div>
      )}

      {/* Strictly Separated Official Notices (FPF / SPFC / CBF) vs Informative Journalistic References */}
      {(agenda.officialUpdateNotices.length > 0 || agenda.informativeReferences.length > 0) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {agenda.officialUpdateNotices.length > 0 && (
            <section
              aria-label="Comunicados oficiais sobre a Agenda 2027"
              data-testid="agenda-official-notices"
              className="rounded-2xl border border-white/10 bg-[#121216] p-5"
            >
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Comunicados oficiais · FPF, SPFC e CBF
              </h3>
              <p className="mt-1 text-[11px] text-zinc-500">
                Exclusivamente publicações das entidades oficiais responsáveis pela tabela.
              </p>
              <ul className="mt-3 divide-y divide-white/8">
                {agenda.officialUpdateNotices.map((notice) => (
                  <li key={notice.id} className="py-2.5 first:pt-1 last:pb-0">
                    <a
                      href={notice.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium leading-snug text-zinc-100 group-hover:text-white">
                          {notice.title}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-zinc-500 tabular-nums">
                          {notice.organization} · {formatSyncTimestamp(notice.publishedAtIso)}
                        </p>
                      </div>
                      <ExternalLink
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500 group-hover:text-white"
                        aria-hidden="true"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {agenda.informativeReferences.length > 0 && (
            <section
              aria-label="Referências jornalísticas informativas"
              data-testid="agenda-informative-references"
              className="rounded-2xl border border-white/10 bg-[#121216] p-5"
            >
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Referências jornalísticas informativas
              </h3>
              <p className="mt-1 text-[11px] text-zinc-500">
                Cobertura editorial complementar — nunca substitui nem promove dados oficiais.
              </p>
              <ul className="mt-3 divide-y divide-white/8">
                {agenda.informativeReferences.map((ref) => (
                  <li key={ref.id} className="py-2.5 first:pt-1 last:pb-0">
                    <a
                      href={ref.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium leading-snug text-zinc-200 group-hover:text-white">
                          {ref.title}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-zinc-500 tabular-nums">
                          {ref.sourceName} · {formatSyncTimestamp(ref.publishedAtIso)}
                        </p>
                      </div>
                      <ExternalLink
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500 group-hover:text-white"
                        aria-hidden="true"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
