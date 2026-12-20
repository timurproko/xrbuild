import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { once } from 'node:events';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import type { JobContext } from '../src/jobs.ts';
import { readPluginPrefs, savePluginPrefs, updatePluginPrefs, PLUGIN_PREFS } from '../src/plugin-manager.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('approved warm handoff discovers plugin code without creating its service until activation', async t => {
  const root = await temporaryDirectory(t, { prefix: 'warm-prepare' });
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  const plugin = path.join(workspace, 'plugins', 'station'), marker = path.join(root, 'service-started'), toolMarker = path.join(root, 'tool-started');
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Station fixture', type: 'platform', version: '1.0.0', panel: { tools: [{ id: 'station', label: 'Station', route: '/station/', module: 'tool.mjs' }] } }));
  await fs.writeFile(path.join(plugin, 'tool.mjs'), `import { writeFile } from 'node:fs/promises'; export async function createWorkspaceTool() { await writeFile(${JSON.stringify(toolMarker)}, 'started'); return { handle(_req, res) { res.end('ready'); } }; }`);
  await fs.writeFile(path.join(plugin, 'package.json'), JSON.stringify({ name: 'station-fixture', type: 'module', xrBuild: { packager: './packager.mjs' } }));
  await fs.writeFile(path.join(plugin, 'packager.mjs'), `import { writeFile } from 'node:fs/promises'; export async function createPackager() { await writeFile(${JSON.stringify(marker)}, 'started'); return { name:'station', identityFields:[], validate:()=>[], build:async()=>({}) }; }`);
  const server = createServer({ repo: core, workspace, port: await freePort() });
  server.panel.prepareManagedTools = async () => {};
  onTeardown(t, () => server.close());
  const discover = server.panel.discoverPluginServices;
  let discoveries = 0;
  server.panel.discoverPluginServices = async (...args) => { discoveries++; return discover(...args); };
  await server.panel.prepareInitialServices();
  await assert.rejects(fs.stat(marker), { code: 'ENOENT' });
  await assert.rejects(fs.stat(toolMarker), { code: 'ENOENT' });
  const prepared = await server.panel.loadInitialServices();
  await server.managedTools.prepareConfigured(prepared);
  assert.equal(await fs.readFile(marker, 'utf8'), 'started');
  assert.equal(await fs.readFile(toolMarker, 'utf8'), 'started');
  assert.equal(discoveries, 1, 'activation reuses the discovery completed during preparation');
  server.panel.discoveryMaxAgeMs = 0;
  assert.equal(server.panel.pluginDiscoveryReady(), true, 'the prepared discovery makes the replacement ready without another scan');
  assert.equal(server.panel.pluginDiscoveryRunning(), false);
});

test('approved warm handoff keeps the old panel answering while replacement prepares', async t => {
  const root = await temporaryDirectory(t, { prefix: 'warm-serving' });
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const server = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port });
  onTeardown(t, () => server.close());
  server.panel.warmRestartEnabled = true;
  const requested = new Promise<void>(resolve => { server.panel.onRestart = resolve; });
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  const restart = await fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(restart.status, 200);
  await requested;
  assert.equal(server.panel.restartPending, false);
  const panel = await fetch(`${origin}/api/panel`);
  assert.equal(panel.status, 200);
  assert.equal((await fetch(`${origin}/api/ping`).then(response => response.json())).instanceId, server.panel.instanceId);
  const post = (route: string, body: unknown, method = 'POST') => fetch(`${origin}${route}`, { method, headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const app = path.join(server.panel.workspace, 'projects', 'unsorted', 'demo'), plugin = path.join(server.panel.workspace, 'plugins', 'station');
  await fs.mkdir(app, { recursive: true });
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(app, 'app.json'), JSON.stringify({
    name: 'Demo', kind: 'app', target: 'webxr', entry: '.',
    appSettings: [{ id: 'annotations', label: 'Show annotations', type: 'toggle', default: false }],
  }));
  await fs.writeFile(path.join(app, 'index.html'), '<!doctype html><title>Demo app</title>');
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), '{"title":"Station","type":"platform"}');
  for (const route of ['/api/update', '/api/host/rebuild']) {
    const response = await post(route, {});
    assert.equal(response.status, 409, route);
    assert.match((await response.json()).error, /wait for the panel restart/i);
  }
  const refused = await post('/api/plugins/station', { enabled: false }, 'PUT');
  assert.equal(refused.status, 409);
  assert.match((await refused.json()).error, /wait for the panel restart/i);
  assert.deepEqual((await readPluginPrefs(server.panel.workspace)).disabled, []);
  const project = await fetch(`${origin}/api/projects/demo`).then(response => response.json());
  const saved = await post('/api/projects/demo/manifest', { manifest: { ...project.manifest, appSettingValues: { annotations: true } }, mtimeMs: project.manifestMtimeMs }, 'PUT');
  assert.equal(saved.status, 200);
  const stored = JSON.parse(await fs.readFile(path.join(app, 'app.json'), 'utf8'));
  assert.deepEqual(stored.appSettingValues, { annotations: true });
  const { promise: work, resolve: finish } = Promise.withResolvers<void>();
  onTeardown(t, () => finish());
  const prepare = server.panel.prepareProject.bind(server.panel);
  server.panel.prepareProject = async project => { await work; return prepare(project); };
  const build = await post('/api/projects/demo/build-web', {});
  assert.equal(build.status, 202);
  const job = server.panel.jobs.get((await build.json()).id)!;
  assert.equal(server.panel.tryWarmTransfer(), false);
  assert.equal((await fetch(`${origin}/api/panel`)).status, 200);
  finish();
  assert.equal((await server.panel.jobs.wait(job)).state, 'done');
  server.panel.discoveryMaxAgeMs = 0;
  const discovery = server.panel.readPluginServices();
  assert.equal(server.panel.tryWarmTransfer(), false);
  await discovery;
  assert.equal(server.panel.tryWarmTransfer(), true);
  assert.equal(server.panel.restartPending, true);
});

test('confirmed restart cancels a plugin preference write before commit and waits for cleanup', { timeout: 15000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'warm-stop-file-work' });
  const port = await freePort(), origin = `http://127.0.0.1:${port}`, workspace = path.join(root, 'workspace');
  const server = createServer({ repo: path.join(root, 'core'), workspace, port });
  const { promise: locked, resolve: markLocked } = Promise.withResolvers<void>();
  const { promise: stage, resolve: release } = Promise.withResolvers<void>();
  const { promise: requested, resolve: prepare } = Promise.withResolvers<void>();
  onTeardown(t, async () => { release(); await server.close(); });
  await savePluginPrefs(workspace, { disabled: ['station'], settings: {}, panelSettings: {} });
  const writer = server.panel.withRestartFileWrite(check => updatePluginPrefs(workspace, async prefs => {
    prefs.disabled = [];
    markLocked();
    await stage;
  }, server.panel.repo, undefined, check));
  const stopped = assert.rejects(writer, /Save stopped for the panel restart/);
  await locked;
  const { promise: jobEntered, resolve: markJobEntered } = Promise.withResolvers<void>();
  const { promise: jobAborted, resolve: markJobAborted } = Promise.withResolvers<void>();
  const { promise: jobCleanup, resolve: releaseJob } = Promise.withResolvers<void>();
  onTeardown(t, () => { markJobAborted(); releaseJob(); });
  const job = server.panel.jobs.start('tool-setup', null, 'Set up bundled services', async ctx => {
    ctx.signal!.addEventListener('abort', () => markJobAborted(), { once: true });
    markJobEntered();
    await jobAborted;
    await jobCleanup;
  });
  await jobEntered;
  server.panel.warmRestartEnabled = true;
  let started = false;
  server.panel.onRestart = () => { started = true; prepare(); };
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  const response = await fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{"confirm":true}' });
  assert.equal(response.status, 200);
  assert.equal(started, false, 'the preparer cannot start before the writer has unwound');
  assert.equal((await fetch(`${origin}/api/ping`)).status, 200);
  await jobAborted;
  release();
  await stopped;
  assert.equal(started, false, 'the preparer also waits for the cancelled job’s cleanup');
  releaseJob();
  await requested;
  assert.equal(job.state, 'cancelled');
  assert.deepEqual((await readPluginPrefs(workspace)).disabled, ['station']);
  assert.deepEqual((await fs.readdir(workspace)).filter(name => name.startsWith(PLUGIN_PREFS)), [PLUGIN_PREFS]);
});

test('confirmed warm restart prepares automatically after in-place and plugin setup finish', { timeout: 15000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'warm-in-place-install' });
  const port = await freePort(), origin = `http://127.0.0.1:${port}`, workspace = path.join(root, 'workspace');
  const server = createServer({ repo: path.join(root, 'core'), workspace, port });
  server.panel.warmRestartEnabled = true;
  const { promise: preparing, resolve: prepare } = Promise.withResolvers<void>();
  let prepares = 0;
  server.panel.onRestart = () => { prepares++; prepare(); };
  onTeardown(t, () => server.close());
  await fs.mkdir(workspace, { recursive: true });
  await fs.writeFile(path.join(workspace, 'package.json'), '{"name":"station-workspace","private":true}');
  const { promise: installing, resolve: entered } = Promise.withResolvers<void>();
  const { promise: installed, resolve: finishInstall } = Promise.withResolvers<void>();
  onTeardown(t, () => finishInstall());
  const install = server.panel.jobs.start('web-build', null, 'Install workspace packages for a preview', async ctx => {
    await server.panel.ensureInstalled({ ...ctx, run: async () => { entered(); await installed; } });
  });
  const setups = (['packager-setup', 'publisher-setup'] as const).map(kind => {
    const { promise: started, resolve: markStarted } = Promise.withResolvers<void>();
    const { promise: done, resolve: finish } = Promise.withResolvers<void>();
    onTeardown(t, () => finish());
    const job = server.panel.jobs.start(kind, null, `Install ${kind} prerequisites`, async () => { markStarted(); await done; });
    return { job, started, finish };
  });
  await Promise.all([installing, ...setups.map(setup => setup.started)]);
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  const response = await fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{"confirm":true}' });
  assert.equal(response.status, 200);
  const ping = await fetch(`${origin}/api/ping`).then(reply => reply.json());
  assert.equal(ping.instanceId, server.panel.instanceId);
  assert.equal(ping.restartPreparing, true);
  assert.equal(ping.restarting, false);
  assert.equal(prepares, 0);
  finishInstall();
  assert.equal((await server.panel.jobs.wait(install)).state, 'done');
  assert.equal(prepares, 0, 'replacement discovery cannot start during plugin setup');
  for (const { job, finish } of setups) {
    finish();
    assert.equal((await server.panel.jobs.wait(job)).state, 'done');
  }
  await preparing;
  assert.equal(prepares, 1, 'one Restart press starts the replacement after setup');
});

test('confirmed warm restart stops exclusive preparation at the end of its shared install', { timeout: 15000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'warm-exclusive-install' });
  const port = await freePort(), origin = `http://127.0.0.1:${port}`, core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  const server = createServer({ repo: core, workspace, port });
  server.panel.warmRestartEnabled = true;
  const { promise: installing, resolve: entered } = Promise.withResolvers<void>();
  const { promise: installed, resolve: finish } = Promise.withResolvers<void>();
  const { promise: preparation, resolve: prepare } = Promise.withResolvers<string>();
  onTeardown(t, async () => { finish(); await server.close(); });
  await fs.mkdir(path.join(core, 'embedded'), { recursive: true });
  await fs.mkdir(workspace, { recursive: true });
  await fs.writeFile(path.join(core, 'embedded', 'package.json'), '{"name":"station-services","private":true}');
  await fs.writeFile(path.join(workspace, 'package.json'), '{"name":"station-workspace","private":true}');
  const install = server.panel.rebuildDeps.installWorkspace;
  server.panel.rebuildDeps.installWorkspace = ctx => install({ ...ctx, run: async () => { entered(); await installed; } });
  let serviceSetups = 0;
  server.panel.rebuildDeps.setupServices = async () => { serviceSetups++; };
  const panel = server.panel as unknown as { prepareFor(ctx: JobContext, request: { action: 'startup' }): Promise<boolean> };
  // Use the shared recipe without the explicit Rebuild route, which already blocks Restart for the whole job.
  const job = server.panel.jobs.start('web-build', null, 'Prepare workspace packages and application components', ctx => panel.prepareFor(ctx, { action: 'startup' }));
  server.panel.onRestart = () => prepare(job.state);
  await Promise.race([installing, server.panel.jobs.wait(job).then(ended => { throw new Error(ended.error ?? 'Preparation never reached workspace installation'); })]);
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  const response = await fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{"confirm":true}' });
  assert.equal(response.status, 200);
  assert.equal(job.cancelling, undefined, 'the shared install must not be interrupted');
  finish();
  assert.equal(await preparation, 'cancelled', 'the exclusive job must end before replacement preparation');
  assert.equal(serviceSetups, 0, 'exclusive preparation must not continue into application components');
});

test('review choice permits confirmed work while retaining later-work admission', async t => {
  const root = await temporaryDirectory(t, { prefix: 'warm-confirmed-work' });
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const server = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port });
  let finishFirst!: () => void, finishLater!: () => void;
  const first = new Promise<null>(resolve => { finishFirst = () => resolve(null); });
  const later = new Promise<null>(resolve => { finishLater = () => resolve(null); });
  onTeardown(t, async () => { finishFirst(); finishLater(); await server.close(); });
  const firstJob = server.panel.jobs.start('web-build', null, 'First build', async ({ signal }) => { signal.addEventListener('abort', finishFirst, { once: true }); return first; });
  server.panel.warmRestartEnabled = true;
  const requested = new Promise<void>(resolve => { server.panel.onRestart = resolve; });
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  const restart = (confirm: boolean) => fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ confirm }) });
  assert.equal((await restart(false)).status, 409);
  assert.equal((await restart(true)).status, 200);
  await requested;
  assert.equal(server.panel.canWarmTransfer(), true);
  const laterJob = server.panel.jobs.start('web-build', null, 'Later build', async ({ signal }) => { signal.addEventListener('abort', finishLater, { once: true }); return later; });
  assert.equal(server.panel.canWarmTransfer(), false);
  assert.equal((await restart(true)).status, 200);
  assert.equal(server.panel.tryWarmTransfer(), true);
  await server.close();
  assert.equal(firstJob.state, 'cancelled');
  assert.equal(laterJob.state, 'cancelled');
});

test('approved warm handoff asks before stopping a running app', { timeout: 30000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'warm-running-app' });
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const server = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port });
  onTeardown(t, async () => { await server.panel.runner.stop(100); await server.close(); });
  await fs.writeFile(path.join(root, 'index.html'), '<!doctype html><title>Running app</title>');
  const app = path.join(root, 'app.mjs');
  await fs.writeFile(app, 'setInterval(() => {}, 1000);');
  await server.panel.runner.start({ projectId: 'running-app', mode: 'built', hostExe: process.execPath, hostArgs: [app], projectDir: root, entryDir: root });
  assert.equal(server.panel.runner.busy, true);
  server.panel.warmRestartEnabled = true;
  const requested = new Promise<void>(resolve => { server.panel.onRestart = resolve; });
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  const restart = (confirm: boolean) => fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ confirm }) });
  const refusal = await restart(false);
  assert.equal(refusal.status, 409);
  assert.equal((await refusal.json()).details.needsConfirm, 'restart');
  assert.equal(server.panel.runner.busy, true);
  assert.equal(server.panel.restartPreparing, false);
  assert.equal((await restart(true)).status, 200);
  await requested;
  assert.equal(server.panel.runner.busy, true);
  assert.equal(server.panel.tryWarmTransfer(), true);
  await server.panel.runner.stop(100);
  assert.equal(server.panel.runner.busy, false);
});

test('review finding: shutdown still stops the app when discovery and cancelled work time out', { timeout: 30000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'warm-shutdown-timeout' });
  const server = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port: await freePort() });
  const app = path.join(root, 'app.mjs');
  await fs.writeFile(app, 'setInterval(() => {}, 1000);');
  await fs.writeFile(path.join(root, 'index.html'), '<!doctype html><title>Running app</title>');
  let finishDiscovery!: () => void, finishJob!: () => void;
  const discoveryGate = new Promise<void>(resolve => { finishDiscovery = resolve; });
  const jobGate = new Promise<null>(resolve => { finishJob = () => resolve(null); });
  onTeardown(t, async () => { finishDiscovery(); finishJob(); await server.panel.runner.stop(100); await server.close(); });
  const discover = server.panel.discoverPluginServices;
  server.panel.discoverPluginServices = async (...args) => { await discoveryGate; return discover(...args); };
  server.panel.discoveryTimeoutMs = 20;
  server.panel.serviceCloseMs = 20;
  const discovery = server.panel.readPluginServices();
  const job = server.panel.jobs.start('web-build', null, 'Application build', async () => jobGate);
  await server.panel.runner.start({ projectId: 'running-app', mode: 'built', hostExe: process.execPath, hostArgs: [app], projectDir: root, entryDir: root });
  assert.equal(server.panel.runner.busy, true);
  await server.close();
  assert.equal(server.panel.runner.busy, false);
  finishDiscovery(); finishJob();
  await discovery;
  await server.panel.jobs.wait(job);
});

test('review finding: a later capture with the same label requires fresh confirmation', async t => {
  const root = await temporaryDirectory(t, { prefix: 'warm-capture-identity' });
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const server = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port });
  let release = server.panel.acquireCapture('Calibration');
  onTeardown(t, async () => { release(); await server.close(); });
  server.panel.warmRestartEnabled = true;
  server.panel.onRestart = () => {};
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  const restart = () => fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{"confirm":true}' });
  assert.equal((await restart()).status, 200);
  assert.equal(server.panel.canWarmTransfer(), true);
  release();
  release = server.panel.acquireCapture('Calibration');
  assert.equal(server.panel.canWarmTransfer(), false);
  assert.equal((await restart()).status, 200);
  assert.equal(server.panel.canWarmTransfer(), true);
});

test('review finding: later extension background work requires fresh confirmation', async t => {
  const root = await temporaryDirectory(t, { prefix: 'warm-extension-identity' });
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace'), plugin = path.join(workspace, 'plugins', 'recorder');
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ type: 'plugin', title: 'Recorder', version: '1.0.0', exports: { 'panel-extension': './server.mjs' } }));
  await fs.writeFile(path.join(plugin, 'browser.mjs'), 'export function mount() {}');
  await fs.writeFile(path.join(plugin, 'server.mjs'), `export function createPanelExtension(){let active=false;return {version:1,browser:{entry:'browser.mjs',files:['browser.mjs']},busy(){return active},request(action){if(action==='start')active=true;if(action==='finish')active=false;return {active}}}}`);
  const port = await freePort(), origin = `http://127.0.0.1:${port}`, server = createServer({ repo: core, workspace, port });
  server.panel.warmRestartEnabled = true;
  server.panel.onRestart = () => {};
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  const post = (route: string, body: object) => fetch(origin + route, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const descriptor = (await fetch(origin + '/api/panel-extensions').then(response => response.json())).extensions[0];
  assert.deepEqual(await post(descriptor.api + 'start', {}).then(response => response.json()), { active: true });
  assert.equal((await post('/api/restart', { confirm: true })).status, 200);
  assert.equal(server.panel.canWarmTransfer(), true);
  assert.deepEqual(await post(descriptor.api + 'finish', {}).then(response => response.json()), { active: false });
  assert.deepEqual(await post(descriptor.api + 'start', {}).then(response => response.json()), { active: true });
  assert.equal(server.panel.canWarmTransfer(), false);
  assert.equal((await post('/api/restart', { confirm: true })).status, 200);
  assert.equal(server.panel.canWarmTransfer(), true);
});

test('review finding: later managed-tool work requires fresh confirmation', async t => {
  const root = await temporaryDirectory(t, { prefix: 'warm-tool-identity' });
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace'), tools = path.join(workspace, 'tools');
  await fs.mkdir(tools, { recursive: true });
  const key = path.basename(root).replace(/\W/g, '_'), probe = { releases: {} as Record<string, () => void> };
  (globalThis as any)[key] = probe;
  await fs.writeFile(path.join(tools, 'tool.mjs'), `export async function createWorkspaceTool(c){await new Promise(r=>globalThis[${JSON.stringify(key)}].releases[c.id]=r);return{handle(_req,res){res.end('ready')}}}`);
  await fs.writeFile(path.join(workspace, 'xrb-tools.json'), JSON.stringify({ tools: [
    { id: 'first', label: 'First', route: '/first/', module: 'tools/tool.mjs' },
    { id: 'later', label: 'Later', route: '/later/', module: 'tools/tool.mjs' },
  ] }));
  const port = await freePort(), origin = `http://127.0.0.1:${port}`, server = createServer({ repo: core, workspace, port });
  server.panel.prepareManagedTools = async () => {};
  server.panel.warmRestartEnabled = true; server.panel.onRestart = () => {};
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, async () => { for (const release of Object.values(probe.releases)) release(); await server.close(); delete (globalThis as any)[key]; });
  const post = (route: string, body: object) => fetch(origin + route, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const until = async (condition: () => boolean) => { const end = Date.now() + 5000; while (!condition()) { if (Date.now() > end) throw new Error('managed-tool operation did not reach its expected state'); await new Promise(resolve => setTimeout(resolve, 20)); } };
  assert.equal((await post('/api/tools/first/retry', {})).status, 202);
  await until(() => !!probe.releases.first);
  assert.equal((await post('/api/restart', { confirm: true })).status, 200);
  assert.equal(server.panel.canWarmTransfer(), true);
  probe.releases.first();
  await until(() => server.managedTools.pendingActivities().length === 0);
  assert.equal((await post('/api/tools/later/retry', {})).status, 202);
  await until(() => !!probe.releases.later);
  assert.equal(server.panel.canWarmTransfer(), false);
  assert.equal((await post('/api/restart', { confirm: true })).status, 200);
  assert.equal(server.panel.canWarmTransfer(), true);
  probe.releases.later();
});
