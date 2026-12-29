import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { saveHeldBackupFromMarker } from '../src/update-backup.ts';
import { checkoutFetchedCommit, resumeProtectedCheckout } from '../src/update-checkout.ts';
import { fastForward, WORKSPACE_MARKER, type GitRunner } from '../src/update.ts';
import { fixture, git } from './helpers/update-fixture.ts';

async function heldFixture(t: Parameters<typeof fixture>[0]) {
  const f = await fixture(t), dir = f.workspace.checkout, publisher = f.workspace.publisher;
  const file = 'projects/app/loading.ts';
  await fs.mkdir(path.join(publisher, 'projects/app'), { recursive: true });
  await fs.writeFile(path.join(publisher, file), 'const label = "original";\n');
  git(publisher, 'add', file); git(publisher, 'commit', '-qm', 'Add loading label');
  git(publisher, 'push', '-q', 'origin', 'HEAD:main'); git(dir, 'pull', '-q', '--ff-only');
  const before = f.workspace.head();
  await fs.writeFile(path.join(dir, file), 'const label = "staged";\n');
  git(dir, 'add', file);
  await fs.writeFile(path.join(dir, file), 'const label = "local";\n');
  await fs.writeFile(path.join(dir, 'other.txt'), 'Unrelated local work\n');
  const target = await f.workspace.publish(file, 'const label = "remote";\n');
  const result = await fastForward(dir, f.ctx, { git: f.runner, role: 'workspace', lfs: 'required', marker: WORKSPACE_MARKER });
  assert.deepEqual(result.held, [file]);
  const marker = path.resolve(dir, git(dir, 'rev-parse', '--git-path', 'xrb-update-held'));
  const backup = await saveHeldBackupFromMarker(dir, f.runner, marker);
  return { f, dir, file, before, target, backup };
}

test('the requested Update backs up held copies before replacing them and preserves staged work', async t => {
  const { f, dir, file, before, target, backup } = await heldFixture(t);
  let checkedBeforeWrite = false;
  const runner: GitRunner = async (args, cwd, options) => {
    if (args[0] === 'checkout-index') {
      checkedBeforeWrite = true;
      assert.equal(git(dir, 'show', `${backup.ref}:${file}`), 'const label = "local";');
      assert.equal(await fs.readFile(path.join(dir, file), 'utf8'), 'const label = "local";\n');
      assert.equal(f.workspace.head(), before);
    }
    return f.runner(args, cwd, options);
  };
  await checkoutFetchedCommit(dir, { git: runner, workspace: true, before, target, branch: 'main',
    heldBackup: { ref: backup.ref, commit: backup.commit, files: backup.files, contents: backup.contents },
    ensureUnchanged: async () => {}, line: f.ctx.line });
  assert.equal(checkedBeforeWrite, true);
  assert.equal(f.workspace.head(), target);
  assert.equal(await fs.readFile(path.join(dir, file), 'utf8'), 'const label = "remote";\n');
  assert.equal(git(dir, 'show', `:${file}`), 'const label = "staged";');
  assert.equal(await fs.readFile(path.join(dir, 'other.txt'), 'utf8'), 'Unrelated local work\n');
  git(dir, 'restore', `--source=${backup.ref}`, '--worktree', '--', file);
  assert.equal(await fs.readFile(path.join(dir, file), 'utf8'), 'const label = "local";\n');
  assert.equal(f.workspace.head(), target);
});

test('the requested Update resumes a held checkout with its backup after interruption', async t => {
  const { f, dir, file, before, target, backup } = await heldFixture(t);
  const interrupted: GitRunner = async (args, cwd, options) => args[0] === 'update-ref' && args.includes('refs/heads/main')
    ? { code: 1, output: 'Interrupted before moving the branch' } : f.runner(args, cwd, options);
  await assert.rejects(checkoutFetchedCommit(dir, { git: interrupted, workspace: true, before, target, branch: 'main',
    heldBackup: { ref: backup.ref, commit: backup.commit, files: backup.files, contents: backup.contents },
    ensureUnchanged: async () => {}, line: f.ctx.line }), /Branch changed during Update/);
  assert.equal(f.workspace.head(), before);
  assert.equal(await fs.readFile(path.join(dir, file), 'utf8'), 'const label = "remote";\n');
  assert.equal(git(dir, 'show', `${backup.ref}:${file}`), 'const label = "local";');
  await resumeProtectedCheckout(dir, f.runner, f.ctx.line);
  assert.equal(f.workspace.head(), target);
  assert.equal(git(dir, 'show', `:${file}`), 'const label = "staged";');
  git(dir, 'restore', `--source=${backup.ref}`, '--worktree', '--', file);
  assert.equal(await fs.readFile(path.join(dir, file), 'utf8'), 'const label = "local";\n');
});
