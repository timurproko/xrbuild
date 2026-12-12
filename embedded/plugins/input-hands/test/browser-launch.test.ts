import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browserStartupBudget, waitForBrowserPort, BROWSER_STARTUP_MS } from './browser-launch.ts';

const alive = () => ({ exitCode: null, signalCode: null });
const ready = '4567\n/devtools/browser/owner-fixture\n';
function clock() {
  let value = 0;
  return { now: () => value, wait: async (ms: number) => { value += ms; }, elapsed: () => value };
}

test('cold owner browser and slow target creation use one startup allowance, not per-phase cutoffs', async () => {
  const time = clock(), budget = browserStartupBudget(time);
  const port = await waitForBrowserPort({ ...time, deadlineMs: budget.deadlineMs, state: alive, stderr: () => '', readPort: async () => {
    if (time.elapsed() < 35000) throw Object.assign(new Error('cold browser'), { code: 'ENOENT' });
    return ready;
  } });
  assert.equal(port, '4567'); assert.equal(budget.remaining('target creation'), 25000);
  await time.wait(8000); assert.equal(budget.remaining('debugging connection'), 17000);
  await time.wait(17000);
  assert.throws(() => budget.remaining('Page.enable'), /Page.enable exceeded the shared 60000 ms deadline/);
  assert.equal(time.elapsed(), BROWSER_STARTUP_MS);
});

test('owner port polling honors the original deadline and does not accept a late endpoint', async () => {
  const time = clock(), budget = browserStartupBudget(time);
  await time.wait(BROWSER_STARTUP_MS - 500);
  await assert.rejects(waitForBrowserPort({ ...time, deadlineMs: budget.deadlineMs, state: alive, stderr: () => '', readPort: async () => {
    await time.wait(501); return ready;
  } }), /not ready within 60000 ms/);
});

test('a failed owner browser is never restarted or admitted from a stale endpoint', async () => {
  const time = clock(); let reads = 0;
  await assert.rejects(waitForBrowserPort({ ...time, state: () => ({ exitCode: 23, signalCode: null }), stderr: () => 'fixture exit', readPort: async () => { reads++; return ready; } }), /exited before readiness \(code 23/);
  assert.equal(reads, 0); assert.equal(time.elapsed(), 0);
});
