import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pendingUpdateWorkspace, runUpdate } from '../src/update.ts';
import { fixture, git } from './helpers/update-fixture.ts';

for (const state of ['success', 'stale', 'failed'] as const) test(`workspace continuation: ${state}`, async t => {
  const f = await fixture(t), root = f.workspace.checkout;
  const built: string[] = [];
  let fail = false;
  const origin = (instanceId: string, port = 5210) => ({ instanceId, endpoint: `http://127.0.0.1:${port}` });
  const deps = { core: f.core.checkout, git: f.runner, activation: origin('original'),
    outputsReady: async (scope: string) => built.includes(scope),
    rebuild: async (_pluginsOnly: boolean, _ctx: unknown, scope?: string) => {
      if (fail && scope === 'workspace') throw new Error('test build failed');
      built.push(scope!); return [];
    } };
  await f.core.publish(); await f.workspace.publish();
  const update = await runUpdate(root, f.ctx, deps);
  assert.equal(update.state, 'pending-activation'); assert.equal(update.restartRequired, true);
  assert.match(update.summary, /Workspace plugins finish after restart/);
  assert.deepEqual(built, ['core']);
  assert.equal(await pendingUpdateWorkspace(f.core.checkout, root, origin('original'), deps), null, 'the original instance cannot resume');
  assert.equal(await pendingUpdateWorkspace(f.core.checkout, root, origin('other-port', 5211), deps), null, 'another panel using the same checkouts cannot resume');
  if (state === 'stale') {
    git(root, 'commit', '--allow-empty', '-qm', 'change the workspace revision');
    assert.equal(await pendingUpdateWorkspace(f.core.checkout, root, origin('replacement'), deps), null);
    assert.deepEqual(built, ['core']);
    return;
  }
  const resume = await pendingUpdateWorkspace(f.core.checkout, root, origin('replacement'), deps);
  assert.ok(resume);
  f.calls.length = 0;
  if (state === 'failed') {
    fail = true;
    await assert.rejects(resume(f.ctx), /test build failed.*Retry Update/);
    assert.equal(await pendingUpdateWorkspace(f.core.checkout, root, origin('third-instance'), deps), null, 'no automatic retry after a genuine failure');
    assert.deepEqual(built, ['core']);
    fail = false;
    await runUpdate(root, f.ctx, { ...deps, activation: origin('replacement') });
    assert.ok(built.some(scope => scope === 'workspace' || scope === 'all'));
  } else {
    await resume(f.ctx);
    assert.deepEqual(built, ['core', 'workspace']);
    assert.equal(await pendingUpdateWorkspace(f.core.checkout, root, origin('another'), deps), null);
    assert.ok(!f.calls.some(({ args }) => ['fetch', 'ls-remote', 'merge'].includes(args[0]!)));
  }
});
