import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { spawnSync } from 'node:child_process';
import { acquireHostBuildLock } from '../src/host-build-lock.ts';
import { hostCachePaths, rebuildHost } from '../src/host-build.ts';
import { rebuildHostInWorker } from '../src/host-build-worker.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'host-lock' });
  return { root, file: path.join(root, '.app-host-build.lock') };
}

test('a dead legacy builder lock is reclaimed automatically; the new live generation blocks a second builder', async t => {
  const f = await fixture(t), dead = spawnSync(process.execPath, ['-e', ''], { encoding: 'utf8', windowsHide: true }).pid;
  await fs.writeFile(f.file, JSON.stringify({ pid: dead, started: new Date().toISOString() }));
  const lines: string[] = [], release = await acquireHostBuildLock(f.file, line => lines.push(line));
  try {
    assert.match(lines.join('\n'), /Recovered stale host rebuild lock/);
    const record = JSON.parse(await fs.readFile(f.file, 'utf8'));
    assert.equal(record.pid, process.pid); assert.ok(record.token);
    await assert.rejects(acquireHostBuildLock(f.file, () => {}), /already running/);
  } finally { await release(); }
  await assert.rejects(fs.access(f.file));
});

test('a lock its live owner has created but not yet written is reported as a running builder, not an invalid lock', async t => {
  const f = await fixture(t);
  // The owner's exclusive create and its write are two steps: a contender can open the lock between them and read nothing.
  const owner = await fs.open(f.file, 'wx', 0o600);
  const written = new Promise<void>(resolve => setTimeout(() => { void owner.writeFile(JSON.stringify({ version: 1, pid: process.pid, token: 'owner' })).then(() => resolve()); }, 800));
  try {
    await assert.rejects(acquireHostBuildLock(f.file, () => {}), /already running/);
  } finally { await written; await owner.close(); }
  assert.equal(JSON.parse(await fs.readFile(f.file, 'utf8')).token, 'owner', 'the owner keeps its lock');
});

test('an empty lock that stays empty is preserved and refused once it is no longer new', async t => {
  const f = await fixture(t);
  await fs.writeFile(f.file, '');
  const old = new Date(Date.now() - 60_000); await fs.utimes(f.file, old, old);
  await assert.rejects(acquireHostBuildLock(f.file, () => {}), /no valid owner/);
  assert.equal(await fs.readFile(f.file, 'utf8'), '');
});

test('malformed, oversized, linked and unknown owner locks are preserved', async t => {
  const f = await fixture(t);
  for (const raw of ['{}', '{', 'x'.repeat(4097), JSON.stringify({ pid: process.pid, birth: 'unknown' })]) {
    await fs.writeFile(f.file, raw);
    await assert.rejects(acquireHostBuildLock(f.file, () => {}), /owner|oversized|unsafe/);
    assert.equal(await fs.readFile(f.file, 'utf8'), raw);
  }
  await fs.writeFile(f.file, JSON.stringify({ pid: process.pid }));
  await fs.link(f.file, path.join(f.root, 'alias'));
  await assert.rejects(acquireHostBuildLock(f.file, () => {}), /unsafe/);
  assert.equal((await fs.stat(f.file)).nlink, 2);
});

test('a replacement owner appearing during liveness checks is never removed', async t => {
  const f = await fixture(t), live = JSON.stringify({ pid: process.pid, token: 'new-owner' });
  await fs.writeFile(f.file, JSON.stringify({ pid: 12345 }));
  await assert.rejects(acquireHostBuildLock(f.file, () => {}, async () => {
    await fs.unlink(f.file); await fs.writeFile(f.file, live); return false;
  }), /changed during recovery/);
  assert.equal(await fs.readFile(f.file, 'utf8'), live);
  assert.deepEqual(await fs.readdir(f.root), ['.app-host-build.lock'], 'recovery claim is cleaned without removing replacement');
});

test('a recovered build that fails later still releases its lock and records failure', async t => {
  const f = await fixture(t), core = path.join(f.root, 'core'), workspace = path.join(f.root, 'workspace');
  await fs.mkdir(path.join(core, 'native/host'), { recursive: true });
  await fs.writeFile(path.join(core, 'native/host/CMakeLists.txt'), 'fixture, never compiled');
  await assert.rejects(rebuildHost(core, workspace, { line() {}, async run() { throw new Error('fixture compiler failure'); } }, { cmake: process.execPath, generator: 'Fixture', coreOnly: true }), /fixture compiler failure/);
  const hp = hostCachePaths(core, workspace);
  await assert.rejects(fs.access(path.join(hp.stateRoot, '.app-host-build.lock')));
  assert.equal(JSON.parse(await fs.readFile(path.join(hp.stateRoot, '.app-host-build.json'), 'utf8')).status, 'failed');
});

test('panel native builds run in a cancellable IPC worker rather than owning locks in the panel process', async t => {
  const f = await fixture(t), calls: unknown[] = [];
  await rebuildHostInWorker(f.root, path.join(f.root, 'workspace'), { line() {}, async run(command, args, options) { calls.push({ command, args, options }); } }, { coreOnly: true });
  const call = calls[0] as { command: string; args: string[]; options: { cancellation: string } };
  assert.equal(call.command, process.execPath);
  assert.match(call.args[0], /host-build-worker\.ts$/);
  assert.equal(call.options.cancellation, 'ipc');
});

test('two builders racing for one lock: exactly one wins and the lock is never visible without its owner', async t => {
  const f = await fixture(t);
  const racers = await Promise.allSettled(Array.from({ length: 6 }, () => acquireHostBuildLock(f.file, () => {})));
  const winners = racers.filter(result => result.status === 'fulfilled');
  assert.equal(winners.length, 1);
  assert.equal(JSON.parse(await fs.readFile(f.file, 'utf8')).pid, process.pid);
  for (const loser of racers.filter(result => result.status === 'rejected')) assert.match(String(loser.reason), /already running/);
  await (winners[0] as PromiseFulfilledResult<() => Promise<void>>).value();
});
