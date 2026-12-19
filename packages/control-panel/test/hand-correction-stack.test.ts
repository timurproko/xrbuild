import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { LiveHands } from '../src/hands-live.ts';
import { handProfile } from '@app/runtime/core';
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

test('layers are added beside each other, kept in run order, and removed one by one', async t => {
  const s = await serve(t, v1({ correction: { version: 1, selected: null, settings: {} } }));
  const edit = async (body: object) => {
    const { data } = await s.request('GET', undefined, '?presetId=p-old');
    return s.request('PUT', { presetId: 'p-old', revision: data.revision, registryRevision: data.registryRevision, ...body });
  };
  assert.equal((await edit({ layer: constraints, selected: constraints, values: {} })).status, 200);
  const both = await edit({ layer: smoothing, selected: smoothing, values: {} });
  assert.equal(both.status, 200);
  assert.deepEqual(both.data.choice.layers.map((l: any) => l.key), [smoothing, constraints], 'Smoothing runs first whichever was added first');
  const off = await edit({ layer: smoothing, selected: smoothing, enabled: false, values: {} });
  assert.deepEqual(off.data.choice.layers.map((l: any) => [l.key.id, l.enabled]), [['experimental-refiner', false], ['constraints', true]]);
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
  assert.deepEqual(correctionChoice({ version: 2, layers: [{ key: constraints, enabled: true, settings: null }, { key: smoothing, enabled: true, settings: null }] }).layers.map(l => l.key.id), ['experimental-refiner', 'constraints']);
});

test('Build and Publish leave every running layer out and say which', () => {
  const both = { version: 2, layers: [{ key: smoothing, enabled: true, settings: null }, { key: constraints, enabled: true, settings: null }] };
  assert.equal(portableCorrectionWarning(both), 'Corrections core/experimental-refiner and core/constraints are not carried into the package. The packaged app runs without them.');
  assert.match(portableCorrectionWarning({ ...both, layers: [both.layers[0], { ...both.layers[1], enabled: false }] })!, /^Correction core\/experimental-refiner is not carried/);
  assert.equal(portableCorrectionWarning({ ...both, layers: both.layers.map(l => ({ ...l, enabled: false })) }), null);
  assert.equal(portableCorrectionWarning(undefined), null);
});
