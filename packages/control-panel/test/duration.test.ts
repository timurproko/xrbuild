import assert from 'node:assert/strict';
import { test } from 'node:test';
import { duration } from '../ui/shared/duration.ts';

// Debug Tests polish: rounding can carry into a minute, but the display must never show a seconds field of 60.
test('job and test durations carry rounded seconds into the next minute', () => {
  assert.equal(duration(59499), '59 s');
  assert.equal(duration(59600), '1 min 0 s');
  assert.equal(duration(60000), '1 min 0 s');
  assert.equal(duration(61400), '1 min 1 s');
  assert.equal(duration(119600), '2 min 0 s');
});
