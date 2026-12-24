import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wantsAutoEnter } from '@app/runtime/core';
import { compatibleLaunchUrl } from '../src/launch-aliases.ts';
import { handSourcePolicy as retainedHandPolicy } from './fixtures/legacy-hand-policy.ts';

test('the panel boundary synchronizes old and new launch aliases rather than leaving contradictory permissions', () => {
  const url = compatibleLaunchUrl('https://app.local/?app-hand=off&xrb-hand=webxr&app-mouse=0&xrb-mouse=1&app-camera=orthographic');
  assert.equal(retainedHandPolicy(false, url.search), 'off');
  assert.equal(url.searchParams.get('xrb-mouse'), '0'); assert.equal(url.searchParams.get('xrb-camera'), 'orthographic');
});

test('the runtime accepts the headset XR-entry contract', () => {
  // The packager owner separately asserts that its real generated manifest emits this exact URL.
  assert.equal(wantsAutoEnter(new URL('/apps/demo/?app-xr=enter', 'https://example.test').search), true);
});
