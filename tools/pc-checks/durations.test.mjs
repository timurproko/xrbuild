// A test in the headset takes at most five minutes from Play to its result: its declared waits add up to no more, and so
// does its expected All steps. The tests still over it are listed with their split, and leave the list once split.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalog, CHECKS } from './engine.mjs';
import { declaredWaits, EXPECTED_S, LIMIT_S, OVER_LIMIT } from './durations.mjs';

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

test('the embedded package waits 3 minutes off the head, and its All steps fit in five', () => {
  assert.deepEqual(declaredWaits('headset-package'), [['Still serving after 3 minutes', 180]]);
  assert.ok(EXPECTED_S['headset-package'] <= LIMIT_S);
});

// The holds each check really makes, read from its code: Headset holds each run 2 s, Wake and Stereo photos hold none, Mode
// holds MR, VR and MR again, Render holds after each live change too, WebXR Hands records six takes, and Recorder records Hands 5 s, reads the page rate 10 s and waits up to 14 s for the view on each of three formats in 2D and 3D, then 7 s of pauses, two 10 s settlements, a 30 s app close, a 30 s Start without an answer and a 5 s teardown.
test('Recorder declares every wait its check makes', () => {
  assert.deepEqual(declaredWaits('recordings').map(([name]) => name), ['Hands recording', 'Hands read-back polls', 'Video page rates, each format in 2D and 3D', 'Display reaching each view, up to', 'Resize and app end', 'Settling after each, up to', 'Closing the app, up to', 'A Start without an answer, up to', 'Teardown, up to']);
});

test('each test declares the waits its check really makes', () => {
  const waits = id => total(declaredWaits(id));
  assert.deepEqual({ headset: waits('headset'), eyes: waits('eyes'), mode: waits('mode'), render: waits('render'), 'webxr-hands': waits('webxr-hands'), recordings: waits('recordings') },
    { headset: 4, eyes: 0, mode: 24, render: 34, 'webxr-hands': 24, recordings: 251 });
  assert.deepEqual(declaredWaits('wake').map(([name]) => name), ['Falls asleep, up to', 'Off the head with the app open']);
  for (const id of ['wake', 'eyes']) assert.equal(CHECKS.find(check => check.id === id).seconds, undefined, `${id} holds nothing`);
});
