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
  for (const bad of [{ ...browser, platform: 'desktop' }, { ...browser, display: 'stereo' }, { ...browser, headset: { hands: true } }]) assert.throws(() => runPresetValues(bad), /platform|monitor/);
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
