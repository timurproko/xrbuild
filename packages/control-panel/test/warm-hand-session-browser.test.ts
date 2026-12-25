import assert from 'node:assert/strict';
import { PROVIDER_CHOICES } from './helpers/hands-provider.ts';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { readHandsState, saveHandsState } from '../src/hands-state.ts';
import { discoverHandProviders } from '../src/hand-providers.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const worker = process.env.XRB_TEST_PROVIDER_WORKER, helper = process.env.XRB_TEST_ACQUISITION_HELPER;
test('review choice stops a live supervised hand session during restart', { skip: !worker || !helper || !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'warm-hand-session' }), port = await freePort();
  await fs.writeFile(path.join(workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: ['input-hands'], settings: {} }));
  const saved = await readHandsState(REPO, workspace);
  await saveHandsState(REPO, workspace, { owner: 'core', id: 'simulated' }, saved.revision);
  const app = createServer({ repo: REPO, workspace, port });
  const inventory = async () => ({ providers: [{ role: 'input' as const, name: 'simulated', builtin: true, version: '1', description: 'existing Synthetic', path: null }], rejected: [], error: null });
  app.panel.nativeProviders = inventory;
  const deps = (app.panel.handSessions as any).deps;
  deps.testScope = randomBytes(32).toString('hex');
  deps.prepare = async (request: any) => {
    const state = await readHandsState(REPO, workspace), registry = await discoverHandProviders(REPO, workspace, inventory);
    assert.equal(request.provider.id, 'simulated'); assert.equal(request.revision, state.revision); assert.equal(request.registryRevision, registry.revision);
    return { workerExe: worker, helperExe: helper, runtimeName: 'simulated', config: { hands: 2, rateHz: 120 }, source: { owner: 'core', id: 'simulated', label: 'Synthetic', version: '1' }, profile: state.profile, revision: state.revision };
  };
  app.panel.warmRestartEnabled = true;
  const requested = new Promise<void>(resolve => { app.panel.onRestart = resolve; });
  await new Promise<void>(resolve => app.server.listen(port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(app.url + 'hands/', `${PROVIDER_CHOICES}.length > 1 && document.body?.dataset.handsView === 'ready'`);
      await evaluate(`(async()=>{window.livePage = (await import('/pages/hands.js')).handsPage; window.handFrames = 0; livePage.session.subscribeRawFrames(sample => handFrames = sample.frame.hands.length);})()`);
      await evaluate(`livePage.session.start({provider:{owner:'core',id:'simulated'},revision:livePage.snapshot.revision,registryRevision:livePage.snapshot.registryRevision})`);
      for (let i = 0; i < 60 && !await evaluate('handFrames > 0'); i++) await sleep(50);
      assert.equal(await evaluate('handFrames'), 2, 'the supervised session delivered two simulated hands');
      assert.equal(app.panel.handSessions.busy, true);
      const origin = new URL(app.url).origin;
      const response = await fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' });
      assert.equal(response.status, 200);
      await requested;
      assert.equal(app.panel.tryWarmTransfer(), true);
      await app.close();
      assert.equal(app.panel.handSessions.busy, false);
    });
  } finally { await app.close(); }
});
