import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { openLog } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createHandoffSupervisor } from '../src/panel-handoff.ts';
import { withReceipt } from './run-settings.client.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

async function stationPanel(t: TestContext, prefix: string, build: string) {
  const root = await temporaryDirectory(t, { prefix });
  const local = process.env.LOCALAPPDATA; process.env.LOCALAPPDATA = root; onTeardown(t, () => { if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local; });
  const workspace = path.join(root, 'workspace'), plugin = path.join(workspace, 'plugins', 'station');
  const app = path.join(workspace, 'projects', 'Apps', 'stray-demo');
  await fs.mkdir(plugin, { recursive: true });
  await fs.mkdir(path.join(app, 'dist'), { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Station fixture', type: 'platform', version: '1.0.0' }));
  await fs.writeFile(path.join(plugin, 'package.json'), JSON.stringify({ name: 'station-fixture', type: 'module', xrBuild: { packager: './packager.mjs' } }));
  await fs.writeFile(path.join(plugin, 'packager.mjs'), `import { mkdir, writeFile } from 'node:fs/promises'; import { join } from 'node:path';
export function createPackager() { return { name:'station', target:'webxr', identityFields:[], validate:()=>[], async build({ out, log }) { ${build} } }; }`);
  await fs.writeFile(path.join(app, 'xrb-project.json'), JSON.stringify({ name: 'Stray demo', kind: 'app', target: 'webxr', platform: 'station', entry: 'dist' }));
  await fs.writeFile(path.join(app, 'dist', 'index.html'), '<h1>ready</h1>');
  // The front and its worker share one panel log, as a launched panel does.
  const panelLog = path.join(root, 'XRBuild', 'logs', 'control-panel.log');
  openLog(false, panelLog);
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const supervisor = createHandoffSupervisor({ port, repo: path.join(root, 'core'), workspace, projects: workspace });
  onTeardown(t, () => supervisor.close());
  await supervisor.start();
  const startBuild = async () => {
    const route = '/api/projects/stray-demo/package';
    const response = await fetch(`${origin}${route}`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(await withReceipt(origin, 'POST', route)) });
    assert.equal(response.status, 202, await response.clone().text());
    return (await response.json()).id as number;
  };
  return { origin, panelLog, supervisor, startBuild };
}

test('a stray error in plugin code during a package build is logged and leaves the panel and its build running', { timeout: 60000 }, async t => {
  const { origin, panelLog, startBuild } = await stationPanel(t, 'panel-stray-error', `log('packaging started');
    setTimeout(() => { throw new Error('Stray exception from the station packager'); });
    Promise.reject(new Error('Stray rejection from the station packager'));
    await new Promise(resolve => setTimeout(resolve, 500));
    await mkdir(out, { recursive: true }); const file = join(out, 'stray-demo.zip'); await writeFile(file, 'fixture');
    log('packaging finished');
    return { file, sizeBytes: 7 };`);
  const before = await fetch(`${origin}/api/ping`).then(response => response.json());
  const id = await startBuild();
  let job: { state: string; lines?: string[] } | undefined;
  for (const deadline = Date.now() + 30000; Date.now() < deadline; await new Promise(resolve => setTimeout(resolve, 100))) {
    job = (await fetch(`${origin}/api/jobs`).then(response => response.json())).jobs.find((item: { id: number }) => item.id === id);
    if (job && job.state !== 'queued' && job.state !== 'running') break;
  }
  assert.equal(job?.state, 'done', JSON.stringify(job));
  const after = await fetch(`${origin}/api/ping`).then(response => response.json());
  assert.equal(after.instanceId, before.instanceId, 'the panel that started the build still serves the page');
  const log = await fs.readFile(panelLog, 'utf8');
  assert.match(log, /The panel worker kept running after an unexpected error: Error: Stray exception from the station packager\n\s+at .*packager\.mjs/);
  assert.match(log, /The panel worker kept running after an unhandled rejection: Error: Stray rejection from the station packager\n\s+at .*packager\.mjs/);
});

test('the panel log keeps what a failing worker printed and how it exited', { timeout: 60000 }, async t => {
  const { panelLog, supervisor, startBuild } = await stationPanel(t, 'panel-worker-exit', `process.stderr.write('Native failure fixture: the packager could not continue\\n', () => process.exit(3));
    await new Promise(() => {});`);
  const fatal = once(supervisor.events, 'fatal'), closed = once(supervisor.events, 'closed');
  await startBuild();
  assert.deepEqual(await fatal, ['The panel worker exited unexpectedly (3)']);
  await closed;
  // The worker's output stream can still be draining when its exit is reported.
  let log = '';
  for (const deadline = Date.now() + 5000; Date.now() < deadline && !log.includes('Native failure fixture'); await new Promise(resolve => setTimeout(resolve, 50)))
    log = await fs.readFile(panelLog, 'utf8');
  assert.match(log, /\[panel worker\] Native failure fixture: the packager could not continue/);
});
