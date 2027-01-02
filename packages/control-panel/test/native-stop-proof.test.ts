import assert from 'node:assert/strict';
import test from 'node:test';
import { orderlyStopProblems, scopedCloseRecorder, wireScopedCloseRecorder, type StopEvidence } from './native-stop-proof.ts';
import { runOperationFixture } from './run-operation.fixture.ts';

const clean: StopEvidence = { status: 200, idle: true, last: { exitCode: 0, forced: false }, kills: [{ pid: 7, force: false }], pid: 7, runningBefore: true };

test('an orderly Stop shows the 200 reply, a gentle close to this host and its unforced exit 0', () => {
  assert.deepEqual(orderlyStopProblems(clean), []);
});

test('a host that left on its own before Stop is not an orderly Stop', () => {
  assert.match(orderlyStopProblems({ ...clean, kills: [] }).join(), /no gentle close/);
  assert.match(orderlyStopProblems({ ...clean, kills: [{ pid: 8, force: false }] }).join(), /no gentle close/);
});

test('a host already closed before the explicit Stop is not evidence of an orderly Stop', () => {
  assert.match(orderlyStopProblems({ ...clean, runningBefore: false }).join(), /no longer running/);
});

test('a failed, forced or non-zero Stop is rejected', () => {
  assert.match(orderlyStopProblems({ ...clean, status: 500 }).join(), /answered 500/);
  assert.match(orderlyStopProblems({ ...clean, kills: [...clean.kills, { pid: 7, force: true }] }).join(), /by force/);
  assert.match(orderlyStopProblems({ ...clean, last: { exitCode: 1, forced: false } }).join(), /did not exit 0/);
  assert.match(orderlyStopProblems({ ...clean, last: { exitCode: 0, forced: true } }).join(), /forced exit/);
  assert.match(orderlyStopProblems({ ...clean, idle: false }).join(), /not idle/);
});

test('a close started by the runner itself after the client looked is not counted for the explicit Stop', async () => {
  const rec = scopedCloseRecorder();
  // The runner's own Stop starts before the explicit one reaches it; its close lands while the explicit Stop is in flight.
  const automatic = Promise.resolve().then(() => new Promise<void>(r => setTimeout(r, 5))).then(() => rec.record(7, false));
  await rec.within(async () => { await new Promise<void>(r => setTimeout(r, 20)); });
  await automatic;
  assert.deepEqual(rec.kills, []);
  assert.match(orderlyStopProblems({ ...clean, kills: rec.kills }).join(), /no gentle close/);
});

test('a close made in the explicit Stop\'s own async chain is counted', async () => {
  const rec = scopedCloseRecorder();
  await rec.within(async () => { await Promise.resolve(); await new Promise<void>(r => setTimeout(r, 1)); rec.record(7, false); });
  assert.deepEqual(rec.kills, [{ pid: 7, force: false }]);
  assert.deepEqual(orderlyStopProblems({ ...clean, kills: rec.kills }), []);
});

test('the wiring counts the close the real Stop route sends and not an independent close that lands while that Stop is pending', async t => {
  const f = await runOperationFixture(t), runner = f.panel.runner as any;
  const gate = () => { let open!: () => void; const done = new Promise<void>(r => { open = r; }); return { open, done }; };
  const bounded = <T>(p: Promise<T>) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('gate timed out')), 5000).unref())]);
  const entered = gate(), holdStop = gate(), startIndependent = gate(), received: Array<{ pid: number; force: boolean }> = [];
  runner.kill = async (pid: number, force: boolean) => { received.push({ pid, force }); };
  runner.stop = async () => { entered.open(); await holdStop.done; await runner.kill(4242, false); runner.s.phase = 'idle'; };
  const kills = wireScopedCloseRecorder(f.panel);
  runner.s = { ...runner.s, phase: 'running', projectId: 'desk' };
  // Running was observed above; now the runner's own work (an automatic close after a load error) is queued outside any Stop.
  const independent = startIndependent.done.then(() => runner.kill(4242, false));
  try {
    const stopping = f.client.request('POST', '/api/run/stop', {});
    await bounded(entered.done);
    startIndependent.open();
    await bounded(independent);
    assert.deepEqual(received, [{ pid: 4242, force: false }], 'the independent close reached the original kill while Stop was pending');
    assert.deepEqual(kills, [], 'it is not counted as the explicit Stop\'s close');
    holdStop.open();
    const stopped = await bounded(stopping);
    assert.equal(stopped.status, 200, JSON.stringify(stopped.json));
    assert.deepEqual(received, [{ pid: 4242, force: false }, { pid: 4242, force: false }], 'the route\'s own close is forwarded unchanged');
    assert.deepEqual(kills, [{ pid: 4242, force: false }], 'only the close the Stop route made is counted');
  } finally { startIndependent.open(); holdStop.open(); }
});
