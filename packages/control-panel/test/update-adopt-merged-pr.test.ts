import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fastForward, runUpdate, runUpdateCommand, WORKSPACE_MARKER, type GitRunner } from '../src/update.ts';
import { checkoutFetchedCommit } from '../src/update-checkout.ts';
import type { Reach } from '../src/update-adopt.ts';
import { fixture, git } from './helpers/update-fixture.ts';

type Fixture = Awaited<ReturnType<typeof fixture>>;
// Intent (XR2-811, part update-adopts-merged-prs): Update stops refusing when local commits were already squash-merged through
// a pull request, the shape of .xrbuild pull request 127: local commits sit in the pull request head, main holds a squash of it.
const topic = 'ascendis/live-2026-12-28';
const file = 'projects/app/edited.txt';
const base = 'a\nb\nc\nd\ne\n';
const backupOf = (before: string, branch = 'main') => `refs/xrb-update/backup/${branch}-${before.slice(0, 12)}`;

const write = (f: Fixture, name: string, text: string) => fs.mkdir(path.dirname(path.join(f.workspace.checkout, name)), { recursive: true })
  .then(() => fs.writeFile(path.join(f.workspace.checkout, name), text));
const read = (f: Fixture, name: string) => fs.readFile(path.join(f.workspace.checkout, name), 'utf8');
const commit = async (f: Fixture, name: string, text: string, message: string) => {
  await write(f, name, text); git(f.workspace.checkout, 'add', '.'); git(f.workspace.checkout, 'commit', '-qm', message);
  return git(f.workspace.checkout, 'rev-parse', 'HEAD');
};
const update = (f: Fixture) => runUpdate(f.workspace.checkout, f.ctx, { core: f.core.checkout, git: f.runner, rebuild: async () => [] });
const forward = (f: Fixture, reach?: Reach, runner: GitRunner = f.runner) => fastForward(f.workspace.checkout, f.ctx, { role: 'workspace', lfs: 'required', marker: WORKSPACE_MARKER, git: runner, reach });

const seed = async (f: Fixture, branch?: string) => {
  const dir = f.workspace.publisher;
  await fs.mkdir(path.join(dir, 'projects/app'), { recursive: true });
  await fs.writeFile(path.join(dir, file), base);
  git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'app'); git(dir, 'push', '-q', 'origin', 'HEAD:main');
  git(f.workspace.checkout, 'pull', '-q', '--ff-only');
  if (branch) git(f.workspace.checkout, 'switch', '-q', '--track', '-c', branch, 'origin/main');
};
/** The pull request: its head holds `ahead` (what the person committed) plus optional later commits; main gets one squash of it. */
const squash = async (f: Fixture, options: { later?: boolean; subject?: string; pull?: number; altered?: boolean } = {}) => {
  const dir = f.workspace.checkout, pull = options.pull ?? 127, current = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD');
  if (options.later) {
    git(dir, 'switch', '-qc', 'pr-later');
    await commit(f, file, (await read(f, file)).replace('e\n', 'E-later\n'), 'later commit on the pull request');
  }
  git(dir, 'push', '-q', 'origin', `HEAD:refs/pull/${pull}/head`);
  if (options.later) { git(dir, 'switch', '-q', current); git(dir, 'branch', '-qD', 'pr-later'); }
  const pub = f.workspace.publisher;
  git(pub, 'pull', '-q', '--ff-only', 'origin', 'main'); git(pub, 'fetch', '-q', 'origin', `refs/pull/${pull}/head`);
  git(pub, 'merge', '--squash', 'FETCH_HEAD');
  if (options.altered) await fs.writeFile(path.join(pub, file), 'a\nOTHER\nc\nd\ne\n');
  git(pub, 'add', '.'); git(pub, 'commit', '-qm', options.subject ?? `feat: tweak the app (#${pull})`); git(pub, 'push', '-q', 'origin', 'HEAD:main');
  return git(pub, 'rev-parse', 'HEAD');
};
const logs = (f: Fixture) => f.lines.join('\n');

test('commits already squash-merged by a pull request move main to the fetched commit, keep unsaved edits and write a backup ref', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seed(f);
  const mine = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  const target = await squash(f, { later: true });
  await write(f, file, 'A-unsaved\nLOCAL\nc\nd\ne\n');
  await write(f, 'draft.txt', 'untracked\n');
  const result = await update(f);
  assert.equal(result.state, 'updated');
  assert.equal(f.workspace.head(), target);
  assert.equal(git(dir, 'symbolic-ref', 'HEAD'), 'refs/heads/main');
  assert.equal(await read(f, file), 'A-unsaved\nLOCAL\nc\nd\nE-later\n', 'the unsaved line and the pull request’s later line are both there');
  assert.equal(await read(f, 'draft.txt'), 'untracked\n');
  assert.equal(git(dir, 'status', '--porcelain'), 'M projects/app/edited.txt\n?? draft.txt');
  assert.equal(git(dir, 'rev-parse', backupOf(mine)), mine, 'the old main is kept');
  assert.match(logs(f), new RegExp(`already in merged #127.*${backupOf(mine)}.*git reset --keep ${backupOf(mine)}`));
  const outcome = result.repositories.find(repo => repo.role === 'workspace');
  assert.equal(outcome?.merged, undefined, 'no notice: a quiet Logs result');
  assert.equal(outcome?.held, undefined);
});

test('a pull request without its number in the squash subject is found among origin pull request heads', async t => {
  const f = await fixture(t);
  await seed(f);
  const mine = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  const target = await squash(f, { subject: 'feat: tweak the app', pull: 131 });
  await forward(f);
  assert.equal(f.workspace.head(), target);
  assert.equal(git(f.workspace.checkout, 'rev-parse', backupOf(mine)), mine);
  assert.match(logs(f), /merged #131/);
});

test('an open pull request (it has a merge ref) is not named as the merged one', async t => {
  const f = await fixture(t);
  await seed(f);
  await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  const target = await squash(f, { subject: 'feat: tweak the app', pull: 131 });
  git(f.workspace.remote, 'update-ref', 'refs/pull/131/merge', git(f.workspace.remote, 'rev-parse', 'refs/pull/131/head'));
  await forward(f, 'carry');
  assert.equal(f.workspace.head(), target, 'the identical change is still adopted, as one the fetched commit already holds');
  assert.doesNotMatch(logs(f), /#131/);
});

test('an unsaved edit on a line the pull request changed later holds the branch, names the file and writes nothing', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seed(f);
  const mine = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  await squash(f, { later: true });
  await write(f, file, 'a\nLOCAL\nc\nd\nE-unsaved\n');
  const result = await update(f);
  const outcome = result.repositories.find(repo => repo.role === 'workspace');
  assert.deepEqual(outcome?.held, [file]);
  assert.equal(f.workspace.head(), mine);
  assert.equal(await read(f, file), 'a\nLOCAL\nc\nd\nE-unsaved\n');
  assert.equal(git(dir, 'for-each-ref', 'refs/xrb-update'), '', 'no backup ref without a move');
  assert.match(logs(f), /clashes with your unsaved edits in "projects\/app\/edited\.txt"\. Save or undo that line/);
  assert.doesNotMatch(logs(f), /Merge origin\/main into main yourself/);
});

test('a local commit outside the pull request: merged-only names it, carry and full replay it on the fetched commit', async t => {
  for (const reach of ['merged-only', 'carry', 'full'] as const) await t.test(reach, async t => {
    const f = await fixture(t), dir = f.workspace.checkout;
    await seed(f);
    const mine = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
    const target = await squash(f);
    const extra = await commit(f, 'notes.txt', 'after the pull request\n', 'keep notes');
    if (reach === 'merged-only') {
      await assert.rejects(forward(f, reach), (error: Error) => { assert.match(error.message, new RegExp(`1 local commit is not in merged #127: ${extra.slice(0, 7)} keep notes`)); return true; });
      assert.equal(f.workspace.head(), extra);
      assert.equal(git(dir, 'for-each-ref', 'refs/xrb-update'), '');
      return;
    }
    const result = await forward(f, reach);
    assert.equal(git(dir, 'rev-parse', 'HEAD^'), target, 'the replayed commit sits directly on the fetched commit');
    assert.equal(git(dir, 'log', '-1', '--format=%s'), 'keep notes');
    assert.equal(await read(f, 'notes.txt'), 'after the pull request\n');
    assert.equal(git(dir, 'rev-parse', backupOf(extra)), extra);
    assert.equal(result.to, f.workspace.head());
    assert.equal(git(dir, 'status', '--porcelain'), '');
    void mine;
  });
});

test('a replayed commit that clashes with the fetched commit holds the branch and names the commit and files', async t => {
  const f = await fixture(t);
  await seed(f);
  await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  await squash(f, { later: true });
  const extra = await commit(f, file, 'a\nLOCAL\nc\nd\nE-mine\n', 'my own edit of the last line');
  const result = await forward(f, 'carry');
  assert.deepEqual(result.held, [file]);
  assert.equal(f.workspace.head(), extra);
  assert.match(logs(f), new RegExp(`your commit ${extra.slice(0, 7)} \\(my own edit of the last line\\).*"projects/app/edited\\.txt"`));
  assert.equal(git(f.workspace.checkout, 'for-each-ref', 'refs/xrb-update'), '');
});

test('a squash whose tree is not the pull request’s refuses and moves nothing', async t => {
  const f = await fixture(t);
  await seed(f);
  await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  await squash(f, { altered: true });
  const before = f.workspace.head();
  await assert.rejects(forward(f, 'carry'), /Local and remote branches have diverged/);
  assert.equal(f.workspace.head(), before);
  assert.equal(git(f.workspace.checkout, 'for-each-ref', 'refs/xrb-update'), '');
});

test('local commits whose changes the fetched commit already holds are adopted without a pull request', async t => {
  const f = await fixture(t);
  await seed(f);
  const mine = await commit(f, 'shared.txt', 'two\n', 'same change locally');
  const target = await f.workspace.publish('shared.txt', 'two\n');
  await forward(f, 'carry');
  assert.equal(f.workspace.head(), target);
  assert.equal(git(f.workspace.checkout, 'rev-parse', backupOf(mine)), mine);
});

test('full lets main take a merge commit when none of its commits is merged yet; carry still refuses', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seed(f);
  const own = await commit(f, 'mine.txt', 'local only\n', 'local work');
  const target = await f.workspace.publish('other.txt', 'two\n');
  const before = f.workspace.head();
  await assert.rejects(forward(f, 'carry'), /diverged/);
  assert.equal(f.workspace.head(), before);
  await forward(f, 'full');
  assert.equal(git(dir, 'rev-list', '--parents', '-n1', 'HEAD').split(' ').slice(1).join(' '), `${own} ${target}`);
  assert.equal(git(dir, 'for-each-ref', 'refs/xrb-update'), '');
});

test('full adopts a squash that came after a merge commit on main', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seed(f);
  await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  const upstream = await f.workspace.publish('other.txt', 'two\n');
  await forward(f, 'full');
  assert.equal(git(dir, 'rev-list', '--parents', '-n1', 'HEAD').split(' ').length, 3, 'main now has a merge commit');
  await commit(f, 'notes.txt', 'second local commit\n', 'more app work');
  const mine = f.workspace.head();
  const target = await squash(f, { subject: 'feat: more app work (#140)', pull: 140 });
  await forward(f, 'full');
  assert.equal(f.workspace.head(), target);
  assert.equal(git(dir, 'rev-parse', backupOf(mine)), mine);
  assert.ok(upstream);
});

test('a live branch with commits a pull request merged moves to the fetched commit instead of merging the same lines', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seed(f, topic);
  const mine = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  const target = await squash(f, { later: true });
  await write(f, file, 'A-unsaved\nLOCAL\nc\nd\ne\n');
  await update(f);
  assert.equal(git(dir, 'symbolic-ref', 'HEAD'), `refs/heads/${topic}`);
  assert.equal(f.workspace.head(), target, 'no merge commit');
  assert.equal(await read(f, file), 'A-unsaved\nLOCAL\nc\nd\nE-later\n');
  assert.equal(git(dir, 'config', '--get', `branch.${topic}.merge`), 'refs/heads/main');
  assert.equal(git(dir, 'rev-parse', backupOf(mine, topic)), mine);
});

test('the command line, which has no cancellation signal, moves the branch through the journaled checkout', async t => {
  const f = await fixture(t);
  await seed(f);
  await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  const target = await squash(f, { later: true });
  assert.equal(f.ctx.signal, undefined);
  assert.equal(await runUpdateCommand(f.workspace.checkout, f.ctx, { core: f.core.checkout, git: f.runner, rebuild: async () => [] }), 0);
  assert.equal(f.workspace.head(), target);
  assert.match(logs(f), /Checkout: recoverable fast-forward/);
});

test('an interrupted adopted checkout resumes from its journal, writes the backup ref once and ends on the fetched commit', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seed(f);
  const mine = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  const target = await squash(f, { later: true });
  let dropped = false;
  const flaky: GitRunner = async (args, cwd, opts) => {
    if (!dropped && args[0] === 'update-ref' && args.includes('refs/heads/main')) { dropped = true; throw new Error('simulated crash before the branch moved'); }
    return f.runner(args, cwd, opts);
  };
  await assert.rejects(forward(f, 'full', flaky), /simulated crash|Update checkout/);
  assert.equal(f.workspace.head(), mine, 'the branch had not moved');
  assert.equal(git(dir, 'rev-parse', backupOf(mine)), mine, 'the backup was written before the move');
  assert.ok(dropped);
  await forward(f, 'full');
  assert.equal(f.workspace.head(), target);
  assert.equal(git(dir, 'rev-parse', backupOf(mine)), mine);
  assert.equal(git(dir, 'status', '--porcelain'), '');
});

test('a journal for a non-fast-forward move is refused unless it names a backup ref', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seed(f);
  const mine = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  const target = await squash(f, { later: true });
  git(dir, 'fetch', '-q', 'origin', 'main');
  await assert.rejects(checkoutFetchedCommit(dir, { git: f.runner, workspace: true, journaled: true, before: mine, target, branch: 'main', ensureUnchanged: async () => {}, line: () => {} }), /not a fast-forward/);
  assert.equal(f.workspace.head(), mine);
});
