import type { NextFunction, Request, Response } from 'express';

export const DEFAULT_ALLOWED_ORIGINS: readonly string[] = [
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

export function normalizeOrigin(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol !== 'https:' &&
      parsed.protocol !== 'http:' &&
      parsed.protocol !== 'capacitor:'
    ) {
      return null;
    }
    // Normalize scheme + host (+ optional non-default port)
    const protocol = parsed.protocol.toLowerCase();
    const host = parsed.host.toLowerCase();
    return `${protocol}//${host}`;
  } catch {
    return null;
  }
}

export function buildAllowedOriginsSet(env: {
  CORS_ALLOWED_ORIGINS?: string;
  APP_URL?: string;
  RENDER_EXTERNAL_URL?: string;
}): Set<string> {
  const allowed = new Set<string>();
  for (const origin of DEFAULT_ALLOWED_ORIGINS) {
    const norm = normalizeOrigin(origin);
    if (norm) {
      allowed.add(norm);
    }
  }

  const extraSources = [
    env.APP_URL,
    env.RENDER_EXTERNAL_URL,
    ...(env.CORS_ALLOWED_ORIGINS ? env.CORS_ALLOWED_ORIGINS.split(',') : []),
  ];

  for (const raw of extraSources) {
    const norm = normalizeOrigin(raw);
    if (norm) {
      allowed.add(norm);
    }
  }

  return allowed;
}

function isSameHostOrigin(req: Request, normalizedOrigin: string): boolean {
  const forwardedHost = req.headers['x-forwarded-host'];
  const rawHost =
    (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost) ?? req.headers.host;
  if (!rawHost || typeof rawHost !== 'string') {
    return false;
  }
  const primaryHost = rawHost.split(',')[0]?.trim().toLowerCase();
  if (!primaryHost) {
    return false;
  }
  try {
    const parsed = new URL(normalizedOrigin);
    return parsed.host.toLowerCase() === primaryHost;
  } catch {
    return false;
  }
}

export function isOriginAuthorized(
  req: Request,
  rawOrigin: string | undefined,
  allowedOrigins: Set<string>
): boolean {
  if (!rawOrigin) {
    // Non-browser clients (e.g., Android Kotlin WorkManager / OkHttp) do not send Origin
    return true;
  }
  const normalized = normalizeOrigin(rawOrigin);
  if (!normalized) {
    return false;
  }
  if (allowedOrigins.has(normalized)) {
    return true;
  }
  return isSameHostOrigin(req, normalized);
}

export function createCorsMiddleware(allowedOrigins: Set<string>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const originHeader = req.headers.origin;
    res.vary('Origin');

    if (originHeader) {
      const normalized = normalizeOrigin(originHeader);
      if (!normalized || !isOriginAuthorized(req, originHeader, allowedOrigins)) {
        res.status(403).json({
          status: 'forbidden',
          message: 'Origem não autorizada para acessar esta API.',
        });
        return;
      }

      res.setHeader('Access-Control-Allow-Origin', normalized);
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Accept, Content-Type, If-None-Match');
      res.setHeader(
        'Access-Control-Expose-Headers',
        'ETag, Cache-Control, Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining'
      );
      res.setHeader('Access-Control-Max-Age', '600');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  };
}

export interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
  maxTrackedClients?: number;
  now?: () => number;
}

interface RateLimitBucket {
  count: number;
  resetAtMs: number;
}

function resolveClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0]!.trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0 && forwarded[0]) {
    return forwarded[0].split(',')[0]!.trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function createRateLimiter(config: RateLimitConfig) {
  const buckets = new Map<string, RateLimitBucket>();
  const nowFn = config.now ?? (() => Date.now());
  const maxTracked = config.maxTrackedClients ?? 2000;

  const pruneExpired = (nowMs: number) => {
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAtMs <= nowMs) {
        buckets.delete(key);
      }
    }
    if (buckets.size > maxTracked) {
      const overflow = buckets.size - maxTracked;
      let removed = 0;
      for (const key of buckets.keys()) {
        buckets.delete(key);
        removed += 1;
        if (removed >= overflow) {
          break;
        }
      }
    }
  };

  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method === 'OPTIONS') {
      next();
      return;
    }

    const nowMs = nowFn();
    if (buckets.size > Math.floor(maxTracked * 0.8)) {
      pruneExpired(nowMs);
    }

    const clientKey = resolveClientIp(req);
    const current = buckets.get(clientKey);

    if (!current || current.resetAtMs <= nowMs) {
      const nextBucket: RateLimitBucket = {
        count: 1,
        resetAtMs: nowMs + config.windowMs,
      };
      buckets.set(clientKey, nextBucket);
      res.setHeader('X-RateLimit-Limit', String(config.maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, config.maxRequests - 1)));
      next();
      return;
    }

    if (current.count >= config.maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((current.resetAtMs - nowMs) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.setHeader('X-RateLimit-Limit', String(config.maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({
        status: 'rate_limited',
        message: 'Limite de requisições excedido. Tente novamente em instantes.',
      });
      return;
    }

    current.count += 1;
    res.setHeader('X-RateLimit-Limit', String(config.maxRequests));
    res.setHeader(
      'X-RateLimit-Remaining',
      String(Math.max(0, config.maxRequests - current.count))
    );
    next();
  };
}

function isLocalHostname(hostHeader: string | undefined): boolean {
  if (!hostHeader) {
    return true;
  }
  const host = hostHeader.split(':')[0]?.trim().toLowerCase() ?? '';
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0';
}

export function createSecurityHeadersAndHttpsMiddleware(options: {
  isProduction: boolean;
  enforceHttps: boolean;
}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');

    const forwardedProtoHeader = req.headers['x-forwarded-proto'];
    const forwardedProto = Array.isArray(forwardedProtoHeader)
      ? forwardedProtoHeader[0]?.split(',')[0]?.trim().toLowerCase()
      : forwardedProtoHeader?.split(',')[0]?.trim().toLowerCase();

    const effectiveProto = forwardedProto || req.protocol?.toLowerCase() || 'http';
    const forwardedHostHeader = req.headers['x-forwarded-host'];
    const rawEffectiveHost =
      (Array.isArray(forwardedHostHeader) ? forwardedHostHeader[0] : forwardedHostHeader)
        ?.split(',')[0]
        ?.trim() || req.headers.host;
    const isLocal = isLocalHostname(rawEffectiveHost);

    if (effectiveProto === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    if (options.isProduction && options.enforceHttps && !isLocal && effectiveProto !== 'https') {
      if (req.path.startsWith('/api/')) {
        res.status(426).json({
          status: 'https_required',
          message: 'Conexão HTTPS obrigatória para acessar esta API.',
        });
        return;
      }
      const safeHost = rawEffectiveHost?.replace(/[\r\n]/g, '') ?? '';
      if (safeHost) {
        res.redirect(301, `https://${safeHost}${req.originalUrl}`);
        return;
      }
    }

    next();
  };
}

export function parseOptionalBooleanFlag(
  raw: unknown,
  paramName: string
): { ok: true; value: boolean } | { ok: false; message: string } {
  if (raw === undefined) {
    return { ok: true, value: false };
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: `Parâmetro ${paramName} inválido.` };
  }
  if (raw === '1' || raw === 'true') {
    return { ok: true, value: true };
  }
  if (raw === '0' || raw === 'false' || raw === '') {
    return { ok: true, value: false };
  }
  return { ok: false, message: `Parâmetro ${paramName} inválido. Use 0 ou 1.` };
}

export function validateAllowedQueryKeys(
  query: Record<string, unknown>,
  allowedKeys: readonly string[]
): { ok: true } | { ok: false; message: string } {
  const allowed = new Set(allowedKeys);
  for (const key of Object.keys(query)) {
    if (!allowed.has(key)) {
      return { ok: false, message: `Parâmetro de consulta não suportado: ${key}.` };
    }
  }
  return { ok: true };
}

const SENSITIVE_FIELD_REGEX =
  /^(authorization|x-apisports-key|api_?key|secret|token|password|senha|private_?key)$/i;

export function collectRuntimeSecrets(env: NodeJS.ProcessEnv = process.env): string[] {
  const candidates = [env.DADOS_FUTEBOL_TOKEN, env.API_FOOTBALL_KEY, env.GEMINI_API_KEY];
  return candidates
    .map((v) => v?.trim() ?? '')
    .filter((v) => v.length >= 6);
}

export function redactSecretsInText(text: string, secrets: readonly string[]): string {
  let out = text;
  for (const secret of secrets) {
    if (secret && secret.length >= 6) {
      out = out.split(secret).join('[REDACTED]');
    }
  }
  // Redact explicit Bearer tokens or key headers if ever echoed by upstream error strings
  out = out.replace(/Bearer\s+[A-Za-z0-9._~+/-]{8,}/gi, 'Bearer [REDACTED]');
  out = out.replace(/x-apisports-key\s*[:=]\s*[^\s,;]+/gi, 'x-apisports-key: [REDACTED]');
  return out;
}

export function sanitizeJsonPayload<T>(value: T, secrets: readonly string[], depth = 0): T {
  if (value === null || value === undefined || depth > 10) {
    return value;
  }
  if (typeof value === 'string') {
    return redactSecretsInText(value, secrets) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeJsonPayload(item, secrets, depth + 1)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_FIELD_REGEX.test(key)) {
        continue;
      }
      out[key] = sanitizeJsonPayload(val, secrets, depth + 1);
    }
    return out as T;
  }
  return value;
}

export function safeApiErrorHandler(
  _err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  if (res.headersSent) {
    next(_err);
    return;
  }
  res.status(500).json({
    status: 'error',
    message: 'Erro interno temporário ao processar a solicitação.',
  });
}
