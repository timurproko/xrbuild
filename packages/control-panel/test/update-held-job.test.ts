import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { heldReviewToken } from '../src/update-held.ts';
import { runUpdate, UpdateFailure } from '../src/update.ts';
import { fixture, git } from './helpers/update-fixture.ts';

async function heldFixture(t: Parameters<typeof fixture>[0]) {
  const f = await fixture(t), dir = f.workspace.checkout, rebuilds: string[] = [];
  git(dir, 'switch', '-qc', 'work');
  const before = f.workspace.head();
  await fs.writeFile(path.join(dir, 'shared.txt'), 'Local shared work\n');
  const target = await f.workspace.publish('shared.txt', 'Remote shared work\n');
  const deps = { git: f.runner, rebuild: async (_pluginsOnly: boolean, _ctx: unknown, scope?: string) => { rebuilds.push(scope ?? ''); return ['tracker']; } };
  const held = await runUpdate(dir, f.ctx, deps);
  assert.deepEqual(held.repositories[0]!.held, ['shared.txt']);
  const marker = path.resolve(dir, git(dir, 'rev-parse', '--git-path', 'xrb-update-held'));
  const token = heldReviewToken(await fs.readFile(marker, 'utf8'));
  return { f, dir, before, target, deps, token, rebuilds };
}

test('the requested Update finishes normal build work after the reviewed backup-first checkout', async t => {
  const { f, dir, before, target, deps, token, rebuilds } = await heldFixture(t);
  const result = await runUpdate(dir, f.ctx, { ...deps, heldReviewToken: token });
  const workspace = result.repositories[0]!;
  assert.equal(result.state, 'updated');
  assert.equal(workspace.from, before);
  assert.equal(workspace.to, target);
  assert.deepEqual(workspace.heldBackup?.files, ['shared.txt']);
  assert.ok(workspace.heldBackup?.ref.startsWith('refs/xrb-update/backup/'));
  assert.equal(git(dir, 'show', `${workspace.heldBackup!.ref}:shared.txt`), 'Local shared work');
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Remote shared work\n');
  assert.deepEqual(rebuilds, ['all']);
  assert.equal(result.restartRequired, true);
});

test('the requested Update reports changed held work without replacing it or starting a rebuild', async t => {
  const { f, dir, before, deps, token, rebuilds } = await heldFixture(t);
  await fs.writeFile(path.join(dir, 'shared.txt'), 'New local work\n');
  await assert.rejects(runUpdate(dir, f.ctx, { ...deps, heldReviewToken: token }), error =>
    error instanceof UpdateFailure && /Held files changed/.test(error.result.repositories[0]?.error ?? ''));
  assert.equal(f.workspace.head(), before);
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'New local work\n');
  assert.equal(git(dir, 'for-each-ref', '--format=%(refname)', 'refs/xrb-update/backup/'), '');
  assert.deepEqual(rebuilds, []);
});
