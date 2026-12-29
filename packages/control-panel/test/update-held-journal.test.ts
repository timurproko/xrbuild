import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { heldContents, saveHeldBackup } from '../src/update-backup.ts';
import { checkoutFetchedCommit, resumeProtectedCheckout } from '../src/update-checkout.ts';
import { fixture, git } from './helpers/update-fixture.ts';

test('the requested backup remains required when an interrupted checkout resumes', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  const before = f.workspace.head(), target = await f.workspace.publish('shared.txt', 'Remote revision\n');
  git(dir, 'fetch', '-q', 'origin');
  const files = ['shared.txt'], contents = await heldContents(dir, files);
  const ref = await saveHeldBackup(dir, f.runner, { branch: 'main', before, target, files, contents, defaultBranch: 'main' });
  const commit = git(dir, 'rev-parse', ref);
  git(dir, 'update-ref', '-d', ref);
  await assert.rejects(checkoutFetchedCommit(dir, { git: f.runner, workspace: true, before, target, branch: 'main',
    heldBackup: { ref, commit }, ensureUnchanged: async () => {}, line: f.ctx.line }), /backup is missing or changed/);
  assert.equal(f.workspace.head(), before);
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'one\n');
  git(dir, 'update-ref', ref, commit);
  await resumeProtectedCheckout(dir, f.runner, f.ctx.line);
  assert.equal(f.workspace.head(), target);
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Remote revision\n');
  assert.equal(git(dir, 'rev-parse', ref), commit);
});
