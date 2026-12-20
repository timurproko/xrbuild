import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { once } from 'node:events';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('approved warm handoff discovers plugin code without creating its service until activation', async t => {
  const root = await temporaryDirectory(t, { prefix: 'warm-prepare' });
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  const plugin = path.join(workspace, 'plugins', 'station'), marker = path.join(root, 'service-started');
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Station fixture', type: 'platform', version: '1.0.0' }));
  await fs.writeFile(path.join(plugin, 'package.json'), JSON.stringify({ name: 'station-fixture', type: 'module', xrBuild: { packager: './packager.mjs' } }));
  await fs.writeFile(path.join(plugin, 'packager.mjs'), `import { writeFile } from 'node:fs/promises'; export async function createPackager() { await writeFile(${JSON.stringify(marker)}, 'started'); return { name:'station', identityFields:[], validate:()=>[], build:async()=>({}) }; }`);
  const server = createServer({ repo: core, workspace, port: await freePort() });
  onTeardown(t, () => server.close());
  await server.panel.prepareInitialServices();
  await assert.rejects(fs.stat(marker), { code: 'ENOENT' });
  await server.panel.loadInitialServices();
  assert.equal(await fs.readFile(marker, 'utf8'), 'started');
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
  for (const route of ['/api/update', '/api/host/rebuild']) {
    const response = await fetch(`${origin}${route}`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' });
    assert.equal(response.status, 409, route);
  }
  let finish!: () => void;
  const work = new Promise<null>(resolve => { finish = () => resolve(null); });
  server.panel.jobs.start('web-build', null, 'Application build', async () => work);
  assert.equal(server.panel.tryWarmTransfer(), false);
  assert.equal((await fetch(`${origin}/api/panel`)).status, 200);
  const ended = once(server.panel.jobs, 'end');
  finish();
  await ended;
  server.panel.discoveryMaxAgeMs = 0;
  const discovery = server.panel.readPluginServices();
  assert.equal(server.panel.tryWarmTransfer(), false);
  await discovery;
  assert.equal(server.panel.tryWarmTransfer(), true);
  assert.equal(server.panel.restartPending, true);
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
