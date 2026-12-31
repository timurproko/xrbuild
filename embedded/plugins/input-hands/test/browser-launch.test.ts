import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browserArguments, browserStartupBudget, waitForBrowserPort, BROWSER_STARTUP_MS } from './browser-launch.ts';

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

// Bug: on hosted Windows Server 2025 runners Chrome's random local port for a loopback connect sometimes fails with
// net::ERR_NO_BUFFER_SPACE, and the calibration page loses that request.
test('owner Chrome lets Windows choose its local TCP ports, with no later switch turning that back on', () => {
  const args = browserArguments('C:/profile', 'http://127.0.0.1:4000/');
  const disabled = args.filter(arg => arg.startsWith('--disable-features='));
  assert.equal(disabled.length, 1);
  assert.ok(disabled[0].slice('--disable-features='.length).split(',').includes('TcpPortRandomizationWin'));
});

// Bug: a web font request that hung held the calibration page's load event, so the page never showed and the test failed with
// 'Page not ready'. The shared launch rule fails every outside host at once, before any lookup.
test('owner Chrome fails every outside host at launch, as the panel\'s test Chrome does', () => {
  const args = browserArguments('C:/profile', 'about:blank');
  assert.ok(args.some(arg => arg.startsWith('--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1')));
});
