import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { runUpdate, UpdateFailure } from '../src/update.ts';
import { updateFailureNotice } from '../ui/features/console/rebuild-dialog.js';
import { keptWorkspaceNotice } from '../ui/features/console/update-notice.js';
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

// A clean branch is only returned to the default when the local default holds nothing unmerged; otherwise the branch stays
// and the quiet notice says why. Branches with uncommitted work or commits take the update (update-live-branch.test.ts).
const keepUnmergedDefault = async (f: Awaited<ReturnType<typeof fixture>>) => {
  const dir = f.workspace.checkout;
  await fs.writeFile(path.join(dir, 'shared.txt'), 'Local app settings\n');
  git(dir, 'add', '--', 'shared.txt'); git(dir, 'commit', '-qm', 'Save local app settings');
  git(dir, 'switch', '--no-track', '-qc', topic, 'origin/main');
};

test('Update keeps a clean branch in place when the local default has unmerged commits and explains why in a notice', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await keepUnmergedDefault(f);
  await f.workspace.publish('other.txt', 'Remote app defaults\n');
  const before = await snapshot(dir), localDefault = git(dir, 'rev-parse', 'main');
  const result = await runUpdate(dir, f.ctx, { core: f.core.checkout, git: f.runner });
  assert.equal(result.state, 'up-to-date');
  assert.equal(result.title, 'Already up to date');
  const notice = keptWorkspaceNotice({ kind: 'update', state: 'done', result });
  assert.ok(notice);
  assert.equal(notice.title, 'Workspace stayed on its branch');
  assert.equal(notice.message, 'Branch main contains commits not on origin/main and was left in place.');
  assert.match(notice.details, /preserve local work, switch safely to main tracking origin\/main, then retry Update/);
  assert.deepEqual(await snapshot(dir), before);
  assert.equal(git(dir, 'rev-parse', 'main'), localDefault);
  assert.equal(git(dir, 'config', '--local', '--get-regexp', '^branch[.]'), 'branch.main.remote origin\nbranch.main.merge refs/heads/main');
});

// Reported defect: an Update that advanced core past a workspace on its own branch ended in "Update needs attention"
// with a Restart button, instead of the automatic restart a successful core Update gets.
test('Update advances core past a workspace branch with uncommitted work and asks for the automatic restart', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  git(dir, 'switch', '-qc', topic);
  await fs.writeFile(path.join(dir, 'app-draft.json'), 'Local app settings\n');
  const before = await snapshot(dir), target = await f.core.publish();
  const result = await runUpdate(dir, f.ctx, { core: f.core.checkout, git: f.runner, coreHostCurrent: async () => true, rebuild: async () => [] });
  assert.equal(result.state, 'updated');
  assert.equal(result.title, 'Updated, restart needed');
  assert.equal(result.restartRequired, true);
  assert.equal(f.core.head(), target);
  assert.notEqual(result.steps.find(step => step.id === 'workspace-build')?.state, 'deferred');
  assert.equal(keptWorkspaceNotice({ kind: 'update', state: 'done', result }), null);
  assert.deepEqual(await snapshot(dir), before);
});

// Only the kept workspace became a notice: a core that cannot update still fails the Update and opens the attention dialog.
test('a core refusal still fails the Update when the workspace is also kept on its branch', async t => {
  const f = await fixture(t), dir = f.workspace.checkout;
  await keepUnmergedDefault(f);
  await f.core.publish('shared.txt', 'Remote core change\n');
  await fs.writeFile(path.join(f.core.checkout, 'shared.txt'), 'Local core edit\n');
  await assert.rejects(runUpdate(dir, f.ctx, { core: f.core.checkout, git: f.runner }), (error: unknown) => {
    assert.ok(error instanceof UpdateFailure);
    assert.equal(error.result.state, 'failed');
    assert.equal(updateFailureNotice({ result: error.result }).message, 'Local changes in the core would be overwritten. Reconcile them, then retry.');
    return true;
  });
});
