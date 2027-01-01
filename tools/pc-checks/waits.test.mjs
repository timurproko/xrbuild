// Intent: every timed wait of a Debug test counts down in its window from the wait's own deadline. A wait that can end early
// counts the longest time left and takes its count away once it ends; a wait that ran out says what the step does next.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countDown, countedPause, timedWait } from './waits.mjs';

test('a timed wait carries its deadline on the engine clock, whether it can end early, and what the step does next', () => {
  const before = Date.now(), wait = timedWait(20, 'Your turn next.');
  assert.ok(wait.until >= before + 20000 && wait.until <= Date.now() + 20000);
  assert.deepEqual({ ...wait, until: 0 }, { until: 0, then: 'Your turn next.' });
  assert.equal(timedWait(20, 'Still asleep.', { upTo: true }).upTo, true);
  assert.equal(timedWait(0, 'Nothing to count.'), null);
  assert.throws(() => timedWait(5));
});

test('a wait that ends before its time takes its count away, and one that ran out keeps it for what comes next', async () => {
  const shown = [], io = { countdown: (wait, ends) => shown.push(wait ? `count ${wait.then}` : `end ${ends.then}`) };
  countDown(60, 'Early.', { upTo: true, io }).end();
  const out = countDown(0.01, 'Ran out.', { io });
  await new Promise(resolve => setTimeout(resolve, 30));
  out.end();
  assert.deepEqual(shown, ['count Early.', 'end Early.', 'count Ran out.']);
});

test('a counted pause shows its count while it holds, with the text it is shown with, and ends it when cut short', async () => {
  const shown = [], io = { countdown: (wait, ends) => shown.push(`end ${ends.then}`) };
  const moved = await countedPause(30, 'Stopping the app.', async () => true, { io, show: wait => shown.push(`Cable: asleep ${wait.then}`) });
  assert.equal(moved, true);
  assert.deepEqual(shown, ['Cable: asleep Stopping the app.', 'end Stopping the app.']);
});
