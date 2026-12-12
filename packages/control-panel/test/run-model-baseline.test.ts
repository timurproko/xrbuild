// The literal merged-base baseline is checked against the base's own importable functions, so later model tests replay
// answers that were true before the refactor. Pure: no DOM, server, browser or filesystem.
import assert from 'node:assert/strict';
import test from 'node:test';
import { BASELINE_CHIPS, BASELINE_RECORDS, BASELINE_REFUSED_VALUES, BASELINE_SWITCH_FALLBACK, BASELINE_RESET, BASELINE_SAME } from './fixtures/run-model-baseline.ts';
import { runPresetKind as kindOf, runValues as valuesOf, sameRunValues as same } from '../ui/run-presets.js';
import { headsetRunValues } from '../ui/headset-inputs.js';
import { valuesOfRecord } from '../ui/run-model.js';
import { runSummary } from '../ui/run-page-model.js';
import { runPresetValues as check } from '../src/run-presets-state.ts';
import { headsetRegistry } from './fixtures/headset-run-declaration.ts';

const registry = headsetRegistry(), runPresetValues = (value: unknown) => check(value, registry);
const runPresetKind = (record: any) => kindOf(record, registry), runValues = (record: any) => valuesOf(record, registry);
const sameRunValues = (a: any, b: any) => same(a, b, registry);

// The old renderer passed these literal answers in 96c99dc8 via run-page-adapters.test.ts before switching consumers.
// Exercise the real summary model now, not a retained transcript of the obsolete chip arrays.
test('baseline chips remain the base summary of each value set', () => {
  for (const { platform, values, chips } of BASELINE_CHIPS) {
    const entry = registry.entries.find(e => e.declaration.platform === platform)!;
    const effective = valuesOfRecord(entry, values, { lenient: true });
    assert.deepEqual(runSummary({ entry, facts: {}, valueFacts: {}, snapshot: { stored: effective, values: effective, effective } }).tags, chips, `${platform} ${JSON.stringify(values)}`);
  }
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
