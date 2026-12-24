import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waitForRestart } from '../ui/features/shell/restart-wait.js';
import { preparationMessage, preparationProgress } from '../ui/design-system/enhancers/preparation-progress.js';
import { progressLabel } from '../ui/design-system/design-system.js';

const previous = { instanceId: 'original', pid: 1 };
const replacement = { app: 'xrb-control-panel', instanceId: 'replacement', pid: 2 };

test('recognized preparation keeps waiting beyond thirty seconds and reports actual progress before replacement', async () => {
  let time = 0, polls = 0;
  const progress: unknown[] = [];
  const result = await waitForRestart('http://127.0.0.1:5192', previous, {
    now: () => time, pause: async () => { time += 15000; }, onPreparing: state => progress.push(preparationMessage(state)),
    read: async route => route === '/api/ping' ? ++polls > 6 ? replacement : null : { preparing: true, at: 1, total: 4, files: polls * 10000, step: 'Copying workspace.' },
  });
  assert.deepEqual(result, { state: 'ready', ping: replacement });
  assert.ok(time > 30000);
  assert.equal(progress.length, 6);
  assert.equal(progress[5], 'Copying workspace.');
});

test('approved warm handoff counts a serving old worker as progress without pausing the page', async () => {
  const old = { ...previous, app: replacement.app, restartPreparing: true };
  let time = 0;
  const away: number[] = [];
  const result = await waitForRestart('http://127.0.0.1:5192', previous, {
    now: () => time, pause: async () => { time += 15000; }, onAway: () => away.push(time),
    read: async route => route === '/api/ping' ? time <= 45000 ? old : replacement : null,
  });
  assert.deepEqual(result, { state: 'ready', ping: replacement });
  assert.deepEqual(away, [60000]);
});

test('an absent replacement fails only after the unavailable allowance since the last preparing response', async () => {
  let time = 0, first = true;
  const result = await waitForRestart('http://127.0.0.1:5192', previous, {
    now: () => time, pause: async () => { time += 1000; },
    read: async route => { if (route === '/api/preparing' && first) { first = false; return { preparing: true, files: 1 }; } return null; },
  });
  assert.equal(time, 31000);
  assert.equal(result.state, 'failed');
  assert.match(result.message!, /panel did not return.*Choose Restart/);
});

test('a real preparation failure is returned immediately with its complete reason', async () => {
  const reason = 'Preparation cannot copy an unsafe source link. Keep existing files and fix the source before retrying.';
  const result = await waitForRestart('http://127.0.0.1:5192', previous, {
    pause: async () => {}, read: async route => route === '/api/ping' ? null : { preparing: true, failed: reason },
  });
  assert.deepEqual(result, { state: 'failed', message: reason });
});

test('the old process or a foreign response cannot certify replacement or extend the preparing allowance', async () => {
  for (const ping of [{ app: 'xrb-control-panel', instanceId: 'original', pid: 1 }, { app: 'another-service' }]) {
    let time = 0;
    const result = await waitForRestart('http://127.0.0.1:5192', previous, {
      now: () => time, pause: async () => { time += 1000; }, read: async route => route === '/api/ping' ? ping : {},
    });
    assert.equal(result.state, 'failed'); assert.equal(time, 30000);
  }
});

test('preparation uses the shared build counter and a named step instead of a file-count estimate', () => {
  assert.equal(preparationMessage({ at: 1, files: 87872 }), 'Copying workspace.');
  assert.equal(preparationMessage({ at: 2 }), 'Copying prepared runtimes.');
  assert.equal(preparationMessage({ at: 3, step: 'Compile the host.' }), 'Compile the host.');
  assert.equal(progressLabel(preparationProgress({ at: 2 })), '(2/4)');
  assert.deepEqual(preparationProgress({ at: 99 }), { at: 1, total: 4 });
});

test('a replacement that has not finished its first plugin discovery is not ready until its ping says so', async () => {
  let polls = 0;
  const result = await waitForRestart('http://127.0.0.1:5192', previous, {
    pause: async () => {}, read: async () => ({ ...replacement, ready: ++polls > 3, uiRevision: 'abc' }),
  });
  assert.equal(polls, 4, 'three pings with ready false are waited out');
  assert.deepEqual(result, { state: 'ready', ping: { ...replacement, ready: true, uiRevision: 'abc' } });
});

test('a replacement that answers but stays not ready is swapped in after the discovery grace, never reported as failed', async () => {
  let time = 0;
  const result = await waitForRestart('http://127.0.0.1:5192', previous, {
    now: () => time, pause: async () => { time += 1000; }, read: async () => ({ ...replacement, ready: false }),
  });
  assert.equal(result.state, 'ready');
  assert.equal(time, 11000, 'the first answer starts a 10 s grace; the next poll at 10 s later swaps');
});

test('a replacement that first answers not ready late in the allowance still gets its full grace', async () => {
  let time = 0;
  const result = await waitForRestart('http://127.0.0.1:5192', previous, {
    now: () => time, pause: async () => { time += 1000; }, read: async () => time >= 25000 ? { ...replacement, ready: false } : null,
  });
  assert.equal(result.state, 'ready', 'the 30 s allowance does not cut the grace short');
  assert.equal(time, 35000, 'first answer at 25 s, swapped after the 10 s grace');
});
