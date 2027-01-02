import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BENCH_CASE_TIMEOUT_S, REPLAY_CASE_LIMIT_S, runReplayCases } from './replay-cases.mjs';

test('the replay watchdog discards late results and starts no further case after a forced stop', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] });
  const seen = [];
  let release;
  const batch = runReplayCases(['off', 'on', 'next'], { run: async (item, { signal, timeoutSeconds }) => {
    assert.equal(timeoutSeconds, BENCH_CASE_TIMEOUT_S);
    assert.equal(signal.aborted, false);
    seen.push(item);
    if (item === 'off') {
      t.mock.timers.tick(BENCH_CASE_TIMEOUT_S * 1000);
      throw Object.assign(new Error('No verdict'), { code: 'REPLAY_TIMEOUT' });
    }
    await new Promise(resolve => { release = resolve; });
    assert.equal(signal.aborted, true);
    return 'late measurement';
  } });
  await Promise.resolve();
  assert.deepEqual(seen, ['off', 'on']);
  t.mock.timers.tick(REPLAY_CASE_LIMIT_S * 1000);
  release();
  const cases = await batch;
  assert.deepEqual(cases.map(c => c.status), ['timed-out', 'timed-out', 'not-run']);
  assert.equal(cases[1].elapsed, REPLAY_CASE_LIMIT_S);
  assert.ok(cases.every(c => c.value === undefined));
});

test('stopping a replay batch does not start another case', async () => {
  const stop = new AbortController();
  const cases = await runReplayCases(['off', 'on'], { signal: stop.signal, run: item => {
    assert.equal(item, 'off');
    stop.abort();
    return 'late measurement';
  } });
  assert.deepEqual(cases.map(c => c.status), ['stopped', 'not-run']);
  assert.equal(cases[0].value, undefined);
});
