import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ExternalApiNotConfiguredError,
  normalizeApiBaseUrl,
  resolveApiUrl,
} from './api';

test('normalizeApiBaseUrl accepts strict HTTPS URLs and rejects HTTP, credentials, or query strings', () => {
  assert.equal(
    normalizeApiBaseUrl('https://central-tricolor-bff.example.com/'),
    'https://central-tricolor-bff.example.com'
  );
  assert.equal(
    normalizeApiBaseUrl('https://central-tricolor-bff.example.com/bff///'),
    'https://central-tricolor-bff.example.com/bff'
  );
  assert.equal(normalizeApiBaseUrl('http://insecure.example.com'), null);
  assert.equal(normalizeApiBaseUrl('https://user:secret@example.com'), null);
  assert.equal(normalizeApiBaseUrl('https://example.com?token=abc'), null);
  assert.equal(normalizeApiBaseUrl('javascript:alert(1)'), null);
  assert.equal(normalizeApiBaseUrl(''), null);
});

test('resolveApiUrl preserves relative /api/* on web and uses VITE_API_BASE_URL when configured', () => {
  assert.equal(
    resolveApiUrl('/api/news', { isNative: false, apiBaseUrl: null }),
    '/api/news'
  );
  assert.equal(
    resolveApiUrl('/api/football/current/overview', {
      isNative: true,
      apiBaseUrl: 'https://bff.example.com/',
    }),
    'https://bff.example.com/api/football/current/overview'
  );
});

test('resolveApiUrl throws clear ExternalApiNotConfiguredError on Android when VITE_API_BASE_URL is missing or insecure', () => {
  assert.throws(
    () => resolveApiUrl('/api/news', { isNative: true, apiBaseUrl: null }),
    ExternalApiNotConfiguredError
  );
  assert.throws(
    () => resolveApiUrl('/api/news', { isNative: true, apiBaseUrl: 'http://plain.example.com' }),
    ExternalApiNotConfiguredError
  );
});
