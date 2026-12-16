export const DADOS_FUTEBOL_BASE_URL = 'https://api.dadosfutebol.com.br/v1';
export const DADOS_FUTEBOL_COBERTURA_URL = `${DADOS_FUTEBOL_BASE_URL}/cobertura`;

export type DadosFutebolConnectionOutcome =
  | 'authenticated'
  | 'auth_rejected'
  | 'backend_config_error';

export interface DadosFutebolCompetitionSummary {
  id: string | number | null;
  name: string;
  slug: string | null;
  country: string | null;
  type: string | null;
  seasons: Array<string | number>;
  freeAvailable: boolean | null;
}

export interface DadosFutebolRateLimitInfo {
  headers: Record<string, string>;
  bodyLimits: Record<string, unknown> | null;
}

export interface DadosFutebolHealthResult {
  ok: boolean;
  outcome: DadosFutebolConnectionOutcome;
  outcomeLabel: string;
  tokenConfigured: boolean;
  provider: 'API Dados Futebol (api.dadosfutebol.com.br)';
  endpoint: '/v1/cobertura';
  upstreamHttpStatus: number | null;
  checkedAtIso: string;
  fromCache: boolean;
  rateLimits: DadosFutebolRateLimitInfo;
  competitions: DadosFutebolCompetitionSummary[];
  seasons: Array<string | number>;
  payloadSummary: unknown;
  errorMessages: string[];
}

const SENSITIVE_KEY_PATTERN =
  /token|secret|apikey|api_key|authorization|password|senha|email|e-mail|cpf|cnpj|telefone|phone|webhook/i;

const RATE_LIMIT_HEADER_PATTERN =
  /^(x-)?(rate[-_]?limit|quota|requests?|retry-after|plan|plano)/i;

const DIAGNOSTIC_CACHE_TTL_MS = 5 * 60 * 1000;

interface CachedHealthEntry {
  expiresAtMs: number;
  result: DadosFutebolHealthResult;
}

let cachedEntry: CachedHealthEntry | null = null;
let inFlightPromise: Promise<DadosFutebolHealthResult> | null = null;

export function resetDadosFutebolHealthCacheForTests(): void {
  cachedEntry = null;
  inFlightPromise = null;
}

function redactTokenFromText(text: string, token?: string): string {
  if (!token) {
    return text;
  }
  return text.split(token).join('[REDACTED]');
}

function sanitizeUnknown(
  value: unknown,
  token?: string,
  depth = 0
): unknown {
  if (value === null || value === undefined) {
    return value ?? null;
  }
  if (typeof value === 'string') {
    const clean = redactTokenFromText(value, token);
    return clean.length > 500 ? `${clean.slice(0, 500)}…` : clean;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (depth >= 5) {
    return '[truncated]';
  }
  if (Array.isArray(value)) {
    return value.slice(0, 100).map((item) => sanitizeUnknown(item, token, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        continue;
      }
      out[key] = sanitizeUnknown(val, token, depth + 1);
    }
    return out;
  }
  return null;
}

function extractErrorMessages(body: unknown, token?: string): string[] {
  if (!body || typeof body !== 'object') {
    return [];
  }
  const obj = body as Record<string, unknown>;
  const messages: string[] = [];

  for (const field of ['error', 'erro', 'message', 'mensagem', 'detail', 'detalhe', 'title']) {
    const val = obj[field];
    if (typeof val === 'string' && val.trim().length > 0) {
      messages.push(redactTokenFromText(val.trim(), token));
    } else if (val && typeof val === 'object' && !Array.isArray(val)) {
      const nested = val as Record<string, unknown>;
      for (const sub of ['message', 'mensagem', 'code', 'codigo', 'detail']) {
        if (typeof nested[sub] === 'string' && nested[sub].trim().length > 0) {
          messages.push(redactTokenFromText(nested[sub].trim(), token));
        }
      }
    }
  }

  if (Array.isArray(obj.errors)) {
    for (const item of obj.errors) {
      if (typeof item === 'string' && item.trim().length > 0) {
        messages.push(redactTokenFromText(item.trim(), token));
      } else if (item && typeof item === 'object') {
        const msg = (item as Record<string, unknown>).message ?? (item as Record<string, unknown>).mensagem;
        if (typeof msg === 'string' && msg.trim().length > 0) {
          messages.push(redactTokenFromText(msg.trim(), token));
        }
      }
    }
  }

  return Array.from(new Set(messages));
}

function extractSeasonValues(raw: unknown): Array<string | number> {
  if (!raw) {
    return [];
  }
  const list = Array.isArray(raw) ? raw : [raw];
  const seasons: Array<string | number> = [];

  for (const item of list) {
    if (typeof item === 'number' || (typeof item === 'string' && item.trim().length > 0)) {
      seasons.push(typeof item === 'string' ? item.trim() : item);
    } else if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const candidate =
        rec.temporada ??
        rec.ano ??
        rec.year ??
        rec.season ??
        rec.nome ??
        rec.name ??
        rec.edicao ??
        rec.id;
      if (typeof candidate === 'number' || (typeof candidate === 'string' && candidate.trim().length > 0)) {
        seasons.push(typeof candidate === 'string' ? candidate.trim() : candidate);
      }
    }
  }

  return Array.from(new Set(seasons));
}

function findCompetitionArray(body: unknown): unknown[] {
  if (Array.isArray(body)) {
    return body;
  }
  if (!body || typeof body !== 'object') {
    return [];
  }
  const obj = body as Record<string, unknown>;
  const candidateKeys = [
    'competicoes',
    'campeonatos',
    'cobertura',
    'competitions',
    'leagues',
    'ligas',
    'torneios',
    'data',
    'dados',
    'items',
    'results',
  ];

  for (const key of candidateKeys) {
    const val = obj[key];
    if (Array.isArray(val)) {
      return val;
    }
    if (val && typeof val === 'object') {
      const nested = findCompetitionArray(val);
      if (nested.length > 0) {
        return nested;
      }
    }
  }

  return [];
}

function extractCompetitions(body: unknown): DadosFutebolCompetitionSummary[] {
  const rawList = findCompetitionArray(body);
  const competitions: DadosFutebolCompetitionSummary[] = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const rec = item as Record<string, unknown>;
    const rawName =
      rec.nome ??
      rec.name ??
      rec.campeonato ??
      rec.competicao ??
      rec.titulo ??
      rec.title ??
      rec.liga ??
      rec.slug;
    if (typeof rawName !== 'string' || rawName.trim().length === 0) {
      continue;
    }

    const rawId = rec.id ?? rec.campeonato_id ?? rec.competicao_id ?? rec.codigo ?? rec.code ?? null;
    const id =
      typeof rawId === 'number' || (typeof rawId === 'string' && rawId.trim().length > 0)
        ? rawId
        : null;

    const seasons = Array.from(
      new Set([
        ...extractSeasonValues(rec.temporadas),
        ...extractSeasonValues(rec.edicoes),
        ...extractSeasonValues(rec.seasons),
        ...extractSeasonValues(rec.anos),
        ...extractSeasonValues(rec.temporada),
        ...extractSeasonValues(rec.ano),
        ...extractSeasonValues(rec.season),
      ])
    );

    let freeAvailable: boolean | null = null;
    if (typeof rec.gratuito === 'boolean') {
      freeAvailable = rec.gratuito;
    } else if (typeof rec.free === 'boolean') {
      freeAvailable = rec.free;
    } else if (typeof rec.plano === 'string') {
      freeAvailable = /free|gratuit/i.test(rec.plano);
    } else if (typeof rec.plan === 'string') {
      freeAvailable = /free|gratuit/i.test(rec.plan);
    }

    competitions.push({
      id,
      name: rawName.trim(),
      slug: typeof rec.slug === 'string' ? rec.slug.trim() : null,
      country:
        typeof rec.pais === 'string'
          ? rec.pais.trim()
          : typeof rec.country === 'string'
            ? rec.country.trim()
            : null,
      type:
        typeof rec.tipo === 'string'
          ? rec.tipo.trim()
          : typeof rec.type === 'string'
            ? rec.type.trim()
            : null,
      seasons,
      freeAvailable,
    });
  }

  return competitions;
}

function extractBodyLimits(body: unknown, token?: string): Record<string, unknown> | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return null;
  }
  const obj = body as Record<string, unknown>;
  const limitFields = [
    'plano',
    'plan',
    'limite',
    'limites',
    'limit',
    'limits',
    'quota',
    'cota',
    'requisicoes',
    'requests',
    'rate_limit',
    'rateLimit',
    'uso',
    'usage',
    'meta',
  ];

  const collected: Record<string, unknown> = {};
  for (const field of limitFields) {
    if (obj[field] !== undefined) {
      collected[field] = sanitizeUnknown(obj[field], token);
    }
  }

  return Object.keys(collected).length > 0 ? collected : null;
}

function extractRateLimitHeaders(headers: Headers): Record<string, string> {
  const result: Record<string, string> = {};
  headers.forEach((value, key) => {
    if (RATE_LIMIT_HEADER_PATTERN.test(key) && !SENSITIVE_KEY_PATTERN.test(key)) {
      result[key.toLowerCase()] = value;
    }
  });
  return result;
}

function isAuthError(httpStatus: number, errors: string[]): boolean {
  if (httpStatus === 401 || httpStatus === 403) {
    return true;
  }
  const joined = errors.join(' ').toLowerCase();
  return (
    joined.includes('unauth') ||
    joined.includes('não autoriz') ||
    joined.includes('nao autoriz') ||
    joined.includes('token inválid') ||
    joined.includes('token invalid') ||
    joined.includes('invalid token') ||
    joined.includes('credencia') ||
    joined.includes('expired') ||
    joined.includes('expirado')
  );
}

/**
 * Pure parser and sanitizer for API Dados Futebol /v1/cobertura responses.
 * Never returns or echoes tokens or account PII.
 */
export function sanitizeDadosFutebolCoverageResponse(
  upstreamHttpStatus: number,
  rawBody: unknown,
  rateLimitHeaders: Record<string, string> = {},
  checkedAtIso: string = new Date().toISOString(),
  tokenToRedact?: string
): DadosFutebolHealthResult {
  const sanitizedPayload = sanitizeUnknown(rawBody, tokenToRedact);
  const errorMessages = extractErrorMessages(rawBody, tokenToRedact);
  const bodyLimits = extractBodyLimits(rawBody, tokenToRedact);
  const competitions = extractCompetitions(rawBody);

  const globalSeasons = new Set<string | number>();
  for (const comp of competitions) {
    for (const season of comp.seasons) {
      globalSeasons.add(season);
    }
  }
  if (rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)) {
    const rec = rawBody as Record<string, unknown>;
    for (const s of [
      ...extractSeasonValues(rec.temporadas),
      ...extractSeasonValues(rec.seasons),
      ...extractSeasonValues(rec.anos),
      ...extractSeasonValues(rec.edicoes),
    ]) {
      globalSeasons.add(s);
    }
  }

  const sortedSeasons = Array.from(globalSeasons).sort((a, b) =>
    String(b).localeCompare(String(a), 'pt-BR', { numeric: true })
  );

  if (upstreamHttpStatus < 200 || upstreamHttpStatus >= 300) {
    const authRejected = isAuthError(upstreamHttpStatus, errorMessages);
    return {
      ok: false,
      outcome: authRejected ? 'auth_rejected' : 'backend_config_error',
      outcomeLabel: authRejected
        ? 'Autenticação rejeitada pelo provedor'
        : `Resposta de erro do provedor (HTTP ${upstreamHttpStatus})`,
      tokenConfigured: true,
      provider: 'API Dados Futebol (api.dadosfutebol.com.br)',
      endpoint: '/v1/cobertura',
      upstreamHttpStatus,
      checkedAtIso,
      fromCache: false,
      rateLimits: {
        headers: rateLimitHeaders,
        bodyLimits,
      },
      competitions: [],
      seasons: [],
      payloadSummary: sanitizedPayload,
      errorMessages:
        errorMessages.length > 0
          ? errorMessages
          : [`HTTP ${upstreamHttpStatus} retornado por ${DADOS_FUTEBOL_COBERTURA_URL}.`],
    };
  }

  return {
    ok: true,
    outcome: 'authenticated',
    outcomeLabel: 'Autenticada com sucesso',
    tokenConfigured: true,
    provider: 'API Dados Futebol (api.dadosfutebol.com.br)',
    endpoint: '/v1/cobertura',
    upstreamHttpStatus,
    checkedAtIso,
    fromCache: false,
    rateLimits: {
      headers: rateLimitHeaders,
      bodyLimits,
    },
    competitions,
    seasons: sortedSeasons,
    payloadSummary: sanitizedPayload,
    errorMessages,
  };
}

export async function checkDadosFutebolHealth(
  rawToken: string | undefined,
  options: {
    fetchImpl?: typeof fetch;
    bypassCache?: boolean;
  } = {}
): Promise<DadosFutebolHealthResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const checkedAtIso = new Date().toISOString();
  const token = rawToken?.trim();

  if (!token) {
    return {
      ok: false,
      outcome: 'backend_config_error',
      outcomeLabel: 'Não realizada: variável DADOS_FUTEBOL_TOKEN ausente no backend',
      tokenConfigured: false,
      provider: 'API Dados Futebol (api.dadosfutebol.com.br)',
      endpoint: '/v1/cobertura',
      upstreamHttpStatus: null,
      checkedAtIso,
      fromCache: false,
      rateLimits: { headers: {}, bodyLimits: null },
      competitions: [],
      seasons: [],
      payloadSummary: null,
      errorMessages: [
        'Variável de ambiente DADOS_FUTEBOL_TOKEN não encontrada no processo do backend.',
      ],
    };
  }

  if (!options.bypassCache && cachedEntry && Date.now() < cachedEntry.expiresAtMs) {
    return {
      ...cachedEntry.result,
      fromCache: true,
    };
  }

  if (!options.bypassCache && inFlightPromise) {
    return inFlightPromise;
  }

  const runRequest = async (): Promise<DadosFutebolHealthResult> => {
    try {
      const response = await fetchImpl(DADOS_FUTEBOL_COBERTURA_URL, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(12_000),
      });

      const rateLimitHeaders = extractRateLimitHeaders(response.headers);
      const rawText = await response.text();
      let parsedBody: unknown = null;

      if (rawText.trim().length > 0) {
        try {
          parsedBody = JSON.parse(rawText);
        } catch {
          parsedBody = {
            rawTextPreview: redactTokenFromText(rawText.slice(0, 400), token),
          };
        }
      }

      const result = sanitizeDadosFutebolCoverageResponse(
        response.status,
        parsedBody,
        rateLimitHeaders,
        checkedAtIso,
        token
      );

      cachedEntry = {
        expiresAtMs: Date.now() + DIAGNOSTIC_CACHE_TTL_MS,
        result,
      };

      return result;
    } catch (err) {
      const reason = redactTokenFromText(
        err instanceof Error
          ? err.message
          : 'Falha de rede ao conectar à API Dados Futebol.',
        token
      );
      return {
        ok: false,
        outcome: 'backend_config_error',
        outcomeLabel: 'Não realizada por falha de rede ou conexão no backend',
        tokenConfigured: true,
        provider: 'API Dados Futebol (api.dadosfutebol.com.br)',
        endpoint: '/v1/cobertura',
        upstreamHttpStatus: null,
        checkedAtIso,
        fromCache: false,
        rateLimits: { headers: {}, bodyLimits: null },
        competitions: [],
        seasons: [],
        payloadSummary: null,
        errorMessages: [reason],
      };
    } finally {
      inFlightPromise = null;
    }
  };

  inFlightPromise = runRequest();
  return inFlightPromise;
}
