import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAllowedOriginsSet,
  normalizeOrigin,
  parseOptionalBooleanFlag,
  redactSecretsInText,
  sanitizeJsonPayload,
  validateAllowedQueryKeys,
} from './securityMiddleware';

test('buildAllowedOriginsSet includes Capacitor origins, APP_URL, and explicit CORS_ALLOWED_ORIGINS without wildcards', () => {
  const allowed = buildAllowedOriginsSet({
    APP_URL: 'https://preview.example.com/subpath?foo=1',
    CORS_ALLOWED_ORIGINS: 'https://central-tricolor.onrender.com, *, javascript:alert(1), https://app.spfc.local/',
  });

  assert.equal(allowed.has('https://localhost'), true);
  assert.equal(allowed.has('capacitor://localhost'), true);
  assert.equal(allowed.has('https://preview.example.com'), true);
  assert.equal(allowed.has('https://central-tricolor.onrender.com'), true);
  assert.equal(allowed.has('https://app.spfc.local'), true);
  assert.equal(allowed.has('*'), false);
  assert.equal(normalizeOrigin('javascript:alert(1)'), null);
});

test('query validators reject unsupported keys and malformed boolean flags', () => {
  assert.equal(validateAllowedQueryKeys({ refresh: '1' }, ['refresh']).ok, true);
  assert.equal(validateAllowedQueryKeys({ evil: '1' }, ['refresh']).ok, false);

  assert.deepEqual(parseOptionalBooleanFlag(undefined, 'refresh'), { ok: true, value: false });
  assert.deepEqual(parseOptionalBooleanFlag('1', 'refresh'), { ok: true, value: true });
  assert.deepEqual(parseOptionalBooleanFlag('0', 'refresh'), { ok: true, value: false });
  assert.equal(parseOptionalBooleanFlag('yes', 'refresh').ok, false);
});

test('secret sanitizer removes secret strings, Bearer headers, and sensitive keys deeply', () => {
  const secrets = ['df_super_secret_token_987654', 'af_secret_key_abcdef123456'];
  const raw = {
    message: 'Falha com df_super_secret_token_987654 e Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig',
    nested: {
      note: 'x-apisports-key: af_secret_key_abcdef123456',
      token: 'should-be-stripped',
      apiKey: 'should-be-stripped',
      safe: 'São Paulo FC',
    },
  };

  const sanitized = sanitizeJsonPayload(raw, secrets) as Record<string, unknown>;
  const serialized = JSON.stringify(sanitized);

  assert.equal(serialized.includes('df_super_secret_token_987654'), false);
  assert.equal(serialized.includes('af_secret_key_abcdef123456'), false);
  assert.equal(serialized.includes('eyJhbGciOiJIUzI1NiJ9'), false);
  assert.equal(serialized.includes('should-be-stripped'), false);
  assert.equal(serialized.includes('São Paulo FC'), true);
  assert.match(
    redactSecretsInText('Header Bearer abcdef1234567890 failed', secrets),
    /Bearer \[REDACTED\]/
  );
});
