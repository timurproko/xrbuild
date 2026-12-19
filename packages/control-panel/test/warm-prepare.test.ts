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
