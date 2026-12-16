export const API_FOOTBALL_STATUS_URL = 'https://v3.football.api-sports.io/status';

export type FootballConnectionOutcome =
  | 'authenticated'
  | 'auth_rejected'
  | 'backend_config_error';

export interface FootballHealthResult {
  ok: boolean;
  outcome: FootballConnectionOutcome;
  outcomeLabel: string;
  keyConfigured: boolean;
  provider: 'API-Football (api-sports.io)';
  endpoint: '/status';
  upstreamHttpStatus: number | null;
  checkedAtIso: string;
  subscription: {
    plan: string | null;
    active: boolean | null;
    end: string | null;
  } | null;
  requests: {
    current: number | null;
    limitDay: number | null;
    remaining: number | null;
  } | null;
  errorMessages: string[];
}

interface RawApiFootballPayload {
  errors?: Record<string, string> | string[] | null;
  response?:
    | {
        subscription?: {
          plan?: unknown;
          active?: unknown;
          end?: unknown;
        };
        requests?: {
          current?: unknown;
          limit_day?: unknown;
        };
      }
    | unknown[];
}

function extractErrors(errorsField: RawApiFootballPayload['errors']): string[] {
  if (!errorsField) {
    return [];
  }
  if (Array.isArray(errorsField)) {
    return errorsField
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim());
  }
  if (typeof errorsField === 'object') {
    return Object.entries(errorsField)
      .filter(([, val]) => typeof val === 'string' && val.trim().length > 0)
      .map(([key, val]) => `${key}: ${val.trim()}`);
  }
  return [];
}

function isAuthError(httpStatus: number, errors: string[]): boolean {
  if (httpStatus === 401 || httpStatus === 403) {
    return true;
  }
  const joined = errors.join(' ').toLowerCase();
  return (
    joined.includes('token') ||
    joined.includes('key') ||
    joined.includes('unauth') ||
    joined.includes('suspend') ||
    joined.includes('access')
  );
}

/**
 * Pure parser and sanitizer for API-Football /status payloads.
 * Strictly strips account PII (firstname, lastname, email) and never exposes credentials.
 */
export function sanitizeFootballStatusResponse(
  upstreamHttpStatus: number,
  rawBody: unknown,
  checkedAtIso: string = new Date().toISOString()
): FootballHealthResult {
  const payload =
    rawBody && typeof rawBody === 'object' ? (rawBody as RawApiFootballPayload) : {};

  const errorMessages = extractErrors(payload.errors);

  if (upstreamHttpStatus < 200 || upstreamHttpStatus >= 300 || errorMessages.length > 0) {
    const authRejected = isAuthError(upstreamHttpStatus, errorMessages);
    return {
      ok: false,
      outcome: authRejected ? 'auth_rejected' : 'backend_config_error',
      outcomeLabel: authRejected
        ? 'Rejeitada por problema de chave'
        : 'Não realizada por problema de configuração ou resposta do provedor',
      keyConfigured: true,
      provider: 'API-Football (api-sports.io)',
      endpoint: '/status',
      upstreamHttpStatus,
      checkedAtIso,
      subscription: null,
      requests: null,
      errorMessages:
        errorMessages.length > 0
          ? errorMessages
          : [`HTTP ${upstreamHttpStatus} retornado pelo provedor.`],
    };
  }

  const responseObj =
    payload.response && !Array.isArray(payload.response) && typeof payload.response === 'object'
      ? payload.response
      : null;

  const sub = responseObj?.subscription;
  const req = responseObj?.requests;

  const current = typeof req?.current === 'number' ? req.current : null;
  const limitDay = typeof req?.limit_day === 'number' ? req.limit_day : null;
  const remaining =
    current !== null && limitDay !== null ? Math.max(0, limitDay - current) : null;

  const hasValidStatusData = Boolean(sub || req);

  if (!hasValidStatusData) {
    return {
      ok: false,
      outcome: 'auth_rejected',
      outcomeLabel: 'Rejeitada por problema de chave',
      keyConfigured: true,
      provider: 'API-Football (api-sports.io)',
      endpoint: '/status',
      upstreamHttpStatus,
      checkedAtIso,
      subscription: null,
      requests: null,
      errorMessages: ['Resposta sem dados de assinatura ou limite de requisições.'],
    };
  }

  return {
    ok: true,
    outcome: 'authenticated',
    outcomeLabel: 'Autenticada com sucesso',
    keyConfigured: true,
    provider: 'API-Football (api-sports.io)',
    endpoint: '/status',
    upstreamHttpStatus,
    checkedAtIso,
    subscription: {
      plan: typeof sub?.plan === 'string' ? sub.plan : null,
      active: typeof sub?.active === 'boolean' ? sub.active : null,
      end: typeof sub?.end === 'string' ? sub.end : null,
    },
    requests: {
      current,
      limitDay,
      remaining,
    },
    errorMessages: [],
  };
}

export async function checkApiFootballHealth(
  rawApiKey: string | undefined,
  fetchImpl: typeof fetch = fetch
): Promise<FootballHealthResult> {
  const checkedAtIso = new Date().toISOString();
  const apiKey = rawApiKey?.trim();

  if (!apiKey) {
    return {
      ok: false,
      outcome: 'backend_config_error',
      outcomeLabel: 'Não realizada por problema de configuração do backend',
      keyConfigured: false,
      provider: 'API-Football (api-sports.io)',
      endpoint: '/status',
      upstreamHttpStatus: null,
      checkedAtIso,
      subscription: null,
      requests: null,
      errorMessages: [
        'Variável de ambiente API_FOOTBALL_KEY não encontrada no processo do backend.',
      ],
    };
  }

  try {
    const response = await fetchImpl(API_FOOTBALL_STATUS_URL, {
      method: 'GET',
      headers: {
        'x-apisports-key': apiKey,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(10_000),
    });

    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }

    return sanitizeFootballStatusResponse(response.status, body, checkedAtIso);
  } catch (err) {
    const reason =
      err instanceof Error ? err.message : 'Falha de rede ao conectar à API-Football.';
    return {
      ok: false,
      outcome: 'backend_config_error',
      outcomeLabel: 'Não realizada por problema de configuração do backend',
      keyConfigured: true,
      provider: 'API-Football (api-sports.io)',
      endpoint: '/status',
      upstreamHttpStatus: null,
      checkedAtIso,
      subscription: null,
      requests: null,
      errorMessages: [reason],
    };
  }
}
