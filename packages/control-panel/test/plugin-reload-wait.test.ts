// Source: a reported defect: right after an Update the page asked for a Rebuild for a plugin change that the panel loads by
// itself once running work ends. The wait is no rebuild need, and a view it holds back says why.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { PLUGINS_WAITING_MESSAGE } from '../src/launch-blockers.ts';
import { createServer } from '../src/server.ts';

async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'plugin-reload-wait' });
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace'), plugin = path.join(workspace, 'plugins', 'station');
  await fs.mkdir(repo);
  await fs.mkdir(plugin, { recursive: true });
  const declare = (version: string) => fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Station', type: 'input', version }));
  await declare('1.0.0');
  const project = path.join(workspace, 'projects', 'unsorted', 'demo');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Demo', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist', 'index.html'), '<title>Demo</title>');
  await fs.mkdir(path.join(workspace, 'tools'));
  await fs.writeFile(path.join(workspace, 'tools', 'fixture.mjs'), 'export async function createWorkspaceTool(){return{handle(req,res,next){next();}}}');
  await fs.writeFile(path.join(workspace, 'xrb-tools.json'), JSON.stringify({ tools: [{ id: 'fixture', label: 'Fixture Tool', route: '/fixture/', module: 'tools/fixture.mjs' }] }));
  const app = createServer({ repo, workspace, port: await freePort() });
  await app.panel.synchronizePluginServices(true);
  const listening = once(app.server, 'listening');
  app.server.listen(app.port, '127.0.0.1');
  onTeardown(t, () => app.close());
  await listening;
  const get = async (route: string) => (await fetch(new URL(route, app.url), { signal: AbortSignal.timeout(10_000) })).json();
  /** What the status bar's Rebuild and the Publish and Build lock read: the host notice and the app's own flag. */
  const rebuildNeed = async () => {
    const host = await get('/api/host'), { projects } = await get('/api/projects');
    return { host: host.componentsNeedRebuild, reasons: host.rebuildReasons, demo: projects.find((p: { id: string }) => p.id === 'demo').componentsNeedRebuild };
  };
  /** A plugin file changes while Update finishes workspace plugins: the panel defers loading it; the returned call ends the job. */
  const waitDuringUpdate = async () => {
    const finish = Promise.withResolvers<void>();
    const job = app.panel.jobs.start('update', null, 'Finish workspace plugins after Update', () => finish.promise);
    const end = async () => { finish.resolve(); await app.panel.jobs.wait(job); };
    onTeardown(t, end);
    await declare('1.1.0');
    await app.panel.synchronizePluginServices(true);
    assert.deepEqual(app.panel.pluginServiceStatus(), { pending: true, waiting: true, problem: null, recovery: null }, 'running work defers loading the changed plugin');
    return end;
  };
  return { app, get, rebuildNeed, waitDuringUpdate };
}

test('a plugin change waiting for running work to end asks for no Rebuild', { timeout: 30_000 }, async t => {
  const { app, rebuildNeed, waitDuringUpdate } = await fixture(t);
  const none = { host: false, reasons: [], demo: false };
  assert.deepEqual(await rebuildNeed(), none, 'the fixture needs no rebuild before the change');
  const end = await waitDuringUpdate();
  assert.deepEqual(await rebuildNeed(), none, 'no rebuild need during the wait');
  await end();
  for (let i = 0; i < 50 && app.panel.pluginServiceStatus().pending; i++) { await app.panel.synchronizePluginServices(true); await new Promise(resolve => setTimeout(resolve, 100)); }
  assert.equal(app.panel.pluginServiceStatus().pending, false, 'the change loaded by itself once the job ended');
  assert.deepEqual(await rebuildNeed(), none, 'and no rebuild need is left after it');
});

test('during the wait, a tool view says what the refused plugin actions say', { timeout: 30_000 }, async t => {
  const { get, waitDuringUpdate } = await fixture(t);
  await waitDuringUpdate();
  assert.deepEqual(await get('/api/tools/fixture/status'), { state: 'error', error: PLUGINS_WAITING_MESSAGE });
});
