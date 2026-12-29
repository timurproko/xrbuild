import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { readHeldDiff, readHeldReview } from '../src/update-held-review.ts';
import { fastForward, WORKSPACE_MARKER } from '../src/update.ts';
import { fixture, git } from './helpers/update-fixture.ts';

test('the requested file review compares the held local copy with the incoming file without changing either', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  git(dir, 'switch', '-qc', 'work');
  const before = f.workspace.head();
  await fs.writeFile(path.join(dir, 'shared.txt'), 'Local shared work\n');
  const target = await f.workspace.publish('shared.txt', 'Remote shared work\n');
  const held = await fastForward(dir, f.ctx, { git: f.runner, role: 'workspace', lfs: 'required', marker: WORKSPACE_MARKER });
  assert.deepEqual(held.held, ['shared.txt']);
  const review = await readHeldReview(dir, f.runner);
  assert.deepEqual({ branch: review.branch, before: review.before, target: review.target, files: review.files },
    { branch: 'work', before, target, files: ['shared.txt'] });
  assert.deepEqual(await readHeldDiff(dir, f.runner, review.token, 'shared.txt'), [
    { kind: 'hunk', text: '@@ -1 +1 @@' }, { kind: 'removed', text: 'Local shared work' }, { kind: 'added', text: 'Remote shared work' },
  ]);
  await assert.rejects(readHeldDiff(dir, f.runner, review.token, '../other.txt'), /plan Update again/);
  assert.equal(f.workspace.head(), before);
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Local shared work\n');
  assert.equal(git(dir, 'for-each-ref', '--format=%(refname)', 'refs/xrb-update/backup/'), '');
  await fs.writeFile(path.join(dir, 'shared.txt'), 'New local work\n');
  await assert.rejects(readHeldDiff(dir, f.runner, review.token, 'shared.txt'), /plan Update again/);
});
