import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import path from 'node:path';
import { test } from 'node:test';
import { fastForward, runUpdate, runUpdateCommand, workspaceUpdateStatus, WORKSPACE_MARKER, type GitRunner } from '../src/update.ts';
import { checkoutFetchedCommit, resumeProtectedCheckout } from '../src/update-checkout.ts';
import type { Reach } from '../src/update-adopt.ts';
import { heldWorkspaceEntry, updateDetails } from '../ui/features/console/update-notice.js';
import { updateFailureNotice } from '../ui/features/console/rebuild-dialog.js';
import { fixture, git } from './helpers/update-fixture.ts';

type Fixture = Awaited<ReturnType<typeof fixture>>;
// Intent (the task asking Update to stop refusing after a squash-merged pull request): local commits sit in the pull request head,
// the default branch holds one squash of it, and the pull request head carries later commits on lines the person also edited.
const topic = 'crew/live-branch';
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
const forward = (f: Fixture, reach?: Reach, runner: GitRunner = f.runner, role: 'core' | 'workspace' = 'workspace') => fastForward(f.workspace.checkout, f.ctx,
  { role, lfs: role === 'core' ? 'optional' : 'required', marker: role === 'core' ? 'xrb-core-update' : WORKSPACE_MARKER, git: runner, reach });
const refs = (f: Fixture) => git(f.workspace.checkout, 'for-each-ref', 'refs/xrb-update');

const seed = async (f: Fixture, branch?: string) => {
  const dir = f.workspace.publisher;
  await fs.mkdir(path.join(dir, 'projects/app'), { recursive: true });
  await fs.writeFile(path.join(dir, file), base);
  git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'app'); git(dir, 'push', '-q', 'origin', 'HEAD:main');
  git(f.workspace.checkout, 'pull', '-q', '--ff-only');
  if (branch) git(f.workspace.checkout, 'switch', '-q', '--track', '-c', branch, 'origin/main');
};
/** The pull request: its head holds `ahead` (what the person committed) plus optional later commits; main gets one squash of it. */
const squash = async (f: Fixture, options: { later?: boolean; lateFile?: string; subject?: string; pull?: number; altered?: boolean } = {}) => {
  const dir = f.workspace.checkout, pull = options.pull ?? 41, current = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD');
  if (options.later) {
    git(dir, 'switch', '-qc', 'pr-later');
    const late = options.lateFile ?? file;
    await commit(f, late, (await read(f, late)).replace('e\n', 'E-later\n'), 'later commit on the pull request');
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

test('an unsaved edit on a line the pull request changed later holds the branch, names the file and writes nothing', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seed(f);
  const mine = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  await squash(f, { later: true });
  await write(f, file, 'a\nLOCAL\nc\nd\nE-unsaved\n');
  const result = await update(f);
  const outcome = result.repositories.find(repo => repo.role === 'workspace');
  assert.deepEqual(outcome?.held, [file]);
  assert.equal(outcome?.heldReason, 'unsaved');
  assert.match(result.summary, /clashes with your unsaved edits in projects\/app\/edited\.txt; save or undo that line/);
  assert.doesNotMatch(result.summary, /merge it into the branch/);
  assert.equal((await workspaceUpdateStatus(f.workspace.checkout, f.runner)).heldReason, 'unsaved');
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

test('an interrupted adopted checkout resumes from its journal between either ref write, keeps one backup and ends on the fetched commit', async t => {
  for (const point of ['before the backup', 'between the backup and the branch'] as const) await t.test(point, async t => {
    const f = await fixture(t), dir = f.workspace.checkout;
    await seed(f);
    const mine = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
    const target = await squash(f, { later: true });
    let dropped = false;
    const flaky: GitRunner = async (args, cwd, opts) => {
      const crashes = args[0] === 'update-ref' && args.some(arg => point === 'before the backup' ? arg.startsWith('refs/xrb-update/backup/') : arg === 'refs/heads/main');
      if (!dropped && crashes) { dropped = true; throw new Error('simulated crash'); }
      return f.runner(args, cwd, opts);
    };
    await assert.rejects(forward(f, 'full', flaky), /simulated crash|Update checkout/);
    assert.ok(dropped);
    assert.equal(f.workspace.head(), mine, 'the branch had not moved');
    if (point === 'before the backup') assert.equal(refs(f), '');
    else assert.equal(git(dir, 'rev-parse', backupOf(mine)), mine, 'the backup is already written when the branch write is lost');
    await forward(f, 'full');
    assert.equal(f.workspace.head(), target);
    assert.equal(git(dir, 'rev-parse', backupOf(mine)), mine);
    assert.equal(git(dir, 'for-each-ref', 'refs/xrb-update').split('\n').length, 1);
    assert.match(logs(f), new RegExp(`already in merged #41.*kept at ${backupOf(mine)}.*git reset --keep ${backupOf(mine)}`), 'the resume names the pull request, backup and undo too');
    assert.equal(git(dir, 'status', '--porcelain'), '');
  });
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

test('one checkout serving both roles holds an unsaved clash after a full merge as a core refusal that asks to save or undo the line', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seed(f);
  const mine = await commit(f, 'mine.txt', 'local only\n', 'local work');
  await f.workspace.publish(file, 'A-upstream\nb\nc\nd\ne\n');
  await write(f, file, 'A-unsaved\nb\nc\nd\ne\n');
  await assert.rejects(fastForward(dir, f.ctx, { role: 'core', lfs: 'optional', marker: 'xrb-core-update', git: f.runner, reach: 'full', workspaceData: true }),
    (error: Error & { blockingFiles?: string[] }) => { assert.deepEqual(error.blockingFiles, [file]); assert.match(error.message, /Save or undo that line/); assert.doesNotMatch(error.message, /merge it/i); return true; });
  assert.equal(f.workspace.head(), mine, 'no merge commit was kept');
  assert.equal(await read(f, file), 'A-unsaved\nb\nc\nd\ne\n');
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

test('a journal naming anything but the backup its own branch and old tip derive is refused and moves nothing', async t => {
  for (const [name, mutate] of [
    ['an unknown field', (journal: Record<string, unknown>) => { journal.surprise = true; }],
    ['a foreign backup ref', (journal: Record<string, unknown>) => { journal.adopted = 'refs/xrb-update/backup/other-000000000000'; }],
    ['an older version', (journal: Record<string, unknown>) => { journal.version = 3; }],
    ['a legacy phase field on the adoption version', (journal: Record<string, unknown>) => { journal.phase = 'checkout'; }],
  ] as const) await t.test(name, async t => {
    const f = await fixture(t), dir = f.workspace.checkout;
    await seed(f);
    const mine = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
    await squash(f, { later: true });
    const crash: GitRunner = async (args, cwd, opts) => { if (args[0] === 'update-ref' && args.some(arg => arg.startsWith('refs/xrb-update/backup/'))) throw new Error('simulated crash'); return f.runner(args, cwd, opts); };
    await assert.rejects(forward(f, 'full', crash), /simulated crash/);
    const journal = path.join(dir, git(dir, 'rev-parse', '--git-path', 'xrb-update-checkout'), 'journal.json');
    const value = JSON.parse(await fs.readFile(journal, 'utf8')) as Record<string, unknown>;
    mutate(value);
    await fs.writeFile(journal, JSON.stringify(value));
    await assert.rejects(forward(f, 'full'), /Invalid Update checkout journal|not a fast-forward/);
    assert.equal(f.workspace.head(), mine);
    assert.equal(refs(f), '');
  });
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

test('the core adopts merged commits like the workspace, and an unsaved clash there is the existing core refusal naming the file, not a quiet success', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seed(f);
  const mine = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  const target = await squash(f, { later: true });
  await write(f, file, 'a\nLOCAL\nc\nd\nE-unsaved\n');
  await assert.rejects(forward(f, 'full', f.runner, 'core'), (error: Error & { blockingFiles?: string[] }) => {
    assert.deepEqual(error.blockingFiles, [file]); assert.match(error.message, /was left as it is: moving it to origin\/main clashes with your unsaved edits in .*Save or undo that line/); return true;
  });
  assert.equal(f.workspace.head(), mine);
  await write(f, file, 'a\nLOCAL\nc\nd\ne\n');
  const result = await forward(f, 'full', f.runner, 'core');
  assert.equal(result.held, undefined);
  assert.equal(f.workspace.head(), target);
  assert.equal(git(dir, 'rev-parse', backupOf(mine)), mine);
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

test('a merge conflict on the core default branch fails Update naming the files instead of holding it as a success', async t => {
  const f = await fixture(t);
  await seed(f);
  const mine = await commit(f, 'shared.txt', 'mine\n', 'local edit');
  await f.workspace.publish('shared.txt', 'theirs\n');
  await assert.rejects(forward(f, 'full', f.runner, 'core'), (error: Error & { blockingFiles?: string[] }) => {
    assert.deepEqual(error.blockingFiles, ['shared.txt']); assert.match(error.message, /conflicts with it in "shared\.txt"/); return true;
  });
  assert.equal(f.workspace.head(), mine);
  const held = await forward(f, 'full');
  assert.deepEqual(held.held, ['shared.txt'], 'the workspace role keeps holding quietly');
  assert.equal(held.heldReason, 'merge');
});

// Intent (review of this change): an adopted move plans unsaved source and staged project edits like a live branch does.
const source = 'shared.txt';
const seedSource = async (f: Fixture) => { await seed(f); await f.workspace.publish(source, base); git(f.workspace.checkout, 'pull', '-q', '--ff-only'); };

test('an adopted move merges an unsaved edit in a source file on other lines and holds one on the same line naming the file', async t => {
  for (const [name, edit, merges] of [['other lines', 'A-unsaved\nB-first\nc\nd\ne\n', true], ['the same line', 'a\nB-first\nc\nd\nE-unsaved\n', false]] as const) await t.test(name, async t => {
    const f = await fixture(t);
    await seedSource(f);
    const mine = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
    await commit(f, source, base.replace('b\n', 'B-first\n'), 'touch the source');
    const own = f.workspace.head();
    const target = await squash(f, { later: true, lateFile: source });
    await write(f, source, edit);
    const result = await forward(f, 'full');
    if (merges) {
      assert.equal(f.workspace.head(), target);
      assert.equal(await read(f, source), 'A-unsaved\nB-first\nc\nd\nE-later\n', 'the unsaved line and the incoming line are both in the file');
      assert.equal(git(f.workspace.checkout, 'rev-parse', backupOf(own)), own);
    } else {
      assert.deepEqual(result.held, [source]);
      assert.equal(result.heldReason, 'unsaved');
      assert.equal(f.workspace.head(), own);
      assert.equal(await read(f, source), edit);
      assert.equal(refs(f), '');
    }
    void mine; void target;
  });
});

test('an independent core merges unsaved edits on other lines of a changed file after an adopted move and refuses a same-line clash naming the file', async t => {
  for (const [name, edit, merges] of [['other lines', 'A-unsaved\nB-first\nc\nd\ne\n', true], ['the same line', 'a\nB-first\nc\nd\nE-unsaved\n', false]] as const) await t.test(name, async t => {
    const f = await fixture(t);
    await seedSource(f);
    await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
    await commit(f, source, base.replace('b\n', 'B-first\n'), 'touch the source');
    const own = f.workspace.head();
    const target = await squash(f, { later: true, lateFile: source });
    await write(f, source, edit);
    if (merges) {
      const result = await forward(f, 'full', f.runner, 'core');
      assert.equal(result.held, undefined);
      assert.equal(f.workspace.head(), target);
      assert.equal(await read(f, source), 'A-unsaved\nB-first\nc\nd\nE-later\n', 'the unsaved line and the incoming line are both in the file');
      assert.equal(git(f.workspace.checkout, 'rev-parse', backupOf(own)), own);
      assert.match(logs(f), /Merged incoming changes into your edited files/);
    } else {
      await assert.rejects(forward(f, 'full', f.runner, 'core'), (error: Error & { blockingFiles?: string[] }) => {
        assert.deepEqual(error.blockingFiles, [source]); assert.match(error.message, /clashes with your unsaved edits in .*Save or undo that line/); return true;
      });
      assert.equal(f.workspace.head(), own);
      assert.equal(await read(f, source), edit);
      assert.equal(refs(f), '');
    }
  });
});

test('an independent core interrupted before its branch moves resumes with the unsaved edit merged into the incoming change', async t => {
  for (const point of ['before the backup', 'between the backup and the branch'] as const) await t.test(point, async t => {
    const f = await fixture(t), dir = f.workspace.checkout;
    await seedSource(f);
    await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
    await commit(f, source, base.replace('b\n', 'B-first\n'), 'touch the source');
    const own = f.workspace.head();
    const target = await squash(f, { later: true, lateFile: source });
    await write(f, source, 'A-unsaved\nB-first\nc\nd\ne\n');
    let dropped = false;
    const flaky: GitRunner = async (args, cwd, opts) => {
      const crashes = args[0] === 'update-ref' && args.some(arg => point === 'before the backup' ? arg.startsWith('refs/xrb-update/backup/') : arg === 'refs/heads/main');
      if (!dropped && crashes) { dropped = true; throw new Error('simulated crash'); }
      return f.runner(args, cwd, opts);
    };
    await assert.rejects(forward(f, 'full', flaky, 'core'), /simulated crash|Update checkout/);
    assert.ok(dropped);
    assert.equal(f.workspace.head(), own, 'the branch had not moved');
    assert.equal(await read(f, source), 'A-unsaved\nB-first\nc\nd\ne\n', 'the unsaved edit is untouched');
    await forward(f, 'full', f.runner, 'core');
    assert.equal(f.workspace.head(), target);
    assert.equal(await read(f, source), 'A-unsaved\nB-first\nc\nd\nE-later\n');
    assert.equal(git(dir, 'rev-parse', backupOf(own)), own);
  });
});

test('an independent core takes the default branch as a merge commit and merges an unsaved edit on other lines of a changed file, but refuses one on the same line', async t => {
  for (const [name, edit, merges] of [['other lines', 'A-unsaved\nb\nc\nd\ne\n', true], ['the same line', 'a\nb\nc\nd\nE-unsaved\n', false]] as const) await t.test(name, async t => {
    const f = await fixture(t), dir = f.workspace.checkout;
    await seedSource(f);
    const own = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'a commit nothing merged');
    const pub = f.workspace.publisher;
    await fs.writeFile(path.join(pub, source), base.replace('e\n', 'E-upstream\n'));
    git(pub, 'add', '.'); git(pub, 'commit', '-qm', 'upstream source change'); git(pub, 'push', '-q', 'origin', 'HEAD:main');
    await write(f, source, edit);
    if (merges) {
      const result = await forward(f, 'full', f.runner, 'core');
      assert.equal(result.held, undefined);
      assert.equal(await read(f, source), 'A-unsaved\nb\nc\nd\nE-upstream\n');
      const [, first, second] = git(dir, 'rev-list', '--parents', '-n1', 'HEAD').split(' ');
      assert.equal(first, own, 'the first parent is the old tip');
      assert.ok(second, 'HEAD is a merge commit');
      assert.equal(refs(f), '', 'a merge commit makes no backup');
    } else {
      await assert.rejects(forward(f, 'full', f.runner, 'core'), (error: Error & { blockingFiles?: string[] }) => {
        assert.deepEqual(error.blockingFiles, [source]); assert.match(error.message, /clashes with your unsaved edits in .*Save or undo that line/); return true;
      });
      assert.equal(f.workspace.head(), own, 'the branch did not move');
      assert.equal(await read(f, source), edit, 'the unsaved edit is untouched');
      assert.equal(refs(f), '', 'a refusal makes no backup');
    }
  });
});

test('an adopted move holds a staged project edit that clashes and keeps a clean one apart from the incoming lines', async t => {
  for (const [name, edit, clash] of [['clean', 'A-staged\nLOCAL\nc\nd\ne\n', false], ['clash', 'a\nLOCAL\nc\nd\nE-staged\n', true]] as const) await t.test(name, async t => {
    const f = await fixture(t), dir = f.workspace.checkout;
    await seed(f);
    const mine = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
    const target = await squash(f, { later: true });
    await write(f, file, edit); git(dir, 'add', file);
    const result = await forward(f, 'full');
    if (clash) {
      assert.deepEqual(result.held, [file]);
      assert.equal(result.heldReason, 'unsaved');
      assert.equal(f.workspace.head(), mine);
      assert.ok(git(dir, 'diff', '--cached', '--', file).includes('+E-staged'), 'the staged edit is untouched');
    } else {
      assert.equal(f.workspace.head(), target);
      assert.equal(await read(f, file), 'A-staged\nLOCAL\nc\nd\nE-later\n');
      const staged = git(dir, 'diff', '--cached', '--', file);
      assert.match(staged, /\+A-staged/);
      assert.doesNotMatch(staged, /^-E-later/m, 'committing the index never reverts the incoming line');
    }
  });
});

test('the activity entry and the details name the recorded hold reason and never tell an unsaved clash to merge', async t => {
  const f = await fixture(t);
  await seed(f);
  await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  await squash(f, { later: true });
  await write(f, file, 'a\nLOCAL\nc\nd\nE-unsaved\n');
  const result = await update(f);
  const repo = result.repositories.find(item => item.role === 'workspace')!;
  const entry = heldWorkspaceEntry({ kind: 'update', state: 'done', result: { repositories: [repo] } });
  assert.match(entry!, /clashes with your unsaved edits in projects\/app\/edited\.txt\. Save or undo that line/);
  assert.doesNotMatch(entry!, /Merge it into the branch/);
  const details = updateDetails({ repositories: [{ ...repo, roles: ['workspace'] }] }).join('\n');
  assert.match(details, /left as it was; moving it to origin\/main clashes with your unsaved edits/);
  assert.doesNotMatch(details, /already up to date/);
  assert.match(result.summary, /save or undo that line/);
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

// Intent (review of this change): a published checkout journal from before the adoption version still resumes, including its legacy phase field.
test('a plain fast-forward journal written with the legacy phase field still resumes', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seed(f);
  const target = await f.workspace.publish('other.txt', 'two\n');
  const before = f.workspace.head();
  git(dir, 'fetch', '-q', 'origin', 'main');
  const options = (runner: GitRunner) => ({ git: runner, workspace: true, journaled: true, before, target, branch: 'main', ensureUnchanged: async () => {}, line: () => {} });
  const crash: GitRunner = async (args, cwd, opts) => { if (args[0] === 'update-ref' && args.includes('refs/heads/main')) throw new Error('simulated crash'); return f.runner(args, cwd, opts); };
  await assert.rejects(checkoutFetchedCommit(dir, options(crash)), /simulated crash/);
  assert.equal(f.workspace.head(), before);
  const journal = path.join(dir, git(dir, 'rev-parse', '--git-path', 'xrb-update-checkout'), 'journal.json');
  const value = JSON.parse(await fs.readFile(journal, 'utf8')) as Record<string, unknown>;
  await fs.writeFile(journal, JSON.stringify({ ...value, version: 1, phase: 'checkout' }));
  await resumeProtectedCheckout(dir, f.runner, () => {});
  assert.equal(f.workspace.head(), target);
  assert.equal(git(dir, 'status', '--porcelain'), '');
});

// Intent (review of this change): the default-branch merge with no pull request proven stops on a staged same-line clash and never replaces an unsaved link.
test('a default-branch merge with no pull request proven holds a staged project edit that clashes on the same line', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seed(f);
  const mine = await commit(f, 'mine.txt', 'local only\n', 'local work');
  await f.workspace.publish(file, 'a\nb\nc\nd\nE-up\n');
  await write(f, file, 'a\nb\nc\nd\nE-staged\n'); git(dir, 'add', file);
  const result = await forward(f, 'full');
  assert.deepEqual(result.held, [file]);
  assert.equal(result.heldReason, 'unsaved');
  assert.equal(f.workspace.head(), mine, 'no merge commit was kept');
  assert.ok(git(dir, 'diff', '--cached', '--', file).includes('+E-staged'), 'the staged edit is untouched');
});

test('an unsaved symbolic link in place of a source file holds the move instead of being replaced', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seedSource(f);
  const mine = await commit(f, 'mine.txt', 'local only\n', 'local work');
  await f.workspace.publish(source, base.replace('e\n', 'E-up\n'));
  await fs.rm(path.join(dir, source));
  await fs.writeFile(path.join(dir, 'linked.txt'), base);
  try { await fs.symlink('linked.txt', path.join(dir, source)); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'EPERM') return t.skip('symbolic links need a privilege on this computer'); throw error; }
  const result = await forward(f, 'full');
  assert.deepEqual(result.held, [source]);
  assert.equal(f.workspace.head(), mine);
  assert.ok((await fs.lstat(path.join(dir, source))).isSymbolicLink(), 'the link is still a link');
  assert.equal(await read(f, 'linked.txt'), base, 'nothing was written through the link');
});

test('a recovery that resumes after the branch moved leaves a source file that became a symbolic link as it is', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seedSource(f);
  await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  await commit(f, source, base.replace('b\n', 'B-first\n'), 'touch the source');
  const target = await squash(f, { later: true, lateFile: source });
  await write(f, source, 'A-unsaved\nB-first\nc\nd\ne\n');
  let moved = false, dropped = false;
  const flaky: GitRunner = async (args, cwd, opts) => {
    if (moved && !dropped && args[0] === 'merge-file') { dropped = true; throw new Error('simulated crash'); }
    const result = await f.runner(args, cwd, opts);
    if (args[0] === 'update-ref' && args.includes('refs/heads/main')) moved = true;
    return result;
  };
  await assert.rejects(forward(f, 'full', flaky, 'core'), /simulated crash|Update checkout/);
  assert.ok(dropped, 'the crash came after the branch moved');
  assert.equal(f.workspace.head(), target);
  await fs.rm(path.join(dir, source));
  await fs.writeFile(path.join(dir, 'linked.txt'), base);
  try { await fs.symlink('linked.txt', path.join(dir, source)); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'EPERM') return t.skip('symbolic links need a privilege on this computer'); throw error; }
  await forward(f, 'full', f.runner, 'core');
  assert.ok((await fs.lstat(path.join(dir, source))).isSymbolicLink(), 'the link is still a link');
  assert.equal(await read(f, 'linked.txt'), base, 'nothing was written through the link');
  assert.match(logs(f), /Left "shared\.txt" as you have it/);
});

// Intent (final review): a folder that became a link to somewhere else never receives the resumed merge, and the owed file beside it still merges.
// Intent (final review): the skipped file under a linked folder is never reported as a retained workspace default, in or outside projects/.
test('a recovery that resumes after the branch moved skips an owed file under a linked folder, leaves what the link points to and still merges the other', async t => {
  for (const folder of ['nested', 'projects/linked']) await t.test(folder, async t => {
    const f = await fixture(t), dir = f.workspace.checkout, inner = `${folder}/inner.txt`;
    await seedSource(f);
    await fs.mkdir(path.join(f.workspace.publisher, folder), { recursive: true });
    await f.workspace.publish(inner, base);
    git(dir, 'pull', '-q', '--ff-only');
    const mine = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
    await squash(f, { later: true, lateFile: source });
    await f.workspace.publish(inner, base.replace('e\n', 'E-up\n'));
    const tip = git(f.workspace.publisher, 'rev-parse', 'HEAD');
    await write(f, source, 'A-unsaved\nb\nc\nd\ne\n');
    await write(f, inner, 'A-unsaved\nb\nc\nd\ne\n');
    let moved = false, dropped = false;
    const flaky: GitRunner = async (args, cwd, opts) => {
      if (moved && !dropped && args[0] === 'merge-file') { dropped = true; throw new Error('simulated crash'); }
      const result = await f.runner(args, cwd, opts);
      if (args[0] === 'update-ref' && args.includes('refs/heads/main')) moved = true;
      return result;
    };
    await assert.rejects(forward(f, 'full', flaky, 'core'), /simulated crash|Update checkout/);
    assert.ok(dropped, 'the crash came after the branch moved');
    const outside = await temporaryDirectory(t, { prefix: 'outside' });
    await fs.writeFile(path.join(outside, 'inner.txt'), 'A-unsaved\nb\nc\nd\ne\n');
    await fs.rm(path.join(dir, folder), { recursive: true });
    await fs.symlink(outside, path.join(dir, folder), 'junction');
    const result = await forward(f, 'full', f.runner, 'core');
    assert.equal(f.workspace.head(), tip, 'recovery ended on the fetched commit');
    assert.deepEqual(result.retained, [], 'a skipped file is not a retained workspace default');
    assert.equal(await fs.readFile(path.join(outside, 'inner.txt'), 'utf8'), 'A-unsaved\nb\nc\nd\ne\n', 'nothing was written through the linked folder');
    assert.equal(await read(f, source), 'A-unsaved\nb\nc\nd\nE-later\n', 'the owed file beside it still merged');
    assert.match(logs(f), new RegExp(`Left "${inner.replace(/[./]/g, '\\$&')}" as you have it`));
    assert.doesNotMatch(logs(f), /Kept local user data/);
    assert.equal(refs(f), `${mine} commit\t${backupOf(mine)}`, 'exactly one backup, at the old tip');
  });
});

test('an adopted move holds a project file whose staged entry is a symbolic link even when the working file is regular', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await seed(f);
  const mine = await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  await squash(f, { later: true });
  await write(f, 'target.txt', 'a\nLOCAL\nc\nd\ne\n');
  const oid = git(dir, 'hash-object', '-w', 'target.txt');
  git(dir, 'update-index', '--add', '--cacheinfo', `120000,${oid},${file}`);
  await write(f, file, 'A-edit\nLOCAL\nc\nd\ne\n');
  const result = await forward(f, 'full');
  assert.deepEqual(result.held, [file]);
  assert.equal(f.workspace.head(), mine);
  assert.equal(await read(f, file), 'A-edit\nLOCAL\nc\nd\ne\n');
  assert.equal(git(dir, 'ls-files', '--stage', '--', file).split(' ')[0], '120000', 'the staged link is untouched');
});

// Intent (review of this change): every view of a hold, including the command line and a refused core, names the recorded reason.
test('the command line summary of a held workspace says to save or undo the line, and exits cleanly', async t => {
  const f = await fixture(t);
  await seed(f);
  await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  await squash(f, { later: true });
  await write(f, file, 'a\nLOCAL\nc\nd\nE-unsaved\n');
  assert.equal(await runUpdateCommand(f.workspace.checkout, f.ctx, { core: f.core.checkout, git: f.runner, rebuild: async () => [] }), 0);
  assert.match(logs(f), /Workspace: [^\n]*left as it is: your unsaved edits clash with the move to origin\/main in projects\/app\/edited\.txt; save or undo that line/);
  assert.doesNotMatch(logs(f), /conflicts with it in projects\/app\/edited\.txt/);
});

test('a refused shared core keeps its save-or-undo reason in the details and the dialog message', async t => {
  const f = await fixture(t);
  await seed(f);
  await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  await squash(f, { later: true });
  await write(f, file, 'a\nLOCAL\nc\nd\nE-unsaved\n');
  const refusal = await fastForward(f.workspace.checkout, f.ctx, { role: 'core', lfs: 'optional', marker: 'xrb-core-update', git: f.runner, reach: 'full', workspaceData: true }).then(() => null, (error: Error & { blockingFiles?: string[] }) => error);
  assert.ok(refusal?.blockingFiles?.length);
  const repo = { role: 'core', roles: ['core'], state: 'failed', step: 'check', error: `Check: Core: ${refusal!.message}`, blockingFiles: refusal!.blockingFiles };
  const notice = updateFailureNotice({ result: { repositories: [repo], steps: [] } });
  assert.match(updateDetails({ repositories: [repo] }).join('\n'), /clashes with your unsaved edits in "projects\/app\/edited\.txt"\. Save or undo that line/);
  assert.match(notice.message, /Save or undo that line in each file, then retry/);
});
