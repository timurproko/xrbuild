// Pure Run preset model: lists, selection/Custom, Reset, Save, Duplicate, apply and the preset menu's decisions, for
// every platform. Literal base answers (test/fixtures/run-model-baseline.ts and ui/app.js, ui/run-presets.js,
// ui/preset-menu.js of the merged base); replaces the state cases of headset-inputs-, package-fullscreen-,
// apps-hands-label-, preset-menu-instant- and preset-save-browser tests (design inventory).
import assert from 'node:assert/strict';
import test from 'node:test';
import { runEntryFor, runSnapshot } from '../ui/run-model.js';
import { CUSTOM_RUN, applyPresetValues, duplicateRecord, platformPresets, presetMenuView, presetOrigin, presetRecord, presetValues, readOutcome, reorderedPresetIds, resetValues, sameRunRecords, saveDecision, saveStart, selectedPresetKey, selectedRunPreset, uniquePresetName, presetRecordContext, runPresetOperation, runPresetCompletion, runRecordValues, runRecordKind } from '../ui/run-preset-model.js';
import { headsetRegistry } from './fixtures/headset-run-declaration.ts';
import { BASELINE_KEYS, BASELINE_RECORDS, BASELINE_RESET, BASELINE_SAME, BASELINE_PRESET_LIFECYCLE, BASELINE_HEADSET_COPY, BASELINE_PRESET_ORDER } from './fixtures/run-model-baseline.ts';

const freeze = <T>(v: T): T => { if (v && typeof v === 'object') { for (const k of Object.keys(v)) freeze((v as any)[k]); Object.freeze(v); } return v; };
const registry = headsetRegistry();
const entry = { desktop: runEntryFor(registry, { target: 'host' })!, browser: runEntryFor(registry, { target: 'webxr' })!, headset: runEntryFor(registry, { target: 'webxr', platform: 'headset' })! };
const ALL = freeze([BASELINE_RECORDS.desktop, BASELINE_RECORDS.browser, BASELINE_RECORDS.headset, { id: 'r-plugin', name: 'Glasses', runPlatform: 'workspace:glasses/glasses', parameters: { tint: 'dark' } }]);

test('selected-preset keys keep their base names: Desktop unsuffixed, Browser and Headset with their kind', () => {
  for (const kind of ['desktop', 'browser', 'headset'] as const) assert.equal(selectedPresetKey('<pref>', entry[kind]), BASELINE_KEYS.selectedPreset[kind]);
});

test('each platform lists only its own presets; an unavailable owner\'s preset is listed nowhere', () => {
  for (const kind of ['desktop', 'browser', 'headset'] as const) assert.deepEqual(platformPresets(registry, entry[kind], ALL).map(p => p.id), [BASELINE_RECORDS[kind].id], kind);
});

test('Custom comparison matches the base for every case', () => {
  for (const c of BASELINE_SAME) assert.equal(sameRunRecords(registry, freeze(c.a), freeze(c.b)), c.same, c.name);
  assert.equal(sameRunRecords(registry, BASELINE_RESET.desktop, null), false);
});

test('Reset puts back the declared defaults, switches from the app\'s run defaults', () => {
  assert.deepEqual(presetRecord(entry.desktop, resetValues(entry.desktop)), BASELINE_RESET.desktop);
  assert.deepEqual(presetRecord(entry.desktop, resetValues(entry.desktop, { runDefaults: { fullscreen: true, flat: true } })), BASELINE_RESET.desktopWithRunDefaults);
  assert.deepEqual(presetRecord(entry.browser, resetValues(entry.browser)), BASELINE_RESET.browser);
  assert.deepEqual(presetRecord(entry.headset, resetValues(entry.headset)), BASELINE_RESET.headset);
  assert.deepEqual(Object.keys(resetValues(entry.desktop)), ['display', 'inputs', 'fullscreen', 'flat'], 'Dev server is never reset by a preset');
});

test('Save stores the current values in the platform\'s record shape; Duplicate copies a preset\'s values', () => {
  const snap = runSnapshot(entry.desktop.declaration, { manifest: { display: 'sr-display', plugins: { desktop: { monitor: 1 } }, inputs: ['mouse', 'hand'] }, preferences: { fullscreen: false, flat: false, dev: true }, facts: { handsAvailable: true } });
  const { id: _id, name: _name, ...desktop } = BASELINE_RECORDS.desktop;
  assert.deepEqual(presetRecord(entry.desktop, snap.effective), desktop, 'a 3D display saves fullscreen; Dev server is not saved');
  for (const kind of ['desktop', 'browser', 'headset'] as const) {
    const { id: _i, name: _n, ...values } = BASELINE_RECORDS[kind];
    assert.deepEqual(duplicateRecord(registry, entry[kind], BASELINE_RECORDS[kind]), values, kind);
  }
  assert.throws(() => presetValues(registry, entry.browser, BASELINE_RECORDS.desktop), /Choose a Run preset for the selected platform/);
});

test('the app uses its chosen preset while its values match it, else Custom', () => {
  const values = presetValues(registry, entry.headset, BASELINE_RECORDS.headset);
  assert.equal(selectedRunPreset({ registry, entry: entry.headset, presets: ALL, chosen: BASELINE_RECORDS.headset.id, values })?.id, BASELINE_RECORDS.headset.id);
  assert.equal(selectedRunPreset({ registry, entry: entry.headset, presets: ALL, chosen: BASELINE_RECORDS.headset.id, values: { ...values, handRay: false } }), null, 'an edit makes it Custom');
  assert.equal(selectedRunPreset({ registry, entry: entry.headset, presets: ALL, chosen: BASELINE_RECORDS.desktop.id, values }), null, 'another platform\'s preset is never selected');
  assert.equal(selectedRunPreset({ registry, entry: entry.headset, presets: ALL, chosen: '', values }), null);
  const view = presetMenuView({ registry, entry: entry.browser, store: { presets: ALL, revision: 'r7' }, chosen: 'gone', values: presetValues(registry, entry.browser, BASELINE_RECORDS.browser) });
  assert.deepEqual({ ...view, presets: view.presets.map(p => p.id) }, { presets: [BASELINE_RECORDS.browser.id], revision: 'r7', selected: CUSTOM_RUN });
});

test('applying a preset writes every value, sets the browser preferences and keeps a saved Hands it cannot offer', () => {
  const desktop = presetValues(registry, entry.desktop, BASELINE_RECORDS.desktop);
  assert.deepEqual(applyPresetValues(entry.desktop, desktop, { manifest: freeze({ kind: 'app', input: 'leap', plugins: { desktop: { monitor: 0, title: 'T' } } }), facts: { handsAvailable: true } }),
    { manifest: { kind: 'app', display: 'sr-display', plugins: { desktop: { monitor: 1, title: 'T' } }, inputs: ['mouse', 'hand'] }, preferences: { fullscreen: true, flat: false } });
  const browser = presetValues(registry, entry.browser, BASELINE_RECORDS.browser);
  assert.deepEqual(applyPresetValues(entry.browser, browser, { manifest: freeze({ display: 'sr-display', inputs: ['keyboard', 'hand'] }), facts: { handsAvailable: false } }),
    { manifest: { display: 'sr-display', plugins: { desktop: { monitor: 1 } }, inputs: ['mouse', 'hand'] }, preferences: { fullscreen: true, flat: true } }, 'Browser never writes the host display; the unoffered Hands stays');
  assert.deepEqual(applyPresetValues(entry.browser, { ...browser, inputs: ['hand'] }, { manifest: freeze({ inputs: ['hand'] }), facts: { handsAvailable: false } }).manifest.inputs, ['hand'], 'kept once');
  assert.deepEqual(applyPresetValues(entry.headset, presetValues(registry, entry.headset, BASELINE_RECORDS.headset), { manifest: freeze({ name: 'A', headset: { controllerModels: 'off' } }) }),
    { manifest: { name: 'A', headset: { controllerModels: 'realistic', hands: true, controllers: false, handRay: true } }, preferences: {} }, 'every Headset value is written');
});

test('reorder moves within the platform\'s list and keeps other platforms\' presets in place', () => {
  assert.deepEqual(reorderedPresetIds([{ id: 'a' }, { id: 'x' }, { id: 'b' }, { id: 'c' }], ['a', 'b', 'c'], 'c', 0), ['c', 'x', 'a', 'b']);
  assert.deepEqual(reorderedPresetIds([{ id: 'a' }, { id: 'b' }], ['a', 'b'], 'a', 1), ['b', 'a']);
});

test('Save preset: an empty new name keeps Save disabled; names are trimmed and unique', () => {
  const presets = [{ id: 'p1', name: 'Wall' }];
  assert.deepEqual(saveDecision({ target: '', name: '   ', presets, max: 40 }), { canSave: false, error: 'Enter a name.' });
  assert.deepEqual(saveDecision({ target: '', name: ' Wall ', presets, max: 40 }), { canSave: true, error: 'A preset with this name already exists.' });
  assert.deepEqual(saveDecision({ target: '', name: ' Desk ', presets, max: 4 }), { canSave: true, args: { name: 'Desk' } });
  assert.deepEqual(saveDecision({ target: 'p1', name: '', presets, max: 40 }), { canSave: true, args: { id: 'p1' } });
  assert.equal(uniquePresetName('Wall', [...presets, { id: 'p2', name: 'Wall 2' }], 40), 'Wall 3');
  assert.equal(uniquePresetName('Wallpaper', presets, 6), 'Wallpa');
  assert.equal(saveStart({ custom: true, origin: 'p1', selected: CUSTOM_RUN }), 'p1');
  assert.equal(saveStart({ custom: false, origin: null, selected: 'p2' }), 'p2');
  assert.equal(presetOrigin({ custom: false, origin: null, selected: 'p1', presets }), 'p1');
  assert.equal(presetOrigin({ custom: true, origin: 'p1', selected: CUSTOM_RUN, presets }), 'p1');
  assert.equal(presetOrigin({ custom: true, origin: 'gone', selected: CUSTOM_RUN, presets }), null);
});

test('only the latest background read applies, and it redraws an open idle menu only when data changed', () => {
  const s = { presets: [], revision: 'a' }, t = { presets: [], revision: 'b' };
  assert.deepEqual(readOutcome({ sequence: 1, latest: 2, current: s, next: t, open: true }), { apply: false, redraw: false });
  assert.deepEqual(readOutcome({ sequence: 2, latest: 2, current: s, next: t, open: true }), { apply: true, redraw: true });
  assert.deepEqual(readOutcome({ sequence: 2, latest: 2, current: s, next: s, open: true }), { apply: true, redraw: false });
  assert.deepEqual(readOutcome({ sequence: 2, latest: 2, current: s, next: t, open: true, interacting: true }), { apply: true, redraw: false });
  assert.deepEqual(readOutcome({ sequence: 2, latest: 2, current: s, next: t, open: false }), { apply: true, redraw: false });
  assert.deepEqual(readOutcome({ sequence: 2, latest: 2, disposed: true, current: s, next: t, open: true }), { apply: false, redraw: false });
});

// Literal menu traces first passed against main's mountRunPresets (run-preset-adapters.test.ts); no DOM/IO here.
for (const row of BASELINE_PRESET_LIFECYCLE) test(`declared menu effects: ${row.kind}`, () => {
  const context = freeze({ ...presetRecordContext(registry, row.values), store: { presets: [row.record], revision: 'store' } });
  const before = JSON.stringify(context.store);
  assert.deepEqual(runPresetOperation(context, 'select', { id: row.chosen }), [{ type: 'choose', id: row.chosen }, { type: 'apply', values: row.values }]);
  assert.deepEqual(runPresetOperation(context, 'reset'), [{ type: 'choose', id: '' }, { type: 'apply', values: row.defaults }]);
  const request = (method: string, suffix: string, body: object, selection: any = null) => [{ type: 'request', method, suffix, body: { ...body, revision: 'menu' }, selection }];
  for (const [operation, args, expected] of [
    ['save', { name: 'New' }, request('POST', '', { name: 'New', values: row.values }, { created: true })],
    ['save', { id: row.chosen }, request('PUT', `/${row.chosen}/values`, { values: row.values }, { id: row.chosen })],
    ['duplicate', { id: row.chosen, name: 'Copy' }, request('POST', '', { name: 'Copy', values: row.values })],
    ['rename', { id: row.chosen, name: 'Renamed' }, request('PATCH', `/${row.chosen}`, { name: 'Renamed' })],
    ['delete', { id: row.chosen }, request('DELETE', `/${row.chosen}`, {})],
  ] as const) assert.deepEqual(runPresetOperation(context, operation, args, 'menu'), expected);
  assert.deepEqual(context.store, { presets: [row.record], revision: 'store' });
  assert.equal(JSON.stringify(context.store), before);
});

test('declared menu defaults observe app runDefaults and request completion preserves selection timing', () => {
  const context = { registry, entry: entry.desktop, store: { presets: [], revision: 'r' }, values: {}, runDefaults: { fullscreen: true, flat: true } };
  assert.deepEqual(runPresetOperation(context, 'reset'), [{ type: 'choose', id: '' }, { type: 'apply', values: BASELINE_RESET.desktopWithRunDefaults }]);
  const next = freeze({ presets: [], revision: 'next', id: 'new' });
  for (const [selection, expected] of [[null, []], [{ created: true }, [{ type: 'choose', id: 'new' }]], [{ id: 'old' }, [{ type: 'choose', id: 'old' }]]] as const) {
    assert.deepEqual(runPresetCompletion({ type: 'request', method: 'POST', suffix: '', body: {}, selection }, next), [...expected, { type: 'store', store: next }]);
  }
  assert.deepEqual(runPresetCompletion({ type: 'request', method: 'POST', suffix: '', body: {}, selection: { created: true } }, { presets: [], revision: 'next' }), [{ type: 'store', store: { presets: [], revision: 'next' } }], 'no returned id never changes the chosen preset');
});

test('declared record copying keeps legacy host constants and only declared values, without writes', () => {
  const record = freeze(structuredClone(BASELINE_HEADSET_COPY.record));
  assert.deepEqual(duplicateRecord(registry, entry.headset, record), BASELINE_HEADSET_COPY.values);
  assert.deepEqual(runRecordValues(registry, { ...record, dev: true }), BASELINE_HEADSET_COPY.values);
  assert.equal(runRecordKind(registry, record), 'headset');
  assert.equal(runRecordKind(registry, { runPlatform: 'workspace:missing/missing' }), 'workspace:missing/missing');
  const context = { ...presetRecordContext(registry, BASELINE_RESET.desktop), store: { presets: BASELINE_PRESET_ORDER.records, revision: 'r' } };
  assert.deepEqual(runPresetOperation(context, 'reorder', { id: 'd3', index: 0 }), [{ type: 'request', method: 'PUT', suffix: '/order', body: { order: BASELINE_PRESET_ORDER.moved, revision: 'r' }, selection: null }]);
  assert.throws(() => runPresetOperation(context, 'select', { id: 'missing' }), /^Error: Run preset is missing$/);
  assert.deepEqual(runPresetOperation(context, 'select', { id: 'b1' }), [{ type: 'choose', id: 'b1' }, { type: 'apply', values: BASELINE_RESET.browser }], 'a stale menu keeps choose-before-apply timing; application still checks the selected owner');
});

// ---- Migration audit (task 3.6): run-effective-inputs- and package-fullscreen-browser ----
test('a preset saved with an unoffered saved Hands holds the visible inputs; applying it keeps that Hands saved; no chosen preset is Custom', () => {
  const snap = runSnapshot(entry.desktop.declaration, { manifest: freeze({ inputs: ['mouse', 'keyboard', 'hand'] }), facts: { handsAvailable: false } });
  const record = presetRecord(entry.desktop, snap.effective);
  assert.deepEqual(record, { display: 'desktop', monitor: 0, inputs: ['mouse', 'keyboard'], fullscreen: false, flat: false });
  assert.deepEqual(applyPresetValues(entry.desktop, snap.effective, { manifest: freeze({ inputs: ['mouse', 'keyboard', 'hand'] }), facts: { handsAvailable: false } }).manifest.inputs, ['mouse', 'keyboard', 'hand']);
  const view = presetMenuView({ registry, entry: entry.desktop, store: { presets: freeze([{ id: 'd1', name: 'Desk', ...record }]), revision: 'r1' }, chosen: '', values: snap.effective });
  assert.equal(view.selected, CUSTOM_RUN, 'with no preset chosen, RUN shows Custom even when a preset holds the same values');
});

// Review CP3-B2: a plugin's preset is saved, loaded and applied in the checked owner's own namespace, without the caller
// naming the owner, and the next snapshot reads back what was applied.
import { runRegistryOf, admitRunDeclaration } from '../src/run-declarations.ts';
test('a plugin preset saves, loads, applies and reads back under its checked owner', () => {
  const VISOR = { version: 1, platform: 'visor', presets: { kind: 'visor' }, parameters: [
    { id: 'lowPower', label: 'Low power', control: 'switch' },
    { id: 'quality', label: 'Quality', control: 'dropdown', options: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }], default: 'high' }] };
  const run = admitRunDeclaration(VISOR, { pluginKey: 'workspace:platform-visor', platform: 'visor', where: 'visor' }).declaration!;
  const reg = runRegistryOf([{ packager: { name: 'visor', target: 'host' }, run, plugin: { key: 'workspace:platform-visor' } }]);
  const visor = runEntryFor(reg, { target: 'host', platform: 'visor' })!;
  assert.equal(visor.ownerKey, 'visor');
  const saved = presetRecord(visor, { lowPower: true, quality: 'low' });
  assert.deepEqual(saved, { runPlatform: 'workspace:platform-visor/visor', parameters: { lowPower: true, quality: 'low' } });
  const loaded = presetValues(reg, visor, { id: 'r-v', name: 'Saver', ...saved });
  const applied = applyPresetValues(visor, loaded, { manifest: freeze({ target: 'host', platform: 'visor' }) });
  assert.deepEqual(applied, { manifest: { target: 'host', platform: 'visor', plugins: { visor: { run: { lowPower: true, quality: 'low' } } } }, preferences: {} });
  assert.deepEqual(runSnapshot(visor.declaration, { manifest: applied.manifest }).values, { lowPower: true, quality: 'low' });
  assert.equal(selectedRunPreset({ registry: reg, entry: visor, presets: [{ id: 'r-v', name: 'Saver', ...saved }], chosen: 'r-v', values: runSnapshot(visor.declaration, { manifest: applied.manifest }).values })?.id, 'r-v');
});

// Browser/headset preset and package-fullscreen state assertions, without their dialog/transport orchestration.
const ROUND_TRIPS: Array<{ name: string; kind: keyof typeof entry; manifest: any; preferences?: any; record: any; changed: any }> = [
  { name: 'Desktop windowed', kind: 'desktop', manifest: { inputs: [] },
    record: { display: 'desktop', monitor: 0, inputs: [], fullscreen: false, flat: false }, changed: { fullscreen: true } },
  { name: 'Desktop fullscreen 2D monitor', kind: 'desktop', manifest: { inputs: ['keyboard', 'mouse'], plugins: { desktop: { monitor: 1 } } }, preferences: { fullscreen: true, flat: true, dev: true },
    record: { display: 'desktop', monitor: 1, inputs: ['keyboard', 'mouse'], fullscreen: true, flat: true }, changed: { flat: false } },
  { name: 'Desktop forced fullscreen', kind: 'desktop', manifest: { display: 'sr-display', inputs: ['mouse'] }, preferences: { fullscreen: false },
    record: { display: 'sr-display', monitor: 0, inputs: ['mouse'], fullscreen: true, flat: false }, changed: { inputs: [] } },
  { name: 'Browser retains host display', kind: 'browser', manifest: { display: 'sr-display', inputs: ['mouse'], plugins: { desktop: { monitor: 1 } } }, preferences: { flat: true, dev: true },
    record: { platform: 'browser', display: 'desktop', monitor: 1, inputs: ['mouse'], fullscreen: false, flat: true }, changed: { fullscreen: true } },
  { name: 'Headset defaults', kind: 'headset', manifest: {},
    record: { display: 'desktop', monitor: 0, inputs: ['hand', 'controller'], fullscreen: false, flat: false, headset: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic' } }, changed: { handRay: true } },
  { name: 'Headset hands ray', kind: 'headset', manifest: { headset: { controllers: false, handRay: true, controllerModels: 'off' } },
    record: { display: 'desktop', monitor: 0, inputs: ['hand'], fullscreen: false, flat: false, headset: { hands: true, controllers: false, handRay: true, controllerModels: 'off' } }, changed: { handRay: false } },
  { name: 'Headset controllers ray models', kind: 'headset', manifest: { headset: { hands: false, controllerModels: 'simple' } },
    record: { display: 'desktop', monitor: 0, inputs: ['controller'], fullscreen: false, flat: false, headset: { hands: false, controllers: true, handRay: false, controllerModels: 'simple' } }, changed: { controllerModels: 'off' } },
  { name: 'Headset neither retains hidden settings', kind: 'headset', manifest: { headset: { hands: false, controllers: false, handRay: true, controllerModels: 'off' } },
    record: { display: 'desktop', monitor: 0, inputs: [], fullscreen: false, flat: false, headset: { hands: false, controllers: false, handRay: true, controllerModels: 'off' } }, changed: { inputs: ['hand'] } },
];
for (const row of ROUND_TRIPS) test(`migration preset lifecycle: ${row.name}`, () => {
  const e = entry[row.kind], manifest = freeze({ ...row.manifest, plugins: { ...row.manifest.plugins, spare: { keep: 'yes' } } });
  const preferences = freeze(row.preferences ?? {}), before = JSON.stringify([manifest, preferences]);
  const snap = runSnapshot(e.declaration, { manifest, preferences, facts: { handsAvailable: true } });
  assert.deepEqual(presetRecord(e, snap.effective), row.record, 'Save has the exact legacy shape, excluding Dev server');
  const saved = freeze({ id: 'saved', name: 'Saved', ...row.record });
  const loaded = presetValues(registry, e, saved);
  assert.deepEqual(duplicateRecord(registry, e, saved), row.record, 'Duplicate copies the complete value set');
  assert.equal(selectedRunPreset({ registry, entry: e, presets: [saved], chosen: 'saved', values: snap.effective })?.id, 'saved');
  const edited = { ...snap.effective, ...row.changed };
  assert.equal(selectedRunPreset({ registry, entry: e, presets: [saved], chosen: 'saved', values: edited }), null, 'edit makes Custom');
  assert.equal(selectedRunPreset({ registry, entry: e, presets: [saved], chosen: '', values: loaded }), null, 'matching values alone do not choose a preset');
  const applied = applyPresetValues(e, loaded, { manifest, facts: { handsAvailable: true } });
  assert.deepEqual(applied.manifest.plugins?.spare, { keep: 'yes' }, 'applying never drops another owner');
  if (row.kind === 'browser') assert.equal(applied.manifest.display, 'sr-display', 'preview does not overwrite the host display');
  const restored = runSnapshot(e.declaration, { manifest: applied.manifest, preferences: applied.preferences, facts: { handsAvailable: true } });
  assert.deepEqual(presetRecord(e, restored.effective), row.record);
  assert.equal(selectedRunPreset({ registry, entry: e, presets: [saved], chosen: 'saved', values: restored.effective })?.id, 'saved', 'load/apply leaves Custom');
  assert.deepEqual(presetRecord(e, resetValues(e)), BASELINE_RESET[row.kind], 'Reset is platform-local');
  assert.equal(JSON.stringify([manifest, preferences]), before);
});

for (const kind of ['desktop', 'browser'] as const) test(`migration preset equivalence: ${kind} input sets, defaults and Dev server`, () => {
  const e = entry[kind], values = resetValues(e);
  const record = freeze({ id: 'same', name: 'Same', ...presetRecord(e, values) });
  assert.equal(selectedRunPreset({ registry, entry: e, presets: [record], chosen: 'same', values: { ...values, inputs: ['keyboard', 'mouse'], dev: true } })?.id, 'same');
  assert.equal(sameRunRecords(registry, record, { ...record, fullscreen: undefined, flat: undefined }), true, 'absent switches equal defaults');
  assert.equal(sameRunRecords(registry, record, { ...record, inputs: ['mouse'] }), false, 'different membership is Custom');
  if (kind === 'desktop') assert.equal(sameRunRecords(registry, { ...record, display: 'sr-display', fullscreen: false }, { ...record, display: 'sr-display', fullscreen: true }), true, 'forced fullscreen ignores its saved flag');
});
