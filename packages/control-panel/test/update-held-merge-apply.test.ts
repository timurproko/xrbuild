import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { saveHeldBackupFromMarker } from '../src/update-backup.ts';
import { checkoutFetchedCommit } from '../src/update-checkout.ts';
import { mergeFetchedTakingRemote } from '../src/update-live.ts';
import { fastForward, WORKSPACE_MARKER, type GitRunner } from '../src/update.ts';
import { fixture, git } from './helpers/update-fixture.ts';

test('the requested Update backs up a branch conflict before taking the remote version', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  git(dir, 'switch', '-qc', 'work');
  await fs.writeFile(path.join(dir, 'shared.txt'), 'Local committed work\n');
  git(dir, 'add', 'shared.txt'); git(dir, 'commit', '-qm', 'Local shared work');
  const before = f.workspace.head();
  await fs.writeFile(path.join(dir, 'other.txt'), 'Unrelated local work\n');
  const target = await f.workspace.publish('shared.txt', 'Remote shared work\n');
  const result = await fastForward(dir, f.ctx, { git: f.runner, role: 'workspace', lfs: 'required', marker: WORKSPACE_MARKER });
  assert.deepEqual(result.held, ['shared.txt']);
  const marker = path.resolve(dir, git(dir, 'rev-parse', '--git-path', 'xrb-update-held'));
  const backup = await saveHeldBackupFromMarker(dir, f.runner, marker);
  const landing = await mergeFetchedTakingRemote(dir, f.runner, before, target, backup.files, 'Merge origin/main into work');
  let backedUpBeforeWrite = false;
  const runner: GitRunner = async (args, cwd, options) => {
    if (args[0] === 'checkout-index') {
      backedUpBeforeWrite = true;
      assert.equal(git(dir, 'show', `${backup.ref}:shared.txt`), 'Local committed work');
      assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Local committed work\n');
    }
    return f.runner(args, cwd, options);
  };
  await checkoutFetchedCommit(dir, { git: runner, workspace: true, before, target: landing, branch: 'work',
    heldBackup: { ref: backup.ref, commit: backup.commit, files: backup.files, contents: backup.contents },
    ensureUnchanged: async () => {}, line: f.ctx.line });
  assert.equal(backedUpBeforeWrite, true);
  assert.equal(f.workspace.head(), landing);
  assert.equal(git(dir, 'rev-list', '--parents', '-n1', landing), `${landing} ${before} ${target}`);
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Remote shared work\n');
  assert.equal(await fs.readFile(path.join(dir, 'other.txt'), 'utf8'), 'Unrelated local work\n');
  git(dir, 'restore', `--source=${backup.ref}`, '--worktree', '--', 'shared.txt');
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Local committed work\n');
  assert.equal(f.workspace.head(), landing);
});
