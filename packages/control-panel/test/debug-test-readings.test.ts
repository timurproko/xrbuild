// The ask: one shareable report covers every part of the live Pointer and Input test, so report.json carries each live
// change it made and the saved readback after Stop, in the shareable vocabulary only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shareReading } from '../src/debug-test-readings.ts';

test('a live Pointer and Input reading carries its change, its page reading and the saved readback after Stop', () => {
  const change = shareReading({ lane:'XR Build Dev', mode:'mr', document:'doc-2', label:'Dot Style Ring', live:{ pointer:{ dotStyle:'ring' } },
    hands:2, controllers:2, tracked:0, diagnostic:'diagnostic:118:aaaa:realistic:loaded:1:4' });
  assert.equal(change.label, 'Dot Style Ring');
  assert.deepEqual(change.live, { dotStyle:'ring' });
  assert.deepEqual([change.hands, change.controllers, change.diagnostic?.modelLoad, change.diagnostic?.dotToAimMm], [2, 2, 'loaded', 4]);
  const input = shareReading({ lane:'XR Build Dev', mode:'mr', document:'doc-3', label:'Controllers removed', live:{ controllers:false }, hands:2, controllers:0, tracked:0 });
  assert.deepEqual([input.label, input.live], ['Controllers removed', { controllers:false }]);
  const saved = shareReading({ label:'Saved after Stop', saved:{ changed:['pointer.rayColor'], temporaryCleared:false } });
  assert.equal(saved.label, 'Saved after Stop');
  assert.deepEqual(saved.saved, { changed:['pointer.rayColor'], temporaryCleared:false });
});
