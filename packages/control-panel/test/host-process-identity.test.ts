import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { endProcessByIdentity, processSnapshot } from '../src/host-process.ts';

// A real disposable process: the start time the listing reports is the one the handle check accepts, and a different one is left alone.
test('a process is ended only through the start time the process list reported for it', { skip: process.platform !== 'win32' }, async () => {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  const pid = child.pid!;
  const exited = new Promise<void>(r => child.once('exit', () => r()));
  try {
    const rows = await processSnapshot();
    const row = rows?.find(r => r.pid === pid);
    assert.ok(row, 'the list shows the child');
    assert.equal(await endProcessByIdentity(pid, row.created + 1n), 'mismatch');
    assert.equal(child.exitCode, null, 'a process with another start time is still running');
    assert.equal(await endProcessByIdentity(pid, row.created), 'ended');
    await exited;
    assert.equal(await endProcessByIdentity(pid, row.created), 'gone');
  } finally { if (child.exitCode === null) child.kill(); }
});

// Another program holds a handle to a process that has ended: the process object outlives the process, so the list is read while it does.
test('an ended process that another program still holds a handle to is listed by no valid reading, and is reported ended (not failed) by its own start time', { skip: process.platform !== 'win32', timeout: 60_000 }, async () => {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  const pid = child.pid!;
  const exited = new Promise<void>(r => child.once('exit', () => r()));
  const holder = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$p = [Diagnostics.Process]::GetProcessById(${pid}); $null = $p.Handle; [Console]::Out.WriteLine('held'); [Console]::Out.Flush(); Start-Sleep -Seconds 50`], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  const holderGone = new Promise<void>(r => holder.once('exit', () => r()));
  const stopBoth = async () => {
    for (const c of [child, holder]) if (c.exitCode === null && c.signalCode === null) c.kill();
    await Promise.race([Promise.all([exited, holderGone]), new Promise(r => setTimeout(r, 10_000))]);
  };
  try {
    await new Promise<void>((resolve, reject) => { holder.stdout!.on('data', d => { if (String(d).includes('held')) resolve(); }); holder.once('exit', () => reject(new Error('the holder ended before it held the handle'))); });
    const live = await processSnapshot();
    assert.ok(live, 'the list was read while the process ran');
    const row = live.find(r => r.pid === pid);
    assert.ok(row, 'a live process is listed');
    child.kill(); await exited;
    assert.equal(holder.exitCode, null, 'the holder still holds the handle after the process ended');
    const after = await processSnapshot();
    assert.ok(after, 'the list is read again after the process ended (a failed reading is not absence)');
    assert.ok(!after.some(r => r.pid === pid), 'an ended process held open by another program is not listed');
    // The same lifetime: its handle is already signalled, so a failed termination still means it ended.
    assert.equal(await endProcessByIdentity(pid, row.created), 'ended');
    // Another start time is never this lifetime.
    assert.equal(await endProcessByIdentity(pid, row.created + 1n), 'mismatch');
  } finally { await stopBoth(); }
});

// A process that cannot be opened, so can neither be ended nor shown ended, is a failure and never an end.
test('a process that cannot be opened for ending is not reported ended', { skip: process.platform !== 'win32', timeout: 60_000 }, async () => {
  assert.equal(await endProcessByIdentity(4, 1n), 'error');
});
