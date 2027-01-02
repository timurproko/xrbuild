// The Run page's pure decisions: registry identity, fields with their DOM names, field edits and what follows them, and
// the feature sections a platform owns. Expected answers are literal page behavior (the merged-base baseline where it
// pins one), never computed by the model under test. Pure: no DOM, server or browser.
import assert from 'node:assert/strict';
import test from 'node:test';
import { BASELINE_DISABLED_PROVIDER, BASELINE_FIELDS } from './fixtures/run-model-baseline.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { pageRunRegistry, runEditEffects, runFactsPending, runFieldViews, runOptionSources, runParameterEdit, runPreferenceKeys, runPreferenceNames, runPreferenceRead, runSettingsFeatures, runView } from '../ui/shared/models/run-page-model.ts';
import { BUILTIN_RUN_DECLARATIONS, RESERVED_RUN_MARKERS } from '../ui/shared/models/platform-declarations.ts';
import { runFieldValues } from '../ui/shared/models/run-settings-state.ts';
import { RESERVED_RUN_MARKERS as SERVER_MARKERS, runRegistryOf } from '../src/run-declarations.ts';

const plugins = { platformRuns: { headset: HEADSET_DECLARATION }, platformRunOwners: { headset: { runPlatform: 'bundled:platform-headset/headset', builds: { target: 'webxr', platform: 'headset' } } } };
const registry = pageRunRegistry(plugins);
const DESKTOP = { kind: 'app', display: 'desktop' }, BROWSER = { kind: 'app', target: 'webxr' }, HEADSET = { kind: 'app', target: 'webxr', platform: 'headset' };
const view = (manifest: object, over: any = {}) => runView(registry, { manifest, preferences: {}, runDefaults: null, facts: { handsAvailable: true, devAvailable: true }, ...over })!;
const shape = (fields: any[]) => fields.map(f => [f.id, f.group, f.value, f.disabled, f.tooltip, f.dom]);

test('preference decisions preserve literal keys, precedence and compatibility-copy effects without IO', () => {
  const keys = runPreferenceKeys('fullscreen', { preferenceId: 'pref', projectId: 'app', platformChoice: 'webxr:' });
  assert.deepEqual(keys, ['panel.fullscreen.pref', 'panel.fullscreen.app', 'panel.fullscreen.app.webxr:']);
  assert.deepEqual(runPreferenceRead(keys, [null, null, null]), { value: undefined, copy: null });
  assert.deepEqual(runPreferenceRead(keys, ['0', '1', '1']), { value: false, copy: null });
  assert.deepEqual(runPreferenceRead(keys, [null, '0', '1']), { value: false, copy: { key: 'panel.fullscreen.pref', value: '0' } });
  assert.deepEqual(runPreferenceRead(keys, [null, null, '1']), { value: true, copy: { key: 'panel.fullscreen.pref', value: '1' } });
});

test('the page registry resolves the server-served owners, never another schema, and reserves reviewed markers', () => {
  const server = runRegistryOf([{ packager: { name: 'headset', target: 'webxr' }, run: HEADSET_DECLARATION, plugin: { key: 'bundled:platform-headset' } }]);
  assert.deepEqual(registry.entries.map(e => [e.runPlatform, e.ownerKey, e.builds]), server.entries.map(e => [e.runPlatform, e.ownerKey, e.builds]));
  assert.deepEqual([...RESERVED_RUN_MARKERS], [...SERVER_MARKERS]);
  // An unserved owner, or a served declaration claiming a built-in platform, is not registered.
  assert.deepEqual(pageRunRegistry({ platformRuns: { headset: HEADSET_DECLARATION } }).entries.map(e => e.runPlatform), ['core:desktop', 'core:browser']);
  assert.deepEqual(pageRunRegistry({ platformRuns: { desktop: HEADSET_DECLARATION }, platformRunOwners: { desktop: { runPlatform: 'x/desktop' } } }).entries.map(e => e.runPlatform), ['core:desktop', 'core:browser']);
  // Before plugins load a Headset app runs with no declaration (no fields), and a Headset record is not a Desktop one.
  assert.equal(runView(pageRunRegistry(null), { manifest: HEADSET }), null);
  assert.deepEqual(pageRunRegistry(null).reservedMarkers, ['headset']);
  assert.deepEqual(runPreferenceNames(BUILTIN_RUN_DECLARATIONS.desktop), ['fullscreen', 'flat', 'dev']);
  assert.deepEqual(runPreferenceNames(HEADSET_DECLARATION), ['dev']);
});

test('Desktop Run fields: Display, Input, Fullscreen and Camera Projection with their DOM names; Dev server only on the Platform row; Sync render with tracking in Render', () => {
  const v = view(DESKTOP, { preferences: { fullscreen: true, flat: false, dev: true } });
  const sources = runOptionSources(v, { monitors: [{ index: 0, name: 'Main', primary: true }], providers: [], disabled: [], loaded: true });
  assert.deepEqual(shape(runFieldViews(v, { sources })), [
    ['display', 'dropdowns', 'desktop:0', false, null, { name: 'display', attributes: {} }],
    ['inputs', 'dropdowns', ['mouse', 'keyboard'], false, null, { name: 'inputs', attributes: {} }],
    ['fullscreen', 'switches', true, false, 'Run borderless on the selected display.', { labelId: 'settings-run-fullscreen-label', id: 'act-fullscreen', attributes: {} }],
    ['flat', 'switches', false, false, BASELINE_FIELDS.desktop.switches[1].tip, { labelId: 'settings-run-flat-label', id: 'act-flat', attributes: {} }],
    ['dev', 'platform-row', true, false, 'Run from source with live reload instead of the last build.', { id: 'act-dev', attributes: {} }],
    ['frameGovernor', 'render', true, false, 'Lower the page frame rate while camera tracking falls behind, so tracking stays steady.', { labelId: 'settings-run-frame-governor-label', id: 'act-frameGovernor', attributes: {} }],
  ]);
  assert.deepEqual(shape(runFieldViews(v, { sources, dialog: true })).map(([id, , , , , dom]) => [id, dom]), [
    ['display', { name: 'display', attributes: {} }], ['inputs', { name: 'inputs', attributes: {} }],
    ['fullscreen', { labelId: 'dialog-settings-run-fullscreen-label', attributes: { 'data-run-option': 'fullscreen' } }],
    ['flat', { labelId: 'dialog-settings-run-flat-label', attributes: { 'data-run-option': 'flat' } }],
    ['frameGovernor', { labelId: 'dialog-settings-run-frame-governor-label', attributes: { 'data-run-option': 'frameGovernor' } }],
  ]);
});

test('Desktop locks: Display and Input while it runs, the switches while any app runs; Camera Projection follows the running view', () => {
  const field = (facts: object, live: object = {}) => Object.fromEntries(runFieldViews(view(DESKTOP, { facts: { devAvailable: true, ...facts } }), { live }).map(f => [f.id, [f.value, f.disabled]]));
  assert.deepEqual(field({ busy: true }), { display: ['desktop:0', false], inputs: [['mouse', 'keyboard'], false], fullscreen: [false, true], flat: [false, true], dev: [false, true], frameGovernor: [true, true] });
  assert.deepEqual(field({ running: true, busy: true }, { flat: true, dev: true }), { display: ['desktop:0', true], inputs: [['mouse', 'keyboard'], true], fullscreen: [false, true], flat: [true, true], dev: [true, true], frameGovernor: [true, true] });
  assert.deepEqual(field({ running: true, busy: true, viewSwitchable: true }, { flat: false }).flat, [false, false]);
  const reason = runFieldViews(view(DESKTOP, { facts: { running: true } })).find(f => f.id === 'display')!.reason;
  assert.equal(reason, 'Stop the app to change this');
});

test('a 3D display forces Fullscreen with no DOM target; a disabled provider shows the saved switch (baseline)', () => {
  const external = runFieldViews(view({ kind: 'app', display: 'sr-display' }, { preferences: { fullscreen: false } })).find(f => f.id === 'fullscreen')!;
  assert.deepEqual([external.value, external.disabled, external.forced, external.tooltip, external.dom], [true, true, true, '3D displays always run fullscreen.', { labelId: 'settings-run-fullscreen-label', attributes: {} }]);
  const b = BASELINE_DISABLED_PROVIDER;
  const v = view(b.manifest, { preferences: b.preferences, facts: { displayUnavailable: true } });
  const fullscreen = runFieldViews(v).find(f => f.id === 'fullscreen')!;
  assert.deepEqual({ value: fullscreen.value, forced: fullscreen.forced, disabled: fullscreen.disabled, tooltip: fullscreen.tooltip }, b.switch);
  // The values Run starts, summarizes and compares with still count the saved external display as fullscreen.
  assert.equal(v.snapshot.effective.fullscreen, b.current.fullscreen);
  assert.equal('displayUnavailable' in v.valueFacts, false);
  assert.equal(runOptionSources(v, { disabled: ['sr-display'], loaded: true }).displays.value, 'sr-display', 'the saved display stays selected, never replaced');
});

test('Browser fields read monitors only and keep Desktop wording-free names', () => {
  const v = view({ ...BROWSER, display: 'sr-display', plugins: { desktop: { monitor: 1 } } });
  const sources = runOptionSources(v, { monitors: [{ index: 0, name: 'A', primary: true }, { index: 1, name: 'B' }], providers: [{ name: 'sr-display', role: 'display' }], loaded: true });
  assert.deepEqual(sources.monitors.options.map((o: any) => o.value), ['desktop:0', 'desktop:1']);
  assert.deepEqual(runFieldViews(v, { sources }).map(f => [f.id, f.value, f.tooltip]), [
    ['display', 'desktop:1', null], ['inputs', ['mouse', 'keyboard'], null],
    ['fullscreen', false, 'Open the browser preview in fullscreen on the selected display.'],
    ['flat', false, BASELINE_FIELDS.browser.switches[1].tip], ['dev', false, 'Run from source with live reload instead of the last build.'],
  ]);
});

test('Headset fields come from its declaration in its own namespace: Output, Input and Controller models, then Hand ray and the controller ray', () => {
  const names = (manifest: object, dialog = false) => runFieldViews(view(manifest), { dialog }).map(f => [f.id, f.group, f.value, f.tooltip !== null, f.dom]);
  assert.deepEqual(names(HEADSET), [
    ['mode', 'dropdowns', 'mr', true, { name: 'headsetMode', attributes: {} }],
    ['inputs', 'dropdowns', ['hand', 'controller'], false, { name: 'headsetInputs', attributes: {} }],
    ['handRay', 'pointer', false, false, { labelId: 'settings-headset-hand-ray-label', id: 'act-headset-handRay', attributes: { 'data-headset-input': 'handRay' } }],
    ['controllerModels', 'pointer', 'realistic', true, { name: 'headsetControllerModels', attributes: {} }],
    ['controllerRay', 'pointer', true, false, { labelId: 'settings-headset-controller-ray-label', id: 'act-headset-controllerRay', attributes: { 'data-headset-input': 'controllerRay' } }],
    ['dev', 'platform-row', false, true, { id: 'act-dev', attributes: {} }],
  ]);
  assert.deepEqual(names({ ...HEADSET, headset: { hands: false } }, true), [
    ['mode', 'dropdowns', 'mr', true, { name: 'headsetDialogMode', attributes: {} }],
    ['inputs', 'dropdowns', ['controller'], false, { name: 'headsetDialogInputs', attributes: {} }],
    ['controllerModels', 'pointer', 'realistic', true, { name: 'headsetDialogControllerModels', attributes: {} }],
    ['controllerRay', 'pointer', true, false, { labelId: 'dialog-settings-headset-controller-ray-label', id: 'dialog-act-headset-controllerRay', attributes: { 'data-headset-input': 'controllerRay' } }],
  ]);
  assert.deepEqual(names({ ...HEADSET, headset: { controllers: false, handRay: true } }, true).map(([id, , value, , dom]) => [id, value, dom]), [
    ['mode', 'mr', { name: 'headsetDialogMode', attributes: {} }],
    ['inputs', ['hand'], { name: 'headsetDialogInputs', attributes: {} }],
    ['handRay', true, { labelId: 'dialog-settings-headset-hand-ray-label', id: 'dialog-act-headset-handRay', attributes: { 'data-headset-input': 'handRay' } }],
  ]);
  // The panel gates Output on the current headset document instead of a declaration-wide lock; the Pointer fields change live.
  assert.deepEqual(runFieldViews(view(HEADSET, { facts: { running: true } })).map(f => [f.id, f.disabled]), [['mode', false], ['inputs', false], ['handRay', false], ['controllerModels', false], ['controllerRay', false]]);
});

test('field edits write exactly what the Display, Input and Headset fields always wrote', () => {
  const edit = (manifest: any, id: string, input: object, over: any = {}) => runParameterEdit(view(manifest, over), id, input, { manifest });
  // A monitor sets the desktop and its monitor; a provider sets only the display (no monitor appears).
  assert.deepEqual(edit({ kind: 'app', display: 'sr-display' }, 'display', { value: 'desktop:2' })!.manifest, { kind: 'app', display: 'desktop', plugins: { desktop: { monitor: 2 } } });
  assert.deepEqual(edit({ kind: 'app' }, 'display', { value: 'sr-display' })!.manifest, { kind: 'app', display: 'sr-display' });
  // Browser's monitor puts the app on the desktop, as the shared Display field has.
  assert.deepEqual(edit({ ...BROWSER, display: 'sr-display' }, 'display', { value: 'desktop:1' })!.manifest, { ...BROWSER, display: 'desktop', plugins: { desktop: { monitor: 1 } } });
  // Input: the chosen list replaces the legacy single input. Asked for: "make hands hidden if they not avaliable on some
  // platform". A saved Hands not offered here is hidden: editing the shown inputs keeps it saved for a platform that runs
  // it, and one that is not saved cannot be added. While the facts are pending the field still shows it, so it can be unchecked.
  assert.deepEqual(edit({ kind: 'app', input: 'none' }, 'inputs', { value: '["keyboard"]' })!.manifest, { kind: 'app', inputs: ['keyboard'] });
  assert.deepEqual(edit({ kind: 'app', inputs: ['mouse', 'hand'] }, 'inputs', { value: '["keyboard","hand"]' }, { facts: { handsAvailable: false } })!.manifest, { kind: 'app', inputs: ['keyboard', 'hand'] });
  assert.deepEqual(edit({ kind: 'app', inputs: ['mouse', 'hand'] }, 'inputs', { value: '["keyboard"]' }, { facts: { handsAvailable: false } })!.manifest, { kind: 'app', inputs: ['keyboard', 'hand'] });
  assert.deepEqual(edit({ kind: 'app', inputs: ['mouse'] }, 'inputs', { value: '["mouse","hand"]' }, { facts: { handsAvailable: false } })!.manifest, { kind: 'app', inputs: ['mouse'] });
  assert.deepEqual(edit({ kind: 'app', inputs: ['mouse', 'hand'] }, 'inputs', { value: '["keyboard"]' }, { facts: { handsAvailable: true } })!.manifest, { kind: 'app', inputs: ['keyboard'] });
  const pending = { kind: 'app', inputs: ['mouse', 'hand'] };
  assert.deepEqual(runParameterEdit(view(pending, { facts: { handsAvailable: false } }), 'inputs', { value: '["mouse"]' }, { manifest: pending, factsPending: true })!.manifest, { kind: 'app', inputs: ['mouse'] });
  // Headset: defaults elided, the object removed when empty (withHeadsetInput / withControllerModels).
  assert.deepEqual(edit({ ...HEADSET }, 'inputs', { value: '["controller"]' })!.manifest, { ...HEADSET, headset: { hands: false } });
  assert.deepEqual(edit({ ...HEADSET, headset: { hands: false } }, 'inputs', { value: '["hand","controller"]' })!.manifest, HEADSET);
  assert.deepEqual(edit({ ...HEADSET }, 'handRay', { checked: true })!.manifest, { ...HEADSET, headset: { handRay: true } });
  assert.deepEqual(edit({ ...HEADSET, headset: { controllerModels: 'off' } }, 'controllerModels', { value: 'realistic' })!.manifest, HEADSET);
  // A preference is set in this browser and leaves the manifest alone.
  const pref = edit(DESKTOP, 'flat', { checked: true })!;
  assert.deepEqual([pref.manifest, pref.preference], [DESKTOP, { name: 'flat', value: true }]);
  assert.equal(edit(DESKTOP, 'missing', { checked: true }), null);
});

// Reported: choosing "SR Display GB (3D)" in Output saved 'provider:-object-object-', which the panel refused with "Run general
// display is invalid". The Output edit of a display provider is saved by the provider's name.
test('a display provider chosen in Output is saved as provider:<name>', () => {
  const edit = runParameterEdit(view(DESKTOP), 'display', { value: 'sr-display' }, { manifest: DESKTOP })!;
  assert.deepEqual(runFieldValues({ platform: 'desktop', values: { general: { fullscreen: true } } }, 'display', edit.value), { general: { fullscreen: true, display: 'provider:sr-display' } });
});

test('what follows an edit: redraws, the live view channel, and how a manifest value saves', () => {
  const param = (manifest: object, id: string) => view(manifest).entry.declaration.parameters.find((p: any) => p.id === id);
  const pref = (manifest: object, id: string) => ({ param: param(manifest, id), preference: { name: id, value: true } });
  assert.deepEqual(runEditEffects(pref(DESKTOP, 'fullscreen')), { kind: 'preference', live: false, render: true });
  assert.deepEqual(runEditEffects(pref(DESKTOP, 'dev')), { kind: 'preference', live: false, render: false });
  assert.deepEqual(runEditEffects(pref(DESKTOP, 'flat')), { kind: 'preference', live: false, render: true });
  assert.deepEqual(runEditEffects(pref(DESKTOP, 'flat'), { liveChannel: true }), { kind: 'preference', live: true, render: true }, 'redraw the current mode immediately');
  assert.deepEqual(runEditEffects(pref(DESKTOP, 'dev'), { liveChannel: true }), { kind: 'preference', live: true, render: false });
  assert.deepEqual(runEditEffects(pref(DESKTOP, 'flat'), { dialog: true, liveChannel: true }), { kind: 'preference', live: false, render: true });
  const manifest = (id: string) => ({ param: param(HEADSET, id), preference: null });
  assert.deepEqual(runEditEffects(manifest('handRay')), { kind: 'manifest', await: false, rollback: true });
  assert.deepEqual(runEditEffects(manifest('inputs')), { kind: 'manifest', await: true, rollback: true });
  assert.deepEqual(runEditEffects(manifest('controllerModels')), { kind: 'manifest', await: true, rollback: false });
});

test('feature sections follow the declarations: Mouse, Hands, Debug, Left/Right controllers', () => {
  const features = (manifest: object, facts: object, capabilities: any = null) => runSettingsFeatures(runView(registry, { manifest, facts }), { capabilities });
  assert.deepEqual(features(DESKTOP, { debugAvailable: true, handsRun: true }), ['main', 'mouse', 'debug']);
  assert.deepEqual(features({ ...DESKTOP, inputs: ['hand'] }, { debugAvailable: true, handsRun: true, handsAvailable: false }), ['main', 'hands', 'debug']);
  // A test project keeps its Hands section but has no cursor or Debug overlay settings.
  assert.deepEqual(features({ kind: 'test', inputs: ['mouse', 'hand'] }, { debugAvailable: true, handsRun: true, testProject: true }), ['hands']);
  // A host platform's served capabilities answer for it (Station declaring no Debug overlay).
  assert.deepEqual(features({ ...DESKTOP, platform: 'station' }, { debugAvailable: true }, {}), ['main', 'mouse']);
  assert.deepEqual(features(BROWSER, { debugAvailable: true }), ['mouse']);
  assert.deepEqual(features(HEADSET, { debugAvailable: true, handsRun: true }), ['pointer', 'hands', 'controller-left', 'controller-right']);
  assert.deepEqual(features({ ...HEADSET, headset: { controllers: false } }, {}), ['pointer', 'hands']);
  // Source: part live-input: a Run needs the Hands preset even with Hands off, so a deleted one opens the Hands tab to repair it.
  assert.deepEqual(features({ ...HEADSET, headset: { hands: false } }, { handsPresetMissing: true }), ['pointer', 'hands', 'controller-left', 'controller-right']);
  assert.deepEqual(features({ ...HEADSET, headset: { hands: false } }, {}), ['pointer', 'controller-left', 'controller-right']);
  assert.deepEqual(runSettingsFeatures(null), []);
});

// A selected display the platform no longer offers stays selected, named as not available and never offered, in Run and
// in the Run dialog alike; a saved input it does not offer is hidden instead.
const MAIN_SCREEN = { monitors: [{ index: 0, name: 'Main', primary: true }], providers: [], disabled: [], loaded: true };
const UNOFFERED: Array<{ name: string; manifest: object; observed: object; facts?: object; fields: object[] }> = [
  { name: 'a display provider that is not installed', manifest: { kind: 'app', target: 'host', display: 'missing-display' }, observed: MAIN_SCREEN, facts: { handsAvailable: true },
    fields: [{ id: 'display', value: 'missing-display', valueLabel: 'missing-display (not available)', options: [{ value: 'desktop:0', label: 'Main' }] },
      { id: 'inputs', value: ['mouse', 'keyboard'], options: [{ value: 'mouse', label: 'Mouse' }, { value: 'keyboard', label: 'Keyboard' }, { value: 'hand', label: 'Hands' }] }] },
  { name: 'a disabled display provider stays selected', manifest: { kind: 'app', target: 'host', display: 'lg' }, observed: { ...MAIN_SCREEN, disabled: ['lg'] },
    fields: [{ id: 'display', value: 'lg', valueLabel: 'lg (not available)', options: [{ value: 'desktop:0', label: 'Main' }] },
      { id: 'inputs', value: ['mouse', 'keyboard'], options: [{ value: 'mouse', label: 'Mouse' }, { value: 'keyboard', label: 'Keyboard' }] }] },
  { name: 'a Desktop monitor no longer connected stays selected', manifest: { kind: 'app', target: 'host', display: 'desktop', plugins: { desktop: { monitor: 3 } } }, observed: MAIN_SCREEN,
    fields: [{ id: 'display', value: 'desktop:3', valueLabel: 'Selected monitor (not available)', options: [{ value: 'desktop:0', label: 'Main' }] },
      { id: 'inputs', value: ['mouse', 'keyboard'], options: [{ value: 'mouse', label: 'Mouse' }, { value: 'keyboard', label: 'Keyboard' }] }] },
  { name: 'a Browser monitor no longer connected stays selected', manifest: { kind: 'app', target: 'webxr', plugins: { desktop: { monitor: 3 } } }, observed: MAIN_SCREEN,
    fields: [{ id: 'display', value: 'desktop:3', valueLabel: 'Selected monitor (not available)', options: [{ value: 'desktop:0', label: 'Main' }] },
      { id: 'inputs', value: ['mouse', 'keyboard'], options: [{ value: 'mouse', label: 'Mouse' }, { value: 'keyboard', label: 'Keyboard' }] }] },
  // Asked for: "make hands hidden if they not avaliable on some platform so i don thave this unavaliable thing".
  { name: 'saved Hands with no hand provider here is hidden, not listed as not available', manifest: { kind: 'app', target: 'host', inputs: ['mouse', 'hand'] }, observed: MAIN_SCREEN, facts: { handsAvailable: false },
    fields: [{ id: 'display', value: 'desktop:0', options: [{ value: 'desktop:0', label: 'Main' }] },
      { id: 'inputs', value: ['mouse'], options: [{ value: 'mouse', label: 'Mouse' }, { value: 'keyboard', label: 'Keyboard' }] }] },
  { name: 'saved Hands on Browser is hidden', manifest: { kind: 'app', target: 'webxr', inputs: ['mouse', 'hand'] }, observed: MAIN_SCREEN, facts: { handsAvailable: false },
    fields: [{ id: 'display', value: 'desktop:0', options: [{ value: 'desktop:0', label: 'Main' }] },
      { id: 'inputs', value: ['mouse'], options: [{ value: 'mouse', label: 'Mouse' }, { value: 'keyboard', label: 'Keyboard' }] }] },
  { name: 'an unknown Headset controller model reads as Realistic', manifest: { kind: 'app', target: 'webxr', platform: 'headset', headset: { controllerModels: 'weird' } }, observed: MAIN_SCREEN,
    fields: [{ id: 'mode', value: 'mr', options: [{ value: 'mr', label: 'MR' }, { value: 'vr', label: 'VR' }] },
      { id: 'inputs', value: ['hand', 'controller'], options: [{ value: 'hand', label: 'Hands' }, { value: 'controller', label: 'Controllers' }] },
      { id: 'controllerModels', value: 'realistic', options: [{ value: 'off', label: 'Off' }, { value: 'simple', label: 'Simple ray' }, { value: 'realistic', label: 'Realistic' }] }] },
];
test('a selected display the platform does not offer stays selected and says so, and an unoffered input is hidden, in Run and the Run dialog', () => {
  for (const c of UNOFFERED) for (const dialog of [false, true]) {
    const view = runView(registry, { manifest: c.manifest, facts: c.facts ?? {} })!;
    const fields = runFieldViews(view, { sources: runOptionSources(view, c.observed), dialog }).filter(f => f.group === 'dropdowns' || f.id === 'controllerModels')
      .map(f => ({ id: f.id, value: f.value, ...(f.valueLabel !== undefined ? { valueLabel: f.valueLabel } : {}), options: f.options }));
    assert.deepEqual(fields, c.fields, `${c.name} (${dialog ? 'dialog' : 'Run'})`);
  }
});

test('until the facts are known, a saved Hands still shows checked under its own name', () => {
  const view = runView(registry, { manifest: { kind: 'app', target: 'webxr', inputs: ['mouse', 'hand'] }, facts: { handsAvailable: false } })!;
  const inputs = runFieldViews(view, { factsPending: true }).find(f => f.id === 'inputs')!;
  assert.deepEqual([inputs.value, inputs.options], [['mouse', 'hand'], [{ value: 'mouse', label: 'Mouse' }, { value: 'keyboard', label: 'Keyboard' }, { value: 'hand', label: 'Hands' }]]);
});

test('while plugins rebuild, facts that hide a saved Hands stay pending, so Input keeps it and reads Refreshing', () => {
  const hidden = runView(registry, { manifest: { kind: 'app', inputs: ['mouse', 'hand'] }, facts: { handsAvailable: false } })!;
  const offered = runView(registry, { manifest: { kind: 'app', inputs: ['mouse', 'hand'] }, facts: { handsAvailable: true } })!;
  assert.deepEqual([runFactsPending(hidden, { loaded: true, rebuilding: true }), runFactsPending(hidden, { loaded: true, rebuilding: false }),
    runFactsPending(offered, { loaded: true, rebuilding: true }), runFactsPending(offered, { loaded: false, rebuilding: false })], [true, false, false, true]);
  const inputs = runFieldViews(hidden, { factsPending: runFactsPending(hidden, { loaded: true, rebuilding: true }) }).find(f => f.id === 'inputs')!;
  assert.deepEqual([inputs.value, inputs.refreshing], [['mouse', 'hand'], true]);
  // Facts read before the rebuild that hid Hands too (Browser with a native-only preset) leave it hidden, not Refreshing.
  assert.deepEqual([runFactsPending(hidden, { loaded: true, rebuilding: true, settled: { handsAvailable: true } }),
    runFactsPending(hidden, { loaded: true, rebuilding: true, settled: { handsAvailable: false } })], [true, false]);
});
