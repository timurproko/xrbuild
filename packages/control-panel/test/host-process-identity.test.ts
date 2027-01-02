import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { endProcessByIdentity, endProcessScript, processSnapshot } from '../src/host-process.ts';

const sleeper = () => spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });

/** A disposable child. Its kill-and-join is idempotent and registered with the test's own teardown as soon as the child exists, so a test timeout or cancellation ends and joins it too. */
function owned(t: TestContext, name: string, child: ChildProcess) {
  const exited = new Promise<void>((resolve, reject) => { child.once('exit', () => resolve()); child.once('error', error => reject(new Error(`${name} could not run: ${error.message}`))); });
  exited.catch(() => {});
  const within = async (ms: number, what: string) => {
    let timer: NodeJS.Timeout | undefined;
    try { await Promise.race([exited, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error(`${name} (pid ${child.pid}) ${what}`)), ms); })]); }
    finally { clearTimeout(timer); }
  };
  let reaping: Promise<void> | undefined;
  const reap = () => reaping ??= (async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await within(10_000, 'did not exit');
  })();
  /** Only watches: fails by name if the process has not exited by itself within the bound. */
  const exitsWithin = (ms: number) => within(ms, 'was still running after it was reported ended');
  t.after(() => reap());
  return { child, exited, reap, exitsWithin };
}

/** Runs the test body, then always reaps every owned child; an unconfirmed exit is reported beside the body's own failure. */
async function withOwned(children: Array<{ reap: () => Promise<void> }>, body: () => Promise<void>) {
  let failure: unknown;
  try { await body(); } catch (error) { failure = error; }
  const reaped = await Promise.allSettled(children.map(c => c.reap()));
  const leftovers = reaped.flatMap(r => r.status === 'rejected' ? [String((r.reason as Error).message)] : []);
  if (failure && leftovers.length) throw new Error(`${(failure as Error).message ?? failure}; also unconfirmed: ${leftovers.join('; ')}`, { cause: failure });
  if (failure) throw failure;
  assert.deepEqual(leftovers, [], 'every disposable process exited');
}

/** Runs the end script itself, so a PowerShell that failed to start, timed out or printed nothing is not mistaken for the branch the test means. */
function scriptAnswer(script: string): Promise<string> {
  return new Promise((resolve, reject) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 30_000 }, (error, stdout) => {
    if (error) reject(new Error(`the end script did not run to an answer: ${error.message}`)); else resolve(String(stdout).trim());
  }));
}

// A real disposable process: the start time the listing reports is the one the handle check accepts, and a different one is left alone.
test('a process is ended only through the start time the process list reported for it', { skip: process.platform !== 'win32', timeout: 60_000 }, async (t) => {
  const target = owned(t, 'the target process', sleeper());
  const pid = target.child.pid!;
  await withOwned([target], async () => {
    const rows = await processSnapshot();
    const row = rows?.find(r => r.pid === pid);
    assert.ok(row, 'the list shows the child');
    assert.equal(await endProcessByIdentity(pid, row.created + 1n, 20_000), 'mismatch');
    assert.equal(target.child.exitCode, null, 'a process with another start time is still running');
    assert.equal(await endProcessByIdentity(pid, row.created, 20_000), 'ended');
    await target.exitsWithin(10_000);
    assert.equal(await endProcessByIdentity(pid, row.created, 20_000), 'gone');
  });
});

// Another program holds a handle to a process that has ended: the process object outlives the process, so the list is read while it does.
test('an ended process that another program still holds a handle to is not listed, and is reported ended (not failed) by its own start time', { skip: process.platform !== 'win32', timeout: 90_000 }, async (t) => {
  const target = owned(t, 'the target process', sleeper());
  const pid = target.child.pid!;
  // The holder lives until it is ended (its stdin stays open), so it outlasts every observation below.
  const holder = owned(t, 'the handle holder', spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$p = [Diagnostics.Process]::GetProcessById(${pid}); $null = $p.Handle; [Console]::Out.WriteLine('held'); [Console]::Out.Flush(); [void][Console]::In.ReadLine()`], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }));
  await withOwned([target, holder], async () => {
    let seen = '';
    await Promise.race([
      new Promise<void>(resolve => { holder.child.stdout!.on('data', d => { seen += String(d); if (seen.includes('held')) resolve(); }); }),
      holder.exited.then(() => { throw new Error('the holder ended before it held the handle'); }),
      new Promise<never>((_, no) => setTimeout(() => no(new Error('the holder did not hold the handle in time')), 30_000).unref()),
    ]);
    const live = await processSnapshot();
    assert.ok(live, 'the list was read while the process ran');
    const row = live.find(r => r.pid === pid);
    assert.ok(row, 'a live process is listed');
    // A failed termination of a live lifetime is not an end: the script ran and reached its 'error' answer.
    assert.equal(await scriptAnswer(endProcessScript(pid, row.created, 20_000, true)), 'error');
    assert.equal(target.child.exitCode, null, 'the process is still running after the failed termination');
    await target.reap();
    assert.equal(holder.child.exitCode, null, 'the holder still holds the handle after the process ended');
    const after = await processSnapshot();
    assert.ok(after, 'the list is read again after the process ended (a failed reading is not absence)');
    assert.ok(!after.some(r => r.pid === pid), 'an ended process held open by another program is not listed');
    // The same lifetime, already signalled: a failed termination still means it ended.
    assert.equal(await scriptAnswer(endProcessScript(pid, row.created, 20_000, true)), 'ended');
    assert.equal(await endProcessByIdentity(pid, row.created, 20_000), 'ended');
    // Another start time is never this lifetime.
    assert.equal(await endProcessByIdentity(pid, row.created + 1n, 20_000), 'mismatch');
  });
});

// A process that cannot be opened at all (a protected system process), so can neither be ended nor shown ended, is a failure and never an end.
test('a process that cannot be opened for ending is not reported ended', { skip: process.platform !== 'win32', timeout: 60_000 }, async () => {
  assert.equal(await endProcessByIdentity(4, 1n), 'error');
});
