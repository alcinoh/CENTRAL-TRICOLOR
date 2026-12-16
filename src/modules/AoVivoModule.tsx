import { useState } from 'react';
import { BRAND_CONFIG } from '../config/brand';
import { MODULE_BY_ID } from '../config/navigation';
import type { AutoRefreshState } from '../hooks/useAutoRefresh';
import { useFootballData } from '../providers/FootballDataProvider';
import {
  formatCompetitionNamePtBr,
  formatCompetitionRoundPtBr,
  formatEventLabelPtBr,
  formatMatchDateTimePtBr,
  formatStatusPtBr,
  formatVenue,
} from '../services/footballFormatters';
import type { LiveDetailTabId } from '../types/domain';
import { SpfcCrest } from '../components/brand/SpfcCrest';
import { TricolorStripe } from '../components/brand/TricolorStripe';
import { EditorialImage } from '../components/common/EditorialImage';
import { ModuleHeader } from '../components/common/ModuleHeader';

interface AoVivoModuleProps {
  syncState: AutoRefreshState;
}

const LIVE_TABS: readonly { id: LiveDetailTabId; label: string }[] = [
  { id: 'lances', label: 'Lances minuto a minuto' },
  { id: 'estatisticas', label: 'Estatísticas' },
  { id: 'escalacoes', label: 'Escalações' },
];

export function AoVivoModule({ syncState }: AoVivoModuleProps) {
  const [activeTab, setActiveTab] = useState<LiveDetailTabId>('lances');
  const { overview, isLoadingOverview } = useFootballData();
  const mod = MODULE_BY_ID['ao-vivo'];

  const clubId = overview?.club?.id ?? null;
  const live = overview?.live ?? null;
  const liveFixture = live?.isLive ? live.fixture : null;
  const nextScheduled = overview?.upcomingFixtures[0] ?? null;
  const latestResult = overview?.recentResults[0] ?? null;
  const isFreePlanDetailsLimited = Boolean(live?.freePlanDetailsLimited);

  const homeIsSpfc = liveFixture
    ? liveFixture.isSpfcHome || (clubId !== null && liveFixture.homeTeamId === clubId)
    : true;
  const awayIsSpfc = liveFixture
    ? !liveFixture.isSpfcHome && (clubId !== null ? liveFixture.awayTeamId === clubId : true)
    : false;

  const liveClockLabel = liveFixture
    ? liveFixture.elapsedMinutes !== null
      ? `${liveFixture.elapsedMinutes}' · ${formatStatusPtBr(liveFixture.statusShort, liveFixture.elapsedMinutes)}`
      : formatStatusPtBr(liveFixture.statusShort, null)
    : 'Cronômetro: --:--';

  return (
    <div className="space-y-8">
      <ModuleHeader
        title={mod.title}
        subtitle="Placar e status em tempo real via API Dados Futebol (/v1/partidas/ao-vivo · plano gratuito)"
        plannedIntegration="API Dados Futebol · /v1/partidas/ao-vivo"
        syncState={syncState}
      />

      {/* Match Center Scoreboard Frame (Strictly Real — Never Simulated) */}
      <section
        aria-label="Placar da partida ao vivo"
        className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#121216]"
      >
        <div className="relative">
          <EditorialImage
            src={BRAND_CONFIG.assets.tunnelBackdrop}
            alt="Túnel de acesso ao gramado com iluminação vermelha e branca"
            fill
            fallbackLabel="Central Ao Vivo · SPFC"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-[#09090B]/75 via-[#09090B]/80 to-[#09090B]"
          />

          <div className="relative z-10 p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
              <span className={liveFixture ? 'font-semibold text-[#E10600]' : 'text-zinc-400'}>
                {liveFixture
                  ? `AO VIVO · ${formatCompetitionNamePtBr(liveFixture.leagueName)} ${liveFixture.season}`
                  : isLoadingOverview
                    ? 'Verificando partidas em andamento na API Dados Futebol...'
                    : 'Nenhuma partida em andamento'}
              </span>
              <span className="font-mono tabular-nums text-zinc-300">{liveClockLabel}</span>
            </div>

            <div className="grid grid-cols-3 items-center gap-4 py-8 text-center">
              <div className="flex flex-col items-center gap-2.5">
                {homeIsSpfc ? (
                  <SpfcCrest size={52} />
                ) : (
                  <div
                    aria-hidden="true"
                    className="flex h-[56px] w-[52px] items-center justify-center rounded-xl border border-white/20 bg-white/[0.04] font-mono text-xs text-zinc-300"
                  >
                    MAN
                  </div>
                )}
                <span className="font-display-tricolor text-xl font-bold text-white sm:text-2xl">
                  {liveFixture
                    ? homeIsSpfc
                      ? 'SÃO PAULO'
                      : liveFixture.homeTeamName.toUpperCase()
                    : 'SÃO PAULO'}
                </span>
              </div>

              <div className="space-y-2">
                <p className="font-mono text-4xl font-medium tracking-tight text-white tabular-nums sm:text-5xl">
                  {liveFixture
                    ? `${liveFixture.homeScore ?? 0} : ${liveFixture.awayScore ?? 0}`
                    : '— : —'}
                </p>
                <p className="text-xs font-medium text-zinc-400">
                  {liveFixture
                    ? formatCompetitionRoundPtBr(liveFixture.leagueRound) ??
                      liveFixture.statusLong
                    : isLoadingOverview
                      ? 'Consultando /v1/partidas/ao-vivo'
                      : 'Sem partida ao vivo'}
                </p>
              </div>

              <div className="flex flex-col items-center gap-2.5">
                {awayIsSpfc ? (
                  <SpfcCrest size={52} />
                ) : (
                  <div
                    aria-hidden="true"
                    className="flex h-[56px] w-[52px] items-center justify-center rounded-xl border border-dashed border-white/20 bg-white/[0.03] font-mono text-xs text-zinc-500"
                  >
                    {liveFixture ? 'VIS' : 'ADV'}
                  </div>
                )}
                <span
                  className={`font-display-tricolor text-xl font-bold sm:text-2xl ${
                    liveFixture ? 'text-white' : 'text-zinc-400'
                  }`}
                >
                  {liveFixture
                    ? awayIsSpfc
                      ? 'SÃO PAULO'
                      : liveFixture.awayTeamName.toUpperCase()
                    : 'ADVERSÁRIO'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-white/10 pt-4 text-xs text-zinc-400">
              <span>
                Competição:{' '}
                {liveFixture
                  ? `${formatCompetitionNamePtBr(liveFixture.leagueName)} ${liveFixture.season}`
                  : 'sem jogo em andamento'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Estádio:{' '}
                {liveFixture
                  ? formatVenue(liveFixture.venueName, liveFixture.venueCity)
                  : 'indisponível'}
              </span>
            </div>
          </div>
        </div>
        <TricolorStripe />
      </section>

      {/* Honest status banner when no match is live (or when Pro-only detail endpoints apply) */}
      {!isLoadingOverview && (
        <section
          aria-label="Status do acompanhamento ao vivo"
          className="rounded-2xl border border-white/10 bg-[#121216] p-5"
        >
          <p className="text-sm font-semibold text-white">
            {live?.message ?? 'Nenhuma partida do São Paulo em andamento neste momento.'}
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
            {live?.detailsLimitationNote ??
              'O placar e o status são exibidos exclusivamente quando há uma partida real do São Paulo em andamento na API Dados Futebol — nenhum dado é simulado.'}
          </p>

          {!liveFixture && nextScheduled ? (
            <div className="mt-4 border-t border-white/8 pt-3 text-xs text-zinc-300">
              <span className="font-medium text-zinc-400">
                Próximo jogo agendado ({nextScheduled.season}):
              </span>{' '}
              {nextScheduled.isSpfcHome ? 'São Paulo' : nextScheduled.homeTeamName} ×{' '}
              {!nextScheduled.isSpfcHome ? 'São Paulo' : nextScheduled.awayTeamName} ·{' '}
              {formatCompetitionNamePtBr(nextScheduled.leagueName)} ·{' '}
              <span className="font-mono tabular-nums">
                {formatMatchDateTimePtBr(nextScheduled.kickoffIso)}
              </span>
            </div>
          ) : !liveFixture && latestResult ? (
            <div className="mt-4 border-t border-white/8 pt-3 text-xs text-zinc-300">
              <span className="font-medium text-zinc-400">
                Última partida registrada (Temporada {latestResult.season}):
              </span>{' '}
              {latestResult.isSpfcHome ? 'São Paulo' : latestResult.homeTeamName}{' '}
              {latestResult.homeScore ?? 0} × {latestResult.awayScore ?? 0}{' '}
              {!latestResult.isSpfcHome ? 'São Paulo' : latestResult.awayTeamName} ·{' '}
              {formatCompetitionNamePtBr(latestResult.leagueName)}
              {latestResult.leagueRound ? ` · ${latestResult.leagueRound}` : ''} ·{' '}
              <span className="font-mono tabular-nums">
                {formatMatchDateTimePtBr(latestResult.kickoffIso)}
              </span>
            </div>
          ) : null}
        </section>
      )}

      {/* Sub-Tabs for Lances, Estatísticas, Escalações */}
      <div
        role="tablist"
        aria-label="Detalhes da partida ao vivo"
        className="inline-flex w-full overflow-x-auto rounded-2xl border border-white/10 bg-[#121216] p-1 sm:w-auto"
      >
        {LIVE_TABS.map((tab) => {
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] flex-1 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap sm:flex-none ${
                isActive
                  ? 'bg-[#E10600] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Lances (Gols, Cartões, Substituições) */}
      {activeTab === 'lances' && (
        <section
          aria-label="Linha do tempo de lances"
          className="rounded-2xl border border-white/10 bg-[#121216] p-6"
        >
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-white/8 pb-3">
            <h2 className="font-display-tricolor text-2xl font-bold text-white">
              Lances da partida
            </h2>
            <span className="text-xs text-zinc-400">
              {isFreePlanDetailsLimited
                ? 'Endpoint /eventos exige plano Pro/Enterprise'
                : 'Gols · Cartões · Substituições'}
            </span>
          </div>

          {liveFixture && live && live.events.length > 0 ? (
            <ol className="divide-y divide-white/8">
              {[...live.events].reverse().map((ev) => (
                <li
                  key={ev.id}
                  className="flex items-start justify-between gap-4 py-3.5 text-sm"
                >
                  <div className="flex items-start gap-3">
                    <span className="w-12 shrink-0 font-mono text-xs font-semibold text-[#E10600] tabular-nums">
                      {ev.minute}&apos;
                      {ev.extraMinute ? `+${ev.extraMinute}` : ''}
                    </span>
                    <div>
                      <p className="font-medium text-white">
                        {formatEventLabelPtBr(ev.type, ev.detail)}
                        {ev.playerName ? ` · ${ev.playerName}` : ''}
                      </p>
                      <p className="text-xs text-zinc-400">
                        {ev.teamName}
                        {ev.assistName
                          ? ` · ${ev.type === 'subst' ? 'Entra' : 'Assist.'}: ${ev.assistName}`
                          : ''}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="py-6 text-center text-sm text-zinc-400">
              {isFreePlanDetailsLimited
                ? 'Gols, cartões e substituições (/v1/partidas/:id/eventos) não estão liberados no plano gratuito da API Dados Futebol. Nenhum lance é simulado.'
                : liveFixture
                  ? 'Nenhum gol, cartão ou substituição registrado ainda.'
                  : 'Nenhum lance em exibição porque não há partida do São Paulo em andamento.'}
            </p>
          )}
        </section>
      )}

      {/* Tab 2: Estatísticas */}
      {activeTab === 'estatisticas' && (
        <section
          aria-label="Estatísticas da partida"
          className="rounded-2xl border border-white/10 bg-[#121216] p-6"
        >
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2 border-b border-white/8 pb-4">
            <h2 className="font-display-tricolor text-2xl font-bold text-white">
              Estatísticas comparativas
            </h2>
            <span className="text-xs text-zinc-400">
              {isFreePlanDetailsLimited
                ? 'Endpoint /estatisticas exige plano Pro/Enterprise'
                : liveFixture
                  ? 'Dados em tempo real'
                  : 'Disponível durante a partida'}
            </span>
          </div>

          {liveFixture && live && live.stats.length > 0 ? (
            <ul className="divide-y divide-white/8">
              {live.stats.map((metric) => (
                <li
                  key={metric.key}
                  className="grid grid-cols-3 items-center py-3.5 text-sm"
                >
                  <span className="font-mono text-left font-medium text-white tabular-nums">
                    {metric.spfcValue ?? '—'}
                  </span>
                  <span className="text-center text-xs font-medium text-zinc-300">
                    {metric.label}
                  </span>
                  <span className="font-mono text-right text-zinc-400 tabular-nums">
                    {metric.opponentValue ?? '—'}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center text-sm text-zinc-400">
              {isFreePlanDetailsLimited
                ? 'Estatísticas da partida (/v1/partidas/:id/estatisticas) exigem plano Pro/Enterprise na API Dados Futebol e não são simuladas.'
                : 'Estatísticas em tempo real indisponíveis fora do horário de jogo.'}
            </p>
          )}
        </section>
      )}

      {/* Tab 3: Escalações */}
      {activeTab === 'escalacoes' && (
        <section
          aria-label="Escalações da partida"
          className="grid grid-cols-1 gap-4 md:grid-cols-2"
        >
          {[
            {
              title: 'São Paulo FC — Titulares e banco',
              side: live?.lineups.spfc ?? null,
            },
            {
              title: `${
                liveFixture
                  ? homeIsSpfc
                    ? liveFixture.awayTeamName
                    : liveFixture.homeTeamName
                  : 'Adversário'
              } — Titulares e banco`,
              side: live?.lineups.opponent ?? null,
            },
          ].map((col) => (
            <div
              key={col.title}
              className="rounded-2xl border border-white/10 bg-[#121216] p-6"
            >
              <div className="flex items-baseline justify-between gap-2 border-b border-white/8 pb-3">
                <h2 className="font-display-tricolor text-xl font-bold text-white">
                  {col.title}
                </h2>
                {col.side?.formation && (
                  <span className="font-mono text-xs text-zinc-400 tabular-nums">
                    {col.side.formation}
                  </span>
                )}
              </div>

              {col.side && col.side.starters.length > 0 ? (
                <div className="mt-4 space-y-4">
                  {col.side.coachName && (
                    <p className="text-xs text-zinc-400">
                      Técnico: <span className="text-zinc-200">{col.side.coachName}</span>
                    </p>
                  )}
                  <ul className="space-y-1.5 text-sm text-zinc-200">
                    {col.side.starters.map((p, idx) => (
                      <li key={`${p.name}-${idx}`} className="flex items-center gap-3">
                        <span className="w-7 font-mono text-xs text-zinc-500 tabular-nums">
                          {p.number ?? '—'}
                        </span>
                        <span>{p.name}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="mt-3 text-sm leading-relaxed text-zinc-400">
                  {isFreePlanDetailsLimited
                    ? 'Escalações (/v1/partidas/:id/escalacao) exigem plano Pro/Enterprise na API Dados Futebol e não são simuladas.'
                    : 'Escalação indisponível no momento.'}
                </p>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
