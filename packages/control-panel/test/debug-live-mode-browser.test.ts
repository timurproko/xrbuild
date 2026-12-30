import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { build, type Rollup } from 'vite';
import { DEFAULT_POINTER_LOOK } from '@app/runtime';
import { AppRun, RunLog, modeResults, switchHeadsetModes } from '../../../tools/pc-checks/engine.mjs';
import { movable } from '../../../tools/pc-checks/next.mjs';
import { ManualHeadsetStartup } from '../src/headset-startup.ts';
import { shareReading } from '../src/debug-test-readings.ts';
import { switchHeadsetModes as switchModesWithReading } from '../../../tools/pc-checks/mode-check.mjs';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('Debug Tests live Mode step switches both ways on one runtime and times out without a frame', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 100000 }, async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  const idle = panel.runner.state(), runId = Date.now(), origin = new URL(f.server.url).origin;
  panel.runner.s = { ...idle, projectId: 'launcher', platform: 'headset', phase: 'running', startedMs: runId };
  panel.previewProjection = { route: '/preview/launcher/', token: 'token', session: 'session', projectId: 'launcher', headset: { inputs: { hands: true, controllers: true, controllerModels: 'realistic', handRay: false, pointer: DEFAULT_POINTER_LOOK } } };
  const startup = new ManualHeadsetStartup(`${origin}/app?app-headset-entry=manual`, status => panel.runner.set({ headset: status }), () => {});
  panel.headsetStartup = startup;
  let starts = 0;
  const start = panel.runner.start;
  panel.runner.start = function (...args: unknown[]) { starts++; return start.apply(this, args); };
  const root = path.resolve(import.meta.dirname, '../../runtime');
  const [bundle] = await build({ root, configFile: false, logLevel: 'silent', build: { write: false, target: 'es2022', lib: { entry: path.join(root, 'test/fixtures/live-mode-pixels.ts'), name: 'connectedFixture', formats: ['iife'] }, minify: false } }) as Rollup.RollupOutput[];
  const chunk = bundle.output.find(asset => asset.type === 'chunk')!;
  const port = Number(new URL(origin).port), logfile = path.join(f.workspace, 'mode-comparison.log');
  const log = new RunLog(logfile), runner = new AppRun({ port, project: { id: 'launcher' }, label: 'Launcher' }, log);
  runner.startedMs = runId;
  const settings = async () => (await f.request('GET', '/api/projects/launcher/runtime-settings')).json.headset;
  const until = async (condition: () => Promise<boolean>) => {
    for (let n = 0; n < 200; n++) { if (await condition()) return; await sleep(50); }
    assert.fail('The real runtime did not report the expected Mode');
  };
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const params = new URLSearchParams({ 'app-immersive-run': startup.token, 'app-headset-entry': 'manual', 'app-preview-panel': origin, 'app-panel': origin, 'app-project': 'launcher', 'app-preview-token': 'token', 'app-preview-session': 'session', 'app-preview-route': '/preview/launcher/' });
      await navigate(`${origin}/?${params}`, `document.body.hasAttribute('data-panel-loaded')`);
      await evaluate(`(async () => { ${chunk.code}\n window.__connectedMode = await connectedFixture.connectedMode(); return true; })()`);
      await until(async () => !!panel.runner.state().headset?.frameReady);
      const document = panel.runner.state().headset.frameDocument;
      await until(async () => (await settings())?.confirmedMode?.document === document);
      const first = await switchHeadsetModes(runner, document, 'vr', 0, () => {}, 'Meta Browser');
      assert.deepEqual(first.map((value: {mode: string}) => value.mode), ['mr', 'vr']);
      await until(async () => { const headset = await settings(); return headset?.confirmedMode?.mode === 'vr' && headset?.confirmedMode?.requestId === headset?.mode?.requestId; });
      const bridge = randomUUID(), generation = (await settings()).modeGeneration;
      assert.equal((await f.request('PUT', '/api/projects/launcher/runtime-settings', { run: runId, headset: { mode: { mode: 'mr', requestId: bridge, document, generation } } })).status, 200);
      await until(async () => (await settings())?.confirmedMode?.requestId === bridge);
      const second = await switchHeadsetModes(runner, document, 'mr', 0, () => {}, 'Meta Browser');
      assert.deepEqual(second.map((value: {mode: string}) => value.mode), ['vr', 'mr']);
      await until(async () => { const headset = await settings(); return headset?.confirmedMode?.mode === 'mr' && headset?.confirmedMode?.requestId === headset?.mode?.requestId; });
      const finalState = panel.runner.state();
      const reading = { lane: 'Chrome fixture', drawn: finalState.headset.frameReady, stillRunning: finalState.phase === 'running' };
      for (const line of modeResults([{ mode: 'vr', name: 'VR', reading: { ...reading, switches: first } }, { mode: 'mr', name: 'MR', reading: { ...reading, switches: second } }])) log.record(line);
      const text = await readFile(logfile, 'utf8');
      assert.equal((text.match(/Live switch to MR: confirmed/g) ?? []).length, 2);
      assert.equal((text.match(/Live switch to VR: confirmed/g) ?? []).length, 2);
      assert.equal(await evaluate('window.__connectedMode.requests()'), 1);
      assert.equal(starts, 0, 'the live steps do not start a second Run');
      assert.equal(panel.runner.state().startedMs, runId);
      assert.equal(panel.runner.state().headset.frameDocument, document);
      const previous = (await settings()).mode.requestId;
      const press = new AbortController();
      const next = movable(() => ({ signal: press.signal, end() {} }), undefined);
      assert.deepEqual(await switchHeadsetModes(runner, document, 'mr', 0, () => press.abort(), 'Meta Browser', next), []);
      assert.equal((await settings()).mode.requestId, previous, 'Next leaves the live Output unchanged');
      next.end();
      await evaluate('window.__connectedMode.pause()');
      const duringWait = new AbortController(), interrupted = movable(() => ({ signal: duringWait.signal, end() {} }), undefined);
      const readings: Record<string, unknown>[] = [];
      const api = async (_port: number, method: string, route: string, body?: unknown) => {
        const response = await f.request(method, route, body);
        assert.equal(response.status, 200);
        if (method === 'PUT') duringWait.abort();
        return response.json;
      };
      await switchModesWithReading(runner, document, 'mr', 0, () => {}, 'Meta Browser', interrupted, { api, sleep, context: () => ({ reading: (row: Record<string, unknown>) => readings.push(row) }) });
      assert.deepEqual(readings.map(row => [row.label, row.movedOn]), [['Live Output', true]]);
      const shared = shareReading(readings[0]);
      assert.equal(shared.movedOn, true);
      assert.deepEqual(shared.missing, ['live switch confirmation']);
      interrupted.end();
      await evaluate('window.__connectedMode.resume()');
      await until(async () => { const headset = await settings(); return headset?.confirmedMode?.requestId === headset?.mode?.requestId; });
      const toMr = randomUUID(), nextGeneration = (await settings()).modeGeneration;
      assert.equal((await f.request('PUT', '/api/projects/launcher/runtime-settings', { run: runId, headset: { mode: { mode: 'mr', requestId: toMr, document, generation: nextGeneration } } })).status, 200);
      await until(async () => (await settings())?.confirmedMode?.requestId === toMr);
      await evaluate('window.__connectedMode.pause()');
      await assert.rejects(switchHeadsetModes(runner, document, 'mr', 0, () => {}, 'Meta Browser'), /Could not confirm the switch to VR/);
      await evaluate('window.__connectedMode.close()');
    });
  } finally {
    startup.revoke(); panel.headsetStartup = null; panel.previewProjection = null; panel.runner.start = start; panel.runner.s = idle;
  }
});
