import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { openLog } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';

test('stalled discovery gates dependent requests but not bounded health and run-state reads', { timeout: 15_000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'discovery-deadline' });
  const logfile = path.join(root, 'control-panel.log');
  openLog(false, logfile);
  const app = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port: await freePort() });
  const entered = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>();
  let scans = 0;
  app.panel.discoveryTimeoutMs = 2500;
  app.panel.discoverPluginServices = async (_repo, _workspace, stage) => {
    scans++;
    stage?.('source scan');
    entered.resolve();
    await finish.promise;
    return { revision: 'fixture', code: new Map(), roots: [], problem: null };
  };
  const listening = once(app.server, 'listening');
  app.server.listen(app.port, '127.0.0.1');
  onTeardown(t, () => app.close());
  await listening;
  const request = (route: string, ms = 5000) => fetch(new URL(route, app.url), { signal: AbortSignal.timeout(ms) });
  try {
    const gated = Promise.all([request('/api/panel'), request('/api/panel-extensions')]);
    // Attach a rejection handler before awaiting the health probes so test failures still drain both requests.
    void gated.catch(() => {});
    await Promise.race([entered.promise, gated.then(() => assert.fail('discovery never entered'))]);
    const [health, runState, preparation] = await Promise.all(['/api/ping', '/api/run/state', '/api/preparing'].map(route => request(route, 1500)));
    assert.equal(health.status, 200);
    assert.equal((await health.json()).instanceId, app.panel.instanceId);
    assert.equal(runState.status, 200);
    assert.deepEqual(await runState.json(), app.panel.runner.state());
    assert.equal(preparation.status, 404);
    for (const response of await gated) {
      assert.equal(response.status, 503);
      assert.match((await response.json()).error, /Plugin discovery is still running/);
    }
    assert.equal((await request('/api/panel-extensions', 1500)).status, 503, 'new callers fail fast while the same scan is stuck');
    assert.equal(scans, 1);
    const log = await fs.readFile(logfile, 'utf8');
    assert.match(log, /Warning: discovery still running in source scan after \d+ ms \(catalog=\d+ ms, source scan=\d+ ms\)/);
    assert.match(log, /Warning: discovery deadline exceeded in source scan/);
  } finally { finish.resolve(); }
  await setImmediate();
  assert.equal((await request('/api/panel-extensions')).status, 200, 'the gate reopens after discovery settles');
});
