import { RefreshCw } from 'lucide-react';
import type { DataAvailabilityStatus } from '../../types/domain';
import { formatSyncTimestamp } from '../../services/dataClient';

interface DataStatusNoticeProps {
  title: string;
  description: string;
  sourceLabel: string;
  status?: DataAvailabilityStatus;
  checkedAtIso?: string | null;
  onRetry?: () => void;
  isChecking?: boolean;
}

export function DataStatusNotice({
  title,
  description,
  sourceLabel,
  status = 'awaiting_integration',
  checkedAtIso = null,
  onRetry,
  isChecking = false,
}: DataStatusNoticeProps) {
  const statusText =
    status === 'unavailable'
      ? 'Dados indisponíveis'
      : 'Aguardando integração externa';

  return (
    <section
      aria-label={title}
      className="rounded-2xl border border-white/10 bg-[#121216] p-6"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-2xl space-y-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-zinc-400">
            <span className="text-[#F4F4F5]">{statusText}</span>
            <span aria-hidden="true">·</span>
            <span>{sourceLabel}</span>
          </div>
          <h3 className="text-base font-semibold text-white">{title}</h3>
          <p className="text-sm leading-relaxed text-zinc-400">{description}</p>
          <p className="font-mono text-xs text-zinc-500 tabular-nums">
            Última verificação: {formatSyncTimestamp(checkedAtIso)}
          </p>
        </div>

        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            disabled={isChecking}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#19191F] px-4 py-2 text-sm font-medium text-white transition-colors hover:border-white/30 hover:bg-[#22222A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E10600] disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw
              className={`h-4 w-4 ${isChecking ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{isChecking ? 'Verificando...' : 'Verificar agora'}</span>
          </button>
        )}
      </div>
    </section>
  );
}
