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

// Another program holds a handle to a process that has ended: the list still shows it, and it is not running.
test('the process list keeps a live process and leaves out an ended one that another program still holds a handle to', { skip: process.platform !== 'win32', timeout: 60_000 }, async () => {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  const pid = child.pid!;
  const holder = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$p = [Diagnostics.Process]::GetProcessById(${pid}); $null = $p.Handle; [Console]::Out.WriteLine('held'); [Console]::Out.Flush(); Start-Sleep -Seconds 50`], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  try {
    await new Promise<void>((resolve, reject) => { holder.stdout!.on('data', d => { if (String(d).includes('held')) resolve(); }); holder.once('exit', () => reject(new Error('the holder ended before it held the handle'))); });
    assert.ok((await processSnapshot())?.some(r => r.pid === pid), 'a live process is listed');
    const exited = new Promise<void>(r => child.once('exit', () => r()));
    child.kill(); await exited;
    assert.ok(!(await processSnapshot())?.some(r => r.pid === pid), 'an ended process held open by another program is not listed');
  } finally { holder.kill(); if (child.exitCode === null) child.kill(); }
});
