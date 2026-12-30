import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shareReading, stageOf } from '../src/debug-test-readings.ts';

// XR2-993: a step the person moved on from with Next must read as moved on in the report and name the readings it lacks.
test('a reading moved on before the first frame names the frame and the input readings it lacks', () => {
  const shared = shareReading({ label: 'Hands only', lane: null, mode: 'mr', document: null, hands: null, controllers: null, tracked: null, diagnostic: null, movedOn: true });
  assert.equal(shared.movedOn, true);
  assert.deepEqual(shared.missing, ['immersive frame', 'hands drawn', 'active controllers', 'controllers only tracked', 'input diagnostic']);
});

test('a reading moved on after measuring names only what the measuring did not give', () => {
  const shared = shareReading({ label: 'After pickup', mode: 'mr', document: 'doc-1', hands: 1, controllers: 1, tracked: 0, diagnostic: null, movedOn: true });
  assert.equal(shared.movedOn, true);
  assert.deepEqual(shared.missing, ['input diagnostic']);
});

test('a measured reading is not marked moved on', () => {
  const shared = shareReading({ label: 'Hands only', document: 'doc-1', hands: 1, controllers: 0, tracked: 0, diagnostic: 'diagnostic:7:atxx:realistic:loaded:1:12' });
  assert.equal(shared.movedOn, false);
  assert.deepEqual(shared.missing, []);
});

test('the waiting stage texts keep their report stages', () => {
  assert.equal(stageOf('The app is open on the headset but has not drawn an immersive frame yet. Put on the headset and wait for it to track you.'), 'immersive-frame');
  assert.equal(stageOf('Press Enter in Meta Browser on the headset.'), 'manual-enter');
  assert.equal(stageOf('Stopping the app on the headset.'), 'cleanup');
});
