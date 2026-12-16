import { Capacitor } from '@capacitor/core';

export class ExternalApiNotConfiguredError extends Error {
  readonly code = 'EXTERNAL_API_NOT_CONFIGURED';

  constructor(
    message = 'Integração externa ainda não configurada para o aplicativo Android. Publique o backend BFF em HTTPS e defina VITE_API_BASE_URL antes de gerar o APK.'
  ) {
    super(message);
    this.name = 'ExternalApiNotConfiguredError';
  }
}

export class OfflineNetworkError extends Error {
  readonly code = 'OFFLINE_NETWORK';

  constructor(
    message = 'Sem conexão com a internet no momento. Verifique sua rede e tente novamente.'
  ) {
    super(message);
    this.name = 'OfflineNetworkError';
  }
}

export function isNativeAndroidRuntime(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/**
 * Validates and normalizes an external BFF base URL from VITE_API_BASE_URL.
 * - Accepts strictly HTTPS URLs (rejects insecure http://, javascript:, credentials, or query strings).
 * - Never permits tokens or secrets in the URL.
 */
export function normalizeApiBaseUrl(rawUrl: string | undefined | null): string | null {
  if (typeof rawUrl !== 'string') {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') {
    return null;
  }

  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    return null;
  }

  const normalizedPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${normalizedPath}`;
}

export function getConfiguredApiBaseUrl(): string | null {
  const envBase =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_API_BASE_URL as string | undefined)
      : undefined;
  return normalizeApiBaseUrl(envBase);
}

/**
 * Resolves a backend API endpoint path (e.g. "/api/news"):
 * - Web / AI Studio without VITE_API_BASE_URL: preserves relative "/api/..." paths.
 * - Android native (Capacitor): requires a valid HTTPS VITE_API_BASE_URL and throws
 *   a clear ExternalApiNotConfiguredError when not configured instead of fabricating data.
 */
export function resolveApiUrl(
  endpointPath: string,
  options?: {
    isNative?: boolean;
    apiBaseUrl?: string | null;
  }
): string {
  const normalizedEndpoint = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  const isNative = options?.isNative ?? isNativeAndroidRuntime();
  const baseUrl =
    options && 'apiBaseUrl' in options
      ? normalizeApiBaseUrl(options.apiBaseUrl)
      : getConfiguredApiBaseUrl();

  if (baseUrl) {
    return `${baseUrl}${normalizedEndpoint}`;
  }

  if (isNative) {
    throw new ExternalApiNotConfiguredError();
  }

  return normalizedEndpoint;
}

export async function apiFetch(
  endpointPath: string,
  init?: RequestInit
): Promise<Response> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new OfflineNetworkError();
  }

  const resolvedUrl = resolveApiUrl(endpointPath);
  try {
    return await fetch(resolvedUrl, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch (err) {
    if (err instanceof ExternalApiNotConfiguredError || err instanceof OfflineNetworkError) {
      throw err;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new OfflineNetworkError();
    }
    throw new Error(
      isNativeAndroidRuntime()
        ? 'Não foi possível conectar ao servidor da CENTRAL TRICOLOR. Verifique sua conexão ou se o backend HTTPS está disponível.'
        : 'Falha de conexão ao consultar o servidor da CENTRAL TRICOLOR.'
    );
  }
}
