import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { readOwnedLock, takeOwnedLock } from '../src/owned-lock.ts';

async function scratch(t: test.TestContext) {
  const root = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts');
  await fs.mkdir(root, { recursive: true });
  const dir = await fs.mkdtemp(path.join(root, 'owned-lock-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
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
  t.after(async () => { child.stdin.end('\n'); await exited; });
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
