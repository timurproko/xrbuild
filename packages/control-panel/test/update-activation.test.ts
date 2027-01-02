import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onTeardown } from '@xr-build/test-runner/temp';
import { loadedUpdateRevisions, pendingUpdateWorkspace, runUpdate } from '../src/update.ts';
import { fixture, git } from './helpers/update-fixture.ts';

for (const state of ['success', 'stale', 'different-port', 'running-other-port', 'stale-with-build-marker', 'failed'] as const) test(`workspace continuation: ${state}`, async t => {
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
  await f.core.publish();
  const differentPort = state === 'different-port' || state === 'running-other-port';
  if (state === 'stale' || differentPort) git(root, 'commit', '--allow-empty', '-qm', 'already ahead');
  else await f.workspace.publish();
  const alreadyRunning = state === 'running-other-port' ? await loadedUpdateRevisions(f.core.checkout, root, f.runner) : undefined;
  const update = await runUpdate(root, f.ctx, deps);
  assert.equal(update.state, 'pending-activation'); assert.equal(update.restartRequired, true);
  assert.match(update.summary, /Workspace plugins finish after restart/);
  assert.deepEqual(built, ['core']);
  assert.equal(await pendingUpdateWorkspace(f.core.checkout, root, origin('original'), deps), null, 'the original instance cannot resume');
  assert.equal(await pendingUpdateWorkspace(f.core.checkout, root, origin('other-port', 5211), deps), null, 'another panel using the same checkouts cannot resume');
  if (state === 'stale' || state === 'stale-with-build-marker') git(root, 'commit', '--allow-empty', '-qm', 'change the workspace revision');
  const replacement = { ...origin('replacement', differentPort ? 5211 : 5210),
    loaded: alreadyRunning ?? await loadedUpdateRevisions(f.core.checkout, root, f.runner) };
  if (state === 'stale' || differentPort || state === 'stale-with-build-marker') {
    const localHead = f.workspace.head();
    assert.equal(await pendingUpdateWorkspace(f.core.checkout, root, replacement, deps), null);
    assert.deepEqual(built, ['core']);
    const retried = await runUpdate(root, f.ctx, { ...deps, activation: replacement });
    assert.equal(f.calls.filter(call => call.args[0] === 'fetch').length, 4, 'both checkouts are revalidated before explicit recovery');
    assert.ok(retried.repositories.every(repo => repo.from === repo.to));
    assert.equal(f.workspace.head(), localHead);
    assert.equal(retried.restartRequired, !!alreadyRunning, 'only a panel that still serves the old core needs a restart');
    assert.equal(retried.steps.find(step => step.id === 'workspace-build')?.state, 'completed');
    assert.deepEqual(built, ['core', 'workspace']);
    const current = await runUpdate(root, f.ctx, { ...deps, activation: replacement });
    assert.equal(current.steps.some(step => step.id === 'workspace-build'), false, 'successful explicit recovery consumes the stale receipt');
    return;
  }
  const resume = await pendingUpdateWorkspace(f.core.checkout, root, replacement, deps);
  assert.ok(resume);
  f.calls.length = 0;
  if (state === 'failed') {
    fail = true;
    await assert.rejects(resume(f.ctx), /test build failed.*Retry Update/);
    assert.equal(await pendingUpdateWorkspace(f.core.checkout, root, origin('third-instance'), deps), null, 'no automatic retry after a genuine failure');
    assert.deepEqual(built, ['core']);
    fail = false;
    const retried = await runUpdate(root, f.ctx, { ...deps, activation: replacement });
    assert.ok(retried.repositories.every(repo => repo.from === repo.to));
    assert.equal(retried.restartRequired, false, 'finishing an already-activated revision must not queue another restart');
    assert.deepEqual(built, ['core', 'workspace']);
  } else {
    await resume(f.ctx);
    assert.deepEqual(built, ['core', 'workspace']);
    assert.equal(await pendingUpdateWorkspace(f.core.checkout, root, origin('another'), deps), null);
    assert.ok(!f.calls.some(({ args }) => ['fetch', 'ls-remote', 'merge'].includes(args[0]!)));
  }
});

test('prepared workspace continuation waits for activation and rechecks revisions', async t => {
  const { createServer } = await import('../src/server.ts');
  const { freePort } = await import('../src/host-runner.ts');
  const f = await fixture(t), root = f.workspace.checkout, port = await freePort();
  const built: string[] = [];
  const deps = { core: f.core.checkout, git: f.runner, activation: { instanceId: 'original', endpoint: `http://127.0.0.1:${port}` },
    outputsReady: async (scope: string) => built.includes(scope),
    rebuild: async (_pluginsOnly: boolean, _ctx: unknown, scope?: string) => { built.push(scope!); return []; } };
  await f.core.publish(); await f.workspace.publish();
  assert.equal((await runUpdate(root, f.ctx, deps)).state, 'pending-activation');
  const server = createServer({ repo: f.core.checkout, workspace: root, port });
  onTeardown(t, () => server.close());
  server.panel.updateDeps = deps;
  await server.panel.rememberUpdateStartup();
  assert.ok(await server.panel.prepareActivatedWorkspace());
  assert.deepEqual(built, ['core']);
  assert.equal(server.panel.jobs.list().some(job => job.title === 'Finish workspace plugins after Update'), false);
  git(root, 'commit', '--allow-empty', '-qm', 'change after preparation');
  await server.panel.resumeActivatedWorkspace();
  const job = server.panel.jobs.list().find(item => item.title === 'Finish workspace plugins after Update');
  assert.ok(job);
  await server.panel.jobs.wait(job);
  assert.deepEqual(built, ['core']);
});
