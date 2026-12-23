import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { runUpdate, workspaceUpdateStatus } from '../src/update.ts';
import { fixture, git, snapshot } from './helpers/update-fixture.ts';

type Fixture = Awaited<ReturnType<typeof fixture>>;
const topic = 'ascendis/live-2026-12-22';

// XR2-445 part 1: Update brings the fetched default into the live branch instead of leaving it behind.
const publish = async (f: Fixture, files: Record<string, string>) => {
  const dir = f.workspace.publisher;
  for (const [file, text] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await fs.writeFile(path.join(dir, file), text);
  }
  git(dir, 'add', '.'); git(dir, 'commit', '-qm', `change ${Object.keys(files).join(', ')}`); git(dir, 'push', '-q', 'origin', 'HEAD:main');
  return git(dir, 'rev-parse', 'HEAD');
};
const write = (f: Fixture, file: string, text: string) => fs.mkdir(path.dirname(path.join(f.workspace.checkout, file)), { recursive: true })
  .then(() => fs.writeFile(path.join(f.workspace.checkout, file), text));
const read = (f: Fixture, file: string) => fs.readFile(path.join(f.workspace.checkout, file), 'utf8');
const update = (f: Fixture) => runUpdate(f.workspace.checkout, f.ctx, { core: f.core.checkout, git: f.runner, rebuild: async () => [] });
// A project the workspace already tracks, as the crew's app code is.
const seedProjects = async (f: Fixture) => {
  await publish(f, { 'projects/app/unchanged.txt': 'one\n', 'projects/app/edited.txt': 'a\nb\nc\nd\ne\n', 'projects/app/clash.txt': 'x\ny\nz\n' });
  git(f.workspace.checkout, 'pull', '-q', '--ff-only');
  git(f.workspace.checkout, 'switch', '-q', '--track', '-c', topic, 'origin/main');
};

test('a branch with no commits of its own moves up to the fetched default and keeps its name, tracking and uncommitted work', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  git(dir, 'switch', '-q', '--track', '-c', topic, 'origin/main');
  await write(f, 'other.txt', 'Local edit\n');
  await write(f, 'draft.txt', 'Untracked draft\n');
  const target = await publish(f, { 'shared.txt': 'two\n' });
  const result = await update(f);
  assert.equal(result.state, 'updated');
  assert.equal(git(dir, 'symbolic-ref', 'HEAD'), `refs/heads/${topic}`);
  assert.equal(f.workspace.head(), target);
  assert.equal(git(dir, 'config', '--get', `branch.${topic}.merge`), 'refs/heads/main');
  assert.equal(await read(f, 'shared.txt'), 'two\n');
  assert.equal(await read(f, 'other.txt'), 'Local edit\n');
  assert.equal(await read(f, 'draft.txt'), 'Untracked draft\n');
  assert.equal(result.repositories.find(repo => repo.role === 'workspace')?.merged, undefined);
});

test('a branch with checkpoint commits gets a merge commit and keeps uncommitted, staged and untracked work', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  git(dir, 'switch', '-qc', topic);
  await write(f, 'mine.txt', 'Checkpoint\n');
  git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'Checkpoint: app work');
  const own = f.workspace.head();
  await write(f, 'other.txt', 'Unstaged edit\n');
  await write(f, 'staged.txt', 'Staged\n'); git(dir, 'add', 'staged.txt');
  await write(f, 'draft.txt', 'Untracked draft\n');
  const target = await publish(f, { 'shared.txt': 'two\n' });
  const result = await update(f);
  assert.equal(result.state, 'updated');
  assert.equal(git(dir, 'symbolic-ref', 'HEAD'), `refs/heads/${topic}`);
  assert.equal(git(dir, 'rev-list', '--parents', '-n1', 'HEAD').split(' ').slice(1).join(' '), `${own} ${target}`);
  assert.equal(git(dir, 'log', '-1', '--format=%s'), `Merge origin/main into ${topic}`);
  assert.equal(await read(f, 'shared.txt'), 'two\n');
  assert.equal(await read(f, 'mine.txt'), 'Checkpoint\n');
  assert.equal(await read(f, 'other.txt'), 'Unstaged edit\n');
  assert.equal(await read(f, 'draft.txt'), 'Untracked draft\n');
  assert.equal(git(dir, 'status', '--porcelain'), 'M other.txt\nA  staged.txt\n?? draft.txt');
  assert.equal(git(dir, 'stash', 'list'), '');
  assert.equal(result.repositories.find(repo => repo.role === 'workspace')?.merged?.branch, topic);
});

test('a clean branch fully inside the default still returns to the default branch', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  git(dir, 'switch', '-qc', topic);
  const target = await publish(f, { 'shared.txt': 'two\n' });
  await update(f);
  assert.equal(git(dir, 'symbolic-ref', 'HEAD'), 'refs/heads/main');
  assert.equal(f.workspace.head(), target);
});

test('a conflicting branch commit writes nothing to the workspace, still updates core and names the files', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  git(dir, 'switch', '-qc', topic);
  await write(f, 'shared.txt', 'mine\n');
  git(dir, 'commit', '-qam', 'Checkpoint: shared');
  await write(f, 'draft.txt', 'Untracked draft\n');
  await publish(f, { 'shared.txt': 'theirs\n' });
  const coreTarget = await f.core.publish('other.txt', 'core change\n');
  const before = await snapshot(dir);
  const result = await update(f);
  assert.deepEqual(await snapshot(dir), before);
  assert.equal(f.core.head(), coreTarget);
  const workspace = result.repositories.find(repo => repo.role === 'workspace')!;
  assert.equal(workspace.state, 'up-to-date');
  assert.deepEqual(workspace.held, ['shared.txt']);
  assert.equal(workspace.recoveryBlock, undefined);
  assert.ok(f.lines.some(line => /conflicts with it in "shared\.txt"/.test(line)));
  const status = await workspaceUpdateStatus(dir, f.runner, f.core.checkout);
  assert.deepEqual(status.held, ['shared.txt']);
  assert.equal(await read(f, 'draft.txt'), 'Untracked draft\n');
});

test('project files take incoming changes unless the person changed them; a file both changed is merged into the working copy', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seedProjects(f);
  await write(f, 'projects/app/edited.txt', 'a\nb\nc\nd\nE local\n');
  await write(f, 'draft.txt', 'Untracked draft\n');
  const target = await publish(f, { 'projects/app/unchanged.txt': 'two\n', 'projects/app/edited.txt': 'A remote\nb\nc\nd\ne\n', 'projects/app/new.txt': 'new\n' });
  const result = await update(f);
  assert.equal(result.state, 'updated');
  assert.equal(await read(f, 'projects/app/unchanged.txt'), 'two\n');
  assert.equal(await read(f, 'projects/app/new.txt'), 'new\n');
  assert.equal(await read(f, 'projects/app/edited.txt'), 'A remote\nb\nc\nd\nE local\n');
  assert.equal(f.workspace.head(), target);
  assert.equal(git(dir, 'status', '--porcelain'), 'M projects/app/edited.txt\n?? draft.txt');
  assert.equal(git(dir, 'diff', '--', 'projects/app/edited.txt').includes('-e\n+E local'), true);
  assert.equal(result.repositories.find(repo => repo.role === 'workspace')?.retained?.length ?? 0, 0);
});

test('a project file both sides changed on the same lines holds the workspace untouched', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seedProjects(f);
  await write(f, 'projects/app/clash.txt', 'x\nlocal\nz\n');
  await publish(f, { 'projects/app/unchanged.txt': 'two\n', 'projects/app/clash.txt': 'x\nremote\nz\n' });
  const before = await snapshot(dir);
  const result = await update(f);
  assert.deepEqual(await snapshot(dir), before);
  assert.deepEqual(result.repositories.find(repo => repo.role === 'workspace')?.held, ['projects/app/clash.txt']);
  assert.equal(await read(f, 'projects/app/unchanged.txt'), 'one\n');
  assert.equal(await read(f, 'projects/app/clash.txt'), 'x\nlocal\nz\n');
});

test('an untracked project that collides with an incoming one, config and a deliberate deletion stay protected', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seedProjects(f);
  await write(f, 'projects/mine/app.txt', 'My own project\n');
  await write(f, 'projects/other/app.txt', 'Untracked collision\n');
  await fs.rm(path.join(dir, 'projects/app/unchanged.txt'));
  const target = await publish(f, { 'projects/other/app.txt': 'incoming\n', 'projects/app/unchanged.txt': 'two\n', 'config/settings.json': '{}\n', 'shared.txt': 'two\n' });
  const result = await update(f);
  assert.equal(result.state, 'updated');
  assert.equal(f.workspace.head(), target);
  assert.equal(await read(f, 'projects/other/app.txt'), 'Untracked collision\n');
  assert.equal(await read(f, 'projects/mine/app.txt'), 'My own project\n');
  await assert.rejects(read(f, 'projects/app/unchanged.txt'));
  assert.equal(await read(f, 'shared.txt'), 'two\n');
  assert.deepEqual([...result.repositories.find(repo => repo.role === 'workspace')!.retained!].sort(), ['config/settings.json', 'projects/app/unchanged.txt', 'projects/other/app.txt']);
});
