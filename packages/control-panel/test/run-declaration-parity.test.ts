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
  assert.deepEqual(displayChipLabel({ display: 'sr-display', monitor: 0 }, { providers }), { label: 'Studio 3D (3D)', remember: { display: 'sr-display', label: 'Studio 3D (3D)' } });
  assert.deepEqual(displayChipLabel({ display: 'sr-display', monitor: 0 }, { known: { 'sr-display': 'Studio 3D (3D)' } }), { label: 'Studio 3D (3D)', remember: null });
  assert.deepEqual(displayChipLabel({ display: 'sr-display', monitor: 0 }), { label: 'sr-display', remember: null });
});

// Effective inputs (run-effective-inputs-, apps-hands-label-browser): a saved Hands the platform cannot offer stays
// saved, but is not run, shown, summarized or put in a preset, on Desktop and Browser alike.
const EFFECTIVE_INPUTS: Array<{ platform: 'desktop' | 'browser'; inputs: string[]; handsAvailable: boolean; stored: string[]; run: string[]; chip: string }> = [
  { platform: 'desktop', inputs: ['mouse', 'hand'], handsAvailable: false, stored: ['mouse', 'hand'], run: ['mouse'], chip: 'Mouse' },
  { platform: 'desktop', inputs: ['mouse', 'hand'], handsAvailable: true, stored: ['mouse', 'hand'], run: ['mouse', 'hand'], chip: 'Mouse, Hands' },
  { platform: 'browser', inputs: ['hand'], handsAvailable: false, stored: ['hand'], run: [], chip: 'No input' },
  { platform: 'browser', inputs: ['keyboard', 'hand'], handsAvailable: true, stored: ['keyboard', 'hand'], run: ['keyboard', 'hand'], chip: 'Keyboard, Hands' },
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
    assert.equal(chips[1], c.chip);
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
import { presetRecord } from '../ui/run-preset-model.js';
test('a disabled display provider: the switch shows the saved Fullscreen, chips and Custom count it fullscreen, as main', () => {
  const d = entryOf('desktop').declaration;
  const snap = runSnapshot(d, { manifest: DP.manifest, preferences: DP.preferences });
  assert.deepEqual(presetRecord(entryOf('desktop'), snap.effective), DP.current);
  assert.deepEqual(runParameterTags(runChipObservations(d, snap.effective, { labels: { display: (v: any) => displayChipLabel(v).label } })), DP.chips);
  const full = runFields(d, { values: snap.values, facts: { displayUnavailable: true } }).find(f => f.id === 'fullscreen')!;
  assert.deepEqual({ value: full.value, forced: full.forced, disabled: full.disabled, tooltip: full.tooltip }, DP.switch);
});
