import { RefreshCw } from 'lucide-react';
import type { AutoRefreshState } from '../../hooks/useAutoRefresh';
import { formatSyncTimestamp } from '../../services/dataClient';

interface ModuleHeaderProps {
  title: string;
  subtitle: string;
  plannedIntegration: string;
  syncState: AutoRefreshState;
}

export function ModuleHeader({
  title,
  subtitle,
  plannedIntegration,
  syncState,
}: ModuleHeaderProps) {
  return (
    <div className="flex flex-col gap-4 border-b border-white/10 pb-6 md:flex-row md:items-end md:justify-between">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
          <span>São Paulo FC</span>
          <span aria-hidden="true">·</span>
          <span>{syncState.scheduleLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {syncState.lastCheckedAtIso
              ? `Atualizado em ${formatSyncTimestamp(syncState.lastCheckedAtIso)}`
              : 'Integração pendente'}
          </span>
        </div>
        <h1 className="font-display-tricolor text-3xl font-bold tracking-tight text-white sm:text-4xl">
          {title}
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-zinc-400 sm:text-[15px]">
          {subtitle}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={syncState.toggleAutoRefresh}
          aria-pressed={syncState.autoRefreshEnabled}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-white/12 bg-[#121216] px-4 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E10600] whitespace-nowrap"
        >
          Atualização automática: {syncState.autoRefreshEnabled ? 'Ativa' : 'Pausada'}
        </button>

        <button
          type="button"
          onClick={syncState.triggerManualCheck}
          disabled={syncState.isChecking}
          aria-label={`Atualizar módulo ${title}`}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#E10600] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#C40500] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-60 whitespace-nowrap"
        >
          <RefreshCw
            className={`h-4 w-4 ${syncState.isChecking ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{syncState.isChecking ? 'Verificando...' : 'Atualizar'}</span>
        </button>
      </div>

      <span className="sr-only">Integração prevista: {plannedIntegration}</span>
    </div>
  );
}
