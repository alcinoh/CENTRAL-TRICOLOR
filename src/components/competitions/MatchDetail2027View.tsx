import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Info,
  MapPin,
  RefreshCw,
  Tv,
} from 'lucide-react';
import { useEffect } from 'react';
import { useFootballData } from '../../providers/FootballDataProvider';
import {
  formatCompetitionDatePtBr,
  formatDataSourceTypePtBr,
  formatGoalDiff2027,
  formatMatchVenue2027,
  formatWinRatePtBr,
  getMatchStatusMeta,
} from '../../services/competitions2027Client';
import { formatSyncTimestamp } from '../../services/dataClient';
import { ClubCrest } from '../common/ClubCrest';
import { DataStatusNotice } from '../common/DataStatusNotice';

interface MatchDetail2027ViewProps {
  matchId: string;
  onClose: () => void;
}

export function MatchDetail2027View({ matchId, onClose }: MatchDetail2027ViewProps) {
  const {
    match2027DetailsById,
    loadingMatch2027Ids,
    match2027DetailErrors,
    loadMatch2027Detail,
  } = useFootballData();

  const detail = match2027DetailsById[matchId] ?? null;
  const isLoading = Boolean(loadingMatch2027Ids[matchId]);
  const error = match2027DetailErrors[matchId] ?? null;

  useEffect(() => {
    void loadMatch2027Detail(matchId, false);
  }, [matchId, loadMatch2027Detail]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const match = detail?.match ?? null;
  const statusMeta = match
    ? getMatchStatusMeta(match.matchStatus, match.confirmationLevel)
    : null;
  const showScore =
    Boolean(match && statusMeta?.hasScore && match.homeScore !== null && match.awayScore !== null);

  return (
    <section
      aria-label="Detalhes da partida 2027"
      data-testid="match-detail-2027-view"
      className="space-y-5"
    >
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#121216] px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-white/30 hover:bg-[#19191F] whitespace-nowrap"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Voltar</span>
        </button>

        <button
          type="button"
          onClick={() => void loadMatch2027Detail(matchId, true)}
          disabled={isLoading}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#121216] px-4 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:border-white/30 hover:text-white disabled:opacity-60 whitespace-nowrap"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{isLoading ? 'Atualizando...' : 'Atualizar partida'}</span>
        </button>
      </div>

      {/* Initial Loading State */}
      {isLoading && !detail && (
        <div className="rounded-2xl border border-white/10 bg-[#121216] p-8 text-center text-sm text-zinc-400">
          Carregando detalhes oficiais da partida...
        </div>
      )}

      {/* Fatal Error State (when no prior payload exists) */}
      {!isLoading && error && !detail && (
        <DataStatusNotice
          title="Não foi possível carregar os detalhes da partida"
          description={error}
          sourceLabel="Central de Competições 2027 (BFF)"
          status="unavailable"
          checkedAtIso={null}
          onRetry={() => void loadMatch2027Detail(matchId, true)}
          isChecking={isLoading}
        />
      )}

      {/* Non-blocking temporary refresh error when previous valid payload is preserved */}
      {error && detail && (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/25 bg-amber-500/8 px-4 py-3 text-xs text-amber-100"
        >
          Falha temporária ao revalidar esta partida ({error}). Exibindo o último registro válido
          carregado.
        </div>
      )}

      {detail && match && statusMeta && (
        <div className="space-y-5">
          {/* Match Hero Card */}
          <article className="rounded-2xl border border-white/10 bg-[#121216] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5 text-zinc-300">
                <span className="font-semibold text-white">{match.competitionName}</span>
                <span className="text-zinc-500">·</span>
                <span>{match.squadCategory === 'sub20' ? 'Base · Sub-20' : 'Profissional'}</span>
                <span className="text-zinc-500">·</span>
                <span>{match.stageLabel}</span>
                {match.groupName && (
                  <>
                    <span className="text-zinc-500">·</span>
                    <span>{match.groupName}</span>
                  </>
                )}
                {match.roundNumber !== null && (
                  <>
                    <span className="text-zinc-500">·</span>
                    <span>Rodada {match.roundNumber}</span>
                  </>
                )}
              </div>
              <span className={`font-semibold ${statusMeta.toneClass}`}>{statusMeta.label}</span>
            </div>

            {/* Scoreboard / Teams */}
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 py-7 text-center">
              <div className="flex flex-col items-center gap-2.5">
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
                  size={52}
                />
                <div className="space-y-0.5">
                  <p
                    className={`text-sm sm:text-base ${
                      match.homeTeam.isOfficialSpfc
                        ? 'font-bold text-white'
                        : 'font-semibold text-zinc-200'
                    }`}
                  >
                    {match.homeTeam.isOfficialSpfc ? 'São Paulo' : match.homeTeam.name}
                  </p>
                  <p className="text-[11px] text-zinc-500">Mandante</p>
                </div>
              </div>

              <div className="space-y-1.5 px-2">
                {showScore ? (
                  <>
                    <p className="font-mono text-3xl font-bold text-white tabular-nums sm:text-4xl">
                      {match.homeScore} × {match.awayScore}
                    </p>
                    <p className={`text-xs font-semibold ${statusMeta.toneClass}`}>
                      {statusMeta.label}
                    </p>
                  </>
                ) : match.dateIso && match.timeBrasilia ? (
                  <>
                    <p className="font-mono text-2xl font-bold text-white tabular-nums sm:text-3xl">
                      {match.timeBrasilia}
                    </p>
                    <p className="font-mono text-xs text-zinc-300 tabular-nums">
                      {formatCompetitionDatePtBr(match.dateIso)}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-mono text-2xl font-semibold text-zinc-400">×</p>
                    <p className="text-xs font-medium text-amber-300">Data e horário a definir</p>
                  </>
                )}
              </div>

              <div className="flex flex-col items-center gap-2.5">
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
                  size={52}
                />
                <div className="space-y-0.5">
                  <p
                    className={`text-sm sm:text-base ${
                      match.awayTeam.isOfficialSpfc
                        ? 'font-bold text-white'
                        : 'font-semibold text-zinc-200'
                    }`}
                  >
                    {match.awayTeam.isOfficialSpfc ? 'São Paulo' : match.awayTeam.name}
                  </p>
                  <p className="text-[11px] text-zinc-500">Visitante</p>
                </div>
              </div>
            </div>

            {/* Structured Match Metadata Grid */}
            <dl className="grid grid-cols-1 gap-3 rounded-xl border border-white/8 bg-[#0D0D10] p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div className="flex items-start gap-2.5">
                <Calendar
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    match.fieldStatus.date === 'confirmed' ? 'text-emerald-400' : 'text-zinc-500'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <dt className="text-[11px] text-zinc-500">
                    Data ({match.fieldStatus.date === 'confirmed' ? 'Confirmada' : 'Pendente'})
                  </dt>
                  <dd className="mt-0.5 font-mono text-zinc-100 tabular-nums">
                    {match.fieldStatus.date === 'confirmed'
                      ? formatCompetitionDatePtBr(match.dateIso)
                      : 'Ainda não divulgada'}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Clock
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    match.fieldStatus.time === 'confirmed' ? 'text-emerald-400' : 'text-zinc-500'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <dt className="text-[11px] text-zinc-500">
                    Horário ({match.fieldStatus.time === 'confirmed' ? 'Confirmado' : 'Pendente'})
                  </dt>
                  <dd className="mt-0.5 font-mono text-zinc-100 tabular-nums">
                    {match.fieldStatus.time === 'confirmed' && match.timeBrasilia
                      ? `${match.timeBrasilia} (Brasília)`
                      : 'Ainda não divulgado'}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <MapPin
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    match.fieldStatus.venue === 'confirmed' ? 'text-emerald-400' : 'text-zinc-500'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <dt className="text-[11px] text-zinc-500">
                    Estádio ({match.fieldStatus.venue === 'confirmed' ? 'Confirmado' : 'Pendente'})
                  </dt>
                  <dd className="mt-0.5 text-zinc-100">{formatMatchVenue2027(match)}</dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Tv
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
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
                  <dd
                    className={`mt-0.5 font-medium ${
                      match.broadcast.status === 'confirmed_free'
                        ? 'text-emerald-400'
                        : match.broadcast.status === 'confirmed_open_tv'
                          ? 'text-sky-300'
                          : match.broadcast.isConfirmed
                            ? 'text-zinc-100'
                            : 'text-zinc-400'
                    }`}
                  >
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

            {/* Optional Walkover Official Note */}
            {match.walkover?.officialConfirmed && match.walkover.officialNote && (
              <p className="mt-3 rounded-xl border border-white/10 bg-[#0D0D10] px-4 py-3 text-xs text-zinc-300">
                <span className="font-semibold text-white">Registro oficial de W.O.:</span>{' '}
                {match.walkover.officialNote}
              </p>
            )}

            {/* Official Match Notes */}
            {match.notes && (
              <p className="mt-4 text-xs leading-relaxed text-zinc-300">{match.notes}</p>
            )}

            {/* Non-promotional secondary API reference if present */}
            {match.secondaryApiReference && (
              <p className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/6 px-4 py-3 text-xs leading-relaxed text-amber-200/90">
                <span className="font-semibold">Referência secundária (não oficial):</span>{' '}
                {match.secondaryApiReference.note}
              </p>
            )}
          </article>

          {/* Official Sources & References Card */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-[#121216] p-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Fontes oficiais e rastreabilidade
              </h3>
              <dl className="mt-3 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-zinc-500">Origem dos dados</dt>
                  <dd className="text-right font-medium text-zinc-200">
                    {formatDataSourceTypePtBr(match)}
                  </dd>
                </div>
                {match.officialSource && (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-zinc-500">Entidade responsável</dt>
                      <dd className="text-right font-medium text-zinc-200">
                        {match.officialSource.organization}
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-zinc-500">Documento</dt>
                      <dd className="text-right text-zinc-300">{match.officialSource.label}</dd>
                    </div>
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-zinc-500">Verificação registrada</dt>
                      <dd className="text-right font-mono text-zinc-300 tabular-nums">
                        {formatSyncTimestamp(match.officialSource.verifiedAtIso)}
                      </dd>
                    </div>
                  </>
                )}
              </dl>

              {match.officialSource && (
                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-white/8 pt-3.5 text-xs">
                  <a
                    href={match.officialSource.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#0D0D10] px-3.5 py-2 font-semibold text-zinc-100 transition-colors hover:border-[#E10600] hover:text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    <span>Abrir nota oficial ({match.officialSource.organization})</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                  {match.officialSource.documentUrl && (
                    <a
                      href={match.officialSource.documentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#0D0D10] px-3.5 py-2 font-semibold text-zinc-100 transition-colors hover:border-[#E10600] hover:text-white"
                    >
                      <FileText className="h-3.5 w-3.5 text-zinc-300" aria-hidden="true" />
                      <span>Tabela oficial em PDF</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#121216] p-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Escopo das informações desta partida
              </h3>
              <div className="mt-3 flex items-start gap-2.5 text-xs leading-relaxed text-zinc-400">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
                <div className="space-y-2">
                  <p>
                    Esta página exibe apenas dados confirmados e rastreáveis provenientes das fontes
                    oficiais e do backend da CENTRAL TRICOLOR.
                  </p>
                  <p>
                    Estatísticas avançadas de jogo (como escalações, posse de bola, cartões,
                    finalizações ou escanteios) não são disponibilizadas pelo plano atual e nunca
                    são inventadas ou estimadas.
                  </p>
                  <p className="text-[11px] text-zinc-500">{detail.historicalBoundaryNote}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Related Group Standings Preview (ONLY when available from BFF) */}
          {detail.relatedStandingsAvailable &&
            detail.relatedGroupStandings &&
            detail.relatedGroupStandings.available &&
            detail.relatedGroupStandings.rows.length > 0 && (
              <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#121216]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-3.5 text-xs">
                  <h3 className="font-semibold text-white">
                    Classificação relacionada · {detail.relatedGroupStandings.groupName}
                  </h3>
                  <span className="font-mono text-zinc-400 tabular-nums">
                    {detail.relatedGroupStandings.eligibleMatches}{' '}
                    {detail.relatedGroupStandings.eligibleMatches === 1
                      ? 'jogo encerrado'
                      : 'jogos encerrados'}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/10 bg-[#0D0D10] font-mono text-zinc-400">
                        <th scope="col" className="px-4 py-2.5 font-medium">
                          Pos
                        </th>
                        <th scope="col" className="px-4 py-2.5 font-medium">
                          Clube
                        </th>
                        <th scope="col" className="px-2.5 py-2.5 text-right font-medium text-white">
                          P
                        </th>
                        <th scope="col" className="px-2.5 py-2.5 text-right font-medium">
                          J
                        </th>
                        <th scope="col" className="px-2.5 py-2.5 text-right font-medium">
                          V
                        </th>
                        <th scope="col" className="px-2.5 py-2.5 text-right font-medium">
                          SG
                        </th>
                        <th scope="col" className="px-4 py-2.5 text-right font-medium">
                          Aprov.
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/6">
                      {detail.relatedGroupStandings.rows.map((row) => (
                        <tr
                          key={row.clubKey}
                          className={row.isSpfc ? 'bg-[#E10600]/12 text-white' : 'text-zinc-300'}
                        >
                          <td className="px-4 py-2.5 font-mono tabular-nums">{row.position}º</td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2">
                              <ClubCrest
                                name={row.isSpfc ? 'São Paulo' : row.clubName}
                                canonicalId={row.canonicalId}
                                dadosFutebolId={row.dadosFutebolId}
                                apiFootballId={row.apiFootballId}
                                state={row.state}
                                abbr={row.abbr}
                                crestUrl={row.crestUrl}
                                competitionContext={detail.competition.id}
                                isSpfc={row.isSpfc || row.isOfficialSpfc}
                                size={20}
                              />
                              <span className={row.isSpfc ? 'font-semibold' : ''}>
                                {row.isSpfc ? 'São Paulo' : row.clubName}
                              </span>
                            </div>
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-mono font-semibold text-white tabular-nums">
                            {row.points}
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                            {row.played}
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                            {row.won}
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                            {formatGoalDiff2027(row.goalDifference)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {formatWinRatePtBr(row.winRatePercent)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
        </div>
      )}
    </section>
  );
}
