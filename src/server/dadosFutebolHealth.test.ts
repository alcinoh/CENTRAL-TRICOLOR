import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkDadosFutebolHealth,
  DADOS_FUTEBOL_COBERTURA_URL,
  resetDadosFutebolHealthCacheForTests,
  sanitizeDadosFutebolCoverageResponse,
} from './dadosFutebolHealth.ts';

test('checkDadosFutebolHealth reports backend_config_error when token is missing', async () => {
  resetDadosFutebolHealthCacheForTests();
  let fetchCalled = false;
  const mockFetch = (async () => {
    fetchCalled = true;
    throw new Error('should not be called');
  }) as unknown as typeof fetch;

  const res = await checkDadosFutebolHealth(undefined, { fetchImpl: mockFetch });
  assert.equal(fetchCalled, false);
  assert.equal(res.ok, false);
  assert.equal(res.tokenConfigured, false);
  assert.equal(res.outcome, 'backend_config_error');
  assert.equal(res.upstreamHttpStatus, null);
});

test('sanitizeDadosFutebolCoverageResponse parses competitions, seasons, limits and strips sensitive fields', () => {
  const secret = 'df_secret_token_xyz_123';
  const body = {
    plano: 'gratuito',
    limites: { por_dia: 100, restante: 99 },
    email: 'private@example.com',
    api_token: secret,
    competicoes: [
      {
        id: 1,
        nome: 'Brasileirão Série A',
        slug: 'brasileirao-serie-a',
        pais: 'Brasil',
        temporadas: [2025, 2026],
        gratuito: true,
      },
      {
        id: 2,
        nome: 'Copa do Brasil',
        temporadas: [{ ano: 2026 }],
        gratuito: true,
      },
    ],
  };

  const result = sanitizeDadosFutebolCoverageResponse(
    200,
    body,
    { 'x-ratelimit-limit': '100', 'x-ratelimit-remaining': '99' },
    '2026-12-15T20:00:00.000Z',
    secret
  );

  assert.equal(result.ok, true);
  assert.equal(result.outcome, 'authenticated');
  assert.equal(result.competitions.length, 2);
  assert.deepEqual(result.seasons, [2026, 2025]);
  assert.equal(result.rateLimits.headers['x-ratelimit-limit'], '100');
  assert.ok(result.rateLimits.bodyLimits);

  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes(secret), false);
  assert.equal(serialized.includes('private@example.com'), false);
});

test('checkDadosFutebolHealth sends Bearer header, handles 401 without leaking token, and caches responses', async () => {
  resetDadosFutebolHealthCacheForTests();
  const fakeToken = 'super_secret_bearer_token_999';
  let callCount = 0;

  const mockFetch = (async (url: string | URL, init?: RequestInit) => {
    callCount += 1;
    assert.equal(String(url), DADOS_FUTEBOL_COBERTURA_URL);
    const headers = init?.headers as Record<string, string>;
    assert.equal(headers.Authorization, `Bearer ${fakeToken}`);

    return new Response(
      JSON.stringify({
        error: `Token inválido: ${fakeToken}`,
      }),
      {
        status: 401,
        headers: {
          'content-type': 'application/json',
          'x-ratelimit-limit': '60',
        },
      }
    );
  }) as unknown as typeof fetch;

  const first = await checkDadosFutebolHealth(fakeToken, { fetchImpl: mockFetch });
  assert.equal(first.ok, false);
  assert.equal(first.outcome, 'auth_rejected');
  assert.equal(first.upstreamHttpStatus, 401);
  assert.equal(first.fromCache, false);
  assert.equal(JSON.stringify(first).includes(fakeToken), false);

  const second = await checkDadosFutebolHealth(fakeToken, { fetchImpl: mockFetch });
  assert.equal(callCount, 1);
  assert.equal(second.fromCache, true);
});
