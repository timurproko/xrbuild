import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { openLog } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';

test('slow discovery during a build serves read-only views but keeps fresh-service actions gated', { timeout: 15_000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'discovery-deadline' });
  const logfile = path.join(root, 'control-panel.log');
  openLog(false, logfile);
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace'), project = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(repo);
  await fs.mkdir(project, { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist' }));
  const app = createServer({ repo, workspace, port: await freePort() });
  const entered = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>(), finishBuild = Promise.withResolvers<void>();
  let scans = 0, validated = 0;
  app.panel.packagers = { problems: [], found: [{ dir: 'fixture', packager: {
    name: 'station', standalone: true, identityFields: [], validate() { validated++; return []; },
    async build() { assert.fail('a stale view or refused action must not call the packager'); },
  } }] };
  app.panel.discoveryTimeoutMs = 2500;
  app.panel.discoverPluginServices = async (_repo, _workspace, stage) => {
    scans++;
    stage?.('runtime lookup');
    entered.resolve();
    await finish.promise;
    return { revision: 'fixture', code: new Map(), roots: [], problem: null };
  };
  const listening = once(app.server, 'listening');
  app.server.listen(app.port, '127.0.0.1');
  onTeardown(t, () => app.close());
  await listening;
  const request = (route: string, ms = 5000, options?: RequestInit) => fetch(new URL(route, app.url), { signal: AbortSignal.timeout(ms), ...options });
  const build = app.panel.jobs.start('package', null, 'build and package', () => finishBuild.promise);
  try {
    let extensionAnswered = false;
    const extensions = request('/api/panel-extensions').then(response => { extensionAnswered = true; return response; });
    void extensions.catch(() => {});
    await Promise.race([entered.promise, extensions.then(() => assert.fail('discovery never entered'))]);
    const [health, runState, preparation] = await Promise.all(['/api/ping', '/api/run/state', '/api/preparing'].map(route => request(route, 1500)));
    assert.equal(health.status, 200);
    assert.equal((await health.json()).instanceId, app.panel.instanceId);
    assert.equal(runState.status, 200);
    assert.deepEqual(await runState.json(), app.panel.runner.state());
    assert.equal(preparation.status, 404);
    assert.equal(build.state, 'running');
    for (const route of ['/', '/settings/', '/api/panel', '/api/packages', '/api/projects', '/api/plugins/manage']) {
      const response = await request(route, 1500);
      assert.equal(response.status, 200, route);
      if (route === '/api/projects' || route === '/api/plugins/manage') assert.equal(response.headers.get('x-xrb-plugin-discovery'), 'checking');
      if (route === '/api/projects') assert.equal((await response.json()).projects[0].packaging.packager, 'station');
      else await response.text();
    }
    assert.equal(validated, 0, 'a provisional view uses existing metadata without calling the packager validator');
    assert.deepEqual(await (await request('/api/plugins/discovery')).json(), { checking: true });
    const action = () => request('/api/projects/sample/package', 5000, { method: 'POST', headers: { origin: new URL(app.url).origin } });
    for (const response of [await action(), await action()]) {
      assert.equal(response.status, 503, 'a mutation refusing stale services');
      const body = await response.json();
      assert.equal(body.details.code, 'plugin-discovery-pending');
      assert.match(body.error, /Checking plugins.*retry the action/i);
      assert.doesNotMatch(body.error, /restart/i);
    }
    assert.equal(extensionAnswered, false, 'a read requiring fresh discovery still waits after the action deadline');
    assert.equal((await request('/api/projects', 1500)).status, 200, 'new readers also succeed after the deadline');
    assert.equal(scans, 1);
    const log = await fs.readFile(logfile, 'utf8');
    assert.match(log, /Warning: discovery still running in runtime lookup after \d+ ms \(catalog=\d+ ms, runtime lookup=\d+ ms\)/);
    assert.match(log, /Warning: discovery deadline exceeded in runtime lookup/);
    finish.resolve();
    assert.equal((await extensions).status, 200, 'the waiting read completes on the same scan');
    assert.deepEqual(await (await request('/api/plugins/discovery')).json(), { checking: false });
    assert.equal((await request('/api/projects?afterDiscovery=1')).headers.get('x-xrb-plugin-discovery'), null);
    assert.ok(validated > 0, 'the settled view uses the checked plugin services normally');
    assert.equal(scans, 1, 'repainting a settled view does not trigger a scan');
  } finally {
    finish.resolve(); finishBuild.resolve();
    await app.panel.jobs.wait(build);
  }
});

test('closing the panel disconnects a read waiting on plugin discovery', { timeout: 10_000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'discovery-close' });
  const app = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port: await freePort() });
  const entered = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>();
  app.panel.discoverPluginServices = async () => {
    entered.resolve();
    await finish.promise;
    return { revision: 'fixture', code: new Map(), roots: [], problem: null };
  };
  const listening = once(app.server, 'listening');
  app.server.listen(app.port, '127.0.0.1');
  onTeardown(t, () => app.close());
  await listening;
  try {
    const request = fetch(new URL('/api/panel-extensions', app.url), { signal: AbortSignal.timeout(2000) });
    const disconnected = assert.rejects(request, { name: 'TypeError' });
    void disconnected.catch(() => {});
    await Promise.race([entered.promise, request]);
    const closed = app.close();
    await disconnected;
    await closed;
  } finally { finish.resolve(); }
});

// Intent: with Apps and Plugins open side by side, Stop showed Stopping on Apps while Plugins showed Running. Stop waited
// for a plugin scan first and was refused with a retry when the scan passed its deadline, so Apps went back to Running.
test('Stop answers while plugin discovery is still running', { timeout: 10_000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'discovery-stop' });
  const app = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port: await freePort() });
  const entered = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>();
  app.panel.discoveryTimeoutMs = 60_000;
  app.panel.discoverPluginServices = async () => {
    entered.resolve();
    await finish.promise;
    return { revision: 'fixture', code: new Map(), roots: [], problem: null };
  };
  const listening = once(app.server, 'listening');
  app.server.listen(app.port, '127.0.0.1');
  onTeardown(t, () => app.close());
  await listening;
  try {
    const waiting = fetch(new URL('/api/panel-extensions', app.url), { signal: AbortSignal.timeout(8000) });
    void waiting.catch(() => {});
    await Promise.race([entered.promise, waiting.then(() => assert.fail('discovery never entered'))]);
    const response = await fetch(new URL('/api/run/stop', app.url), { method: 'POST', headers: { origin: new URL(app.url).origin }, signal: AbortSignal.timeout(1500) });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), app.panel.runner.state());
    assert.equal(app.panel.runner.state().phase, 'idle');
  } finally { finish.resolve(); }
});

for (const stage of ['tool metadata', 'service change']) test(
  stage === 'tool metadata' ? 'shutdown abandons changed-plugin metadata without failing service release'
    : 'shutdown cannot confirm release while a plugin service is still changing', { timeout: 10_000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'metadata-close' });
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  const app = createServer({ repo, workspace, port: await freePort() });
  const entered = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>();
  await app.panel.synchronizePluginServices(true);
  const plugin = path.join(workspace, 'plugins', 'station');
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Station', type: 'input', version: '1.0.0' }));
  app.panel.discoveryMaxAgeMs = 0;
  const hold = async () => { entered.resolve(); await finish.promise; };
  if (stage === 'tool metadata') {
    t.mock.method(app.managedTools, 'navigation', async () => { await hold(); return { tools: [] }; });
  } else {
    t.mock.method(app.panel.extensions, 'refresh', hold);
  }
  const listening = once(app.server, 'listening');
  app.server.listen(app.port, '127.0.0.1');
  onTeardown(t, () => app.close().catch(() => {}));
  await listening;
  try {
    const request = fetch(new URL('/api/panel-extensions', app.url), { signal: AbortSignal.timeout(2000) });
    const disconnected = assert.rejects(request, { name: 'TypeError' });
    void disconnected.catch(() => {});
    await Promise.race([entered.promise, request.then(() => assert.fail(`discovery never entered ${stage}`))]);
    app.panel.discoveryTimeoutMs = 100;
    const closed = app.close();
    if (stage === 'tool metadata') await Promise.all([closed, disconnected]);
    else await Promise.all([assert.rejects(closed, /Plugin service change did not finish within 100 ms/), disconnected]);
    assert.equal(app.server.listening, false);
  } finally { finish.resolve(); }
});
