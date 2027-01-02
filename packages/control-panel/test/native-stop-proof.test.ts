import assert from 'node:assert/strict';
import test from 'node:test';
import { orderlyStopProblems, scopedCloseRecorder, type StopEvidence } from './native-stop-proof.ts';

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
