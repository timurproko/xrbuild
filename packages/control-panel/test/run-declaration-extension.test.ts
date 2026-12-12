// Declaration-only extension: no filesystem, server, DOM, clock or fixture-ID consumer branches.
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkedExtension, EXTENSION_RUN, extensionPlatform } from './fixtures/run-declaration-extension.ts';
import { runRegistry, runSnapshot, runFields, runChipObservations, runFeatureTabs } from '../ui/run-model.js';
import { applyPresetValues, presetRecord, presetValues, resetValues, selectedRunPreset, runPresetOperation } from '../ui/run-preset-model.js';
import { runParameterTags } from '../ui/run-parameter-summary.js';

const declaration = checkedExtension();
const registry = runRegistry([{ declaration, runPlatform: extensionPlatform, ownerKey: 'lantern' }]);
const entry = registry.byPlatform('lantern')!;
const defaults = Object.freeze({ pulseStyle: 'soft', pulseEnabled: false });
const changed = Object.freeze({ pulseStyle: 'vivid', pulseEnabled: true });
const tags = (values: object) => runParameterTags(runChipObservations(declaration, values));
const record = Object.freeze({ id: 'pulse', name: 'Evening', runPlatform: extensionPlatform, parameters: changed });
const selection = (values: object) => selectedRunPreset({ registry, entry, presets: [record], chosen: 'pulse', values });

test('new public controls supply their own labels, order, options, defaults and condition in Run and dialog', () => {
  assert.deepEqual(runSnapshot(declaration, { ownerKey: entry.ownerKey }).effective, defaults);
  for (const dialog of [false, true]) {
    assert.deepEqual(runFields(declaration, { values: defaults, dialog }).map(f => [f.id, f.label, f.value]), [['pulseEnabled', 'Pulse enabled', false]]);
    assert.deepEqual(runFields(declaration, { values: { ...defaults, pulseEnabled: true }, dialog }).map(f => [f.id, f.label, f.group, f.value, f.options]), [
      ['pulseStyle', 'Pulse style', 'dropdowns', 'soft', [{ value: 'soft', label: 'Soft' }, { value: 'vivid', label: 'Vivid' }]],
      ['pulseEnabled', 'Pulse enabled', 'switches', true, null],
    ]);
  }
  assert.deepEqual(runFeatureTabs(declaration, { values: defaults }), []);
  assert.deepEqual(runFeatureTabs(declaration, { values: changed }), ['mouse']);
});

test('save, restore and reset automatically project both new values under the checked owner', () => {
  const original = Object.freeze({ kind: 'app', plugins: Object.freeze({ other: Object.freeze({ keep: true }) }) });
  assert.deepEqual(presetRecord(entry, changed), { runPlatform: extensionPlatform, parameters: { pulseStyle: 'vivid', pulseEnabled: true } });
  assert.deepEqual(runPresetOperation({ registry, entry, values: changed, store: { presets: [], revision: 'r1' } }, 'save', { name: 'Evening' }), [
    { type: 'request', method: 'POST', suffix: '', body: { name: 'Evening', values: { runPlatform: extensionPlatform, parameters: { pulseStyle: 'vivid', pulseEnabled: true } }, revision: 'r1' }, selection: { created: true } },
  ]);
  const restored = applyPresetValues(entry, presetValues(registry, entry, record), { manifest: original });
  assert.deepEqual(restored, { manifest: { kind: 'app', plugins: { other: { keep: true }, lantern: { run: { pulseStyle: 'vivid', pulseEnabled: true } } } }, preferences: {} });
  assert.deepEqual(runSnapshot(declaration, { manifest: restored.manifest, ownerKey: entry.ownerKey }).effective, changed);
  assert.deepEqual(selection(changed), record);
  for (const edit of [{ ...changed, pulseEnabled: false }, { ...changed, pulseStyle: 'soft' }]) assert.equal(selection(edit), null, 'either edit is Custom');
  assert.deepEqual(resetValues(entry), defaults);
  const reset = applyPresetValues(entry, resetValues(entry), { manifest: restored.manifest });
  assert.deepEqual(runSnapshot(declaration, { manifest: reset.manifest, ownerKey: entry.ownerKey }).effective, defaults);
  assert.deepEqual(reset.manifest.plugins.other, { keep: true });
  assert.deepEqual(original, { kind: 'app', plugins: { other: { keep: true } } }, 'caller data stays immutable');
});

test('new parameter chips follow declaration order, selected labels and visible-true-only switches', () => {
  assert.deepEqual(tags(defaults), []);
  assert.deepEqual(tags({ ...defaults, pulseEnabled: true }), ['Soft', 'Pulse enabled']);
  assert.deepEqual(tags(changed), ['Vivid', 'Pulse enabled']);
  assert.deepEqual(tags({ ...changed, pulseEnabled: false }), [], 'hidden dropdown and false switch have no chip');
});

for (const removed of ['pulseStyle', 'pulseEnabled']) test(`removing ${removed} loses its field, storage and chip without consumer changes`, () => {
  const variant = structuredClone(EXTENSION_RUN);
  variant.parameters = variant.parameters.filter(p => p.id !== removed);
  // Removing the switch also removes references to it so the remaining declaration stays valid.
  if (removed === 'pulseEnabled') { delete variant.parameters[0].visibleWhen; variant.tabs = []; }
  const declaration = checkedExtension(variant), reduced = { ...entry, declaration };
  const fields = runFields(declaration, { values: changed });
  assert.equal(fields.some(f => f.id === removed), false);
  assert.notDeepEqual(fields.map(f => f.id), ['pulseStyle', 'pulseEnabled'], 'the full field assertion is sensitive');
  assert.notDeepEqual(presetRecord(reduced, changed), { runPlatform: extensionPlatform, parameters: { pulseStyle: 'vivid', pulseEnabled: true } }, 'round-trip payload is sensitive');
  assert.notDeepEqual(runParameterTags(runChipObservations(declaration, changed)), ['Vivid', 'Pulse enabled'], 'full chip assertion is sensitive');
});
