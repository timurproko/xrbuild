import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { heldContents, saveHeldBackup, verifyHeldBackup } from '../src/update-backup.ts';
import { fixture, git } from './helpers/update-fixture.ts';

test('the requested Update backup saves held copies without changing the real index', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  const before = f.workspace.head(), target = await f.workspace.publish('shared.txt', 'Remote revision\n');
  await fs.writeFile(path.join(dir, 'shared.txt'), 'Local revision\n');
  await fs.writeFile(path.join(dir, 'other.txt'), 'Staged local work\n');
  git(dir, 'add', 'other.txt');
  const index = path.resolve(dir, git(dir, 'rev-parse', '--git-path', 'index'));
  const originalIndex = await fs.readFile(index);
  const contents = await heldContents(dir, ['shared.txt']);
  const ref = await saveHeldBackup(dir, f.runner, { branch: 'main', before, target, files: ['shared.txt'], contents, defaultBranch: 'main' });
  assert.match(ref, /^refs\/xrb-update\/backup\/main-[0-9a-f]{12}$/);
  assert.equal(git(dir, 'show', `${ref}:shared.txt`), 'Local revision');
  assert.equal(git(dir, 'show', `${ref}:other.txt`), 'one');
  assert.equal(git(dir, 'show', '-s', '--format=%B', ref), `Update backup: 1 files before taking origin/main\n\nXrb-Update-Discarded: shared.txt\nXrb-Update-Target: ${target}`);
  assert.equal(f.workspace.head(), before);
  assert.deepEqual(await fs.readFile(index), originalIndex);
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Local revision\n');
  const commit = git(dir, 'rev-parse', ref);
  await verifyHeldBackup(dir, f.runner, { ref, commit, before, files: ['shared.txt'], contents });
  await fs.writeFile(path.join(dir, 'shared.txt'), 'Remote revision\n');
  await assert.rejects(verifyHeldBackup(dir, f.runner, { ref, commit, before, files: ['shared.txt'], contents }), /Held files changed/);
  git(dir, 'restore', `--source=${ref}`, '--worktree', '--', 'shared.txt');
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Local revision\n');
  assert.equal(f.workspace.head(), before);
  assert.deepEqual(await fs.readFile(index), originalIndex);
});

test('the requested Update backup refuses changed held files before writing a ref', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  const before = f.workspace.head(), target = await f.workspace.publish('shared.txt', 'Remote revision\n');
  await fs.writeFile(path.join(dir, 'shared.txt'), 'Local revision\n');
  const contents = await heldContents(dir, ['shared.txt']);
  await fs.writeFile(path.join(dir, 'shared.txt'), 'New local revision\n');
  await assert.rejects(saveHeldBackup(dir, f.runner, { branch: 'main', before, target, files: ['shared.txt'], contents, defaultBranch: 'main' }), /Held files changed/);
  assert.equal(git(dir, 'for-each-ref', '--format=%(refname)', 'refs/xrb-update/backup/'), '');
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'New local revision\n');
});

test('the requested Update backup refuses a ref that does not contain the held copy', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  const before = f.workspace.head();
  await fs.writeFile(path.join(dir, 'shared.txt'), 'Local revision\n');
  const contents = await heldContents(dir, ['shared.txt']);
  const tree = git(dir, 'rev-parse', 'HEAD^{tree}');
  const commit = git(dir, 'commit-tree', tree, '-p', before, '-m', 'Update backup');
  const ref = `refs/xrb-update/backup/main-${commit.slice(0, 12)}`;
  git(dir, 'update-ref', ref, commit);
  await assert.rejects(verifyHeldBackup(dir, f.runner, { ref, commit, before, files: ['shared.txt'], contents }), /does not match/);
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Local revision\n');
  assert.equal(f.workspace.head(), before);
});
