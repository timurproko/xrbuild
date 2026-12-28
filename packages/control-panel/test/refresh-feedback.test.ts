import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRefreshFeedback, REFRESH_FEEDBACK_MS } from '../ui/design-system/enhancers/refresh-feedback.ts';

test('a fast refresh applies its result now but holds the icon and rejects repeat clicks for 600 ms', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const states: boolean[] = [], refresh = createRefreshFeedback(state => states.push(state));
  let requests = 0;
  const read = async () => { requests++; };
  const first = refresh(read);
  assert.equal(REFRESH_FEEDBACK_MS, 600);
  await refresh(read);
  assert.equal(requests, 1);
  t.mock.timers.tick(599);
  assert.deepEqual(states, [true]);
  t.mock.timers.tick(1);
  await first;
  assert.deepEqual(states, [true, false]);
  const later = refresh(read);
  t.mock.timers.tick(600);
  await later;
  assert.equal(requests, 2);
});

test('a slow refresh stays busy until it finishes, without another wait', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const states: boolean[] = [], refresh = createRefreshFeedback(state => states.push(state));
  const result = Promise.withResolvers<void>();
  const reading = refresh(() => result.promise);
  t.mock.timers.tick(2500);
  assert.deepEqual(states, [true]);
  result.resolve();
  await reading;
  assert.deepEqual(states, [true, false]);
});

test('a failed refresh releases the feedback at the same minimum and permits retry', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const states: boolean[] = [], refresh = createRefreshFeedback(state => states.push(state));
  const failed = assert.rejects(refresh(async () => { throw new Error('test failure'); }), /test failure/);
  await Promise.resolve();
  assert.deepEqual(states, [true]);
  t.mock.timers.tick(600);
  await failed;
  assert.deepEqual(states, [true, false]);
  const retry = refresh(async () => {});
  t.mock.timers.tick(600);
  await retry;
  assert.deepEqual(states, [true, false, true, false]);
});
