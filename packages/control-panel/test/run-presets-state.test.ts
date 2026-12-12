import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { readRunPresets, mutateRunPresets, runPresetValues, withRunPresetValues } from '../src/run-presets-state.ts';

const values = { display: 'desktop', monitor: 1, inputs: ['mouse', 'keyboard'], fullscreen: true, flat: false };
test('run presets: add, overwrite, rename, reorder, delete with revisions', async t => {
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'run-presets-')), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  let store = await readRunPresets(core, workspace);
  assert.deepEqual(store.presets, []);
  const added = await mutateRunPresets(core, workspace, 'add', undefined, { name: 'Office', values, revision: store.revision });
  assert.match(added.id!, /^r-/);
  await assert.rejects(mutateRunPresets(core, workspace, 'add', undefined, { name: 'Office', values, revision: added.revision }), /already used/);
  await assert.rejects(mutateRunPresets(core, workspace, 'rename', added.id, { name: 'X', revision: store.revision }), /changed/);
  store = await mutateRunPresets(core, workspace, 'overwrite', added.id, { values: { ...values, display: 'stereo', flat: true }, revision: added.revision });
  assert.equal(store.presets[0].display, 'stereo'); assert.equal(store.presets[0].flat, true);
  const second = await mutateRunPresets(core, workspace, 'add', undefined, { name: 'Show', values, revision: store.revision });
  store = await mutateRunPresets(core, workspace, 'reorder', undefined, { order: [second.id, added.id], revision: second.revision });
  assert.deepEqual(store.presets.map(p => p.name), ['Show', 'Office']);
  store = await mutateRunPresets(core, workspace, 'rename', added.id, { name: 'Desk', revision: store.revision });
  store = await mutateRunPresets(core, workspace, 'delete', second.id, { revision: store.revision });
  assert.deepEqual(store.presets.map(p => p.name), ['Desk']);
  assert.deepEqual((await readRunPresets(core, workspace)).presets, store.presets);
});
test('run preset values are validated', () => {
  assert.deepEqual(runPresetValues(values), values);
  for (const bad of [null, { ...values, display: 'Bad Name' }, { ...values, monitor: -1 }, { ...values, inputs: ['mouse', 'mouse'] }, { ...values, inputs: ['none'] }, { ...values, flat: 'yes' }])
    assert.throws(() => runPresetValues(bad), /Run preset/);
});
test('a Browser run preset keeps its platform, shows on a monitor and never changes a build', async t => {
  const browser = { ...values, platform: 'browser' };
  assert.deepEqual(runPresetValues(browser), browser);
  for (const bad of [{ ...browser, platform: 'desktop' }, { ...browser, display: 'stereo' }, { ...browser, headset: { hands: true } }]) assert.throws(() => runPresetValues(bad), /platform|monitor|display is invalid/);
  const host = { kind: 'app', display: 'stereo', inputs: ['hand'] } as any;
  assert.equal(withRunPresetValues(host, runPresetValues(browser)), host);
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'run-presets-')), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const added = await mutateRunPresets(core, workspace, 'add', undefined, { name: 'Wall', values: browser, revision: (await readRunPresets(core, workspace)).revision });
  assert.equal(added.presets[0].platform, 'browser');
  const store = await mutateRunPresets(core, workspace, 'overwrite', added.id, { values, revision: added.revision });
  assert.equal(store.presets[0].platform, undefined, 'overwriting with Desktop values drops the Browser mark');
});

// ---- Declared owners: legacy envelopes, unavailable owners and owner-qualified plugin records ----
import { headsetRegistry } from './fixtures/headset-run-declaration.ts';
import { BASELINE_RECORDS } from './fixtures/run-model-baseline.ts';
import { admitRunDeclaration, runRegistryOf } from '../src/run-declarations.ts';

const VISOR = { version: 1, platform: 'visor', presets: { kind: 'visor' }, parameters: [
  { id: 'lowPower', label: 'Low power', control: 'switch' },
  { id: 'quality', label: 'Quality', control: 'dropdown', options: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }], default: 'high' },
  { id: 'trace', label: 'Trace', control: 'switch', preset: false },
] };
const visorRegistry = () => {
  const run = admitRunDeclaration(VISOR, { pluginKey: 'workspace:platform-visor', platform: 'visor', where: 'visor' }).declaration!;
  return runRegistryOf([{ packager: { name: 'visor', target: 'host' }, run, plugin: { key: 'workspace:platform-visor' } }]);
};
async function store(t: any, presets: unknown[]) {
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'run-presets-')), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const file = path.join(workspace, 'config/run/presets.json'); await fs.mkdir(path.dirname(file), { recursive: true });
  const bytes = JSON.stringify({ version: 1, presets }, null, 2) + '\n'; await fs.writeFile(file, bytes);
  return { core, workspace, file, bytes };
}

test('existing records of every built-in kind load unchanged and reading never rewrites the file', async t => {
  const s = await store(t, Object.values(BASELINE_RECORDS));
  for (const registry of [headsetRegistry(), runRegistryOf()]) {
    const read = await readRunPresets(s.core, s.workspace, registry);
    assert.deepEqual(read.presets, Object.values(BASELINE_RECORDS), 'Headset records stay as stored while Headset is unavailable');
    assert.equal(await fs.readFile(s.file, 'utf8'), s.bytes);
  }
});

test('a preset of an unavailable platform is kept through other edits, but not replaced or applied', async t => {
  const visor = { id: 'r-00000000-0000-4000-8000-00000000000a', name: 'Visor low', runPlatform: 'workspace:platform-visor/visor', parameters: { lowPower: true, quality: 'low' } };
  const s = await store(t, [BASELINE_RECORDS.desktop, visor, BASELINE_RECORDS.headset]);
  const builtins = runRegistryOf();
  let state = await readRunPresets(s.core, s.workspace, builtins);
  assert.deepEqual(state.presets, [BASELINE_RECORDS.desktop, visor, BASELINE_RECORDS.headset]);
  state = await mutateRunPresets(s.core, s.workspace, 'reorder', undefined, { order: [visor.id, BASELINE_RECORDS.headset.id, BASELINE_RECORDS.desktop.id], revision: state.revision }, builtins);
  state = await mutateRunPresets(s.core, s.workspace, 'rename', visor.id, { name: 'Visor saver', revision: state.revision }, builtins);
  state = await mutateRunPresets(s.core, s.workspace, 'delete', BASELINE_RECORDS.desktop.id, { revision: state.revision }, builtins);
  assert.deepEqual(JSON.parse(await fs.readFile(s.file, 'utf8')).presets, [{ ...visor, name: 'Visor saver' }, BASELINE_RECORDS.headset], 'unavailable records are kept exactly');
  await assert.rejects(mutateRunPresets(s.core, s.workspace, 'overwrite', visor.id, { values, revision: state.revision }, builtins), /platform that is not available/);
  await assert.rejects(mutateRunPresets(s.core, s.workspace, 'overwrite', BASELINE_RECORDS.headset.id, { values, revision: state.revision }, builtins), /platform that is not available/);
  assert.throws(() => runPresetValues(visor, builtins), /platform workspace:platform-visor\/visor is unavailable/);
  assert.throws(() => withRunPresetValues({ kind: 'app', platform: 'visor' } as any, visor, builtins), /unavailable/);
  // Once its owner is discovered again, the same record is checked and usable.
  const registry = visorRegistry();
  assert.deepEqual((await readRunPresets(s.core, s.workspace, registry)).presets[0], { ...visor, name: 'Visor saver' });
});

test('a declared plugin platform stores owner-qualified parameters and applies them only to its own builds', async t => {
  const s = await store(t, []), registry = visorRegistry();
  const values = { runPlatform: 'workspace:platform-visor/visor', parameters: { lowPower: true, quality: 'low', trace: true } };
  await assert.rejects(mutateRunPresets(s.core, s.workspace, 'add', undefined, { name: 'Bad', values, revision: (await readRunPresets(s.core, s.workspace, registry)).revision }, registry), /parameter trace is not declared/, 'development-only parameters never enter a preset');
  const { trace: _trace, ...preset } = values.parameters;
  const added = await mutateRunPresets(s.core, s.workspace, 'add', undefined, { name: 'Low', values: { ...values, parameters: preset }, revision: (await readRunPresets(s.core, s.workspace, registry)).revision }, registry);
  assert.deepEqual(added.presets[0], { id: added.id, name: 'Low', runPlatform: 'workspace:platform-visor/visor', parameters: { lowPower: true, quality: 'low' } });
  assert.deepEqual(runPresetValues({ runPlatform: values.runPlatform, parameters: {} }, registry), { runPlatform: values.runPlatform, parameters: { lowPower: false, quality: 'high' } }, 'absent parameters are their defaults');
  for (const bad of [{ ...values, parameters: { quality: 'ultra' } }, { ...values, parameters: { lowPower: 'yes' } }, { ...values, parameters: [] }, { runPlatform: 'workspace:other/visor', parameters: {} }])
    assert.throws(() => runPresetValues(bad, registry), /Run preset/);
  const app = { kind: 'app', target: 'host', platform: 'visor', plugins: { visor: { id: 'v1' } } } as any;
  assert.deepEqual(withRunPresetValues(app, added.presets[0], registry).plugins, { visor: { id: 'v1', run: { lowPower: true, quality: 'low' } } }, 'written under its owner key only');
  assert.throws(() => withRunPresetValues({ ...app, platform: 'station' }, added.presets[0], registry), /A Visor run preset requires a Visor build/);
  assert.equal(withRunPresetValues(app, runPresetValues(BASELINE_RECORDS.browser, registry), registry), app, 'Browser preview values never change a package');
});

// Review B1: a Headset record the base admitted with host fields (ignored by Headset, never forbidden) keeps loading
// and keeps its stored values; one such record never makes the whole store unreadable.
test('a Headset record with host fields keeps loading beside other presets, unchanged', async t => {
  const headset = { ...BASELINE_RECORDS.headset, id: 'r-00000000-0000-4000-8000-000000000009', name: 'Host fields', monitor: 3, fullscreen: true, flat: true };
  const s = await store(t, [BASELINE_RECORDS.desktop, headset]);
  const read = await readRunPresets(s.core, s.workspace, headsetRegistry());
  assert.deepEqual(read.presets, [BASELINE_RECORDS.desktop, headset]);
  assert.equal(await fs.readFile(s.file, 'utf8'), s.bytes);
  const { id: _id, name: _name, ...values } = headset;
  assert.deepEqual(runPresetValues(values, headsetRegistry()), values, 'the base accepted and preserved these values');
  // The version-one envelope still refuses what it refused, with its exact words.
  assert.throws(() => runPresetValues({ ...values, monitor: 256 }, headsetRegistry()), /^\w*Error: Run preset monitor is invalid$/);
  assert.throws(() => runPresetValues({ ...values, platform: 'browser' }, headsetRegistry()), (e: Error) => e.message === 'A Browser run preset shows the app on a monitor');
});
