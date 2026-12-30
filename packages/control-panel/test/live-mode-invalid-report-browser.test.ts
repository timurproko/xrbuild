import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import test from 'node:test';
import { build, type Rollup } from 'vite';
import { DEFAULT_POINTER_LOOK } from '@app/runtime';
import { ManualHeadsetStartup } from '../src/headset-startup.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('refuses a report whose Mode does not match its request', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  const idle = panel.runner.state(), run = Date.now(), origin = new URL(f.server.url).origin;
  panel.runner.s = { ...idle, projectId: 'launcher', platform: 'headset', phase: 'running', startedMs: run };
  panel.previewProjection = { route: '/preview/launcher/', token: 'token', session: 'session', projectId: 'launcher', headset: { inputs: { hands: true, controllers: true, controllerModels: 'realistic', handRay: false, pointer: DEFAULT_POINTER_LOOK } } };
  const startup = new ManualHeadsetStartup(`${origin}/app?app-headset-entry=manual`, status => panel.runner.set({ headset: status }), () => {});
  panel.headsetStartup = startup;
  const root = path.resolve(import.meta.dirname, '../../runtime');
  const [bundle] = await build({ root, configFile: false, logLevel: 'silent', build: { write: false, target: 'es2022', lib: { entry: path.join(root, 'test/fixtures/live-mode-pixels.ts'), name: 'connectedFixture', formats: ['iife'] }, minify: false } }) as Rollup.RollupOutput[];
  const chunk = bundle.output.find(asset => asset.type === 'chunk')!;
  const settings = async () => (await f.request('GET', '/api/projects/launcher/runtime-settings')).json.headset;
  const until = async (condition: () => Promise<boolean>) => { for (let i = 0; i < 200; i++) { if (await condition()) return; await sleep(50); } assert.fail('The real runtime did not reach the requested state'); };
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const params = new URLSearchParams({ 'app-immersive-run': startup.token, 'app-headset-entry': 'manual', 'app-preview-panel': origin, 'app-panel': origin, 'app-project': 'launcher', 'app-preview-token': 'token', 'app-preview-session': 'session', 'app-preview-route': '/preview/launcher/' });
      await navigate(`${origin}/?${params}`, `document.body.hasAttribute('data-panel-loaded')`);
      await evaluate(`(async () => { ${chunk.code}\n window.__connectedMode = await connectedFixture.connectedMode(); return true; })()`);
      await until(async () => !!(await settings())?.confirmedMode);
      const before = await settings(), requestId = randomUUID();
      await evaluate('window.__connectedMode.holdNext()');
      assert.equal((await f.request('PUT', '/api/projects/launcher/runtime-settings', { run, headset: { mode: { mode: 'mr', requestId, document: before.confirmedMode.document, generation: before.modeGeneration } } })).status, 200);
      await until(async () => !!await evaluate('window.__connectedMode.held()'));
      const actual = JSON.parse(await evaluate('window.__connectedMode.held()'));
      assert.equal(actual.stage, `mode:mr:${requestId}`);
      // This deliberately invalid message changes only the Mode of the runtime's captured report.
      const invalid = { ...actual, stage: `mode:vr:${requestId}` };
      assert.equal((await fetch(new URL('/api/headset/frame', origin), { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(invalid) })).status, 204);
      const pending = await settings();
      assert.equal(pending.mode.requestId, requestId);
      assert.deepEqual(pending.confirmedMode, before.confirmedMode);
      await evaluate('window.__connectedMode.release()');
      await until(async () => (await settings())?.confirmedMode?.requestId === requestId);
      assert.equal((await settings()).confirmedMode.mode, 'mr');
      await evaluate('window.__connectedMode.close()');
    });
  } finally { startup.revoke(); panel.headsetStartup = null; panel.previewProjection = null; panel.runner.s = idle; }
});
