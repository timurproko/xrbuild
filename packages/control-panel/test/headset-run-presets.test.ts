import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { headsetRunValues } from '../ui/headset-inputs.js';
import { runValues, sameRunValues } from '../ui/run-presets.js';
import { mutateRunPresets, readRunPresets, runPresetValues, withRunPresetValues } from '../src/run-presets-state.ts';

const legacy = { name: 'Sample', kind: 'app' as const, target: 'webxr' as const, platform: 'headset', display: 'desktop', inputs: ['mouse'],
  headset: { hands: false, controllers: true, handRay: true, controllerModels: 'simple' as const } };
const desktop = { display: 'desktop', monitor: 1, inputs: ['mouse'], fullscreen: true, flat: true };

test('development-only values are ignored on load and comparison and dropped on the next preset save', async t => {
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'run-development-')), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const file = path.join(workspace, 'config/run/presets.json'); await fs.mkdir(path.dirname(file), { recursive: true });
  const id = `r-${crypto.randomUUID()}`, record = { id, name: 'Legacy', ...desktop, dev: true, devServer: true };
  const before = JSON.stringify({ version: 1, presets: [record] }); await fs.writeFile(file, before);
  const store = await readRunPresets(core, workspace);
  assert.deepEqual(store.presets[0], { id, name: 'Legacy', ...desktop });
  assert.equal(await fs.readFile(file, 'utf8'), before, 'reads never rewrite older records');
  assert.deepEqual(runValues(record), desktop);
  assert.equal(sameRunValues({ ...record, dev: false }, record), true, 'development changes cannot turn a preset into Custom');
  await mutateRunPresets(core, workspace, 'rename', id, { name: 'Saved', revision: store.revision });
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).presets[0], { id, name: 'Saved', ...desktop });
});

test('legacy headset build choices become Custom run values without rewriting or losing inactive options', () => {
  const before = structuredClone(legacy), values = headsetRunValues(legacy);
  assert.deepEqual(values.headset, legacy.headset);
  assert.deepEqual(values.inputs, ['controller']);
  assert.deepEqual(legacy, before);
  assert.deepEqual(runValues(values), values);
  assert.equal(sameRunValues(values, structuredClone(values)), true);
  assert.equal(sameRunValues(values, { ...values, headset: { ...values.headset, handRay: false } }), false);
  assert.equal(sameRunValues(values, desktop), false);
  assert.equal(sameRunValues(desktop, values), false);
  assert.deepEqual(withRunPresetValues(legacy, desktop), legacy, 'older clients do not overwrite saved headset choices with desktop fields');
});

test('headset presets validate, persist, select and overwrite alongside existing desktop presets', async t => {
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'headset-run-presets-')), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  let store = await readRunPresets(core, workspace);
  const first = await mutateRunPresets(core, workspace, 'add', undefined, { name: 'Desktop', values: desktop, revision: store.revision });
  const values = headsetRunValues(legacy);
  const added = await mutateRunPresets(core, workspace, 'add', undefined, { name: 'Headset', values, revision: first.revision });
  store = await readRunPresets(core, workspace);
  assert.deepEqual(store.presets[0], { id: first.id, name: 'Desktop', ...desktop });
  assert.deepEqual(store.presets[1], { id: added.id, name: 'Headset', ...values });
  const applied = withRunPresetValues({ ...legacy, headset: {} }, store.presets[1]);
  assert.deepEqual(applied.headset, legacy.headset);
  assert.deepEqual(applied.inputs, legacy.inputs, 'headset preset inputs are not written as native providers');
  assert.equal(applied.display, legacy.display);
  const changed = headsetRunValues({ headset: { hands: true, controllers: false, handRay: false, controllerModels: 'off' } });
  store = await mutateRunPresets(core, workspace, 'overwrite', added.id, { values: changed, revision: store.revision });
  assert.deepEqual(withRunPresetValues(legacy, store.presets[1]).headset, changed.headset);
  store = await mutateRunPresets(core, workspace, 'overwrite', added.id, { values: desktop, revision: store.revision });
  assert.equal(store.presets[1].headset, undefined, 'cross-kind API overwrite removes the old optional record');
  assert.throws(() => withRunPresetValues({ ...legacy, target: 'host' }, values), /Headset build/);
});

test('headset run presets reject invalid settings and mismatched input declarations', () => {
  const values = headsetRunValues(legacy);
  assert.deepEqual(runPresetValues(values), values);
  for (const bad of [
    { ...values, inputs: ['mouse'] },
    { ...values, headset: { ...values.headset, handRay: 'yes' } },
    { ...values, headset: { ...values.headset, controllerModels: 'unknown' } },
    { ...values, headset: { ...values.headset, controllerModels: ['simple'] } },
    { ...values, headset: { ...values.headset, extra: true } },
  ]) assert.throws(() => runPresetValues(bad), /Run preset headset/);
});
