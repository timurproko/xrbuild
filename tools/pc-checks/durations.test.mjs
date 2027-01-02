// A test in the headset takes at most five minutes from Play to its result: its declared waits add up to no more, and so
// does its expected All steps. The tests still over it are listed with their split, and leave the list once split.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalog, CHECKS } from './engine.mjs';
import { declaredWaits, EXPECTED_S, LIMIT_S, OVER_LIMIT } from './durations.mjs';
import { BENCH_CASE_TIMEOUT_S, REPLAY_CASE_LIMIT_S } from './replay-cases.mjs';

const total = waits => waits.reduce((sum, [, seconds]) => sum + seconds, 0);

test('every Debug Test declares waits of at most five minutes in all, unless it is listed with its split', () => {
  const over = catalog().filter(spec => total(declaredWaits(spec.id)) > LIMIT_S && !OVER_LIMIT[spec.id]);
  assert.deepEqual(over.map(spec => `${spec.id}: ${total(declaredWaits(spec.id))} s of waits`), []);
});

test('every Debug Test has an expected time, within five minutes unless it is listed with its split, and none listed fits already', () => {
  for (const spec of catalog()) {
    assert.ok(Number.isFinite(EXPECTED_S[spec.id]), `${spec.id} has no expected time`);
    if (OVER_LIMIT[spec.id]) assert.ok(EXPECTED_S[spec.id] > LIMIT_S, `${spec.id} fits in ${LIMIT_S} s: take it off OVER_LIMIT`);
    else assert.ok(EXPECTED_S[spec.id] <= LIMIT_S, `${spec.id} takes ${EXPECTED_S[spec.id]} s: split it, or list it in OVER_LIMIT with its split`);
  }
  assert.deepEqual(Object.keys(EXPECTED_S).sort(), catalog().map(spec => spec.id).sort());
});

test('every replay batch enforces a case deadline without a time-limit exception', () => {
  for (const id of ['turn', 'turn-cuda', 'turn-compare', 'tune-sweep-tensorrt', 'tune-sweep-cuda']) {
    assert.equal(OVER_LIMIT[id], undefined);
    assert.deepEqual(declaredWaits(id), [['Replay case deadline', REPLAY_CASE_LIMIT_S]]);
  }
  assert.ok(BENCH_CASE_TIMEOUT_S < REPLAY_CASE_LIMIT_S && REPLAY_CASE_LIMIT_S < LIMIT_S);
});

test('the embedded package waits 3 minutes off the head, and its All steps fit in five', () => {
  assert.deepEqual(declaredWaits('headset-package'), [['Still serving after 3 minutes', 180]]);
  assert.ok(EXPECTED_S['headset-package'] <= LIMIT_S);
});

// The holds each check really makes, read from its code: Headset holds each run 2 s, Wake and Stereo photos hold none, Mode
// holds MR, VR and MR again, Render holds after each live change too, and WebXR Hands records six takes.
test('each test declares the waits its check really makes', () => {
  const waits = id => total(declaredWaits(id));
  assert.deepEqual({ headset: waits('headset'), eyes: waits('eyes'), mode: waits('mode'), render: waits('render'), 'render-foveation': waits('render-foveation'), 'webxr-hands': waits('webxr-hands') },
    { headset: 4, eyes: 0, mode: 24, render: 18, 'render-foveation': 16, 'webxr-hands': 24 });
  assert.deepEqual(declaredWaits('wake').map(([name]) => name), ['Falls asleep, up to', 'Off the head with the app open, up to']);
  for (const id of ['wake', 'eyes']) assert.equal(CHECKS.find(check => check.id === id).seconds, undefined, `${id} holds nothing`);
});
