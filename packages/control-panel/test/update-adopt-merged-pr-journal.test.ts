import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import path from 'node:path';
import { test } from 'node:test';
import { runUpdateCommand, type GitRunner } from '../src/update.ts';
import { checkoutFetchedCommit, resumeProtectedCheckout } from '../src/update-checkout.ts';
import { fixture, git } from './helpers/update-fixture.ts';
import { backupOf, base, commit, file, forward, logs, read, refs, seed, seedSource, source, squash, write } from './update-adopt-merged-pr.fixture.ts';

// Intent (the task asking Update to stop refusing after a squash-merged pull request): local commits sit in the pull request head,
// the default branch holds one squash of it, and the pull request head carries later commits on lines the person also edited.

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

// Intent (review of this change): an adopted move plans unsaved source and staged project edits like a live branch does.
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
