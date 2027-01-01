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
