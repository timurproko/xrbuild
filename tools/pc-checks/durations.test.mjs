// A test in the headset takes at most five minutes from Play to its result: its declared waits add up to no more, and so
// does its expected All steps. The tests still over it are listed with their split, and leave the list once split.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalog } from './engine.mjs';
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
