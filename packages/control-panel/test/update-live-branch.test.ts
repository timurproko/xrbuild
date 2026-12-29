import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { runUpdate, workspaceUpdateStatus } from '../src/update.ts';
import { mergeIntoWorkingCopy } from '../src/update-checkout.ts';
import { planWorkingCopy } from '../src/update-live.ts';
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
  assert.equal(result.title, 'Updated; workspace needs your choice');
  assert.match(result.repositoryLines.find(line => line.startsWith('Workspace'))!, /left as it is; origin\/main conflicts with your copies in shared\.txt/);
  assert.deepEqual(workspace.held, ['shared.txt']);
  assert.equal(workspace.recoveryBlock, undefined);
  assert.ok(f.lines.some(line => /conflicts with it in "shared\.txt"/.test(line)));
  const status = await workspaceUpdateStatus(dir, f.runner, f.core.checkout);
  assert.deepEqual(status.held, ['shared.txt']);
  // Checkpoint commits come often on a live branch; the held files stay named until the fetched default is merged.
  await write(f, 'mine.txt', 'Another checkpoint\n');
  git(dir, 'add', 'mine.txt'); git(dir, 'commit', '-qm', 'Checkpoint: more');
  assert.deepEqual((await workspaceUpdateStatus(dir, f.runner, f.core.checkout)).held, ['shared.txt']);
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

test('a project file clash on a branch with its own commits holds it without claiming a merge', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seedProjects(f);
  await write(f, 'mine.txt', 'Checkpoint\n');
  git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'Checkpoint: app work');
  await write(f, 'projects/app/clash.txt', 'x\nlocal\nz\n');
  await publish(f, { 'projects/app/clash.txt': 'x\nremote\nz\n' });
  const before = await snapshot(dir);
  const result = await update(f);
  assert.deepEqual(await snapshot(dir), before);
  const workspace = result.repositories.find(repo => repo.role === 'workspace')!;
  assert.deepEqual(workspace.held, ['projects/app/clash.txt']);
  assert.equal(workspace.merged, undefined);
  assert.equal(f.lines.some(line => /merged origin\/main into/.test(line)), false);
});

test('a staged project edit stays protected and the result line names the merge', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seedProjects(f);
  await write(f, 'mine.txt', 'Checkpoint\n');
  git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'Checkpoint: app work');
  await write(f, 'projects/app/edited.txt', 'a\nb\nc\nd\nE staged\n');
  git(dir, 'add', 'projects/app/edited.txt');
  await publish(f, { 'projects/app/edited.txt': 'A remote\nb\nc\nd\ne\n' });
  const result = await update(f);
  assert.equal(await read(f, 'projects/app/edited.txt'), 'a\nb\nc\nd\nE staged\n');
  assert.deepEqual(result.repositories.find(repo => repo.role === 'workspace')?.retained, ['projects/app/edited.txt']);
  assert.match(result.repositoryLines.find(line => line.startsWith('Workspace'))!, /^Workspace: merged origin\/main into ascendis\/live-2026-12-22, [0-9a-f]{7} → [0-9a-f]{7}/);
});

// XR2-446 answer outside_projects = merge: an edit outside projects/ that incoming also changed merges on different lines.
const seedPlugin = async (f: Fixture) => {
  await publish(f, { 'plugins/tracker/main.cs': 'a\nb\nc\nd\ne\n' });
  git(f.workspace.checkout, 'pull', '-q', '--ff-only');
  git(f.workspace.checkout, 'switch', '-q', '--track', '-c', topic, 'origin/main');
};

test('an uncommitted edit outside projects merges with the incoming change on other lines', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seedPlugin(f);
  await write(f, 'plugins/tracker/main.cs', 'a\nb\nc\nd\nE local\n');
  const target = await publish(f, { 'plugins/tracker/main.cs': 'A remote\nb\nc\nd\ne\n' });
  const result = await update(f);
  assert.equal(result.state, 'updated');
  assert.equal(f.workspace.head(), target);
  assert.equal(await read(f, 'plugins/tracker/main.cs'), 'A remote\nb\nc\nd\nE local\n');
  assert.equal(git(dir, 'status', '--porcelain'), 'M plugins/tracker/main.cs');
  assert.equal(git(dir, 'diff', '--', 'plugins/tracker/main.cs').includes('-e\n+E local'), true);
});

test('an uncommitted edit outside projects that clashes on the same lines holds the workspace', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seedPlugin(f);
  await write(f, 'plugins/tracker/main.cs', 'a\nb\nlocal\nd\ne\n');
  await publish(f, { 'plugins/tracker/main.cs': 'a\nb\nremote\nd\ne\n', 'shared.txt': 'two\n' });
  const before = await snapshot(dir);
  const result = await update(f);
  assert.deepEqual(await snapshot(dir), before);
  assert.deepEqual(result.repositories.find(repo => repo.role === 'workspace')?.held, ['plugins/tracker/main.cs']);
  assert.equal(await read(f, 'shared.txt'), 'one\n');
});

test('an untracked file or a deleted file at an incoming path outside projects holds the workspace instead of failing', async t => {
  for (const kind of ['untracked', 'deleted'] as const) await t.test(kind, async t => {
    const f = await fixture(t), dir = f.workspace.checkout;
    await seedPlugin(f);
    if (kind === 'deleted') await fs.rm(path.join(dir, 'plugins/tracker/main.cs'));
    else await write(f, 'plugins/tracker/new.cs', 'my own file\n');
    await publish(f, kind === 'deleted' ? { 'plugins/tracker/main.cs': 'a\nb\nc\nd\nE remote\n' } : { 'plugins/tracker/new.cs': 'incoming\n' });
    const before = await snapshot(dir);
    const result = await update(f);
    assert.equal(result.state, 'up-to-date');
    assert.deepEqual(await snapshot(dir), before);
    assert.deepEqual(result.repositories.find(repo => repo.role === 'workspace')?.held, [kind === 'deleted' ? 'plugins/tracker/main.cs' : 'plugins/tracker/new.cs']);
  });
});

test('a project file edited after the plan was made still receives the incoming change', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seedProjects(f);
  await write(f, 'projects/app/edited.txt', 'a\nb\nc\nd\nE local\n');
  const before = f.workspace.head(), target = await publish(f, { 'projects/app/edited.txt': 'A remote\nb\nc\nd\ne\n' });
  git(dir, 'fetch', '-q', 'origin');
  const plan = await planWorkingCopy(dir, f.runner, before, target);
  assert.deepEqual(plan.merges, ['projects/app/edited.txt']);
  await write(f, 'projects/app/edited.txt', 'a\nb\nC edited meanwhile\nd\nE local\n');
  const applied = await mergeIntoWorkingCopy(dir, f.runner, before, target, plan.merges, true);
  assert.deepEqual([applied.merged, applied.clashed], [['projects/app/edited.txt'], []]);
  assert.equal(await read(f, 'projects/app/edited.txt'), 'A remote\nb\nC edited meanwhile\nd\nE local\n');
  assert.deepEqual((await fs.readdir(path.join(dir, 'projects/app'))).sort(), ['clash.txt', 'edited.txt', 'unchanged.txt']);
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

// Review of XR2-446, finding 1: a staged edit outside projects/ takes the incoming lines in the index too, so committing it keeps them.
test('a staged edit outside projects merges with the incoming change in the index as well as the working copy', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seedPlugin(f);
  await write(f, 'plugins/tracker/main.cs', 'a\nb\nc\nd\nE local\n');
  git(dir, 'add', 'plugins/tracker/main.cs');
  await publish(f, { 'plugins/tracker/main.cs': 'A remote\nb\nc\nd\ne\n' });
  const result = await update(f);
  assert.equal(result.state, 'updated');
  assert.equal(await read(f, 'plugins/tracker/main.cs'), 'A remote\nb\nc\nd\nE local\n');
  assert.equal(git(dir, 'status', '--porcelain'), 'M  plugins/tracker/main.cs');
  assert.doesNotMatch(git(dir, 'diff', '--cached', '--', 'plugins/tracker/main.cs'), /^[-+]A remote/m);
  git(dir, 'commit', '-qm', 'Checkpoint: staged edit');
  assert.equal(git(dir, 'show', 'HEAD:plugins/tracker/main.cs'), 'A remote\nb\nc\nd\nE local');
});

test('a staged edit that clashes with the incoming change holds the workspace untouched', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seedPlugin(f);
  await write(f, 'plugins/tracker/main.cs', 'a\nb\nlocal\nd\ne\n');
  git(dir, 'add', 'plugins/tracker/main.cs');
  await publish(f, { 'plugins/tracker/main.cs': 'a\nb\nremote\nd\ne\n' });
  const before = await snapshot(dir);
  const result = await update(f);
  assert.deepEqual(await snapshot(dir), before);
  assert.deepEqual(result.repositories.find(repo => repo.role === 'workspace')?.held, ['plugins/tracker/main.cs']);
});

// Review of XR2-446, finding 2: owed merges are part of the checkout transaction, so a write that fails is redone by the next Update.
const failSecondMerge = (f: Fixture) => {
  let merges = 0;
  const runner: typeof f.runner = (args, cwd, options) => {
    if (args[0] === 'merge-file' && ++merges === 2) throw new Error('EPERM: operation not permitted, rename');
    return f.runner(args, cwd, options);
  };
  return runner;
};

test('a merge write that fails after the checkout is redone by the next Update', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seedPlugin(f);
  await write(f, 'plugins/tracker/main.cs', 'a\nb\nc\nd\nE local\n');
  const target = await publish(f, { 'plugins/tracker/main.cs': 'A remote\nb\nc\nd\ne\n' });
  await assert.rejects(runUpdate(dir, f.ctx, { core: f.core.checkout, git: failSecondMerge(f), rebuild: async () => [] }), /needs attention/);
  assert.equal(f.lines.some(line => /EPERM/.test(line)), true);
  assert.equal(await read(f, 'plugins/tracker/main.cs'), 'a\nb\nc\nd\nE local\n');
  await update(f);
  assert.equal(f.workspace.head(), target);
  assert.equal(await read(f, 'plugins/tracker/main.cs'), 'A remote\nb\nc\nd\nE local\n');
  assert.equal(git(dir, 'status', '--porcelain'), 'M plugins/tracker/main.cs');
});

test('a project file deleted after a failed merge write stays deleted when the Update resumes', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seedProjects(f);
  await write(f, 'projects/app/edited.txt', 'a\nb\nc\nd\nE local\n');
  await publish(f, { 'projects/app/edited.txt': 'A remote\nb\nc\nd\ne\n' });
  await assert.rejects(runUpdate(dir, f.ctx, { core: f.core.checkout, git: failSecondMerge(f), rebuild: async () => [] }), /needs attention/);
  assert.equal(f.lines.some(line => /EPERM/.test(line)), true);
  await fs.rm(path.join(dir, 'projects/app/edited.txt'));
  const result = await update(f);
  assert.notEqual(result.state, 'failed');
  await assert.rejects(fs.lstat(path.join(dir, 'projects/app/edited.txt')), { code: 'ENOENT' });
  assert.equal(git(dir, 'status', '--porcelain'), 'D projects/app/edited.txt');
});

// Review of XR2-446, finding 3: the plan's app_files = follow holds on the default branch, not only on a live branch.
const onDefaultBranch = async (f: Fixture) => {
  await publish(f, { 'projects/app/unchanged.txt': 'one\n', 'projects/app/edited.txt': 'a\nb\nc\nd\ne\n', 'projects/app/clash.txt': 'x\ny\nz\n' });
  git(f.workspace.checkout, 'pull', '-q', '--ff-only');
};

test('on the default branch an unchanged project file follows the incoming change and an edited one is merged', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await onDefaultBranch(f);
  await write(f, 'projects/app/edited.txt', 'a\nb\nc\nd\nE local\n');
  const target = await publish(f, { 'projects/app/unchanged.txt': 'two\n', 'projects/app/edited.txt': 'A remote\nb\nc\nd\ne\n' });
  const result = await update(f);
  assert.equal(result.state, 'updated');
  assert.equal(f.workspace.head(), target);
  assert.equal(await read(f, 'projects/app/unchanged.txt'), 'two\n');
  assert.equal(await read(f, 'projects/app/edited.txt'), 'A remote\nb\nc\nd\nE local\n');
  assert.equal(git(dir, 'status', '--porcelain'), 'M projects/app/edited.txt');
});

test('on the default branch a project file clash holds the workspace untouched', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await onDefaultBranch(f);
  await write(f, 'projects/app/clash.txt', 'x\nlocal\nz\n');
  await publish(f, { 'projects/app/clash.txt': 'x\nremote\nz\n' });
  const before = await snapshot(dir);
  const result = await update(f);
  assert.deepEqual(await snapshot(dir), before);
  assert.deepEqual(result.repositories.find(repo => repo.role === 'workspace')?.held, ['projects/app/clash.txt']);
});

// Review of XR2-446, round 3.
test('a failed merge write does not strand the journal when the person commits before the next Update', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seedPlugin(f);
  await write(f, 'plugins/tracker/main.cs', 'a\nb\nc\nd\nE local\n');
  const target = await publish(f, { 'plugins/tracker/main.cs': 'A remote\nb\nc\nd\ne\n' });
  await assert.rejects(runUpdate(dir, f.ctx, { core: f.core.checkout, git: failSecondMerge(f), rebuild: async () => [] }), /needs attention/);
  await write(f, 'notes.txt', 'checkpoint\n'); git(dir, 'add', 'notes.txt'); git(dir, 'commit', '-qm', 'Checkpoint: notes');
  await write(f, 'staged-later.txt', 'later\n'); git(dir, 'add', 'staged-later.txt');
  const result = await update(f);
  assert.notEqual(result.state, 'failed');
  assert.equal(await read(f, 'plugins/tracker/main.cs'), 'A remote\nb\nc\nd\nE local\n');
  assert.equal(git(dir, 'merge-base', '--is-ancestor', target, 'HEAD') === '', true);
  assert.deepEqual((await fs.readdir(path.join(dir, '.git'))).filter(name => name.startsWith('ds-update-checkout')), []);
});

test('on a default branch with unpushed commits a project edit next to them is not held', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await onDefaultBranch(f);
  await write(f, 'projects/app/edited.txt', 'A local\nb\nc\nd\ne\n');
  git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'local commit');
  await write(f, 'projects/app/edited.txt', 'A local\nB edit\nc\nd\ne\n');
  const before = await snapshot(dir);
  const result = await update(f);
  assert.equal(result.repositories.find(repo => repo.role === 'workspace')?.held, undefined);
  assert.deepEqual(await snapshot(dir), before);
});
