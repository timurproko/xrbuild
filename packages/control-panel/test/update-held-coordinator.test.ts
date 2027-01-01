import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { applyHeldUpdate, heldReviewToken } from '../src/update-held.ts';
import { fastForward, WORKSPACE_MARKER, type GitRunner } from '../src/update.ts';
import { fixture, git } from './helpers/update-fixture.ts';

async function heldFixture(t: Parameters<typeof fixture>[0], committed = false) {
  const f = await fixture(t), dir = f.workspace.checkout;
  git(dir, 'switch', '-qc', 'work');
  await fs.writeFile(path.join(dir, 'shared.txt'), 'Local shared work\n');
  if (committed) { git(dir, 'add', 'shared.txt'); git(dir, 'commit', '-qm', 'Local shared work'); }
  const before = f.workspace.head(), target = await f.workspace.publish('shared.txt', 'Remote shared work\n');
  await fs.writeFile(path.join(dir, 'other.txt'), 'Unrelated local work\n');
  const result = await fastForward(dir, f.ctx, { git: f.runner, role: 'workspace', lfs: 'required', marker: WORKSPACE_MARKER });
  assert.deepEqual(result.held, ['shared.txt']);
  const marker = path.resolve(dir, git(dir, 'rev-parse', '--git-path', 'xrb-update-held'));
  return { f, dir, before, target, marker, token: heldReviewToken(await fs.readFile(marker, 'utf8')) };
}

for (const committed of [false, true]) test(`the requested Update backs up and applies a ${committed ? 'committed branch' : 'working-copy'} conflict`, async t => {
  const { f, dir, before, target, marker, token } = await heldFixture(t, committed);
  const result = await applyHeldUpdate(dir, f.ctx, f.runner, token);
  assert.equal(result.before, before);
  assert.equal(f.workspace.head(), result.target);
  assert.equal(git(dir, 'merge-base', '--is-ancestor', target, result.target), '');
  assert.equal(git(dir, 'show', `${result.backup}:shared.txt`), 'Local shared work');
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Remote shared work\n');
  assert.equal(await fs.readFile(path.join(dir, 'other.txt'), 'utf8'), 'Unrelated local work\n');
  assert.equal(await fs.stat(marker).then(() => true, () => false), false);
  assert.ok(f.lines.some(line => line.includes(result.backup)));
  git(dir, 'restore', `--source=${result.backup}`, '--worktree', '--', 'shared.txt');
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Local shared work\n');
});

test('the requested Update refuses changed held files before backup or checkout', async t => {
  const { f, dir, before, token } = await heldFixture(t);
  await fs.writeFile(path.join(dir, 'shared.txt'), 'New local work\n');
  await assert.rejects(applyHeldUpdate(dir, f.ctx, f.runner, token), /Held files changed/);
  assert.equal(f.workspace.head(), before);
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'New local work\n');
  assert.equal(git(dir, 'for-each-ref', '--format=%(refname)', 'refs/xrb-update/backup/'), '');
});

test('the requested Update refuses a newer remote before backup or checkout', async t => {
  const { f, dir, before, token } = await heldFixture(t);
  await f.workspace.publish('shared.txt', 'Newer remote work\n');
  await assert.rejects(applyHeldUpdate(dir, f.ctx, f.runner, token), /Remote update changed/);
  assert.equal(f.workspace.head(), before);
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Local shared work\n');
  assert.equal(git(dir, 'for-each-ref', '--format=%(refname)', 'refs/xrb-update/backup/'), '');
});

// Each name is a file Git keeps while that operation is unfinished; the held check must see every one, not just the first
// and last that one batched lookup returns.
test('the requested Update refuses while any unfinished Git operation file is present', async t => {
  const { f, dir, before, token } = await heldFixture(t);
  for (const name of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'sequencer', 'BISECT_START', 'xrb-update-checkout']) {
    const file = path.resolve(dir, git(dir, 'rev-parse', '--git-path', name));
    await fs.writeFile(file, '');
    await assert.rejects(applyHeldUpdate(dir, f.ctx, f.runner, token), /Another Git operation is in progress/, name);
    await fs.rm(file);
    assert.equal(f.workspace.head(), before, name);
  }
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Local shared work\n');
});

// When Git's batched answer does not name one path per name, each name is looked up on its own; a started operation
// is still refused for every name, not only the ones a short answer happens to cover.
test('the requested Update still finds each operation file when Git answers the batched lookup short', async t => {
  const { f, dir, before, token } = await heldFixture(t);
  let shortAnswers = 0;
  const shortBatch: GitRunner = async (args, cwd, options) => {
    const result = await f.runner(args, cwd, options);
    if (args[0] !== 'rev-parse' || args.filter(arg => arg === '--git-path').length < 2) return result;
    shortAnswers++;
    return { ...result, output: `${result.output.split('\n')[0]}\n` };
  };
  const names = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'sequencer', 'BISECT_START', 'xrb-update-checkout'];
  for (const name of names) {
    const file = path.resolve(dir, git(dir, 'rev-parse', '--git-path', name));
    await fs.writeFile(file, '');
    await assert.rejects(applyHeldUpdate(dir, f.ctx, shortBatch, token), /Another Git operation is in progress/, name);
    await fs.rm(file);
  }
  assert.equal(shortAnswers, names.length);
  assert.equal(f.workspace.head(), before);
});
