import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { afterRetention, awaitRetentionLock, readOwnedLock, takeOwnedLock } from '../src/owned-lock.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

async function scratch(t: test.TestContext) {
  return temporaryDirectory(t, { prefix: 'owned-lock' });
}

test('a lock appears with its owner already recorded and leaves no other file behind', async t => {
  const dir = await scratch(t), file = path.join(dir, 'operation.lock');
  const handle = await takeOwnedLock(file, 'check', () => {});
  try {
    assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).pid, process.pid);
    assert.deepEqual(await readOwnedLock(file).then(lock => lock.kind), 'active');
    assert.deepEqual(await fs.readdir(dir), ['operation.lock']);
  } finally { await handle.close(); await fs.unlink(file); }
});

test('a reader racing lock creation in another process sees an active lock, never an unreadable one', async t => {
  const dir = await scratch(t), rounds = 300;
  // The writer takes one new lock per round in a child process; the reader waits for each to appear and reads it.
  const script = `import path from 'node:path'; import {takeOwnedLock} from ${JSON.stringify(import.meta.resolve('../src/owned-lock.ts'))};
    const [dir, rounds] = process.argv.slice(1);
    for (let i = 0; i < Number(rounds); i++) await (await takeOwnedLock(path.join(dir, 'operation-' + i + '.lock'), 'check', () => {})).close();
    await new Promise(resolve => process.stdin.once('data', resolve));`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script, dir, String(rounds)], { stdio: ['pipe', 'ignore', 'inherit'] });
  const exited = new Promise(resolve => child.once('exit', resolve));
  onTeardown(t, async () => { child.stdin.end('\n'); await exited; });
  const seen: Record<string, number> = {};
  for (let i = 0; i < rounds; i++) {
    const file = path.join(dir, `operation-${i}.lock`), deadline = Date.now() + 10_000;
    let kind = 'none';
    while (kind === 'none' && Date.now() < deadline && child.exitCode === null) kind = (await readOwnedLock(file)).kind;
    seen[kind] = (seen[kind] ?? 0) + 1;
  }
  assert.deepEqual(seen, { active: rounds });
});

test('an empty or vanished lock file reads as unreadable or absent respectively', async t => {
  const dir = await scratch(t), file = path.join(dir, 'operation.lock');
  await fs.writeFile(file, '');
  assert.equal((await readOwnedLock(file)).kind, 'unknown', 'an empty lock is never mistaken for no lock');
  await fs.unlink(file);
  assert.equal((await readOwnedLock(file)).kind, 'none');
});

test('Windows producers wait through the delete-pending gap after a retention lock is released', { skip: process.platform !== 'win32' }, async t => {
  const dir = await scratch(t), file = path.join(dir, 'operation.lock');
  const text = JSON.stringify({ pid: process.pid, maintenance: 'retention' });
  await fs.writeFile(file, text);
  const read = fs.readFile, open = fs.open;
  let reads = 0, attempts = 0;
  const mock = t.mock.method(fs, 'readFile', async (...args: Parameters<typeof fs.readFile>) => {
    if (args[0] === file && ++reads === 2) {
      await fs.unlink(file);
      throw Object.assign(new Error('Lock is delete-pending'), { code: 'EPERM' });
    }
    return read(...args);
  });
  try {
    const lock = await afterRetention(file, async () => {
      if (++attempts === 2) throw Object.assign(new Error('Exclusive create still sees the deleting name'), { code: 'EEXIST' });
      return open(file, 'wx');
    }, { timeoutMs: 2000, pollMs: 5 });
    await lock.close(); await fs.unlink(file);
  } finally { mock.mock.restore(); }
  assert.equal(attempts, 3);
  assert.ok(reads >= 4, 'the producer rechecks the lock rather than assuming it is gone');
});

test('Windows lock read access errors remain bounded and never authorize removal', { skip: process.platform !== 'win32' }, async t => {
  const dir = await scratch(t), file = path.join(dir, 'operation.lock');
  await fs.writeFile(file, 'unknown owner');
  const read = fs.readFile;
  let reads = 0;
  const mock = t.mock.method(fs, 'readFile', async (...args: Parameters<typeof fs.readFile>) => {
    if (args[0] === file) {
      reads++;
      throw Object.assign(new Error('Lock read denied'), { code: 'EACCES' });
    }
    return read(...args);
  });
  try {
    await assert.rejects(afterRetention(file, () => fs.open(file, 'wx'), { timeoutMs: 100, pollMs: 5 }), { code: 'EEXIST' });
  } finally { mock.mock.restore(); }
  assert.ok(reads > 1, 'a brief Windows sharing violation is rechecked');
  assert.equal(await fs.readFile(file, 'utf8'), 'unknown owner');
});

test('a killed retention pass whose lock cannot be removed is waited on with the deadline, then refused, and the lock is kept', async t => {
  const posixRoot = process.platform !== 'win32' && process.getuid?.() === 0;
  if (posixRoot) { t.skip('root can remove a file from a read-only folder'); return; }
  const dir = await scratch(t), file = path.join(dir, 'build.lock');
  const dead = spawnSync(process.execPath, ['-e', '']).pid, text = JSON.stringify({ pid: dead, maintenance: 'retention' });
  const leftover = path.join(dir, 'operation.lock'), leftoverText = JSON.stringify({ pid: dead, started: new Date().toISOString() });
  await fs.writeFile(file, text); await fs.writeFile(leftover, leftoverText);
  // Removal fails persistently: on Windows another process holds the file open without delete sharing; elsewhere the
  // folder is read-only.
  if (process.platform === 'win32') {
    const hold = `$h = $args | ForEach-Object { [System.IO.File]::Open($_, 'Open', 'Read', 'Read') }; Write-Output READY; [Console]::ReadLine() | Out-Null; $h | ForEach-Object { $_.Dispose() }`;
    const holder = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `& {${hold}}`, file, leftover], { stdio: ['pipe', 'pipe', 'inherit'] });
    const exited = once(holder, 'exit');
    onTeardown(t, async () => { if (holder.exitCode === null) { holder.stdin.end('\n'); await exited; } });
    assert.match(String((await once(holder.stdout, 'data'))[0]), /READY/);
  } else {
    await fs.chmod(dir, 0o555);
    onTeardown(t, () => fs.chmod(dir, 0o755));
  }
  await assert.rejects(fs.unlink(file), 'the fixture makes removal fail');
  const bounded = <T>(work: Promise<T>) => Promise.race([work, new Promise<'still waiting'>(resolve => setTimeout(() => resolve('still waiting'), 5000))]);
  const start = Date.now();
  assert.equal(await bounded(awaitRetentionLock(file, { timeoutMs: 100, pollMs: 10 })), 'other');
  assert.ok(Date.now() - start >= 100, 'it waited for the deadline instead of giving up at once');
  const create = () => fs.open(file, 'wx');
  assert.equal(await bounded(afterRetention(file, create, { timeoutMs: 100, pollMs: 10 }).then(() => 'opened', (error: NodeJS.ErrnoException) => error.code)), 'EEXIST');
  assert.equal(await fs.readFile(file, 'utf8'), text, 'the lock is kept');
  // An ordinary leftover from a killed operation that cannot be removed is the named lock refusal, not a raw error.
  const lines: string[] = [];
  await assert.rejects(takeOwnedLock(leftover, 'check', line => lines.push(line)), /An unreadable lock blocks Rebuild/);
  assert.match(lines.join('\n'), /delete .*operation\.lock/);
  assert.equal(await fs.readFile(leftover, 'utf8'), leftoverText, 'the leftover is kept');
});
