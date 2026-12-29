import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { saveHeldBackupFromMarker } from '../src/update-backup.ts';
import { checkoutFetchedCommit } from '../src/update-checkout.ts';
import { fastForward, WORKSPACE_MARKER } from '../src/update.ts';
import { fixture, git } from './helpers/update-fixture.ts';

test('the requested Update does not overwrite staged work outside the held files', async t => {
  const f = await fixture(t), dir = f.workspace.checkout, publisher = f.workspace.publisher;
  git(dir, 'switch', '-qc', 'work');
  const before = f.workspace.head();
  await fs.writeFile(path.join(dir, 'shared.txt'), 'Local shared work\n');
  await fs.writeFile(path.join(publisher, 'shared.txt'), 'Remote shared work\n');
  await fs.writeFile(path.join(publisher, 'other.txt'), 'Remote other work\n');
  git(publisher, 'add', '.'); git(publisher, 'commit', '-qm', 'Update shared and other');
  git(publisher, 'push', '-q', 'origin', 'HEAD:main');
  const target = git(publisher, 'rev-parse', 'HEAD');
  const result = await fastForward(dir, f.ctx, { git: f.runner, role: 'workspace', lfs: 'required', marker: WORKSPACE_MARKER });
  assert.deepEqual(result.held, ['shared.txt']);
  const marker = path.resolve(dir, git(dir, 'rev-parse', '--git-path', 'xrb-update-held'));
  const backup = await saveHeldBackupFromMarker(dir, f.runner, marker);
  await fs.writeFile(path.join(dir, 'other.txt'), 'New staged work\n');
  git(dir, 'add', 'other.txt');
  await assert.rejects(checkoutFetchedCommit(dir, { git: f.runner, workspace: true, before, target, branch: 'work',
    heldBackup: { ref: backup.ref, commit: backup.commit, files: backup.files, contents: backup.contents },
    ensureUnchanged: async () => {}, line: f.ctx.line }));
  assert.equal(f.workspace.head(), before);
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Local shared work\n');
  assert.equal(await fs.readFile(path.join(dir, 'other.txt'), 'utf8'), 'New staged work\n');
  assert.equal(git(dir, 'show', ':other.txt'), 'New staged work');
  assert.equal(git(dir, 'show', `${backup.ref}:shared.txt`), 'Local shared work');
});
