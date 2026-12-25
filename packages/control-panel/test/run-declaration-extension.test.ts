// Declaration-only extension: no filesystem, server, DOM, clock or fixture-ID consumer branches.
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkedExtension, EXTENSION_RUN, extensionPlatform } from './fixtures/run-declaration-extension.ts';
import { runRegistry, runSnapshot, runFields, runChipObservations, runFeatureTabs } from '../ui/shared/models/run-model.js';
import { runParameterTags } from '../ui/shared/models/run-parameter-summary.js';

const declaration = checkedExtension();
const registry = runRegistry([{ declaration, runPlatform: extensionPlatform, ownerKey: 'lantern' }]);
const entry = registry.byPlatform('lantern')!;
const defaults = Object.freeze({ pulseStyle: 'soft', pulseEnabled: false });
const changed = Object.freeze({ pulseStyle: 'vivid', pulseEnabled: true });
const tags = (values: object) => runParameterTags(runChipObservations(declaration, values));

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

test('new parameter chips follow declaration order, selected labels and visible-true-only switches', () => {
  assert.deepEqual(tags(defaults), []);
  assert.deepEqual(tags({ ...defaults, pulseEnabled: true }), ['Soft', 'Pulse enabled']);
  assert.deepEqual(tags(changed), ['Vivid', 'Pulse enabled']);
  assert.deepEqual(tags({ ...changed, pulseEnabled: false }), [], 'hidden dropdown and false switch have no chip');
});

for (const removed of ['pulseStyle', 'pulseEnabled']) test(`removing ${removed} loses its field and chip without consumer changes`, () => {
  const variant = structuredClone(EXTENSION_RUN);
  variant.parameters = variant.parameters.filter(p => p.id !== removed);
  // Removing the switch also removes references to it so the remaining declaration stays valid.
  if (removed === 'pulseEnabled') { delete variant.parameters[0].visibleWhen; variant.tabs = []; }
  const declaration = checkedExtension(variant);
  const fields = runFields(declaration, { values: changed });
  assert.equal(fields.some(f => f.id === removed), false);
  assert.notDeepEqual(fields.map(f => f.id), ['pulseStyle', 'pulseEnabled'], 'the full field assertion is sensitive');
  assert.notDeepEqual(runParameterTags(runChipObservations(declaration, changed)), ['Vivid', 'Pulse enabled'], 'full chip assertion is sensitive');
});
