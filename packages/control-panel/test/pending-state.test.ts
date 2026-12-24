import assert from 'node:assert/strict';
import test from 'node:test';
import { pendingState } from '../ui/shared/models/pending-state.js';

// The control-panel requirement "Plugin switches lock until confirmed": one request at a time, shown until the page
// confirms it, and a failed one returns to the confirmed side.
test('a request stays shown and locked until the confirmed state reaches it', () => {
  const state = pendingState(false);
  assert.equal(state.request(true), true);
  assert.equal(state.request(false), false, 'a second request while one is in flight is refused');
  assert.deepEqual(state.sync(false), { value: true, locked: true, settled: false });
  assert.equal(state.pending, true);
  assert.deepEqual(state.sync(true), { value: true, locked: false, settled: true });
  assert.equal(state.pending, null);
});

test('a failed request returns to the last confirmed side', () => {
  const state = pendingState(true);
  state.request(false);
  assert.equal(state.value, false);
  state.fail();
  assert.equal(state.value, true);
  assert.equal(state.confirmed, true);
});
