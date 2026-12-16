import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkApiFootballHealth,
  sanitizeFootballStatusResponse,
} from './footballHealth';

test('returns backend_config_error when API_FOOTBALL_KEY is missing without calling fetch', async () => {
  let called = false;
  const result = await checkApiFootballHealth(undefined, (async () => {
    called = true;
    throw new Error('Should not be called');
  }) as unknown as typeof fetch);

  assert.equal(called, false);
  assert.equal(result.ok, false);
  assert.equal(result.keyConfigured, false);
  assert.equal(result.outcome, 'backend_config_error');
});

test('sanitizes authenticated /status payload and strips account PII', () => {
  const sampleUpstream = {
    get: 'status',
    parameters: [],
    errors: [],
    results: 1,
    response: {
      account: {
        firstname: 'Sensivel',
        lastname: 'Usuario',
        email: 'private@example.com',
      },
      subscription: {
        plan: 'Free',
        end: '2027-01-01T00:00:00+00:00',
        active: true,
      },
      requests: {
        current: 12,
        limit_day: 100,
      },
    },
  };

  const result = sanitizeFootballStatusResponse(200, sampleUpstream, '2026-12-15T18:00:00.000Z');
  assert.equal(result.ok, true);
  assert.equal(result.outcome, 'authenticated');
  assert.equal(result.subscription?.plan, 'Free');
  assert.equal(result.subscription?.active, true);
  assert.equal(result.requests?.current, 12);
  assert.equal(result.requests?.limitDay, 100);
  assert.equal(result.requests?.remaining, 88);

  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes('private@example.com'), false);
  assert.equal(serialized.includes('Sensivel'), false);
});

test('classifies invalid token error from API-Football as auth_rejected without leaking key', async () => {
  const secretKey = 'SUPER_SECRET_TEST_KEY_VALUE';
  const mockFetch = (async () =>
    new Response(
      JSON.stringify({
        errors: { token: 'Error/Missing application key.' },
        response: [],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )) as unknown as typeof fetch;

  const result = await checkApiFootballHealth(secretKey, mockFetch);
  assert.equal(result.ok, false);
  assert.equal(result.outcome, 'auth_rejected');
  assert.equal(JSON.stringify(result).includes(secretKey), false);
});
