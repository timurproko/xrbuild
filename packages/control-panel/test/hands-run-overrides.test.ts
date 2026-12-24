import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { readProject } from '../src/projects.ts';
import { mutateHandPresets, readHandPresetsState, readHandPreset, writeHandPresetState } from '../src/hands-presets-state.ts';
import { readHandsState, saveHandsState } from '../src/hands-state.ts';
import { MSG_SET_HAND_PROFILE, MSG_HAND_PROFILE_ACK, decodeProfileControl, encodeProfileControl } from '@app/runtime/core';
import { handsRuntimeRequests } from '../ui/features/hands/hands-runtime-target.js';
import { HandMeshRun } from '../src/hand-mesh-run.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('profile/drawing revision binding preserves the exact mesh generation without starting processing', async () => {
  const run = new HandMeshRun(() => []);
  try {
    await run.start(null, {}, 'a'.repeat(64));
    const generation = run.state().requestedGeneration;
    run.bindRevision('b'.repeat(64));
    assert.equal(run.state().savedRevision, 'b'.repeat(64));
    assert.equal(run.state().requestedGeneration, generation);
    assert.equal(run.state().owner, null);
  } finally { await run.stop(); }
});

test('Hands overrides target the running app, deliver generic mesh settings and never persist; stop/relaunch fences all old writes', async t => {
  const root = await temporaryDirectory(t, { prefix: 'hands-runtime' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  const write = async (file: string, value: unknown) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); };
  await write(path.join(core, 'native/host/build/Release/app-host.exe'), 'inert fixture; launch intercepted');
  const dir = path.join(workspace, 'projects/unsorted/example'), manifest = path.join(dir, 'xrb-project.json');
  await saveHandsState(core, workspace, { owner: 'core', id: 'simulated' }, (await readHandsState(core, workspace)).revision);
  let presets = await mutateHandPresets(core, workspace, 'add', undefined, { name: 'App hands', revision: (await readHandPresetsState(core, workspace)).revision });
  const appPreset = presets.selected;
  const corrector = { owner: 'core', id: 'experimental-refiner' };
  await writeHandPresetState(core, workspace, appPreset, (await readHandPreset(core, workspace, appPreset)).state.revision, () => ({ provider: { owner: 'core', id: 'simulated' }, sizeFactor: .8,
    correction: { version: 1, selected: corrector, enabled: true, settings: {} } }));
  presets = await mutateHandPresets(core, workspace, 'add', undefined, { name: 'Editor hands', revision: (await readHandPresetsState(core, workspace)).revision });
  await writeHandPresetState(core, workspace, presets.selected, presets.revision, () => ({ provider: { owner: 'core', id: 'simulated' }, sizeFactor: 1.3 }));
  await write(manifest, { name: 'Example', kind: 'app', inputs: ['hand'], entry: 'dist', handPreset: appPreset });
  await write(path.join(dir, 'dist/index.html'), '<html>fixture</html>');
  const selected = { owner: 'workspace:example', id: 'surface' }, plugin = path.join(workspace, 'plugins/example');
  await write(path.join(plugin, 'runtime.exe'), 'inert discovery file, never executed');
  await write(path.join(plugin, 'xrb-plugin.json'), { title: 'Example', type: 'plugin', version: '1.0.0', handMesh: { version: 1, id: 'surface', label: 'Example hand mesh', program: 'runtime.exe', settingsVersion: 1, settings: [
    { key: 'quality', label: 'Quality', type: 'number', min: 1, max: 3, default: 2 },
    { key: 'device', label: 'Device', type: 'select', options: [{ value: 'cpu', label: 'CPU' }, { value: 'gpu', label: 'GPU' }], default: 'cpu' },
  ] } });
  const port = await freePort(), app = createServer({ repo: core, workspace, port }), panel = app.panel as any;
  const base = `http://127.0.0.1:${port}`;
  panel.nativeProviders = async () => ({ providers: [{ name: 'simulated', role: 'input', builtin: true, path: null, version: '1', description: 'fixture' }], rejected: [], error: null });
  const sent: any[] = [];
  class Socket {
    binaryType = ''; onopen: any; onmessage: any; onclose: any; onerror: any;
    constructor(_url: string) { queueMicrotask(() => this.onopen?.()); }
    send(data: ArrayBuffer) {
      const envelope = decodeProfileControl(data, MSG_SET_HAND_PROFILE) as any; sent.push(envelope);
      const ack = { ...envelope, ...(envelope.correction ? { correction: { version: 1, key: envelope.correction.key, generation: envelope.sequence, state: 'active', reason: '' } } : {}) };
      queueMicrotask(() => this.onmessage?.({ data: encodeProfileControl(MSG_HAND_PROFILE_ACK, ack) }));
    }
    close() {}
  }
  panel.nativeHandSocket = Socket;
  let config: any;
  panel.runner.start = async (request: any) => {
    config = JSON.parse(await fs.readFile(request.hostArgs.find((a: string) => a.startsWith('--config=')).slice(9), 'utf8'));
    panel.runner.s = { ...panel.runner.s, phase: 'running', projectId: request.projectId, channelUrl: 'ws://fixture' };
    panel.runner.emit('state', panel.runner.state());
  };
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  const stop = async () => { panel.runner.s.phase = 'idle'; panel.runner.emit('state', panel.runner.state()); await panel.stopMesh(); };
  onTeardown(t, async () => { await stop(); await app.close(); });
  const send = async (method: string, body: unknown, endpoint = '/api/hands') => {
    const response = await fetch(base + endpoint, { method, headers: { origin: base, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await response.json(); if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status }); return data;
  };
  const request = handsRuntimeRequests(send), project = (await readProject(dir, 'example', 'unsorted'))!;
  const files = [manifest, path.join(workspace, 'config/hands/profile.json'), path.join(workspace, 'config/hands/presets.json')];
  const original = await Promise.all(files.map(file => fs.readFile(file, 'utf8')));
  const idle = await request('GET', null); assert.equal(idle.profile.sizeFactor, 1.3);
  await panel.run(project, 'built');
  let current = await request('GET', null);
  const oldId = current.presetId;
  assert.equal(current.runtime, true); assert.equal(current.profile.sizeFactor, .8, 'uses app launch snapshot, not editor selection');
  assert.deepEqual(current.runningApp, { projectId: 'example', projectName: 'Example', presetId: appPreset, presetName: 'App hands' });
  await assert.rejects(() => send('PUT', { id: presets.selected, revision: presets.revision }, '/api/hands/presets/selected'), /Stop the app before editing/);
  assert.deepEqual(current.selected, { owner: 'core', id: 'simulated' });
  current = await request('POST', { presetId: oldId, revision: current.revision, profile: { ...current.profile, offsetMm: { x: 25, y: -10, z: 15 }, sizeFactor: 1.2, appearance: { showBones: false, opacity: .2 } } }, '/api/hands/apply');
  assert.equal(current.deliveryState, 'applied'); assert.equal(sent.at(-1).profile.offsetMm.x, 25);
  await assert.rejects(() => send('POST', { presetId: idle.presetId, revision: idle.revision, profile: idle.profile }, '/api/hands/apply'), /controlling the running app/);
  await request('POST', { presetId: oldId, drawing: { skeleton: true, mesh: false } }, '/api/hands/drawing');
  assert.deepEqual(sent.at(-1).drawing, { skeleton: true, mesh: false, meshStyle: null });
  await request('POST', { presetId: oldId, drawing: { mesh: true, meshStyle: { color: '#ff0000', brightness: .5 } } }, '/api/hands/drawing');
  assert.equal(sent.at(-1).drawing.skeleton, true); assert.equal(sent.at(-1).drawing.mesh, true);
  await request('POST', { presetId: oldId, drawing: { skeleton: false } }, '/api/hands/drawing');
  assert.equal(sent.at(-1).drawing.mesh, true, 'skeleton and mesh switches are independent');
  let correction = await request('GET', null, '/api/hands/correction');
  assert.equal(correction.presetId, oldId); assert.deepEqual(correction.choice.layers.map((l: any) => l.key), [corrector], 'run editor includes launch correction snapshot');
  assert.equal(correction.delivery.runId, panel.liveHands.envelope.runId);
  await assert.rejects(() => request('PUT', { presetId: idle.presetId, selected: null, revision: idle.revision, registryRevision: correction.registryRevision }, '/api/hands/correction'), /controlling the running app/);
  correction = { ...correction, ...await request('PUT', { presetId: oldId, selected: corrector, enabled: false, values: {}, revision: correction.revision, registryRevision: correction.registryRevision }, '/api/hands/correction') };
  assert.equal(sent.at(-1).correction, null); assert.equal(sent.at(-1).drawing.skeleton, false, 'correction preserves drawing overrides');
  correction = { ...correction, ...await request('PUT', { presetId: oldId, selected: corrector, enabled: true, values: {}, revision: correction.revision, registryRevision: correction.registryRevision }, '/api/hands/correction') };
  assert.equal(sent.at(-1).correction.key, 'core/experimental-refiner'); assert.equal(panel.liveHands.deliveryState, 'applied', 'delivery consumes SDK correction evidence, not the request');
  await request('POST', { presetId: oldId, revision: correction.revision, runId: correction.delivery.runId }, '/api/hands/correction/retry');
  // Intent (layer stack, Apps dialog): while the app runs, a layer is added to the run's copy and the workspace preset stays locked and unchanged.
  const constraintsKey = { owner: 'core', id: 'constraints' };
  await assert.rejects(() => request('PUT', { presetId: idle.presetId, layer: constraintsKey, selected: constraintsKey, values: {}, revision: idle.revision, registryRevision: correction.registryRevision }, '/api/hands/correction'), /controlling the running app/);
  correction = { ...correction, ...await request('PUT', { presetId: oldId, layer: constraintsKey, selected: constraintsKey, enabled: true, values: {}, revision: correction.revision, registryRevision: correction.registryRevision }, '/api/hands/correction') };
  assert.deepEqual(sent.at(-1).correction.layers.map((l: any) => l.key), ['core/experimental-refiner', 'core/constraints'], 'the run applies both layers in the order added');
  assert.deepEqual(correction.choice.layers.map((l: any) => l.key.id), ['experimental-refiner', 'constraints']);
  correction = { ...correction, ...await request('PUT', { presetId: oldId, layer: constraintsKey, selected: null, revision: correction.revision, registryRevision: correction.registryRevision }, '/api/hands/correction') };
  assert.deepEqual(sent.at(-1).correction.layers.map((l: any) => l.key), ['core/experimental-refiner'], 'removing the layer leaves the run with Smoothing only');
  await request('POST', { presetId: oldId, drawing: { mesh: false } }, '/api/hands/drawing');
  assert.equal(sent.at(-1).correction.key, 'core/experimental-refiner', 'drawing preserves correction descriptor');
  assert.equal(panel.liveHands.deliveryState, 'applied');
  const beforeInvalid = (await request('GET', null)).revision;
  await assert.rejects(() => request('POST', { presetId: oldId, drawing: { meshStyle: { color: '#fff', brightness: 99 } } }, '/api/hands/drawing'), /Invalid mesh/);
  assert.equal((await request('GET', null)).revision, beforeInvalid, 'invalid drawing does not advance state');
  // Substitute only the optional processor boundary. No device, native executable or external service runs.
  await panel.stopMesh(); const configurations: any[] = [];
  panel.meshRun = { bindRevision: (revision: string) => { if (configurations.length) configurations.at(-1).revision = revision; },
    configure: (plugin: any, values: any, revision: string) => configurations.push({ selected: plugin?.id ?? null, values, revision }),
    state: () => ({ runId: 'mesh-fixture', phase: 'Ready', requestedGeneration: configurations.length, appliedGeneration: configurations.length, savedRevision: configurations.at(-1)?.revision, owner: selected.owner, id: selected.id }), stop: async () => {} };
  let mesh = await request('GET', null, '/api/hands/postprocessing');
  assert.equal(mesh.presetId, oldId, 'package support must not try to read a volatile run id as a saved preset');
  assert.deepEqual(mesh.packageSupport, { reason: null, meshEnabled: false }, 'Build support reads the saved launch preset, whose mesh is None');
  const putMesh = async (patch: any) => {
    await request('PUT', { presetId: oldId, selected, values: { quality: 3, device: 'gpu' }, revision: mesh.revision, registryRevision: mesh.registryRevision, ...patch }, '/api/hands/postprocessing');
    mesh = await request('GET', null, `/api/hands/postprocessing?presetId=${encodeURIComponent(oldId)}`);
  };
  await putMesh({}); assert.deepEqual(configurations.at(-1).values, { quality: 3, device: 'gpu' });
  assert.deepEqual(mesh.packageSupport, { reason: null, meshEnabled: false }, 'live GPU tuning neither changes saved Build support nor blocks Run');
  await putMesh({ enabled: false }); assert.equal(configurations.at(-1).selected, null); assert.equal(mesh.choice.settings['workspace:example/surface'].values.quality, 3);
  await putMesh({ enabled: true }); assert.equal(configurations.at(-1).selected, 'surface');
  const generation = configurations.length;
  await request('POST', { presetId: oldId, drawing: { mesh: false } }, '/api/hands/drawing');
  mesh = await request('GET', null, `/api/hands/postprocessing?presetId=${encodeURIComponent(oldId)}`);
  assert.equal(mesh.delivery.savedRevision, mesh.revision, 'drawing keeps mesh delivery bound to the same desired configuration');
  assert.equal(configurations.length, generation, 'visibility never reconfigures the processor');
  await putMesh({ selected: null }); assert.equal(configurations.at(-1).selected, null);
  correction = await request('GET', null, '/api/hands/correction');
  await request('PUT', { presetId: oldId, selected: null, revision: correction.revision, registryRevision: correction.registryRevision }, '/api/hands/correction');
  assert.equal(panel.liveHands.envelope.correction, null, 'run-only removal differs from the saved launch snapshot');
  assert.deepEqual(await Promise.all(files.map(file => fs.readFile(file, 'utf8'))), original, 'all presets and project bytes stay unchanged');
  await stop();
  assert.equal((await request('GET', null)).profile.sizeFactor, 1.3, 'idle editor returns to its selected preset');
  await assert.rejects(() => request('POST', { presetId: oldId, drawing: { mesh: false } }, '/api/hands/drawing'), /changed or stopped/);
  await assert.rejects(() => request('GET', null, `/api/hands?presetId=${encodeURIComponent(oldId)}`), /changed or stopped/);
  await panel.run(project, 'built'); assert.equal(config.handProfile.sizeFactor, .8, 'next run starts from saved app preset');
  assert.equal(config.handProfileRun.drawing, undefined, 'runtime drawing does not leak into launch');
  assert.equal(config.handProfileRun.correction.key, 'core/experimental-refiner', 'next run retains saved launch correction');
  await assert.rejects(() => request('GET', null, `/api/hands/correction?presetId=${encodeURIComponent(oldId)}`), /changed or stopped/);
  await assert.rejects(() => request('PUT', { presetId: oldId, selected: null, revision: correction.revision, registryRevision: correction.registryRevision }, '/api/hands/correction'), /changed or stopped/);
  assert.notEqual((await request('GET', null)).presetId, oldId);
  await assert.rejects(() => request('PUT', { presetId: oldId, selected: null, values: {}, revision: mesh.revision, registryRevision: mesh.registryRevision }, '/api/hands/postprocessing'), /changed or stopped/);
  assert.deepEqual(await Promise.all(files.map(file => fs.readFile(file, 'utf8'))), original);
});

test('runtime request routing discovers unbound reads but never retargets a bound draft or drawing request', async () => {
  const calls: any[] = [];
  const request = handsRuntimeRequests(async (method: string, body: unknown, endpoint: string) => {
    calls.push({ method, body, endpoint }); return endpoint === '/api/hands/runtime' ? { presetId: 'run:fixture-1234567890' } : {};
  });
  await request('GET', null); assert.match(calls.at(-1).endpoint, /presetId=run%3Afixture/);
  await request('GET', null, '/api/hands/postprocessing'); assert.match(calls.at(-1).endpoint, /postprocessing\?presetId=run%3Afixture/);
  await request('GET', null, '/api/hands/correction'); assert.match(calls.at(-1).endpoint, /correction\?presetId=run%3Afixture/);
  const count = calls.length;
  await request('GET', null, '/api/hands?presetId=run%3Aretired'); assert.equal(calls.length, count + 1);
  assert.equal(calls.at(-1).endpoint, '/api/hands?presetId=run%3Aretired');
  await request('POST', { presetId: 'run:retired' }, '/api/hands/drawing'); assert.deepEqual(calls.at(-1).body, { presetId: 'run:retired' });
});
