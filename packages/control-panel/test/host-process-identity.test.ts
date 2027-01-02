import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { endProcessByIdentity, endProcessScript, processSnapshot, runEndScript } from '../src/host-process.ts';

// A real disposable process: the start time the listing reports is the one the handle check accepts, and a different one is left alone.
test('a process is ended only through the start time the process list reported for it', { skip: process.platform !== 'win32' }, async () => {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  const pid = child.pid!;
  const exited = new Promise<void>(r => child.once('exit', () => r()));
  try {
    const rows = await processSnapshot();
    const row = rows?.find(r => r.pid === pid);
    assert.ok(row, 'the list shows the child');
    assert.equal(await endProcessByIdentity(pid, row.created + 1n, 20_000), 'mismatch');
    assert.equal(child.exitCode, null, 'a process with another start time is still running');
    assert.equal(await endProcessByIdentity(pid, row.created, 20_000), 'ended');
    await exited;
    assert.equal(await endProcessByIdentity(pid, row.created, 20_000), 'gone');
  } finally { if (child.exitCode === null) child.kill(); }
});

const sleeper = () => spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });

/** A disposable child with an exit promise that also fails on a spawn error, and a reap that ends it and fails by name if it is not gone. */
function owned(name: string, child: ChildProcess) {
  const exited = new Promise<void>((resolve, reject) => { child.once('exit', () => resolve()); child.once('error', error => reject(new Error(`${name} could not run: ${error.message}`))); });
  exited.catch(() => {});
  const reap = async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    let timer: NodeJS.Timeout | undefined;
    try { await Promise.race([exited, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error(`${name} (pid ${child.pid}) did not exit`)), 10_000); })]); }
    finally { clearTimeout(timer); }
  };
  return { child, exited, reap };
}

// Another program holds a handle to a process that has ended: the process object outlives the process, so the list is read while it does.
test('an ended process that another program still holds a handle to is not listed, and is reported ended (not failed) by its own start time', { skip: process.platform !== 'win32', timeout: 60_000 }, async () => {
  const target = owned('the target process', sleeper());
  const pid = target.child.pid!;
  const holder = owned('the handle holder', spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$p = [Diagnostics.Process]::GetProcessById(${pid}); $null = $p.Handle; [Console]::Out.WriteLine('held'); [Console]::Out.Flush(); Start-Sleep -Seconds 50`], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }));
  let failure: unknown;
  try {
    await new Promise<void>((resolve, reject) => { holder.child.stdout!.on('data', d => { if (String(d).includes('held')) resolve(); }); holder.exited.then(() => reject(new Error('the holder ended before it held the handle')), reject); });
    const live = await processSnapshot();
    assert.ok(live, 'the list was read while the process ran');
    const row = live.find(r => r.pid === pid);
    assert.ok(row, 'a live process is listed');
    // A failed termination of a live lifetime is not an end.
    assert.equal(await runEndScript(endProcessScript(pid, row.created, 20_000, '$false'), 20_000), 'error');
    assert.equal(target.child.exitCode, null, 'the process is still running after the failed termination');
    target.child.kill(); await target.exited;
    assert.equal(holder.child.exitCode, null, 'the holder still holds the handle after the process ended');
    const after = await processSnapshot();
    assert.ok(after, 'the list is read again after the process ended (a failed reading is not absence)');
    assert.ok(!after.some(r => r.pid === pid), 'an ended process held open by another program is not listed');
    // The same lifetime, already signalled: a failed termination still means it ended.
    assert.equal(await runEndScript(endProcessScript(pid, row.created, 20_000, '$false'), 20_000), 'ended');
    assert.equal(await endProcessByIdentity(pid, row.created, 20_000), 'ended');
    // Another start time is never this lifetime.
    assert.equal(await endProcessByIdentity(pid, row.created + 1n, 20_000), 'mismatch');
  } catch (error) { failure = error; }
  const reaped = await Promise.allSettled([target.reap(), holder.reap()]);
  const leftovers = reaped.flatMap(r => r.status === 'rejected' ? [String((r.reason as Error).message)] : []);
  if (failure) throw failure;
  assert.deepEqual(leftovers, [], 'both disposable processes exited');
});

// A process that cannot be opened at all (a protected system process), so can neither be ended nor shown ended, is a failure and never an end.
test('a process that cannot be opened for ending is not reported ended', { skip: process.platform !== 'win32', timeout: 60_000 }, async () => {
  assert.equal(await endProcessByIdentity(4, 1n), 'error');
});
