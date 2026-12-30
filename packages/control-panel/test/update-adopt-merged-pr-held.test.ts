import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fastForward, runUpdateCommand, workspaceUpdateStatus } from '../src/update.ts';
import { heldWorkspaceEntry, updateDetails } from '../ui/features/console/update-notice.js';
import { updateFailureNotice } from '../ui/features/console/rebuild-dialog.js';
import { fixture, git } from './helpers/update-fixture.ts';
import { backupOf, base, commit, file, forward, logs, read, refs, seed, seedSource, source, squash, update, write } from './update-adopt-merged-pr.fixture.ts';

// Intent (the task asking Update to stop refusing after a squash-merged pull request): local commits sit in the pull request head,
// the default branch holds one squash of it, and the pull request head carries later commits on lines the person also edited.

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
  assert.match(result.summary, /origin\/main conflicts with your copies in projects\/app\/edited\.txt; review the conflicting files in Update/);
  assert.doesNotMatch(result.summary, /merge it into the branch/);
  assert.equal((await workspaceUpdateStatus(f.workspace.checkout, f.runner)).heldReason, 'unsaved');
  assert.equal(f.workspace.head(), mine);
  assert.equal(await read(f, file), 'a\nLOCAL\nc\nd\nE-unsaved\n');
  assert.equal(git(dir, 'for-each-ref', 'refs/xrb-update'), '', 'no backup ref without a move');
  assert.match(logs(f), /your unsaved edits clash with origin\/main in "projects\/app\/edited\.txt"\. Review the conflicting files in Update/);
  assert.doesNotMatch(logs(f), /Merge origin\/main into main yourself/);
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

test('a held Update activity entry points to review while details retain the recorded reason', async t => {
  const f = await fixture(t);
  await seed(f);
  await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  await squash(f, { later: true });
  await write(f, file, 'a\nLOCAL\nc\nd\nE-unsaved\n');
  const result = await update(f);
  const repo = result.repositories.find(item => item.role === 'workspace')!;
  const entry = heldWorkspaceEntry({ kind: 'update', state: 'done', result: { repositories: [repo] } });
  assert.match(entry!, /Review the conflicting files in Update: projects\/app\/edited\.txt/);
  assert.doesNotMatch(entry!, /Merge it into the branch/);
  const details = updateDetails({ repositories: [{ ...repo, roles: ['workspace'] }] }).join('\n');
  assert.match(details, /left as it was; origin\/main conflicts with your copies/);
  assert.doesNotMatch(details, /already up to date/);
  assert.match(result.summary, /review the conflicting files in Update/);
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

test('the command line summary of a held workspace directs review in Update, and exits cleanly', async t => {
  const f = await fixture(t);
  await seed(f);
  await commit(f, file, 'a\nLOCAL\nc\nd\ne\n', 'tweak the app');
  await squash(f, { later: true });
  await write(f, file, 'a\nLOCAL\nc\nd\nE-unsaved\n');
  assert.equal(await runUpdateCommand(f.workspace.checkout, f.ctx, { core: f.core.checkout, git: f.runner, rebuild: async () => [] }), 0);
  assert.match(logs(f), /Workspace: [^\n]*left as it is: origin\/main conflicts with your copies in projects\/app\/edited\.txt; review the conflicting files in Update/);
  assert.doesNotMatch(logs(f), /save or undo that line/);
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
