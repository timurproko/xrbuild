import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { runUpdate, UpdateFailure } from '../src/update.ts';
import { updateFailureNotice } from '../ui/rebuild-dialog.js';
import { fixture, git, snapshot } from './helpers/update-fixture.ts';

const topic = 'feature/workspace-app-settings';

// OpenSpec (control-panel): Update a Git workspace with a removed or unsuitable upstream.
test('Update leaves a retired workspace branch intact and advances the default', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  const before = f.workspace.head();
  git(dir, 'push', '-q', 'origin', `HEAD:${topic}`);
  git(dir, 'switch', '-q', '--track', `origin/${topic}`);
  git(dir, 'push', '-q', 'origin', '--delete', topic);
  const target = await f.workspace.publish('shared.txt', 'Updated app settings\n');
  const result = await runUpdate(dir, f.ctx, { core: f.core.checkout, git: f.runner, rebuild: async () => [] });
  assert.equal(result.state, 'updated');
  assert.equal(git(dir, 'symbolic-ref', 'HEAD'), 'refs/heads/main');
  assert.equal(git(dir, 'rev-parse', '--abbrev-ref', '@{upstream}'), 'origin/main');
  assert.equal(f.workspace.head(), target);
  assert.equal(git(dir, 'rev-parse', `refs/heads/${topic}`), before);
  assert.equal(git(dir, 'config', '--get', `branch.${topic}.merge`), `refs/heads/${topic}`);
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Updated app settings\n');
});

test('Update recreates an absent local default or repairs its missing tracking without moving HEAD', async t => {
  for (const kind of ['absent local default', 'no upstream'] as const) await t.test(kind, async t => {
    const f = await fixture(t), dir = f.workspace.checkout, head = f.workspace.head();
    if (kind === 'absent local default') {
      git(dir, 'switch', '-qc', topic);
      git(dir, 'branch', '-d', 'main');
    } else git(dir, 'branch', '--unset-upstream');
    const result = await runUpdate(dir, f.ctx, { core: f.core.checkout, git: f.runner });
    assert.equal(result.state, 'up-to-date');
    assert.equal(f.workspace.head(), head);
    assert.equal(git(dir, 'symbolic-ref', 'HEAD'), 'refs/heads/main');
    assert.equal(git(dir, 'rev-parse', '--abbrev-ref', '@{upstream}'), 'origin/main');
  });
});

test('Update explains why a workspace with uncommitted changes or unmerged commits did not switch', async t => {
  for (const kind of ['staged', 'untracked', 'unmerged commit', 'unmerged default'] as const) await t.test(kind, async t => {
    const f = await fixture(t), dir = f.workspace.checkout;
    if (kind !== 'unmerged default') git(dir, 'switch', '-qc', topic);
    const file = kind === 'untracked' ? 'app-draft.json' : 'shared.txt';
    await fs.writeFile(path.join(dir, file), 'Local app settings\n');
    if (kind !== 'untracked') git(dir, 'add', '--', file);
    if (kind.startsWith('unmerged')) git(dir, 'commit', '-qm', 'Save local app settings');
    if (kind === 'unmerged default') git(dir, 'switch', '--no-track', '-qc', topic, 'origin/main');
    await f.workspace.publish('other.txt', 'Remote app defaults\n');
    const before = await snapshot(dir), localDefault = git(dir, 'rev-parse', 'main');
    const localFile = await fs.readFile(path.join(dir, file), 'utf8');
    await assert.rejects(runUpdate(dir, f.ctx, { core: f.core.checkout, git: f.runner }), (error: unknown) => {
      assert.ok(error instanceof UpdateFailure);
      const notice = updateFailureNotice({ result: error.result });
      assert.match(notice.message, kind.startsWith('unmerged') ? /commits missing from the remote default branch/ : /uncommitted changes/);
      return true;
    });
    assert.deepEqual(await snapshot(dir), before);
    assert.equal(git(dir, 'rev-parse', 'main'), localDefault);
    assert.equal(await fs.readFile(path.join(dir, file), 'utf8'), localFile);
    assert.equal(git(dir, 'config', '--local', '--get-regexp', '^branch[.]'), 'branch.main.remote origin\nbranch.main.merge refs/heads/main');
  });
});
