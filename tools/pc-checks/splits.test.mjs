// Intent: a test over five minutes is split into tests that each run some of its steps with its runner (splits.mjs). The
// family's tests together run each of its steps once, in its order; a split renumbers no other test; and each split test
// carries its family, so the panel treats it as the family's kind of test.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalog } from './engine.mjs';
import { stepsOf } from './parts.mjs';
import { familyOf, SPLITS } from './splits.mjs';

test('the tests of a split family run each of its steps once, in its order', () => {
  const families = new Set(Object.values(SPLITS).map(split => split.family));
  for (const family of families) {
    const tests = catalog().filter(check => check.family === family);
    assert.ok(tests.some(check => check.id === family), `${family} keeps its id for its first test`);
    const run = tests.flatMap(check => check.parts.map(part => part.id));
    assert.deepEqual(run.toSorted(), stepsOf(family).map(part => part.id).toSorted(), `${family}: every step once`);
    for (const check of tests) {
      const order = check.parts.map(part => stepsOf(family).findIndex(step => step.id === part.id));
      assert.deepEqual(order, order.toSorted((a, b) => a - b), `${check.id} keeps the family's order`);
    }
  }
});

test('a split keeps every test\'s number, and each number belongs to one test', () => {
  const numbers = Object.fromEntries(catalog().map(check => [check.id, check.number]));
  assert.deepEqual({ hands: numbers.hands, turn: numbers.turn, shake: numbers.shake, render: numbers.render, wake: numbers.wake, connection: numbers.connection, 'pointer-input': numbers['pointer-input'], 'voice-microphone': numbers['voice-microphone'] },
    { hands: 1, turn: 6, shake: 12, render: 14, wake: 15, connection: 22, 'pointer-input': 23, 'voice-microphone': 27 });
  assert.equal(new Set(Object.values(numbers)).size, catalog().length);
});

test('a test that is not split is its own family and lists no family', () => {
  assert.equal(familyOf('hands'), 'hands');
  assert.equal(catalog().find(check => check.id === 'hands').family, undefined);
});
