import type { DataEnvelope } from '../types/domain';

export interface ExternalProviderConfig {
  providerKey: string;
  baseUrlEnvVar: string;
  enabled: boolean;
}

/**
 * Base contract for future external API adapters.
 * In Stage 1 (Foundation), no external APIs are connected; every request returns
 * an explicit awaiting_integration envelope with empty data so no fabricated
 * matches, scores, news, or statistics are ever displayed.
 */
export function createAwaitingIntegrationEnvelope<T>(
  emptyData: T,
  sourceLabel: string,
  message: string,
  checkedAtIso: string | null = null
): DataEnvelope<T> {
  return {
    status: 'awaiting_integration',
    data: emptyData,
    sourceLabel,
    message,
    checkedAtIso,
  };
}

export function formatSyncTimestamp(isoString: string | null): string {
  if (!isoString) {
    return 'Nenhuma verificação executada nesta sessão';
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return 'Data indisponível';
  }
  const datePart = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/Sao_Paulo',
  }).format(date);
  const timePart = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(date);
  return `${datePart} às ${timePart}`;
}
