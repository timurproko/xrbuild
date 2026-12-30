import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GitRunner } from '../src/update.ts';
import { fixture, git } from './helpers/update-fixture.ts';
import { backupOf, commit, file, forward, logs, read, refs, seed, squash, topic, update, write } from './update-adopt-merged-pr.fixture.ts';

// Intent (the task asking Update to stop refusing after a squash-merged pull request): local commits sit in the pull request head,
// the default branch holds one squash of it, and the pull request head carries later commits on lines the person also edited.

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
  assert.match(logs(f), new RegExp(`already in merged #41.*${backupOf(mine)}.*git reset --keep ${backupOf(mine)}`));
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

test('a local commit outside the pull request: merged-only names it, carry and full replay it on the fetched commit', async t => {
  for (const reach of ['merged-only', 'carry', 'full'] as const) await t.test(reach, async t => {
    const f = await fixture(t), dir = f.workspace.checkout;
    await seed(f);
    const mine = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
    const target = await squash(f);
    const extra = await commit(f, 'notes.txt', 'after the pull request\n', 'keep notes');
    if (reach === 'merged-only') {
      await assert.rejects(forward(f, reach), (error: Error) => { assert.match(error.message, new RegExp(`1 local commit is not in merged #41 and Update will not carry it: ${extra.slice(0, 7)} keep notes`)); return true; });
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
    assert.match(logs(f), /already in merged #41\. 1 more was not in it and was replayed on top\./, 'the log does not claim the replayed commit was in the pull request');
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
  assert.equal(result.heldReason, 'commit');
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
  const first = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  const upstream = await f.workspace.publish('other.txt', 'two\n');
  await forward(f, 'full');
  const merge = git(dir, 'rev-parse', 'HEAD');
  assert.equal(git(dir, 'rev-list', '--parents', '-n1', 'HEAD').split(' ').slice(1).join(' '), `${first} ${upstream}`, 'Update made a merge of the local commit and the upstream one');
  await commit(f, 'notes.txt', 'second local commit\n', 'more app work');
  const mine = f.workspace.head();
  const target = await squash(f, { subject: 'feat: more app work (#140)', pull: 140 });
  await forward(f, 'full');
  assert.equal(f.workspace.head(), target);
  assert.equal(git(dir, 'rev-parse', backupOf(mine)), mine);
  assert.equal(git(dir, 'rev-parse', `${mine}^`), merge, 'the backed-up tip sat directly on the merge Update made');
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

test('a pull request head that moved after it was listed is proven by the head Update fetched', async t => {
  const f = await fixture(t);
  await seed(f);
  await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  const target = await squash(f, { later: true });
  const stale = 'e'.repeat(40);
  const racing: GitRunner = async (args, cwd, opts) => {
    const result = await f.runner(args, cwd, opts);
    return args[0] === 'ls-remote' ? { ...result, output: result.output.replace(/^[0-9a-f]{40}(?=\trefs\/pull\/41\/head)/m, stale) } : result;
  };
  await forward(f, 'full', racing);
  assert.equal(f.workspace.head(), target, 'the advertised head was gone, the fetched one carried the proof');
  assert.match(logs(f), /already in merged #41/);
});

test('merged-only on a live branch stops and names the commits a pull request does not carry', async t => {
  const f = await fixture(t);
  await seed(f, topic);
  await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  await squash(f);
  const extra = await commit(f, 'notes.txt', 'after the pull request\n', 'keep notes');
  await assert.rejects(forward(f, 'merged-only'), new RegExp(`${extra.slice(0, 7)} keep notes`));
  assert.equal(f.workspace.head(), extra);
  assert.equal(refs(f), '');
});

test('a local merge made after the pull request head is never dropped: Update stops and names it', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seed(f);
  await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  await squash(f);
  git(dir, 'switch', '-qc', 'side');
  await commit(f, 'side.txt', 'side work\n', 'side work');
  git(dir, 'switch', '-q', 'main');
  await commit(f, 'main-only.txt', 'main work\n', 'main work');
  git(dir, 'merge', '-q', '--no-ff', '-m', 'merge the side work by hand', 'side');
  const mine = f.workspace.head();
  for (const reach of ['carry', 'full'] as const) {
    await assert.rejects(forward(f, reach), /merge the side work by hand/);
    assert.equal(f.workspace.head(), mine);
  }
  assert.equal(refs(f), '');
});

test('squash commits more than forty commits back are still found', async t => {
  const f = await fixture(t);
  await seed(f);
  const mine = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  await squash(f);
  let target = '';
  for (let n = 0; n < 41; n++) target = await f.workspace.publish('other.txt', `newer ${n}\n`);
  await forward(f, 'carry');
  assert.equal(f.workspace.head(), target);
  assert.equal(git(f.workspace.checkout, 'rev-parse', backupOf(mine)), mine);
});

test('a local commit whose change the fetched commit already holds is skipped, not counted as replayed', async t => {
  const f = await fixture(t);
  await seed(f);
  await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  await squash(f);
  await commit(f, 'notes.txt', 'x\n', 'notes');
  await f.workspace.publish('notes.txt', 'x\n');
  await forward(f, 'full');
  assert.doesNotMatch(logs(f), /replayed on top/);
  assert.match(logs(f), /already in merged #41\./);
});
