// The literal merged-base baseline is checked against the base's own importable functions, so later model tests replay
// answers that were true before the refactor. Pure: no DOM, server, browser or filesystem.
import assert from 'node:assert/strict';
import test from 'node:test';
import { BASELINE_CHIPS, BASELINE_RECORDS, BASELINE_REFUSED_VALUES, BASELINE_SWITCH_FALLBACK, BASELINE_RESET, BASELINE_SAME } from './fixtures/run-model-baseline.ts';
import { runPresetKind as kindOf, runValues as valuesOf, sameRunValues as same } from '../ui/run-presets.js';
import { CONTROLLER_MODEL_LABELS, headsetRunValues } from '../ui/headset-inputs.js';
import { runParameterTags } from '../ui/run-parameter-summary.js';
import { runPresetValues as check } from '../src/run-presets-state.ts';
import { headsetRegistry } from './fixtures/headset-run-declaration.ts';

const registry = headsetRegistry(), runPresetValues = (value: unknown) => check(value, registry);
const runPresetKind = (record: any) => kindOf(record, registry), runValues = (record: any) => valuesOf(record, registry);
const sameRunValues = (a: any, b: any) => same(a, b, registry);

// Transcript of the base's runValueChips/runDisplayLabel with no monitor list or display providers loaded.
const baseChips = (values: any) => {
  const input = { control: 'multi', value: values.inputs, optionLabels: { mouse: 'Mouse', keyboard: 'Keyboard', hand: 'Hands', controller: 'Controllers' }, emptyLabel: 'No input' };
  if (values.headset) return runParameterTags([input, { control: 'switch', label: 'Hand ray', value: values.headset.handRay, visible: values.headset.hands },
    { control: 'select', value: values.headset.controllerModels, optionLabels: CONTROLLER_MODEL_LABELS, visible: values.headset.controllers }]);
  const display = values.display === 'desktop' ? (values.monitor ? `Monitor ${values.monitor + 1}` : 'Primary monitor') : values.display;
  return runParameterTags([{ control: 'select', value: display }, input, { control: 'switch', label: 'Fullscreen', value: values.fullscreen }, { control: 'switch', label: '2D', value: values.flat }]);
};

test('baseline chips are the base summary of each value set', () => {
  for (const { platform, values, chips } of BASELINE_CHIPS) assert.deepEqual(baseChips(values), chips, `${platform} ${JSON.stringify(values)}`);
});
test('baseline Custom comparisons are the base sameRunValues answers', () => {
  for (const { name, a, b, same } of BASELINE_SAME) assert.equal(sameRunValues(a, b), same, name);
});
test('baseline records keep their kinds, values and server validation', () => {
  assert.deepEqual(Object.entries(BASELINE_RECORDS).map(([kind, record]) => [kind, runPresetKind(record)]), [['desktop', 'desktop'], ['browser', 'browser'], ['headset', 'headset']]);
  for (const record of Object.values(BASELINE_RECORDS)) {
    const { id: _id, name: _name, ...values } = record;
    assert.deepEqual(runValues(record), values);
    assert.deepEqual(runPresetValues(values), values);
  }
  assert.deepEqual(headsetRunValues({}), BASELINE_RESET.headset, 'Headset Reset is its defaults');
  for (const reset of Object.values(BASELINE_RESET)) assert.deepEqual(runPresetValues(reset), reset);
});
test('baseline refused preset values are refused by the base server', () => {
  for (const { name, values, error } of BASELINE_REFUSED_VALUES) assert.throws(() => runPresetValues(values), error, name);
});

test('switches without a saved preference read the base fallbacks (appRunOption)', async () => {
  const { BUILTIN_RUN_DECLARATIONS } = await import('../ui/platform-declarations.js');
  const { readParameter } = await import('../ui/run-model.js');
  for (const d of Object.values(BUILTIN_RUN_DECLARATIONS)) for (const c of BASELINE_SWITCH_FALLBACK) {
    const source = { manifest: c.manifestFullscreen ? { plugins: { desktop: { fullscreen: true } } } : {}, preferences: {}, runDefaults: c.runDefaults };
    const read = (id: string) => readParameter(d.parameters.find((p: any) => p.id === id)!, source);
    assert.deepEqual([read('fullscreen'), read('flat')], [c.fullscreen, c.flat], `${d.platform} ${JSON.stringify(c)}`);
  }
});
