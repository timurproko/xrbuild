import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { openLog, REPO } from '../src/env.ts';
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
    assert.equal((await request('/api/projects', 1500)).status, 200);
    await entered.promise;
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
      if (route === '/api/projects' || route === '/api/plugins/manage') assert.equal(response.headers.get('x-ds-plugin-discovery'), 'checking');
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
    assert.equal((await request('/api/projects', 1500)).status, 200, 'new readers also succeed after the deadline');
    assert.equal(scans, 1);
    const log = await fs.readFile(logfile, 'utf8');
    assert.match(log, /Warning: discovery still running in runtime lookup after \d+ ms \(catalog=\d+ ms, runtime lookup=\d+ ms\)/);
    assert.match(log, /Warning: discovery deadline exceeded in runtime lookup/);
    finish.resolve();
    await (app.panel as any).servicesSync?.work;
    assert.deepEqual(await (await request('/api/plugins/discovery')).json(), { checking: false });
    assert.equal((await request('/api/projects?afterDiscovery=1')).headers.get('x-ds-plugin-discovery'), null);
    assert.ok(validated > 0, 'the settled view uses the checked plugin services normally');
    assert.equal(scans, 1, 'repainting a settled view does not trigger a scan');
  } finally {
    finish.resolve(); finishBuild.resolve();
    await app.panel.jobs.wait(build);
  }
});

// Intent: Debug and Calibration routes remained responsive while a plugin scan was held, and unsupported Chrome-policy paths kept their ordinary API gate.
// Source: the approved pure-move rule requires these routes to preserve main's discovery and status behavior.
test('moved Debug and Calibration requests preserve main discovery behavior', { timeout: 15_000 }, async t => {
  const routes = [
    { method: 'GET', path: '/api/debug', status: 200 },
    { method: 'GET', path: '/api/debug/overlay', status: 404 },
    { method: 'POST', path: '/api/debug/overlay', status: 404 },
    { method: 'GET', path: '/api/debug/session', status: 404 },
    { method: 'POST', path: '/api/debug/session', status: 404 },
    { method: 'GET', path: '/api/debug/topics', status: 404 },
    { method: 'GET', path: '/api/debug/shortcut', status: 404 },
    { method: 'PUT', path: '/api/debug/shortcut', status: 404 },
    { method: 'GET', path: '/api/debug/presets', status: 404 },
    { method: 'PUT', path: '/api/debug/presets', status: 404 },
    { method: 'DELETE', path: '/api/debug/presets/example', status: 404 },
    { method: 'GET', path: '/api/debug/presets/unknown/nested', status: 404 },
    { method: 'POST', path: '/api/debug/presets/initialize', status: 404 },
    { method: 'GET', path: '/api/debug/unmapped/nested', status: 404 },
    { method: 'GET', path: '/debug/tools/dom-controls.mjs', status: 404, cors: '*' },
    { method: 'HEAD', path: '/debug/tools/cards.mjs', status: 404, cors: '*' },
    { method: 'POST', path: '/debug/tools/unknown.mjs', status: 404, cors: '*' },
    { method: 'HEAD', path: '/api/debug/session/start', status: 404 },
    { method: 'DELETE', path: '/api/debug/session/start', status: 404 },
    { method: 'PATCH', path: '/api/debug/overlay', status: 404 },
    { method: 'GET', path: '/calibration/tools', status: 404 },
    { method: 'GET', path: '/calibration/tools/', status: 404 },
    { method: 'GET', path: '/calibration/tools/assets/tag36h11-0.svg', status: 200, contentType: 'image/svg+xml' },
    { method: 'GET', path: '/api/calibration/preferences/nested', status: 404 },
    { method: 'PATCH', path: '/api/calibration/preferences/nested', status: 404 },
  ];
  for (const withJob of [false, true]) {
    const root = await temporaryDirectory(t, { prefix: withJob ? 'route-gate-job' : 'route-gate-idle' });
    const workspace = path.join(root, 'workspace');
    await fs.mkdir(workspace, { recursive: true });
    await fs.writeFile(path.join(workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: ['debug'], settings: {} }));
    const app = createServer({ repo: REPO, workspace, port: await freePort() });
    const entered = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>(), finishBuild = Promise.withResolvers<void>();
    app.panel.discoveryTimeoutMs = 60_000;
    app.panel.discoverPluginServices = async () => {
      entered.resolve();
      await finish.promise;
      return { revision: 'fixture', code: new Map(), roots: [], problem: null };
    };
    let probeUnsupported = false, synchronizedProbes = 0;
    const readGateStarted = Promise.withResolvers<void>(), syncGateStarted = Promise.withResolvers<void>();
    const readServices = app.panel.readPluginServices.bind(app.panel);
    const synchronizeServices = app.panel.synchronizePluginServices.bind(app.panel);
    t.mock.method(app.panel, 'readPluginServices', (...args: Parameters<typeof app.panel.readPluginServices>) => {
      if (probeUnsupported) readGateStarted.resolve();
      return readServices(...args);
    });
    t.mock.method(app.panel, 'synchronizePluginServices', (...args: Parameters<typeof app.panel.synchronizePluginServices>) => {
      if (probeUnsupported && ++synchronizedProbes === 2) syncGateStarted.resolve();
      return synchronizeServices(...args);
    });
    const listening = once(app.server, 'listening');
    app.server.listen(app.port, '127.0.0.1');
    onTeardown(t, () => app.close());
    await listening;
    const job = withJob ? app.panel.jobs.start('package', null, 'build and package', () => finishBuild.promise) : undefined;
    let discovery: Promise<void> | undefined;
    try {
      discovery = app.panel.synchronizePluginServices(true);
      void discovery.catch(() => {});
      await entered.promise;
      for (const { method, path: route, status, contentType, cors } of routes) {
        const headers = ['GET', 'HEAD'].includes(method) ? undefined : { origin: new URL(app.url).origin };
        const response = await fetch(new URL(route, app.url), { method, headers, signal: AbortSignal.timeout(5000) });
        assert.equal(response.status, status, `${withJob ? 'during a job' : 'without a job'}: ${method} ${route}`);
        assert.equal(response.headers.get('x-ds-plugin-discovery'), null, `${method} ${route} keeps the pre-gate response headers`);
        if (contentType) assert.equal(response.headers.get('content-type'), contentType, `${method} ${route} serves the same nested asset`);
        if (cors) assert.equal(response.headers.get('access-control-allow-origin'), cors, `${method} ${route} preserves its cross-origin response`);
        await response.arrayBuffer();
      }
      if (!withJob) {
        probeUnsupported = true;
        const pending = ['GET', 'PUT', 'DELETE'].map(method => {
          let answered = false;
          const response = fetch(new URL('/api/browser/chrome-policy', app.url), {
            method,
            headers: method === 'GET' ? undefined : { origin: new URL(app.url).origin },
            signal: AbortSignal.timeout(5000),
          }).then(value => { answered = true; return value; });
          return { response, answered: () => answered, method };
        });
        await Promise.all([readGateStarted.promise, syncGateStarted.promise]);
        assert.deepEqual(pending.map(item => item.answered()), [false, false, false], 'unsupported browser-policy requests wait behind held discovery');
        finish.resolve();
        for (const item of pending) {
          const response = await item.response;
          assert.equal(response.status, 404, `${item.method} /api/browser/chrome-policy keeps the baseline no-route status`);
          assert.equal(response.headers.get('x-ds-plugin-discovery'), null);
          await response.arrayBuffer();
        }
      }
    } finally {
      finish.resolve();
      finishBuild.resolve();
      await discovery?.catch(() => {});
      if (job) await app.panel.jobs.wait(job);
    }
  }
});

// Intent: a moved request is still refused for an untrusted host or origin, during restart, or before it can interrupt background rebuilding.
// Source: the approved pure-move rule preserves request checks, restart refusal and background-job ordering around route dispatch.
test('table routes keep request checks ahead of dispatch', { timeout: 15_000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'route-request-checks' });
  const workspace = path.join(root, 'workspace');
  await fs.mkdir(workspace, { recursive: true });
  await fs.writeFile(path.join(workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: ['debug'], settings: {} }));
  const app = createServer({ repo: REPO, workspace, port: await freePort() });
  const listening = once(app.server, 'listening');
  app.server.listen(app.port, '127.0.0.1');
  onTeardown(t, () => app.close());
  await listening;
  const origin = new URL(app.url).origin;
  const deniedOrigin = await fetch(new URL('/api/debug/session/start', app.url), {
    method: 'POST', headers: { origin: 'https://other.test', 'content-type': 'application/json' }, body: '{}',
  });
  const deniedHost = await new Promise<number>((resolve, reject) => {
    const request = http.request(new URL('/api/debug', app.url), { headers: { host: `evil.example:${app.port}` } }, response => {
      response.resume();
      response.on('end', () => resolve(response.statusCode ?? 0));
    });
    request.on('error', reject);
    request.end();
  });
  assert.deepEqual({ origin: deniedOrigin.status, host: deniedHost }, { origin: 403, host: 403 }, 'foreign origins and hosts are refused before moved handlers');
  const wasRestarting = app.panel.restartPending;
  app.panel.restartPending = true;
  try {
    const restarting = await fetch(new URL('/api/debug', app.url));
    assert.equal(restarting.status, 503, 'restart refusal precedes the moved status handler');
  } finally {
    app.panel.restartPending = wasRestarting;
  }
  const entered = Promise.withResolvers<void>();
  const background = app.panel.jobs.start('host-rebuild', null, 'background rebuild', async context => {
    const aborted = new Promise<void>(resolve => context.signal.addEventListener('abort', resolve, { once: true }));
    entered.resolve();
    await aborted;
  }, null, null, null, { background: true });
  try {
    await entered.promise;
    const action = await fetch(new URL('/api/debug/overlay', app.url), {
      method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}',
    });
    assert.equal(action.status, 404, 'the disabled Debug route keeps its baseline refusal');
    assert.equal(background.state, 'cancelled', 'the person action stops background rebuilding before dispatch');
  } finally {
    if (background.state === 'running' || background.state === 'queued') app.panel.jobs.cancel(background.id);
    await app.panel.jobs.wait(background);
  }
});

// Intent: late in a package build, the open page showed Session closed because a slow discovery check held all six panel connections; its ping could not reach the panel.
// Source: the approved pure-move rule requires extension reads to use loaded services during a job, wait outside one, and writes synchronize.
test('extension reads and writes preserve discovery behavior during and outside a job', { timeout: 15_000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'discovery-job-reads' });
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace'), plugin = path.join(workspace, 'plugins/recorder');
  await fs.mkdir(repo);
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ type: 'plugin', title: 'Recorder', version: '0.1.0', exports: { 'panel-extension': './server.mjs' } }));
  await fs.writeFile(path.join(plugin, 'browser.mjs'), 'export default { version: 1, mount() {} };');
  await fs.writeFile(path.join(plugin, 'server.mjs'), `let reads = 0;
export function createPanelExtension() {
  return { version: 1, browser: { entry: 'browser.mjs', files: ['browser.mjs'] }, request(action) { if (action === 'state') return { recording: false, reads: ++reads }; throw new Error('unknown action'); } };
}`);
  const app = createServer({ repo, workspace, port: await freePort() });
  const listening = once(app.server, 'listening');
  app.server.listen(app.port, '127.0.0.1');
  onTeardown(t, () => app.close());
  await listening;
  assert.deepEqual((await app.panel.extensions.status()).extensions.map(e => e.key), ['workspace:recorder']);
  const entered = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>(), finishBuild = Promise.withResolvers<void>();
  app.panel.discoverPluginServices = async () => {
    entered.resolve();
    await finish.promise;
    return { revision: 'fixture', code: new Map(), roots: [], problem: null };
  };
  // Re-reading the extension declarations waits on the disk like discovery does: hold it too.
  const reread = Promise.withResolvers<void>();
  t.mock.method(app.panel.extensions, 'refresh', () => reread.promise);
  const request = (route: string, ms = 1500, options?: RequestInit) => fetch(new URL(route, app.url), { ...options, signal: AbortSignal.timeout(ms) });
  const owner = encodeURIComponent('workspace:recorder');
  const build = app.panel.jobs.start('package', null, 'build and package', () => finishBuild.promise);
  try {
    const list = await request('/api/panel-extensions');
    await entered.promise;
    assert.equal(list.status, 200);
    assert.equal(list.headers.get('x-ds-plugin-discovery'), null);
    assert.deepEqual((await list.json()).extensions.map((e: { key: string }) => e.key), ['workspace:recorder']);
    const state = await request(`/api/panel-extensions/${owner}/state`);
    assert.equal(state.status, 200);
    assert.equal(state.headers.get('x-ds-plugin-discovery'), null);
    assert.deepEqual(await state.json(), { recording: false, reads: 1 });
    const asset = await request(`/panel-extensions/${owner}/browser.mjs`);
    assert.equal(asset.status, 200);
    assert.equal(asset.headers.get('x-ds-plugin-discovery'), null);
    assert.equal(await asset.text(), 'export default { version: 1, mount() {} };');
    const navigation = await request('/api/navigation');
    assert.equal(navigation.status, 200, 'a gated API read without a grace period answers too');
    assert.equal(navigation.headers.get('x-ds-plugin-discovery'), 'checking');
    assert.deepEqual(await (await request('/api/plugins/discovery')).json(), { checking: true }, 'the check is still running');
    // During a job the runtime read bypasses the scan wait: it answers at once, with the checking header.
    const runtimeDuringJob = await request('/api/plugins/runtime');
    assert.equal(runtimeDuringJob.status, 200, 'a runtime read during a job answers without waiting for the scan');
    assert.equal(runtimeDuringJob.headers.get('x-ds-plugin-discovery'), 'checking');
    // The fixture has no embedded runtime installed: the runtime is available, not installed, and has no problem.
    const runtimeAvailability = { available: true, installed: false, problem: null };
    assert.deepEqual(await runtimeDuringJob.json(), runtimeAvailability);

    finishBuild.resolve();
    await app.panel.jobs.wait(build);
    let answered = false, assetAnswered = false, writeAnswered = false;
    const waiting = request(`/api/panel-extensions/${owner}/state`, 5000).then(response => { answered = true; return response; });
    const waitingAsset = request(`/panel-extensions/${owner}/browser.mjs`, 5000).then(response => { assetAnswered = true; return response; });
    const waitingWrite = request(`/api/panel-extensions/${owner}/state`, 5000, {
      method: 'POST', headers: { origin: new URL(app.url).origin, 'content-type': 'application/json' }, body: '{}',
    }).then(response => { writeAnswered = true; return response; });
    let runtimeAnswered = false;
    const waitingRuntime = request('/api/plugins/runtime', 5000).then(response => { runtimeAnswered = true; return response; });
    await delay(300);
    assert.equal(answered, false, 'with no job running, an extension action read waits for the check');
    assert.equal(assetAnswered, false, 'with no job running, an extension asset read waits for the check');
    assert.equal(writeAnswered, false, 'with no job running, an extension write synchronizes with the check');
    assert.equal(runtimeAnswered, false, 'with no job running, a runtime read waits for the check');
    finish.resolve(); reread.resolve();
    const [settled, settledAsset, settledWrite] = await Promise.all([waiting, waitingAsset, waitingWrite]);
    assert.equal(settled.status, 200);
    assert.equal(settled.headers.get('x-ds-plugin-discovery'), null);
    assert.equal(settledAsset.status, 200);
    assert.equal(settledAsset.headers.get('x-ds-plugin-discovery'), null);
    assert.equal(await settledAsset.text(), 'export default { version: 1, mount() {} };');
    assert.equal(settledWrite.status, 200);
    assert.equal(settledWrite.headers.get('x-ds-plugin-discovery'), null);
    const states = await Promise.all([settled.json(), settledWrite.json()]);
    states.sort((left, right) => left.reads - right.reads);
    assert.deepEqual(states, [{ recording: false, reads: 2 }, { recording: false, reads: 3 }]);
    const settledRuntime = await waitingRuntime;
    assert.equal(settledRuntime.status, 200);
    assert.equal(settledRuntime.headers.get('x-ds-plugin-discovery'), null);
    assert.deepEqual(await settledRuntime.json(), runtimeAvailability, 'the same availability payload after the check');
  } finally {
    finish.resolve(); reread.resolve(); finishBuild.resolve();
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
