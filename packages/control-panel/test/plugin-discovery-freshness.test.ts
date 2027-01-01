import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { pluginDiscoverySnapshot } from '../src/plugin-discovery.ts';
import { createServer } from '../src/server.ts';

// An open page polls extension state and other discovery-gated reads several times a second. With a one-second
// discovery age a reported PC reran plugin discovery about every 4.5 s, each run seconds of file reads.

async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'discovery-freshness' });
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace'), plugin = path.join(workspace, 'plugins', 'station');
  await fs.mkdir(repo);
  await fs.mkdir(plugin, { recursive: true });
  const declare = (version: string) => fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Station', type: 'input', version }));
  await declare('1.0.0');
  const app = createServer({ repo, workspace, port: await freePort() });
  const scans: string[] = [];
  app.panel.discoverPluginServices = async (...args) => {
    const snapshot = await pluginDiscoverySnapshot(...args);
    scans.push(snapshot.revision);
    return snapshot;
  };
  await app.panel.synchronizePluginServices(true);
  const listening = once(app.server, 'listening');
  app.server.listen(app.port, '127.0.0.1');
  onTeardown(t, () => app.close());
  await listening;
  const read = async () => {
    const response = await fetch(new URL('/api/panel-extensions', app.url), { signal: AbortSignal.timeout(5000) });
    assert.equal(response.status, 200);
    await response.body?.cancel();
  };
  // An action from the page: the gate rescans before the route runs, then the missing package is refused. A removal rescans
  // first; settings writes such as the layout save answer without a scan, so they cannot stand for an action here.
  const act = async () => {
    const response = await fetch(new URL('/api/packages/desktop/none.zip', app.url), { method: 'DELETE', headers: { origin: new URL(app.url).origin }, signal: AbortSignal.timeout(5000) });
    assert.equal(response.status, 404);
    await response.body?.cancel();
  };
  return { app, scans, declare, read, act };
}

test('page reads within the freshness window reuse the last discovery, and an action still rescans first', { timeout: 15_000 }, async t => {
  const { scans, declare, read, act } = await fixture(t);
  assert.equal(scans.length, 1);
  const started = performance.now();
  while (performance.now() - started < 2500) { await read(); await new Promise(resolve => setTimeout(resolve, 100)); }
  assert.equal(scans.length, 1, 'polling reads for 2.5 s started no discovery');

  await declare('1.1.0');
  await act();
  assert.ok(scans.length > 1, 'the action rescanned at once');
  assert.notEqual(scans[1], scans[0], 'and its scan saw the plugin changed outside the panel');
});

test('a plugin change found while a job runs loads within seconds of the job ending', { timeout: 15_000 }, async t => {
  const { app, scans, declare, read, act } = await fixture(t);
  const finish = Promise.withResolvers<void>();
  const build = app.panel.jobs.start('package', null, 'build and package', () => finish.promise);
  await declare('1.1.0');
  await act();
  assert.equal(scans.length, 2);
  assert.equal(app.panel.pluginServiceStatus().pending, true, 'running work defers loading the changed plugin');
  finish.resolve();
  await app.panel.jobs.wait(build);
  const ended = performance.now();
  while (app.panel.pluginServiceStatus().pending && performance.now() - ended < 5000) { await read(); await new Promise(resolve => setTimeout(resolve, 100)); }
  assert.equal(app.panel.pluginServiceStatus().pending, false, 'page reads loaded the change within 5 s of the job ending');
});
