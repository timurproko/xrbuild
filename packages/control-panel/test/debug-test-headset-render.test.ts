// Intent (XR2-1272): headset Debug Tests share temporary Render settings; comparisons, other platforms and the selected app keep theirs.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import type { RunSettingsView } from '../src/run-operation-snapshot.ts';
import { createServer } from '../src/server.ts';
import type { CheckRun, TestState } from '../ui/shared/models/debug-tests.ts';
import { runSettingsClient } from './run-settings.client.ts';

const headset = { general: { mode: 'vr', inputs: ['controller'] }, render: { renderScale: 1, antialias: 'off', foveation: 0.3 } };
const browser = { render: { renderScale: 0.75, antialias: 'off' } };
const sharp = { general: { mode: 'mr', inputs: ['controller'] }, render: { renderScale: 2, antialias: 'on', foveation: 0.3 } };

for (const scenario of [
  { name: 'prepares shared Run and Build settings and leaves the original unchanged on completion', check: 'mode', part: 'cable-xr-dev', platform: 'headset', seed: sharp, build: true, outcome: 'incomplete' },
  { name: 'keeps the Render comparison’s own scale and leaves the original unchanged on failure', check: 'render', part: 'scale-150', platform: 'headset', seed: { ...headset, general: sharp.general }, variant: { renderScale: 1.5 }, outcome: 'failed' },
  { name: 'leaves the original unchanged when stopped with the overrides already prepared', check: 'mode', part: 'cable-xr-dev', platform: 'headset', seed: sharp, stop: true, outcome: 'stopped' },
  { name: 'does not seed a Browser launch with headset values', check: 'launch', part: 'open', platform: 'browser', seed: browser, stop: true, outcome: 'stopped' },
]) {
  test(`Debug Tests ${scenario.name}`, { timeout: 30_000 }, async t => {
    const workspace = await temporaryDirectory(t, { prefix: 'check-xr-render' });
    const port = await freePort();
    const app = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(workspace, 'diagnostics'), port, devSnapshot: true, debugTestPrerequisites: null });
    const client = runSettingsClient(app.url);
    const prepared = Promise.withResolvers<{ copy: string; view: RunSettingsView }>(), proceed = Promise.withResolvers<void>();
    const finished = Promise.withResolvers<void>();
    const unsubscribe = app.panel.events.subscribe('debug-test-hold', ({ held }) => { if (!held) finished.resolve(); });
    let runId: string | undefined;
    onTeardown(t, async () => {
      try { if (runId && app.panel.debugTestHeld) await client.request('POST', '/api/debug/tests/stop', { run: runId }); }
      finally { proceed.resolve(); unsubscribe(); await app.close(); }
    });
    app.server.listen(port, '127.0.0.1');
    await once(app.server, 'listening');

    const selected = await client.request('POST', '/api/projects/bundled%3Aui-kit/duplicate', { folder: 'ui-kit-quest', name: 'UI Kit Quest' });
    assert.equal(selected.status, 201, JSON.stringify(selected.json));
    const { id, manifest, manifestMtimeMs } = selected.json;
    const target = await client.request('PUT', `/api/projects/${encodeURIComponent(id)}/manifest`, { manifest: { ...manifest, target: 'webxr', platform: 'headset' }, mtimeMs: manifestMtimeMs });
    assert.equal(target.status, 200, JSON.stringify(target.json));
    await client.platform(id, 'browser'); await client.choose(id, browser);
    await client.platform(id, 'headset'); const original = await client.choose(id, headset) as RunSettingsView;
    const assertSaved = async () => {
      const current = await client.view(id) as RunSettingsView;
      assert.deepEqual(current.values, headset);
      assert.equal(current.workingRevision, original.workingRevision);
    };

    // Keep fixture files in the test workspace instead of moving them to the operating system's Recycle Bin.
    let lastRender: RunSettingsView['values']['render'];
    t.mock.method(app.panel, 'deleteProject', async (project: { id: string; dir: string }) => {
      assert.match(path.relative(workspace, project.dir), /^projects[\\/][^\\/]+[\\/]pc-(?:headset|test)-[0-9a-f-]+$/);
      if (scenario.variant) lastRender = (await client.view(project.id) as RunSettingsView).values.render;
      await fs.rm(project.dir, { recursive: true });
    });
    // Hold the real saved response before the runner can issue a device or Browser launch request.
    const fetchPanel = globalThis.fetch;
    let seeded = false;
    t.mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.port === String(port) && init?.method === 'POST' && /\/(?:preview|headset-run|package)$/.test(url.pathname)) throw new Error('This settings test does not launch or build an app');
      const response = await fetchPanel(input, init);
      const copy = decodeURIComponent(url.pathname).match(/^\/api\/projects\/((?:workspace:)?pc-(?:headset|test)-[^/]+)\/portable-run$/)?.[1];
      if (url.port === String(port) && init?.method === 'PUT' && copy && response.ok && !seeded) {
        seeded = true;
        prepared.resolve({ copy, view: await response.clone().json() });
        await proceed.promise;
      }
      return response;
    });

    const started = await client.request('POST', '/api/debug/tests/start', { app: id, check: scenario.check, part: scenario.part, platform: scenario.platform });
    assert.equal(started.status, 202, JSON.stringify(started.json));
    runId = (started.json as CheckRun).id;
    const { copy, view } = await Promise.race([prepared.promise, finished.promise.then(() => assert.fail('Debug Tests ended before preparing the copy'))]);
    assert.equal(view.platform, scenario.platform);
    assert.deepEqual(view.values, scenario.seed);
    if (scenario.build) {
      const build = await client.buildView(copy) as RunSettingsView;
      assert.equal(build.receipt.platform, 'headset');
      assert.deepEqual(build.values, sharp);
    }
    await assertSaved();
    if (scenario.stop) assert.equal((await client.request('POST', '/api/debug/tests/stop', { run: runId })).status, 200);
    proceed.resolve();
    await finished.promise;
    const history = (await client.request('GET', '/api/debug/tests')).json as TestState;
    const result = history.history.find(item => item.id === runId);
    assert.equal(result?.outcome, scenario.outcome, result?.instruction);
    if (scenario.variant) assert.deepEqual(lastRender, scenario.variant);
    assert.equal((await client.request('GET', `/api/projects/${encodeURIComponent(copy)}/portable-run`)).status, 404);
    await assertSaved();
  });
}
