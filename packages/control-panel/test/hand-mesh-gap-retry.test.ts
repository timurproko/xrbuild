import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { HandInput, HandMeshClient } from '@app/runtime/core';
import { installFramePause } from '../../runtime/src/frame-pause.ts';
import { readHandsRecording } from '../../runtime/test/recording.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { HandMeshRun } from '../src/hand-mesh-run.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';

const sample = readHandsRecording(fileURLToPath(new URL('../../sdk/test/data/rig-2026-10-08.hands', import.meta.url))).find(frame => frame.seq === 3634)!;
const until = async (condition: () => boolean) => {
  for (let i = 0; i < 400 && !condition(); i++) await wait(10);
  assert.ok(condition());
};

// A managed app can pause its render loop beyond the mesh view watchdog.
test('managed mesh accepts recorded hand frames again after Pause and Resume', async t => {
  assert.ok(sample.hands.length);
  const origin = 'https://app.local';
  const supervisor = process.env.XRB_TEST_MESH_SUPERVISOR;
  const run = new HandMeshRun(() => [origin], () => {}, { supervisor });
  t.after(() => run.stop());
  const plugin = supervisor ? { owner: 'workspace:fixture', id: 'mesh', label: 'Fixture', available: true, reason: 'Installed', program: process.execPath,
    declaration: handMeshDeclaration({ version: 1, id: 'mesh', label: 'Fixture', program: 'runtime.exe',
      args: [fileURLToPath(new URL('./fixtures/hand-mesh-sidecar.mjs', import.meta.url))], settingsVersion: 1, settings: [] }) } : null;
  const descriptor = await run.start(plugin);
  let accepted = 0, geometry = 0;
  const client = new HandMeshClient(descriptor, async (url, init) => {
    const response = await fetch(url, { ...init, headers: { ...init?.headers, origin } });
    if (String(url).endsWith('/frame') && response.ok && JSON.parse(String(init?.body)).hands.length) {
      accepted++; if (response.status === 200) geometry++;
    }
    return response;
  });
  const target = { requestAnimationFrame: (callback: FrameRequestCallback) => setTimeout(() => callback(performance.now()), 50) as unknown as number,
    cancelAnimationFrame: (id: number) => clearTimeout(id) };
  const pause = installFramePause(target), input = new HandInput();
  let handle = 0, done = false;
  const render = (now: number) => {
    if (done) return;
    input.push({ ...sample, captureTimeMs: now, hostTimeMs: now }, now);
    client.update(input.sample(now), now);
    handle = target.requestAnimationFrame(render);
  };
  handle = target.requestAnimationFrame(render);
  t.after(() => { done = true; target.cancelAnimationFrame(handle); pause.dispose(); client.close(); });
  await until(() => accepted >= 3);
  pause.setPaused(true);
  await until(() => run.state().reason === 'mesh view disconnected');
  const before = accepted, beforeGeometry = geometry;
  pause.setPaused(false);
  await until(() => accepted > before);
  if (supervisor) await until(() => geometry > beforeGeometry);
  assert.equal(run.state().phase, 'Ready');
  assert.deepEqual(run.descriptor, descriptor);
  await run.stop();
  await assert.rejects(fetch(descriptor.url));
});

// Retry must recover a stale view without reviving an owner that has ended.
test('Retry clears a stale mesh view while retaining the active run', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'mesh-retry' });
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const app = createServer({ repo: process.cwd(), workspace, port });
  const panel = app.panel as any;
  panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  const run = new HandMeshRun(() => [origin]);
  const descriptor = await run.start(null);
  const client = new HandMeshClient(descriptor, (url, init) => fetch(url, { ...init, headers: { ...init?.headers, origin } }));
  panel.meshRun = run;
  panel.runner.s = { ...panel.runner.s, phase: 'running' };
  panel.activeHandPresetId = 'default';
  t.after(async () => { client.close(); panel.runner.s.phase = 'idle'; await panel.stopMesh(); await app.close(); });
  await until(() => run.state().reason === 'mesh view disconnected');
  const url = `${origin}/api/hands/postprocessing`;
  const snapshot = await (await fetch(url)).json();
  assert.equal(snapshot.delivery.runId, run.state().runId);
  const response = await fetch(`${url}/retry`, { method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ presetId: snapshot.presetId, runId: snapshot.delivery.runId, revision: snapshot.revision }) });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.delivery.runId, run.state().runId);
  assert.equal(result.delivery.phase, 'Ready');
  assert.deepEqual(run.descriptor, descriptor);
  await run.stop();
  const retired = await fetch(`${url}/retry`, { method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ presetId: snapshot.presetId, runId: snapshot.delivery.runId, revision: snapshot.revision }) });
  assert.equal(retired.status, 409);
  assert.equal(run.descriptor, null);
});
