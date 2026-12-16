import assert from 'node:assert/strict';
import test from 'node:test';
import { MODULES } from '../config/navigation';
import { resolveAndroidDeepLink } from './androidGlanceBridge';
import { resolveAndroidBackAction } from './nativeAndroid';

test('resolveAndroidBackAction closes open overlays first, then returns to inicio, then minimizes app', () => {
  assert.deepEqual(
    resolveAndroidBackAction({ hasOpenOverlay: true, activeModule: 'videos' }),
    { type: 'close-overlay' }
  );
  assert.deepEqual(
    resolveAndroidBackAction({ hasOpenOverlay: true, activeModule: 'inicio' }),
    { type: 'close-overlay' }
  );
  assert.deepEqual(
    resolveAndroidBackAction({ hasOpenOverlay: false, activeModule: 'noticias' }),
    { type: 'navigate-home' }
  );
  assert.deepEqual(
    resolveAndroidBackAction({ hasOpenOverlay: false, activeModule: 'inicio' }),
    { type: 'minimize-app' }
  );
});

test('all 8 centraltricolor:// deep links resolve to their exact module IDs', () => {
  assert.equal(MODULES.length, 8);
  for (const mod of MODULES) {
    assert.equal(resolveAndroidDeepLink(mod.androidDeepLink), mod.id);
    assert.equal(resolveAndroidDeepLink(`${mod.androidDeepLink}?ref=widget`), mod.id);
  }
});
