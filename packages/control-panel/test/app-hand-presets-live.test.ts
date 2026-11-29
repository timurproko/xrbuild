import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { readHandPreset, readHandPresetsState, mutateHandPresets, writeHandPresetState } from '../src/hands-presets-state.ts';
import { LiveHands } from '../src/hands-live.ts';

test('profile and mesh delivery report only the run own preset; rename/delete never mutate its envelope', async t => {
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'preset-live-')), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  const port = await freePort(), app = createServer({ repo: core, workspace, port }), panel = app.panel as any;
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  t.after(async () => { panel.runner.s.phase = 'idle'; await app.close(); await fs.rm(root, { recursive: true, force: true }); });
  const add = async (name: string) => (await mutateHandPresets(core, workspace, 'add', undefined, { name, revision: (await readHandPresetsState(core, workspace)).revision })).selected;
  const a = await add('A'), b = await add('B');
  for (const id of [a, b]) await writeHandPresetState(core, workspace, id, (await readHandPreset(core, workspace, id)).state.revision, () => ({ provider: { owner: 'core', id: 'webxr' } }));
  const aPreset = await readHandPreset(core, workspace, a);
  panel.activeHandPresetId = a; panel.liveHands = new LiveHands(aPreset.profile, aPreset.state.revision);
  panel.runner.s.phase = 'running'; panel.liveHands.acknowledge(panel.liveHands.envelope);
  const origin = `http://127.0.0.1:${port}`;
  const request = async (suffix: string, method = 'GET', body?: unknown) => {
    const r = await fetch(`${origin}/api/hands${suffix}`, { method, headers: { origin, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, data: await r.json() };
  };
  const adjust = async (id: string, size: number) => {
    const s = (await request(`?presetId=${id}`)).data;
    return request('/apply', 'POST', { presetId: id, profile: { ...s.profile, sizeFactor: size }, revision: s.revision, registryRevision: s.registryRevision });
  };
  let result = await adjust(b, 1.2); assert.equal(result.status, 200); assert.equal(result.data.deliveryState, 'saved'); assert.deepEqual(result.data.targets, []);
  assert.equal(panel.liveHands.envelope.sequence, 0); assert.equal(panel.liveHands.envelope.profile.sizeFactor, 1);
  result = await adjust(a, .8); assert.equal(result.status, 200); assert.equal(result.data.deliveryState, 'pending'); assert.equal(panel.liveHands.envelope.sequence, 1); assert.equal(panel.liveHands.envelope.profile.sizeFactor, .8);
  panel.liveHands.acknowledge(panel.liveHands.envelope);
  assert.equal((await request(`?presetId=${a}`)).data.deliveryState, 'applied');
  assert.equal((await request(`?presetId=${b}`)).data.deliveryState, 'saved');
  let meshCalls = 0; const originalMesh = panel.applyMeshChoice.bind(panel);
  panel.applyMeshChoice = (...args: any[]) => { meshCalls++; return originalMesh(...args); };
  for (const id of [b, a]) {
    const s = (await request(`/postprocessing?presetId=${id}`)).data;
    assert.equal((await request('/postprocessing', 'PUT', { presetId: id, selected: null, revision: s.revision, registryRevision: s.registryRevision })).status, 200);
    assert.equal(meshCalls, id === a ? 1 : 0);
  }
  const envelope = structuredClone(panel.liveHands.envelope);
  let list = (await request('/presets')).data;
  list = (await request(`/presets/${a}`, 'PATCH', { name: 'Renamed', revision: list.revision })).data;
  assert.deepEqual(panel.liveHands.envelope, envelope);
  assert.equal((await request(`/presets/${a}`, 'DELETE', { revision: list.revision })).status, 200);
  assert.deepEqual(panel.liveHands.envelope, envelope);
  const next = (await request('?presetId=default')).data;
  assert.equal((await request('/apply', 'POST', { presetId: 'default', profile: { sizeFactor: 1.1 }, revision: next.revision, registryRevision: next.registryRevision })).status, 200);
  assert.deepEqual(panel.liveHands.envelope, envelope);
  assert.equal((await adjust(a, .9)).status, 409);
  assert.deepEqual(panel.liveHands.envelope, envelope);
  const moduleLive = new LiveHands((await readHandPreset(core, workspace, b)).profile, 'module');
  t.after(() => moduleLive.close());
  Object.defineProperty(panel.handSessions, 'live', { configurable: true, value: moduleLive });
  panel.sessionHandPresetId = b;
  list = (await request('/presets')).data;
  assert.equal((await request('/presets/selected', 'PUT', { id: 'default', revision: list.revision })).status, 200);
  assert.equal(panel.sessionHandPresetId, 'default'); assert.equal(moduleLive.envelope.profile.sizeFactor, 1.1);
  assert.deepEqual(panel.liveHands.envelope, envelope, 'Hands selection follows the editor without retargeting an app');
  Reflect.deleteProperty(panel.handSessions, 'live');
});
