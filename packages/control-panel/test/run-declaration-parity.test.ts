// Per-platform parity of the declared Run model with the merged base (PR #182): fields, chips, effective inputs and
// feature tabs for Desktop, Browser and Headset, plus an undeclared platform. Expected answers are literal base behavior
// (test/fixtures/run-model-baseline.ts and the literals below, read from the base's ui/app.js), never computed by the
// model under test. Replaces the state combinations of apps-hands-label-, hands-section-platform-, headset-mouse-,
// run-effective-inputs- and settings-sections-locked-browser tests (design inventory U rows).
import assert from 'node:assert/strict';
import test from 'node:test';
import { displayChipLabel, effectiveValues, runChipObservations, runEntryFor, runFeatureTabs, runFields, runSnapshot, valuesOfRecord } from '../ui/run-model.js';
import { runParameterTags } from '../ui/run-parameter-summary.js';
import { headsetRegistry } from './fixtures/headset-run-declaration.ts';
import { BASELINE_CHIPS } from './fixtures/run-model-baseline.ts';

const registry = headsetRegistry();
const MANIFEST = { desktop: { kind: 'app', target: 'host' }, browser: { kind: 'app', target: 'webxr' }, headset: { kind: 'app', target: 'webxr', platform: 'headset' } } as const;
const entryOf = (platform: keyof typeof MANIFEST) => runEntryFor(registry, MANIFEST[platform])!;

test('each manifest runs with its platform declaration, decided by target and declarations', () => {
  assert.equal(entryOf('desktop').runPlatform, 'core:desktop');
  assert.equal(entryOf('browser').runPlatform, 'core:browser');
  assert.equal(entryOf('headset').runPlatform, 'bundled:platform-headset/headset');
  assert.equal(runEntryFor(registry, { target: 'host', platform: 'station' })!.runPlatform, 'core:desktop', 'an undeclared host platform runs as the host');
  assert.equal(runEntryFor(registry, { target: 'webxr', platform: 'glasses' }), null, 'an undeclared packaged WebXR platform has no Run values');
  assert.equal(runEntryFor(registry, undefined)!.runPlatform, 'core:desktop');
});

test('summary chips of every platform match the base, in field order, with no other platform\'s chips', () => {
  for (const { platform, values, chips } of BASELINE_CHIPS) {
    const entry = entryOf(platform), parameters = effectiveValues(entry.declaration, valuesOfRecord(entry, values));
    const labels = entry.declaration.parameters.some(p => p.optionSource) ? { display: (v: any) => displayChipLabel(v).label } : {};
    assert.deepEqual(runParameterTags(runChipObservations(entry.declaration, parameters, { labels })), chips, `${platform} ${JSON.stringify(values)}`);
  }
});

test('Display chips name monitors and providers, and keep a provider\'s last known name while providers load', () => {
  const monitors = [{ index: 0, name: 'Office monitor', primary: true }, { index: 1, name: 'Studio 3D' }];
  const providers = [{ name: 'sr-display', role: 'display', screenName: 'Studio 3D', displayMode: '3D' }];
  assert.deepEqual(displayChipLabel({ display: 'desktop', monitor: 1 }, { monitors }), { label: 'Studio 3D', remember: null });
  assert.deepEqual(displayChipLabel({ display: 'desktop', monitor: 2 }), { label: 'Monitor 3', remember: null });
  assert.deepEqual(displayChipLabel({ display: 'sr-display', monitor: 0 }, { providers }), { label: 'Studio 3D', remember: { display: 'sr-display', label: 'Studio 3D' } });
  assert.deepEqual(displayChipLabel({ display: 'sr-display', monitor: 0 }, { known: { 'sr-display': 'Studio 3D' } }), { label: 'Studio 3D', remember: null });
  assert.deepEqual(displayChipLabel({ display: 'sr-display', monitor: 0 }), { label: 'sr-display', remember: null });
});

// Effective inputs (run-effective-inputs-, apps-hands-label-browser): a saved Hands the platform cannot offer stays
// saved, but is not run, shown, summarized or put in a preset, on Desktop and Browser alike.
const EFFECTIVE_INPUTS: Array<{ platform: 'desktop' | 'browser'; inputs: string[]; handsAvailable: boolean; stored: string[]; run: string[]; chips: string[] }> = [
  { platform: 'desktop', inputs: ['mouse', 'hand'], handsAvailable: false, stored: ['mouse', 'hand'], run: ['mouse'], chips: ['Primary monitor', 'Mouse', '3D'] },
  { platform: 'desktop', inputs: ['mouse', 'hand'], handsAvailable: true, stored: ['mouse', 'hand'], run: ['mouse', 'hand'], chips: ['Primary monitor', 'Mouse, Hands', '3D'] },
  { platform: 'browser', inputs: ['hand'], handsAvailable: false, stored: ['hand'], run: [], chips: ['Primary monitor', '3D'] },
  { platform: 'browser', inputs: ['keyboard', 'hand'], handsAvailable: true, stored: ['keyboard', 'hand'], run: ['keyboard', 'hand'], chips: ['Primary monitor', 'Keyboard, Hands', '3D'] },
];
test('effective inputs leave out Hands where it is not offered and keep it saved', () => {
  for (const c of EFFECTIVE_INPUTS) {
    const d = entryOf(c.platform).declaration;
    const snap = runSnapshot(d, { manifest: { ...MANIFEST[c.platform], inputs: c.inputs }, facts: { handsAvailable: c.handsAvailable } });
    assert.deepEqual(snap.stored.inputs, c.stored, `${c.platform} stored`);
    assert.deepEqual(snap.values.inputs, c.run, `${c.platform} run`);
    const fields = runFields(d, { values: snap.values, facts: { handsAvailable: c.handsAvailable } });
    const input = fields.find(f => f.id === 'inputs')!;
    assert.deepEqual(input.value, c.run);
    assert.deepEqual(input.options!.map(o => o.value), c.handsAvailable ? ['mouse', 'keyboard', 'hand'] : ['mouse', 'keyboard'], 'Hands is listed only where offered');
    const chips = runParameterTags(runChipObservations(d, snap.effective, { labels: { display: (v: any) => displayChipLabel(v).label } }));
    assert.deepEqual(chips, c.chips);
  }
});

// Feature sections (hands-section-platform-, headset-mouse-, app-cursor-, app-debug-panel-, controller-mapping-browser).
const TABS: Array<{ name: string; platform: keyof typeof MANIFEST; manifest: object; facts: object; tabs: string[] }> = [
  { name: 'Desktop mouse, keyboard with Debug installed', platform: 'desktop', manifest: {}, facts: { debugAvailable: true, handsRun: true }, tabs: ['mouse', 'debug'] },
  { name: 'Desktop without the Debug module', platform: 'desktop', manifest: {}, facts: { debugAvailable: false }, tabs: ['mouse'] },
  { name: 'Desktop Hands that runs here', platform: 'desktop', manifest: { inputs: ['hand'] }, facts: { handsRun: true, debugAvailable: true }, tabs: ['hands', 'debug'] },
  { name: 'Desktop Hands needing setup keeps its section', platform: 'desktop', manifest: { inputs: ['hand'] }, facts: { handsRun: true, handsAvailable: false }, tabs: ['hands'] },
  { name: 'Browser with a native-only Hands preset', platform: 'browser', manifest: { inputs: ['mouse', 'hand'] }, facts: { handsRun: false, debugAvailable: true }, tabs: ['mouse'] },
  { name: 'Browser Hands that runs in WebXR', platform: 'browser', manifest: { inputs: ['hand'] }, facts: { handsRun: true, debugAvailable: true }, tabs: ['hands'] },
  { name: 'Desktop building for a headset has no cursor', platform: 'desktop', manifest: {}, facts: { buildsForHeadset: true, debugAvailable: true }, tabs: ['debug'] },
  { name: 'Headset defaults: both controllers', platform: 'headset', manifest: {}, facts: { handsRun: true, debugAvailable: true }, tabs: ['controller-left', 'controller-right'] },
  { name: 'Headset hands only', platform: 'headset', manifest: { headset: { controllers: false } }, facts: { handsRun: true }, tabs: [] },
  { name: 'Headset with saved desktop Hands input still has no Hands section', platform: 'headset', manifest: { inputs: ['hand'], headset: { hands: false } }, facts: { handsRun: true }, tabs: ['controller-left', 'controller-right'] },
];
test('feature sections follow the declaration over stored values and supplied facts', () => {
  for (const c of TABS) {
    const d = entryOf(c.platform).declaration, snap = runSnapshot(d, { manifest: { ...MANIFEST[c.platform], ...c.manifest }, facts: c.facts });
    assert.deepEqual(runFeatureTabs(d, { values: snap.stored, facts: c.facts }), c.tabs, c.name);
  }
});

test('an undeclared host platform keeps the target capability: the host Debug overlay', () => {
  const d = runEntryFor(registry, { target: 'host', platform: 'station' })!.declaration;
  assert.deepEqual(runFeatureTabs(d, { values: runSnapshot(d, {}).stored, facts: { debugAvailable: true } }), ['mouse', 'debug']);
});

// Review CP3-F1: main's per-consumer answer for a disabled display provider is kept as it is (a known inconsistency):
// `displayUnavailable` is a fact of the fields only; the snapshot behind chips, presets and Custom never receives it.
import { BASELINE_DISABLED_PROVIDER as DP } from './fixtures/run-model-baseline.ts';
import { applyPresetValues, presetRecord, presetValues, selectedRunPreset } from '../ui/run-preset-model.js';
import { settingsTabSelection } from '../ui/run-model.js';
import { enqueueEdits, failure, overlayManifest } from '../ui/settings-save-state.js';
test('a disabled display provider: the switch shows the saved Fullscreen, chips and Custom count it fullscreen, as main', () => {
  const d = entryOf('desktop').declaration;
  const snap = runSnapshot(d, { manifest: DP.manifest, preferences: DP.preferences });
  assert.deepEqual(presetRecord(entryOf('desktop'), snap.effective), DP.current);
  assert.deepEqual(runParameterTags(runChipObservations(d, snap.effective, { labels: { display: (v: any) => displayChipLabel(v).label } })), DP.chips);
  const full = runFields(d, { values: snap.values, facts: { displayUnavailable: true } }).find(f => f.id === 'fullscreen')!;
  assert.deepEqual({ value: full.value, forced: full.forced, disabled: full.disabled, tooltip: full.tooltip }, DP.switch);
});

// apps-hands-label / run-effective-inputs: literal combinations, not expectations filtered by the model.
// The field's count label and no-hint DOM assertions stay in the browser until page consumers migrate.
const INPUT_ROWS = [
  { name: 'none', saved: [], available: [], unavailable: [], chip: '', hiddenChip: '', tabs: [], hiddenTabs: [] },
  { name: 'mouse', saved: ['mouse'], available: ['mouse'], unavailable: ['mouse'], chip: 'Mouse', hiddenChip: 'Mouse', tabs: ['mouse'], hiddenTabs: ['mouse'] },
  { name: 'keyboard', saved: ['keyboard'], available: ['keyboard'], unavailable: ['keyboard'], chip: 'Keyboard', hiddenChip: 'Keyboard', tabs: [], hiddenTabs: [] },
  { name: 'hands', saved: ['hand'], available: ['hand'], unavailable: [], chip: 'Hands', hiddenChip: '', tabs: ['hands'], hiddenTabs: [] },
  { name: 'mouse keyboard', saved: ['mouse', 'keyboard'], available: ['mouse', 'keyboard'], unavailable: ['mouse', 'keyboard'], chip: 'Mouse, Keyboard', hiddenChip: 'Mouse, Keyboard', tabs: ['mouse'], hiddenTabs: ['mouse'] },
  { name: 'mouse hands', saved: ['mouse', 'hand'], available: ['mouse', 'hand'], unavailable: ['mouse'], chip: 'Mouse, Hands', hiddenChip: 'Mouse', tabs: ['mouse', 'hands'], hiddenTabs: ['mouse'] },
  { name: 'keyboard hands', saved: ['keyboard', 'hand'], available: ['keyboard', 'hand'], unavailable: ['keyboard'], chip: 'Keyboard, Hands', hiddenChip: 'Keyboard', tabs: ['hands'], hiddenTabs: [] },
  { name: 'all', saved: ['mouse', 'keyboard', 'hand'], available: ['mouse', 'keyboard', 'hand'], unavailable: ['mouse', 'keyboard'], chip: 'Mouse, Keyboard, Hands', hiddenChip: 'Mouse, Keyboard', tabs: ['mouse', 'hands'], hiddenTabs: ['mouse'] },
];
for (const platform of ['desktop', 'browser'] as const) for (const available of [false, true]) for (const row of INPUT_ROWS) {
  test(`migration Input ${platform}: ${row.name}, Hands ${available ? 'offered' : 'hidden'}`, () => {
    const entry = entryOf(platform), manifest = Object.freeze({ ...MANIFEST[platform], inputs: Object.freeze([...row.saved]) });
    const before = JSON.stringify(manifest), facts = Object.freeze({ handsAvailable: available, handsRun: available });
    const snap = runSnapshot(entry.declaration, { manifest, facts });
    const expected = available ? row.available : row.unavailable;
    assert.deepEqual(snap.stored.inputs, row.saved);
    assert.deepEqual(snap.effective.inputs, expected);
    const input = runFields(entry.declaration, { values: snap.values, facts }).find(f => f.id === 'inputs')!;
    assert.deepEqual(input.value, expected);
    assert.deepEqual(input.options!.map(o => [o.value, o.label]), available
      ? [['mouse', 'Mouse'], ['keyboard', 'Keyboard'], ['hand', 'Hands']] : [['mouse', 'Mouse'], ['keyboard', 'Keyboard']]);
    // Without display labels the first chip is no name; the rest are the input chip, if any, and the view's mode.
    const chip = available ? row.chip : row.hiddenChip;
    assert.deepEqual(runParameterTags(runChipObservations(entry.declaration, snap.effective)).slice(1), [...(chip ? [chip] : []), '3D']);
    assert.deepEqual(runFeatureTabs(entry.declaration, { values: snap.stored, facts }), available ? row.tabs : row.hiddenTabs);
    const record = Object.freeze({ id: 'desk', name: 'Desk', ...presetRecord(entry, snap.effective) });
    assert.deepEqual(record.inputs, expected, 'Save uses offered inputs, not retained preferences');
    const restored = applyPresetValues(entry, presetValues(registry, entry, record), { manifest, facts });
    assert.deepEqual(restored.manifest.inputs, row.saved, 'applying the preset retains hidden Hands exactly once');
    const again = runSnapshot(entry.declaration, { manifest: restored.manifest, preferences: restored.preferences, facts });
    assert.equal(selectedRunPreset({ registry, entry, presets: [record], chosen: 'desk', values: again.effective })?.id, 'desk');
    assert.equal(JSON.stringify(manifest), before, 'reads and application never mutate saved input');
  });
}

// live-input-browser: fields/chips/feature selection must use the same optimistic snapshot and rollback together.
// Floating-list anchoring, Escape cancellation and reload wiring are deliberately not replaced by this trace.
test('migration live Headset input: controllers, none, failure and preset restore share one snapshot', () => {
  const entry = entryOf('headset'), base = Object.freeze({ headset: Object.freeze({ handRay: true }) });
  const rows = [
    { inputs: ['hand'], fields: ['inputs', 'handRay'], tabs: [], chips: ['Hands', 'Hand ray'] },
    { inputs: [], fields: ['inputs'], tabs: [], chips: [] },
  ];
  let state: any, shown: any = base, remembered = 'controller-left';
  for (const row of rows) {
    const values = { ...runSnapshot(entry.declaration, { manifest: shown }).values, inputs: row.inputs };
    const next = applyPresetValues(entry, values, { manifest: shown }).manifest;
    state = enqueueEdits(state, shown, next, { rollbackOnError: true });
    shown = overlayManifest(state, base);
    const snap = runSnapshot(entry.declaration, { manifest: shown });
    assert.deepEqual(runFields(entry.declaration, { values: snap.values }).map(f => f.id), row.fields);
    const tabs = runFeatureTabs(entry.declaration, { values: snap.stored });
    assert.deepEqual(tabs, row.tabs);
    const selected = settingsTabSelection(['run', ...tabs], remembered);
    assert.equal(selected.active, 'run');
    remembered = selected.remember ?? remembered;
    assert.deepEqual(runParameterTags(runChipObservations(entry.declaration, snap.effective)), row.chips);
  }
  const refused = failure(state, new Error('input write refused'));
  assert.deepEqual(refused.rolledBack, base);
  assert.equal(refused.state.edits.size, 0);
  const restored = runSnapshot(entry.declaration, { manifest: refused.rolledBack! });
  assert.deepEqual(runFields(entry.declaration, { values: restored.values }).map(f => f.id), ['inputs', 'handRay', 'controllerModels']);
  const tabs = runFeatureTabs(entry.declaration, { values: restored.stored });
  assert.deepEqual(tabs, ['controller-left', 'controller-right']);
  assert.deepEqual(settingsTabSelection(['run', ...tabs], remembered), { active: 'run', remember: null }, 'restoring Controllers does not resurrect LEFT');
  assert.deepEqual(runParameterTags(runChipObservations(entry.declaration, restored.effective)), ['Hands, Controllers', 'Hand ray', 'Realistic']);
  for (const [id, record, expectedTabs] of [
    ['no', { display: 'desktop', monitor: 0, inputs: ['hand'], fullscreen: false, flat: false, headset: { hands: true, controllers: false, handRay: false, controllerModels: 'realistic' } }, []],
    ['yes', { display: 'desktop', monitor: 0, inputs: ['hand', 'controller'], fullscreen: false, flat: false, headset: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic' } }, ['controller-left', 'controller-right']],
  ] as const) {
    const loaded = presetValues(registry, entry, { id, name: id, ...record });
    const applied = applyPresetValues(entry, loaded, { manifest: base });
    const snap = runSnapshot(entry.declaration, { manifest: applied.manifest });
    assert.deepEqual(runFeatureTabs(entry.declaration, { values: snap.stored }), expectedTabs, `Build preset ${id}`);
  }
});

// headset-inputs / run-switch-instant / run-field-layout: all visibility/chip combinations.
// IDs are declaration order; real half-column layout and switches-line geometry remain page assertions.
const HEADSET_ROWS = [
  { name: 'both', hands: true, controllers: true, fields: ['inputs', 'handRay', 'controllerModels'], inputChip: 'Hands, Controllers', rayVisible: true, modelsVisible: true, tabs: ['controller-left', 'controller-right'] },
  { name: 'Hands', hands: true, controllers: false, fields: ['inputs', 'handRay'], inputChip: 'Hands', rayVisible: true, modelsVisible: false, tabs: [] },
  { name: 'Controllers', hands: false, controllers: true, fields: ['inputs', 'controllerModels'], inputChip: 'Controllers', rayVisible: false, modelsVisible: true, tabs: ['controller-left', 'controller-right'] },
  { name: 'none', hands: false, controllers: false, fields: ['inputs'], inputChip: '', rayVisible: false, modelsVisible: false, tabs: [] },
];
for (const row of HEADSET_ROWS) for (const [models, label] of [['off', 'Off'], ['realistic', 'Realistic'], ['simple', 'Simple ray']]) for (const ray of [false, true]) {
  test(`migration Headset chips: ${row.name}, models ${models}, ray ${ray}`, () => {
    const d = entryOf('headset').declaration;
    const manifest = Object.freeze({ headset: Object.freeze({ hands: row.hands, controllers: row.controllers, handRay: ray, controllerModels: models }) });
    const snap = runSnapshot(d, { manifest });
    const fields = runFields(d, { values: snap.values });
    assert.deepEqual(fields.map(f => f.id), row.fields);
    assert.deepEqual(runFields(d, { values: snap.values, dialog: true }).map(f => f.id), row.fields, 'same fields in Run and Save preset');
    assert.deepEqual(runFeatureTabs(d, { values: snap.stored }), row.tabs);
    assert.deepEqual(runParameterTags(runChipObservations(d, snap.effective)), [...(row.inputChip ? [row.inputChip] : []), ...(row.rayVisible && ray ? ['Hand ray'] : []), ...(row.modelsVisible ? [label] : [])]);
    assert.equal(snap.stored.handRay, ray, 'hidden saved ray is retained, not summarized');
    assert.equal(snap.stored.controllerModels, models, 'hidden saved models are retained, not summarized');
    if (row.modelsVisible) assert.deepEqual(fields.find(f => f.id === 'controllerModels')!.options!.map(o => [o.value, o.label]), [['off', 'Off'], ['realistic', 'Realistic'], ['simple', 'Simple ray']]);
  });
}
