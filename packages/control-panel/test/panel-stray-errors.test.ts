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

async function stationPanel(t: TestContext, prefix: string, build: string, members = '') {
  const root = await temporaryDirectory(t, { prefix });
  const local = process.env.LOCALAPPDATA; process.env.LOCALAPPDATA = root; onTeardown(t, () => { if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local; });
  const workspace = path.join(root, 'workspace'), plugin = path.join(workspace, 'plugins', 'station');
  const app = path.join(workspace, 'projects', 'Apps', 'stray-demo');
  await fs.mkdir(plugin, { recursive: true });
  await fs.mkdir(path.join(app, 'dist'), { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Station fixture', type: 'platform', version: '1.0.0' }));
  await fs.writeFile(path.join(plugin, 'package.json'), JSON.stringify({ name: 'station-fixture', type: 'module', xrBuild: { packager: './packager.mjs' } }));
  await fs.writeFile(path.join(plugin, 'packager.mjs'), `import { mkdir, writeFile } from 'node:fs/promises'; import { join } from 'node:path';
export function createPackager() { return { name:'station', target:'webxr', identityFields:[], validate:()=>[], ${members} async build({ out, log }) { ${build} } }; }`);
  await fs.writeFile(path.join(app, 'xrb-project.json'), JSON.stringify({ name: 'Stray demo', kind: 'app', target: 'webxr', platform: 'station', entry: 'dist' }));
  await fs.writeFile(path.join(app, 'dist', 'index.html'), '<h1>ready</h1>');
  // The front and its worker share one panel log, as a launched panel does.
  const panelLog = path.join(workspace, 'logs', 'panel', 'control-panel.log');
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
  return { origin, root, panelLog, supervisor, startBuild };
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

// A worker ending during a build or an Update must not leave the page refusing to connect.
test('a worker that exits during a build is logged and a fresh worker takes over on the same port', { timeout: 60000 }, async t => {
  const { origin, panelLog, supervisor, startBuild } = await stationPanel(t, 'panel-worker-exit', `process.stderr.write('Native failure fixture: the packager could not continue\\n', () => process.exit(3));
    await new Promise(() => {});`);
  const before = await fetch(`${origin}/api/ping`).then(response => response.json());
  const recovering = once(supervisor.events, 'recovering'), recovered = once(supervisor.events, 'recovered');
  await startBuild();
  assert.deepEqual(await recovering, ['The panel worker exited unexpectedly (3)']);
  const observations: Array<number | string> = [];
  const pending = new Set<Promise<void>>();
  const timer = setInterval(() => {
    const request = fetch(`${origin}/api/ping`).then(response => { observations.push(response.status); }, error => { observations.push(String(error)); }).finally(() => pending.delete(request));
    pending.add(request);
  }, 20);
  try { await recovered; } finally { clearInterval(timer); await Promise.all(pending); }
  assert.ok(observations.length > 0);
  assert.ok(observations.every(status => status === 200), `requests made while the fresh worker started waited for it: ${JSON.stringify(observations)}`);
  const after = await fetch(`${origin}/api/ping`).then(response => response.json());
  assert.notEqual(after.instanceId, before.instanceId);
  // A worker that fails again right after a recovery is not restarted forever.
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

// Quit must end the panel although the worker survives the rejection a failing close leaves.
test('Quit still ends the panel when a plugin service fails to close', { timeout: 60000 }, async t => {
  const { origin, root, supervisor } = await stationPanel(t, 'panel-quit-close', 'return {};', `async close() { await writeFile(new URL('./closing-worker.pid', import.meta.url), String(process.pid)); throw new Error('Station service could not release its device'); },`);
  // A worker left stopping holds the supervisor's close, and with it the test run, open.
  let stuck = false;
  onTeardown(t, async () => { if (stuck) process.kill(Number(await fs.readFile(path.join(root, 'workspace', 'plugins', 'station', 'closing-worker.pid'), 'utf8'))); });
  const closed = once(supervisor.events, 'closed');
  const quit = await fetch(`${origin}/api/quit`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{"confirm":true}' });
  assert.equal(quit.status, 200, await quit.clone().text());
  const outcome = await Promise.race([closed.then(() => 'closed'), new Promise(resolve => setTimeout(resolve, 15000, 'still running').unref())]);
  stuck = outcome !== 'closed';
  assert.equal(outcome, 'closed');
  await assert.rejects(fetch(`${origin}/api/ping`));
});
