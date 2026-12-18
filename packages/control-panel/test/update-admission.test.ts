import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import type { UpdateResult } from '../src/update.ts';
import { fixture, git } from './helpers/update-fixture.ts';

function gate() {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  return { wait, release };
}

async function serverFixture(t: TestContext) {
  const cleanup: Array<() => unknown> = [];
  // Test hooks run FIFO: release gates and close the server BEFORE fixture() removes its repositories.
  t.after(async () => { for (const close of cleanup.reverse()) await close(); });
  const f = await fixture(t), builds: boolean[] = [], buildScopes: string[] = [];
  const server = createServer({ repo: f.core.checkout, workspace: f.workspace.checkout, port: await freePort() });
  // These tests own explicit Update/status Git. Passive discovery has separate real-Git coverage.
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  cleanup.push(async () => { await server.close(); await Promise.all(server.panel.jobs.active().map(job => server.panel.jobs.wait(job))); });
  server.panel.desktopSetup = { isBusy: async () => false } as never;
  server.panel.updateDeps = { core: f.core.checkout, git: f.runner, outputsReady: async scope => buildScopes.includes('all') || buildScopes.includes(scope), rebuild: async (pluginsOnly, _ctx, scope) => { builds.push(pluginsOnly); buildScopes.push(scope ?? 'all'); return []; } };
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  const request = async (method: string, route = '/api/update') => {
    const response = await fetch(new URL(route, server.url), { method, headers: { origin: new URL(server.url).origin, 'content-type': 'application/json' } });
    return { status: response.status, data: await response.json() as any };
  };
  const finish = async (id: number) => server.panel.jobs.wait(server.panel.jobs.get(id)!);
  const project = { id: 'demo', dir: path.join(f.workspace.checkout, 'projects/demo'), manifest: { name: 'Demo' } } as never;
  return { ...f, server, request, finish, builds, buildScopes, project, onCleanup: (close: () => unknown) => cleanup.push(close) };
}

test('job cancellation and status bypass plugin discovery while an Update command is running', async t => {
  const f = await serverFixture(t);
  f.server.panel.synchronizePluginServices = async () => { assert.fail('Cancel and job polling must not require plugin discovery'); };
  const job = f.server.panel.jobs.start('update', null, 'Update', async ctx => {
    ctx.line('step pull');
    await ctx.run(process.execPath, ['-e', 'console.log("active");setInterval(()=>{},1000)']);
    assert.fail('next step ran after Cancel');
  });
  f.onCleanup(async () => { if (!job.endedMs) f.server.panel.jobs.cancel(job.id); await f.server.panel.jobs.wait(job); });
  const listed = await f.request('GET', '/api/jobs');
  assert.equal(listed.status, 200); assert.equal(listed.data.jobs[0].id, job.id);
  assert.equal((await f.request('POST', `/api/jobs/${job.id}/cancel`)).status, 200);
  await f.finish(job.id);
  const ended = await f.request('GET', `/api/jobs/${job.id}`);
  assert.equal(ended.status, 200); assert.equal(ended.data.cancelled, true); assert.equal(ended.data.state, 'cancelled'); assert.equal(ended.data.error, 'Update cancelled');
});

test('Update fetches and applies core changes even when plugin discovery keeps failing', { timeout: 90000 }, async t => {
  const f = await serverFixture(t), target = await f.core.publish();
  let scans = 0;
  f.server.panel.discoverPluginServices = async () => { scans++; throw new Error('Temporary metadata read error'); };
  await f.server.panel.synchronizePluginServices(true);
  assert.deepEqual(f.server.panel.pluginServiceStatus(), { pending: true, problem: null });
  assert.equal((await f.request('GET')).status, 200);
  const started = await f.request('POST');
  assert.equal(started.status, 202);
  const job = await f.finish(started.data.id);
  assert.equal(job.state, 'done', job.lines.join('\n'));
  assert.equal(f.core.head(), target);
  assert.equal(scans, 1, 'neither status nor Update requires another discovery pass');
});

test('regression: stale or unavailable plugin services cannot veto independent Git recovery', { timeout: 400000 }, async t => {
  for (const state of ['dirty plugin code', 'unavailable runtime']) for (const conflict of [false, true]) await t.test(`${state}; workspace ${conflict ? 'source conflict' : 'already current'}`, { timeout: 90000 }, async t => {
    const f = await serverFixture(t), plugin = path.join(f.workspace.publisher, 'plugins/demo');
    await fs.mkdir(plugin, { recursive: true });
    await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Demo', type: 'input', version: '1.0.0' }));
    await fs.writeFile(path.join(plugin, 'demo.js'), 'export const version=1;\n');
    await f.workspace.publish('other.txt', 'plugin added\n');
    git(f.workspace.checkout, 'fetch', 'origin'); git(f.workspace.checkout, 'merge', '--ff-only', 'origin/main');
    await f.server.panel.synchronizePluginServices(true);
    assert.equal(f.server.panel.pluginServiceStatus().pending, false);
    const target = await f.core.publish(), workspaceBefore = f.workspace.head();
    const workspaceTarget = conflict ? await f.workspace.publish('plugins/demo/demo.js', 'export const version=3;\n') : workspaceBefore;
    const edited = path.join(f.workspace.checkout, 'plugins/demo/demo.js');
    await fs.writeFile(edited, 'export const version=2;\n');
    if (state === 'unavailable runtime') f.server.panel.onPluginSourcesChanged = async () => { throw new Error('Plugin runtime unavailable'); };
    await f.server.panel.synchronizePluginServices(true);
    assert.equal(f.server.panel.pluginServiceStatus().pending, true);
    assert.match(f.server.panel.pluginServiceStatus().problem ?? '', /restart/i, 'a runtime failure cannot mask the detected code change');
    // Neither status nor Update admission should depend on another successful service-discovery pass.
    f.server.panel.synchronizePluginServices = async () => { assert.fail('Update must not require plugin discovery'); };
    const index = path.join(f.workspace.checkout, '.git/index'), indexBefore = await fs.readFile(index);
    const started = await f.request('POST'); assert.equal(started.status, 202);
    const job = await f.finish(started.data.id), result = job.result as UpdateResult;
    assert.equal(job.state, conflict ? 'failed' : 'done');
    assert.equal(f.core.head(), target); assert.equal(f.workspace.head(), workspaceBefore);
    const core = result.repositories.find(repo => repo.role === 'core')!, workspace = result.repositories.find(repo => repo.role === 'workspace')!;
    assert.equal(core.state, 'updated'); assert.equal(core.pending, false, 'workspace source cannot hold back independent core follow-up');
    assert.equal(workspace.state, conflict ? 'failed' : 'up-to-date'); assert.equal(workspace.fetched, true);
    if (conflict) {
      assert.match(workspace.error!, /plugins\/demo\/demo\.js/);
      assert.equal(result.steps.find(step => step.id === 'workspace-build')!.state, 'deferred');
    } else {
      assert.equal(workspace.error, null);
      assert.equal(result.state, 'pending-activation');
      assert.equal(result.steps.find(step => step.id === 'workspace-build')?.state, 'pending-activation');
    }
    assert.deepEqual(await fs.readFile(index), indexBefore);
    assert.equal(await fs.readFile(edited, 'utf8'), 'export const version=2;\n');
    assert.deepEqual(f.buildScopes, ['core']);
    assert.match(job.lines.at(-1)!, /Restart required/);
    const preserved = path.join(f.root, 'preserved-demo.js');
    if (conflict) {
      // Simulate explicit user recovery: preserve the edit, then restore the tracked base before retrying.
      await fs.rename(edited, preserved);
      await fs.writeFile(edited, 'export const version=1;\n');
    }
    // A successful Update owns automatic activation; the continuation is exercised in the restart fixture.
    if (!conflict) return;
    // A retry after a genuine conflict must not depend on service discovery.
    const retry = await f.request('POST'); assert.equal(retry.status, 202);
    const retried = await f.finish(retry.data.id); assert.equal(retried.state, 'done');
    assert.equal(f.workspace.head(), workspaceTarget);
    assert.equal(await fs.readFile(edited, 'utf8'), conflict ? 'export const version=3;\n' : 'export const version=2;\n');
    assert.deepEqual(f.buildScopes, ['core', 'workspace'], 'retry reuses completed core work');
    if (conflict) assert.equal(await fs.readFile(preserved, 'utf8'), 'export const version=2;\n');
  });
});

test('regression: reserving Update before status yields excludes real launches and a second Update', { timeout: 90000 }, async t => {
  const f = await serverFixture(t), entered = gate(), scan = gate(); f.onCleanup(scan.release);
  await f.core.publish();
  const scanning = new Set<string>();
  f.server.panel.updateDeps.git = async (args, cwd, opts) => {
    if (args[0] === 'rev-parse' && args[1] === '--show-toplevel') {
      // updateStatus starts both repository probes in parallel. Park both, otherwise the unblocked
      // probe can advance the shared call counter during the admission assertions below.
      scanning.add(cwd); if (scanning.size === 2) entered.release();
      await scan.wait;
    }
    return f.runner(args, cwd, opts);
  };
  // A GET that began first must drain, but Update must already own maintenance admission while it waits.
  const status = f.request('GET'); await entered.wait;
  assert.equal(scanning.size, 2); assert.equal(f.calls.length, 0, 'both original status probes are paused before counting new Git');
  const started = await f.request('POST'); assert.equal(started.status, 202);
  assert.equal(f.server.panel.jobs.active()[0]!.kind, 'update');
  const before = f.calls.length;
  assert.equal((await f.request('GET')).data.updating, true); assert.equal(f.calls.length, before);
  assert.equal((await f.request('POST')).status, 409); assert.equal(f.calls.length, before);
  assert.equal((await f.request('POST', '/api/host/rebuild')).status, 409);
  f.server.panel.synchronizePluginServices = async () => {};
  await assert.rejects(f.server.panel.run(f.project, 'built'), /wait for the update to finish/);
  await assert.rejects(f.server.panel.preview(f.project, 'built', 'token', { clientPort: f.server.port }), /wait for the update to finish/);
  await assert.rejects(f.server.panel.saveRunSettings(f.project, {}, null), /wait for the update to finish/);
  await assert.rejects(f.server.panel.packageSetupStatus(f.project), /wait for the update to finish/);
  scan.release(); await status;
  assert.equal((await f.finish(started.data.id)).state, 'done');
});

for (const kind of ['native', 'preview', 'hands']) test(`launch winning the final desktop-status await excludes Update (${kind})`, { timeout: 90000 }, async t => {
  const f = await serverFixture(t), checked = gate(), check = gate(), launchEntered = gate(), launch = gate();
  f.onCleanup(() => { check.release(); launch.release(); });
  await f.core.publish(); const before = f.core.head();
  // This gate is about preparation and Update; which settings a launch is admitted with has its own tests.
  f.server.panel.runSettings.capture = async () => ({}) as never;
  f.server.panel.synchronizePluginServices = async () => {};
  let first = true;
  f.server.panel.desktopSetup = { isBusy: async () => {
    if (first) { first = false; checked.release(); await check.wait; } return false;
  } } as never;
  const panel = f.server.panel as unknown as { runNative: () => Promise<void>; preparePreview: () => Promise<string> };
  panel.runNative = async () => { launchEntered.release(); await launch.wait; };
  panel.preparePreview = async () => { launchEntered.release(); await launch.wait; return 'http://127.0.0.1/'; };
  const update = f.request('POST'); await checked.wait;
  if (kind === 'hands') {
    const busy = t.mock.getter(f.server.panel.handSessions, 'busy', () => true);
    try {
      check.release(); const response = await update;
      assert.equal(response.status, 409); assert.match(response.data.error, /Hands owns capture/);
      assert.equal(f.server.panel.jobs.list().length, 0); assert.equal(f.core.head(), before);
      assert.equal(f.calls.length, 0, 'live Hands ownership must refuse Update before Git');
    } finally { busy.mock.restore(); }
    return;
  }
  const starting = kind === 'native' ? f.server.panel.run(f.project, 'built')
    : f.server.panel.preview(f.project, 'built', 'token', { clientPort: f.server.port });
  await launchEntered.wait; check.release();
  const response = await update;
  assert.equal(response.status, 409); assert.match(response.data.error, /starting/);
  assert.equal(f.server.panel.jobs.list().length, 0); assert.equal(f.core.head(), before);
  assert.equal(f.calls.length, 0, 'refusal occurs before Git'); launch.release(); await starting;
});

test('Update keeps active mutation, restart and setup guards despite the services-only recovery exception', async t => {
  const f = await serverFixture(t), panel = f.server.panel as unknown as Record<string, unknown>;
  for (const [field, value] of [['restartPending', true], ['changingPlugins', true], ['maintainingCache', true],
    ['pluginConsumers', 1], ['savingHands', true], ['settingsWrites', new Set(['demo'])]] as const) {
    const original = panel[field]; panel[field] = value;
    try { assert.equal((await f.request('POST')).status, field === 'restartPending' ? 503 : 409, field); }
    finally { panel[field] = original; }
  }
  f.server.panel.desktopSetup = { isBusy: async () => true } as never;
  assert.equal((await f.request('POST')).status, 409);
  assert.equal(f.calls.length, 0); assert.equal(f.server.panel.jobs.list().length, 0);
});

test('failed admission assertions release pending requests and queued work before fixture removal', { timeout: 90000 }, async t => {
  if (process.env.XRB_TEST_ADMISSION_CLEANUP_CHILD === '1') {
    const f = await serverFixture(t), entered = gate(), scan = gate();
    await f.core.publish(); let blocked = false;
    f.server.panel.updateDeps.git = async (args, cwd, opts) => {
      if (!blocked && args[0] === 'rev-parse') { blocked = true; entered.release(); await scan.wait; }
      return f.runner(args, cwd, opts);
    };
    const status = f.request('GET'); f.onCleanup(() => status); f.onCleanup(scan.release);
    await entered.wait;
    assert.equal((await f.request('POST')).status, 202);
    throw new Error('intentional admission assertion failure');
  }
  const env: NodeJS.ProcessEnv = { ...process.env, XRB_TEST_ADMISSION_CLEANUP_CHILD: '1' };
  delete env.NODE_TEST_CONTEXT; // This is an independent test runner, not a child of this runner's isolation protocol.
  await assert.rejects(promisify(execFile)(process.execPath, ['--test', '--test-name-pattern=^failed admission assertions', import.meta.filename], {
    env, timeout: 60000,
  }), error => {
    const child = error as { code: number; killed?: boolean; stdout: string };
    assert.equal(child.code, 1); assert.ok(!child.killed);
    assert.match(child.stdout, /intentional admission assertion failure/);
    // The queued update ends before the fixture goes: it finishes, or the closing server cancels and drains it (shutdown
    // cleanup of owned maintenance since interrupted rebuild recovery); it is never left running.
    assert.match(child.stdout, /\[job 1\] (?:done|cancelled: Update cancelled)/);
    assert.doesNotMatch(child.stdout, /hookFailed|event loop has already resolved/);
    return true;
  });
});
