import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { LiveHands } from '../src/hands-live.ts';
import { handProfile } from '@app/runtime/core';
import { mutateHandPresets, readHandPresetsState, writeHandPresetState } from '../src/hands-presets-state.ts';
import { correctionChoice } from '../src/hand-correction-state.ts';
import { HandCorrectionArtifacts } from '../src/hand-correction-artifacts.ts';
import { portableCorrectionWarning } from '../src/hand-package-support.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// Intent (XR2-50 layer-stack): a preset's correction is an ordered list of skeleton layers, format 2; a format 1 preset reads as one layer.
const smoothing = { owner: 'core', id: 'experimental-refiner' }, constraints = { owner: 'core', id: 'constraints' };
async function serve(t: import('node:test').TestContext, presets?: object) {
  const root = await temporaryDirectory(t, { prefix: 'correction-stack' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  await fs.mkdir(core); await fs.mkdir(path.join(workspace, 'config/hands'), { recursive: true });
  if (presets) await fs.writeFile(path.join(workspace, 'config/hands/presets.json'), JSON.stringify(presets));
  const port = await freePort(), app = createServer({ repo: core, workspace, port }), panel = app.panel as any;
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  onTeardown(t, async () => { panel.runner.s.phase = 'idle'; await app.close(); });
  const origin = `http://127.0.0.1:${port}`;
  const request = async (method = 'GET', body?: object, query = '') => {
    const r = await fetch(`${origin}/api/hands/correction${query}`, { method, headers: { origin, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: r.status, data: await r.json().catch(() => ({})) as any };
  };
  return { core, workspace, panel, request };
}
const v1 = (extra: object) => ({ version: 1, selected: 'p-old', presets: [{ id: 'p-old', name: 'Old', provider: null, profile: {}, postprocessing: { version: 1, selected: null, settings: {} }, ...extra }] });

test('a format 1 preset reads as one layer, keeping its on/off and its values', async t => {
  const on = await serve(t, v1({ correction: { version: 1, selected: smoothing, settings: { 'core/experimental-refiner': { version: 2, values: { predictionMs: 20 } } } } }));
  const one = (await on.request('GET', undefined, '?presetId=p-old')).data.choice;
  assert.deepEqual(one, { version: 2, layers: [{ key: smoothing, enabled: true, settings: { version: 2, values: { predictionMs: 20 } } }] });
  const off = await serve(t, v1({ correction: { version: 1, selected: smoothing, enabled: false, settings: {} } }));
  assert.deepEqual((await off.request('GET', undefined, '?presetId=p-old')).data.choice, { version: 2, layers: [{ key: smoothing, enabled: false, settings: null }] });
  const none = await serve(t, v1({ correction: { version: 1, selected: null, settings: {} } }));
  assert.deepEqual((await none.request('GET', undefined, '?presetId=p-old')).data.choice, { version: 2, layers: [] });
});

test('layers are added beside each other, run in the order added, and removed one by one', async t => {
  const s = await serve(t, v1({ correction: { version: 1, selected: null, settings: {} } }));
  const edit = async (body: object) => {
    const { data } = await s.request('GET', undefined, '?presetId=p-old');
    return s.request('PUT', { presetId: 'p-old', revision: data.revision, registryRevision: data.registryRevision, ...body });
  };
  assert.equal((await edit({ layer: constraints, selected: constraints, values: {} })).status, 200);
  const both = await edit({ layer: smoothing, selected: smoothing, values: {} });
  assert.equal(both.status, 200);
  assert.deepEqual(both.data.choice.layers.map((l: any) => l.key), [constraints, smoothing], 'a layer added later runs after the ones already there');
  const off = await edit({ layer: smoothing, selected: smoothing, enabled: false, values: {} });
  assert.deepEqual(off.data.choice.layers.map((l: any) => [l.key.id, l.enabled]), [['constraints', true], ['experimental-refiner', false]], 'an edited layer keeps its place in the order');
  const removed = await edit({ layer: smoothing, selected: null });
  assert.deepEqual(removed.data.choice.layers.map((l: any) => l.key), [constraints]);
  const stored = JSON.parse(await fs.readFile(path.join(s.workspace, 'config/hands/presets.json'), 'utf8')).presets[0].correction;
  assert.equal(stored.version, 2); assert.equal(stored.layers.length, 1);
  const cleared = await edit({ selected: null });
  assert.deepEqual(cleared.data.choice.layers, [], 'a request naming no layer is the format 1 request: it sets the whole stack');
});

test('a run is told the enabled layers in run order, and a disabled layer is left out', async () => {
  const f = { core: '', workspace: '' };
  const artifacts = new HandCorrectionArtifacts();
  const choice = { version: 2, layers: [{ key: smoothing, enabled: true, settings: null }, { key: constraints, enabled: true, settings: { version: 1, values: { jointLimits: false } } }] };
  const stack = (await artifacts.prepare(f.core, f.workspace, choice, 'run', 'core/test', 'http://127.0.0.1:5180'))!;
  assert.deepEqual(stack.layers.map(l => l.key), ['core/experimental-refiner', 'core/constraints']);
  assert.equal(stack.key, 'core/experimental-refiner+core/constraints');
  assert.equal(stack.layers[1].settings.jointLimits, false);
  assert.deepEqual(stack.layers.map(l => l.filteringPolicy), ['owns-smoothing', 'post-filter']);
  const reversed = (await artifacts.prepare(f.core, f.workspace, { ...choice, layers: [choice.layers[1], choice.layers[0]] }, 'run', 'core/test', 'http://127.0.0.1:5180'))!;
  assert.deepEqual(reversed.layers.map(l => l.key), ['core/constraints', 'core/experimental-refiner'], 'a run is told the layers in the saved order');
  const one = (await artifacts.prepare(f.core, f.workspace, { ...choice, layers: [{ ...choice.layers[0], enabled: false }, choice.layers[1]] }, 'run', 'core/test', 'http://127.0.0.1:5180'))!;
  assert.deepEqual(one.layers.map(l => l.key), ['core/constraints']);
  assert.equal(await artifacts.prepare(f.core, f.workspace, { version: 2, layers: choice.layers.map(l => ({ ...l, enabled: false })) }, 'run', 'core/test', 'http://127.0.0.1:5180'), null);
  const live = new LiveHands(handProfile(), 'a'.repeat(64)); live.envelope.correction = stack;
  assert.equal(live.acknowledge({ runId: live.envelope.runId, sequence: live.envelope.sequence, revision: live.envelope.revision,
    correction: { version: 1, key: 'core/constraints', generation: live.envelope.sequence, state: 'active', reason: '' } }), false, 'an acknowledgement names the whole stack');
  assert.equal(live.acknowledge({ runId: live.envelope.runId, sequence: live.envelope.sequence, revision: live.envelope.revision,
    correction: { version: 1, key: stack.key, generation: live.envelope.sequence, state: 'active', reason: '' } }), true);
  live.close();
});

test('a saved stack must have at most one layer in each place', () => {
  assert.throws(() => correctionChoice({ version: 2, layers: [{ key: smoothing, enabled: true, settings: null }, { key: smoothing, enabled: true, settings: null }] }));
  assert.throws(() => correctionChoice({ version: 2, layers: [{ key: constraints, enabled: true, settings: null }, { key: constraints, enabled: false, settings: null }] }));
  assert.throws(() => correctionChoice({ version: 3, layers: [] }));
  assert.deepEqual(correctionChoice({ version: 2, layers: [{ key: constraints, enabled: true, settings: null }, { key: smoothing, enabled: true, settings: null }] }).layers.map(l => l.key.id), ['constraints', 'experimental-refiner'], 'the saved order is read as it is');
});

// Intent: dragging a skeleton card saves the new order, which is the order the layers run in.
test('a reorder request saves the layers in the order named and keeps each layer as it was', async t => {
  const s = await serve(t, v1({ correction: { version: 1, selected: null, settings: {} } }));
  const read = async () => (await s.request('GET', undefined, '?presetId=p-old')).data;
  const edit = async (body: object) => { const data = await read(); return s.request('PUT', { presetId: 'p-old', revision: data.revision, registryRevision: data.registryRevision, ...body }); };
  await edit({ layer: smoothing, selected: smoothing, values: { predictionMs: 20 } });
  await edit({ layer: constraints, selected: constraints, enabled: false, values: { jointLimits: false } });
  const before = await read();
  assert.deepEqual(before.choice.layers.map((l: any) => l.key.id), ['experimental-refiner', 'constraints']);
  const moved = await edit({ order: ['core/constraints', 'core/experimental-refiner'] });
  assert.equal(moved.status, 200);
  assert.deepEqual(moved.data.choice.layers, [before.choice.layers[1], before.choice.layers[0]], 'only the order changes: each layer keeps its on/off and values');
  const file = JSON.parse(await fs.readFile(path.join(s.workspace, 'config/hands/presets.json'), 'utf8')).presets[0].correction;
  assert.deepEqual(file.layers.map((l: any) => l.key.id), ['constraints', 'experimental-refiner'], 'the preset file keeps the new order');
  const edited = await edit({ layer: smoothing, selected: smoothing, values: { predictionMs: 30 } });
  assert.deepEqual(edited.data.choice.layers.map((l: any) => l.key.id), ['constraints', 'experimental-refiner'], 'editing a layer after a reorder keeps the order');
  for (const order of [['core/constraints'], ['core/constraints', 'core/constraints'], ['core/constraints', 'core/other'], ['core/constraints', 'core/experimental-refiner', 'core/other']]) {
    const stale = await edit({ order });
    assert.equal(stale.status, 409, `an order naming other layers than the saved ones is refused: ${order}`);
    assert.match(JSON.stringify(stale.data), /reload before reordering/);
  }
  assert.equal((await edit({ order: 'core/constraints' })).status, 400);
  const current = await read();
  assert.equal((await s.request('PUT', { presetId: 'p-old', revision: 'stale', registryRevision: current.registryRevision, order: ['core/experimental-refiner', 'core/constraints'] })).status, 409, 'a reorder of an older revision is refused');
  assert.deepEqual((await read()).choice.layers.map((l: any) => l.key.id), ['constraints', 'experimental-refiner'], 'no refused request changed the order');
});

test('Build and Publish leave every running layer out and say which', () => {
  const both = { version: 2, layers: [{ key: smoothing, enabled: true, settings: null }, { key: constraints, enabled: true, settings: null }] };
  assert.equal(portableCorrectionWarning(both), 'Corrections core/experimental-refiner and core/constraints are not carried into the package. The packaged app runs without them.');
  assert.match(portableCorrectionWarning({ ...both, layers: [both.layers[0], { ...both.layers[1], enabled: false }] })!, /^Correction core\/experimental-refiner is not carried/);
  assert.equal(portableCorrectionWarning({ ...both, layers: both.layers.map(l => ({ ...l, enabled: false })) }), null);
  assert.equal(portableCorrectionWarning(undefined), null);
});

// Intent: no module's saved values are lost by removing or replacing a layer (format 1 kept a settings map for every module).
test('values of a layer taken out stay saved, and a format 1 preset keeps the values of its other modules', async t => {
  const s = await serve(t, v1({ correction: { version: 1, selected: smoothing, settings: { 'core/experimental-refiner': { version: 2, values: { predictionMs: 20 } }, 'core/constraints': { version: 1, values: { spreadLimitDeg: 11 } } } } }));
  const read = async () => (await s.request('GET', undefined, '?presetId=p-old')).data;
  const first = await read();
  assert.deepEqual(first.choice.stored, { 'core/constraints': { version: 1, values: { spreadLimitDeg: 11 } } });
  const removed = await s.request('PUT', { presetId: 'p-old', revision: first.revision, registryRevision: first.registryRevision, layer: smoothing, selected: null });
  assert.deepEqual(removed.data.choice.layers, []);
  assert.deepEqual(Object.keys(removed.data.choice.stored).sort(), ['core/constraints', 'core/experimental-refiner'], 'the removed layer keeps its values');
  assert.deepEqual(removed.data.choice.stored['core/experimental-refiner'].values, { predictionMs: 20 });
});

// Intent: only editing correction rewrites it as format 2; a write elsewhere in the presets library leaves every preset's stored correction as it was.
test('renaming a preset leaves a format 1 correction in the file untouched', async t => {
  const correction = { version: 1, selected: smoothing, settings: { 'core/experimental-refiner': { version: 2, values: { predictionMs: 20 } }, 'core/constraints': { version: 1, values: { spreadLimitDeg: 11 } } } };
  const s = await serve(t, v1({ correction }));
  const file = path.join(s.workspace, 'config/hands/presets.json');
  const { revision } = await readHandPresetsState(s.core, s.workspace);
  await mutateHandPresets(s.core, s.workspace, 'rename', 'p-old', { name: 'Renamed', revision });
  const saved = JSON.parse(await fs.readFile(file, 'utf8')).presets[0];
  assert.equal(saved.name, 'Renamed');
  assert.deepEqual(saved.correction, correction);
});

// Intent: editing a named preset's source, adjustments or mesh leaves its stored correction as it was.
test('editing a preset\'s adjustments leaves a format 1 correction in the file untouched', async t => {
  const correction = { version: 1, selected: smoothing, settings: { 'core/experimental-refiner': { version: 2, values: { predictionMs: 20 } } } };
  const s = await serve(t, v1({ correction }));
  const { revision } = await readHandPresetsState(s.core, s.workspace);
  await writeHandPresetState(s.core, s.workspace, 'p-old', revision, state => ({ ...state.raw, sizeFactor: 0.9 }));
  const saved = JSON.parse(await fs.readFile(path.join(s.workspace, 'config/hands/presets.json'), 'utf8')).presets[0];
  assert.equal(saved.profile.sizeFactor, 0.9);
  assert.deepEqual(saved.correction, correction);
});

// Intent: a layer taken out and added again shows its old values, because the card reads the stored ones.
test('the card of a re-added layer is offered the values that layer had saved', async () => {
  const { projectSlot } = await import('../ui/features/hands/hands-layer-slots.js');
  const stored = { 'core/experimental-refiner': { version: 2, values: { predictionMs: 20 } } };
  const data = { plugins: [{ owner: 'core', id: 'experimental-refiner' }, { owner: 'core', id: 'constraints' }], choice: { version: 2, layers: [{ key: constraints, enabled: true, settings: { version: 1, values: { spreadLimitDeg: 11 } } }], stored }, delivery: null };
  const smoothingView = projectSlot(data, 'smoothing');
  assert.equal(smoothingView.choice.selected, null);
  assert.deepEqual(smoothingView.choice.settings, stored, 'the stored values reach the card of the layer that is not in the stack');
  assert.deepEqual(projectSlot(data, 'constraints').choice.settings, { 'core/experimental-refiner': stored['core/experimental-refiner'], 'core/constraints': { version: 1, values: { spreadLimitDeg: 11 } } });
});
