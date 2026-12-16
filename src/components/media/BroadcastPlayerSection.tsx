import { ExternalLink, Play, Radio, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BROADCAST_STATUS_LEGEND,
  resolveBroadcastPlaybackPlan,
  type OfficialBroadcastCatalog,
  type OfficialBroadcastStream,
} from '../../services/broadcastGuide';
import { formatMatchDateTimePtBr } from '../../services/footballFormatters';
import { IntegratedVideoPlayer } from './IntegratedVideoPlayer';

interface BroadcastPlayerSectionProps {
  catalog: OfficialBroadcastCatalog;
}

const STATUS_DOT_CLASS: Record<OfficialBroadcastCatalog['overallStatus'], string> = {
  confirmed_free: 'bg-emerald-400',
  confirmed_paid: 'bg-sky-400',
  unconfirmed: 'bg-amber-400',
  unavailable: 'bg-zinc-500',
};

export function BroadcastPlayerSection({ catalog }: BroadcastPlayerSectionProps) {
  const [activeStreamId, setActiveStreamId] = useState<string | null>(null);
  const playerAnchorRef = useRef<HTMLDivElement | null>(null);

  const activeStream: OfficialBroadcastStream | null = useMemo(
    () => catalog.streams.find((stream) => stream.id === activeStreamId) ?? null,
    [catalog.streams, activeStreamId]
  );

  const activePlan = useMemo(
    () => (activeStream ? resolveBroadcastPlaybackPlan(activeStream) : null),
    [activeStream]
  );

  useEffect(() => {
    if (activeStreamId && !catalog.streams.some((s) => s.id === activeStreamId)) {
      setActiveStreamId(null);
    }
  }, [activeStreamId, catalog.streams]);

  const handleOpenStream = (streamId: string) => {
    setActiveStreamId(streamId);
    window.requestAnimationFrame(() => {
      playerAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  return (
    <section
      aria-label="Player de transmissões esportivas oficiais"
      data-testid="broadcast-player-section"
      data-broadcast-status={catalog.overallStatus}
      className="space-y-5 rounded-2xl border border-white/10 bg-[#121216] p-5 sm:p-6"
    >
      {/* Header + Current Honest Classification */}
      <div className="flex flex-col gap-3 border-b border-white/8 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
            <Radio className="h-4 w-4 text-[#E10600]" aria-hidden="true" />
            <span>Player de transmissões oficiais</span>
          </div>
          <h2 className="font-display-tricolor text-2xl font-bold text-white">
            {catalog.headline}
          </h2>
          <p className="max-w-3xl text-xs leading-relaxed text-zinc-400">
            {catalog.explanation}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-[#0D0D10] px-3.5 py-2 text-xs font-semibold text-white">
          <span
            className={`h-2 w-2 rounded-full ${STATUS_DOT_CLASS[catalog.overallStatus]}`}
            aria-hidden="true"
          />
          <span>{catalog.statusLabel}</span>
        </div>
      </div>

      {/* Active Embedded Official Broadcast Player (Single Active Stream Only) */}
      {activeStream && activePlan?.canEmbed && (
        <div ref={playerAnchorRef} className="scroll-mt-20">
          <IntegratedVideoPlayer
            key={activeStream.id}
            title={activeStream.title}
            subtitle={`${activeStream.matchLabel} · ${activeStream.competitionLabel}`}
            sourceLabel={activeStream.providerName}
            publishedLabel={
              activeStream.scheduledAtIso
                ? formatMatchDateTimePtBr(activeStream.scheduledAtIso)
                : 'Sinal oficial gratuito'
            }
            url={activeStream.externalUrl}
            embedUrl={activeStream.embedUrl}
            videoId={activeStream.youtubeVideoId}
            externalButtonLabel="Abrir na plataforma original"
            contextBadge="Transmissão gratuita oficial autorizada · sem reprodução automática"
            onClose={() => setActiveStreamId(null)}
          />
        </div>
      )}

      {/* Streams List (if verified official broadcasts exist) OR Transparent Empty State */}
      {catalog.streams.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {catalog.streams.map((stream) => {
            const plan = resolveBroadcastPlaybackPlan(stream);
            const isPlayingHere = activeStreamId === stream.id && plan.canEmbed;

            return (
              <article
                key={stream.id}
                className={`flex flex-col justify-between gap-4 rounded-xl border p-4 transition-colors ${
                  isPlayingHere
                    ? 'border-[#E10600] bg-[#171216]'
                    : 'border-white/10 bg-[#0D0D10]'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-white">{stream.providerName}</span>
                    <span className="font-mono text-[11px] text-zinc-400">
                      {plan.statusBadge}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-white">{stream.title}</h3>
                  <p className="text-xs text-zinc-400">
                    {stream.matchLabel} · {stream.competitionLabel}
                  </p>
                  <p className="text-xs leading-relaxed text-zinc-500">
                    {stream.notes ?? plan.notice}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-white/8 pt-3">
                  {plan.canEmbed ? (
                    <button
                      type="button"
                      onClick={() => handleOpenStream(stream.id)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#E10600] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#C40500]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      <span>{isPlayingHere ? 'Player aberto acima' : 'Assistir aqui'}</span>
                    </button>
                  ) : (
                    <span className="inline-flex min-h-[44px] items-center rounded-xl border border-white/10 bg-[#121216] px-3.5 py-2 text-xs text-zinc-400">
                      Incorporação não autorizada
                    </span>
                  )}

                  {plan.externalUrl && (
                    <a
                      href={plan.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#16161C] px-4 py-2 text-xs font-semibold text-white transition-colors hover:border-white/30 hover:bg-[#1E1E26]"
                    >
                      <span>Abrir na plataforma original</span>
                      <ExternalLink className="h-3.5 w-3.5 text-zinc-300" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col gap-3 rounded-xl border border-white/8 bg-[#0D0D10] p-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <ShieldCheck
              className="mt-0.5 h-5 w-5 shrink-0 text-zinc-400"
              aria-hidden="true"
            />
            <div className="space-y-1 text-xs leading-relaxed text-zinc-400">
              <p className="font-semibold text-zinc-200">
                Política de direitos de transmissão e sinal oficial
              </p>
              <p>
                A CENTRAL TRICOLOR só exibe player incorporado quando há transmissão esportiva
                oficial, gratuita e autorizada para incorporação (como transmissões abertas no
                YouTube ou provedor oficial liberado). O aplicativo nunca gera links falsos,
                nunca mistura vídeos editoriais do módulo Vídeos como transmissão de jogo e
                respeita integralmente assinaturas e restrições geográficas.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Clear 4-Status Legend */}
      <div className="space-y-2.5 border-t border-white/8 pt-4">
        <p className="text-xs font-semibold text-zinc-300">
          Critério de classificação de transmissões
        </p>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {BROADCAST_STATUS_LEGEND.map((item) => {
            const isCurrent = item.status === catalog.overallStatus;
            return (
              <div
                key={item.status}
                className={`rounded-xl border px-3.5 py-3 text-xs transition-colors ${
                  isCurrent
                    ? 'border-white/30 bg-[#18181F]'
                    : 'border-white/8 bg-[#0D0D10]'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-white">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT_CLASS[item.status]}`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </div>
                <p className="mt-1.5 leading-relaxed text-zinc-400">{item.description}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
