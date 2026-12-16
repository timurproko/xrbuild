// Pure Run value bindings and preset records through declarations. Inputs are frozen to catch mutation; expected
// answers are literal base behavior (test/fixtures/run-model-baseline.ts), never computed by the model under test.
import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILTIN_RUN_DECLARATIONS } from '../ui/platform-declarations.js';
import { classifyRecord, sameParameterValue, readParameter, recordOf, runRegistry, sameValues, setPath, valuesOfRecord, writeParameter, defaultValue } from '../ui/run-model.js';
import { validateRunDeclaration } from '../ui/run-declaration.js';
import { HEADSET_DECLARATION, headsetRegistry } from './fixtures/headset-run-declaration.ts';
import { BASELINE_FIELDS, BASELINE_RECORDS, BASELINE_RESET, BASELINE_SAME } from './fixtures/run-model-baseline.ts';

const freeze = <T>(v: T): T => { if (v && typeof v === 'object') { for (const k of Object.keys(v)) freeze((v as any)[k]); Object.freeze(v); } return v; };
const param = (d: any, id: string) => d.parameters.find((p: any) => p.id === id);
const desktop = BUILTIN_RUN_DECLARATIONS.desktop, browser = BUILTIN_RUN_DECLARATIONS.browser;

test('Display is one choice stored as a display provider with a monitor', () => {
  const display = param(desktop, 'display'), m = freeze({ display: 'sr-display', plugins: { desktop: { monitor: 2, fullscreen: true } }, kind: 'app' });
  assert.deepEqual(readParameter(display, { manifest: m }), { display: 'sr-display', monitor: 2 });
  assert.deepEqual(readParameter(display, { manifest: {} }), { display: 'desktop', monitor: 0 });
  assert.deepEqual(readParameter(display, { manifest: { plugins: { desktop: { monitor: 'x' } } } }), { display: 'desktop', monitor: 0 }, 'unreadable monitors read as the primary');
  const written = writeParameter(display, { display: 'desktop', monitor: 1 }, m);
  assert.deepEqual(written, { manifest: { display: 'desktop', plugins: { desktop: { monitor: 1, fullscreen: true } }, kind: 'app' }, preference: null }, 'siblings are kept');
  assert.deepEqual(defaultValue(display), { display: 'desktop', monitor: 0 });
  // Browser shows monitors only and never writes the host's display choice.
  const monitor = param(browser, 'display');
  assert.deepEqual(readParameter(monitor, { manifest: m }), { display: 'desktop', monitor: 2 });
  assert.deepEqual(writeParameter(monitor, { display: 'desktop', monitor: 0 }, m).manifest, { display: 'sr-display', plugins: { desktop: { monitor: 0, fullscreen: true } }, kind: 'app' });
  assert.throws(() => writeParameter(monitor, { display: 'sr-display', monitor: 0 }, m), /display is invalid/);
});

test('Input reads historical names as logical inputs and keeps a saved Hands choice it cannot offer', () => {
  const inputs = param(desktop, 'inputs');
  assert.deepEqual(readParameter(inputs, { manifest: { input: 'leap' } }), ['mouse', 'keyboard', 'hand']);
  assert.deepEqual(readParameter(inputs, { manifest: { input: 'none' } }), ['mouse', 'keyboard']);
  assert.deepEqual(readParameter(inputs, { manifest: { inputs: ['hand', 'mouse'] } }), ['hand', 'mouse'], 'reading is not filtering: effective availability is a separate decision');
  const m = freeze({ input: 'mouse', inputs: ['mouse'] });
  assert.deepEqual(writeParameter(inputs, ['mouse', 'hand'], m).manifest, { inputs: ['mouse', 'hand'] }, 'the old single input alias is dropped on write');
  assert.throws(() => writeParameter(inputs, ['none'], m), /inputs are invalid/);
});

test('switches bound to browser preferences read supplied values, else the project run defaults', () => {
  const fullscreen = param(desktop, 'fullscreen'), dev = param(desktop, 'dev');
  assert.equal(readParameter(fullscreen, { preferences: {} }), false);
  assert.equal(readParameter(fullscreen, { preferences: {}, runDefaults: { fullscreen: true } }), true);
  assert.equal(readParameter(fullscreen, { preferences: { fullscreen: false }, runDefaults: { fullscreen: true } }), false);
  assert.equal(readParameter(dev, { preferences: { dev: true } }), true);
  assert.deepEqual(writeParameter(fullscreen, true, freeze({})), { manifest: {}, preference: { name: 'fullscreen', value: true } });
  assert.throws(() => writeParameter(fullscreen, 'yes', {}), /Fullscreen must be true or false/);
});

test('Headset inputs are membership flags, each stored only when it differs from its default', () => {
  const inputs = param(HEADSET_DECLARATION, 'inputs'), ray = param(HEADSET_DECLARATION, 'handRay'), models = param(HEADSET_DECLARATION, 'controllerModels');
  assert.deepEqual(readParameter(inputs, { manifest: {} }), ['hand', 'controller']);
  assert.deepEqual(readParameter(inputs, { manifest: { headset: { hands: false } } }), ['controller']);
  const m = freeze({ name: 'Glasses', headset: { hands: false, handRay: true } });
  assert.deepEqual(writeParameter(inputs, ['hand', 'controller'], m).manifest, { name: 'Glasses', headset: { handRay: true } });
  assert.deepEqual(writeParameter(ray, false, writeParameter(inputs, ['hand', 'controller'], m).manifest).manifest, { name: 'Glasses' }, 'defaults remove the emptied headset object');
  assert.deepEqual(writeParameter(inputs, [], {}).manifest, { headset: { hands: false, controllers: false } });
  assert.deepEqual(writeParameter(inputs, ['controller'], {}, { elide: false }).manifest, { headset: { hands: false, controllers: true } }, 'a whole preset writes every value');
  assert.equal(readParameter(models, { manifest: { headset: { controllerModels: 'unknown' } } }), 'realistic', 'invalid stored data reads as the default');
  assert.deepEqual(writeParameter(models, 'off', {}).manifest, { headset: { controllerModels: 'off' } });
  assert.throws(() => writeParameter(models, 'shiny', {}), /Controller models is invalid/);
});

test('a plugin parameter is stored in its owner namespace, never a path the request chooses', () => {
  const result = validateRunDeclaration({ version: 1, platform: 'visor', presets: { kind: 'visor' }, parameters: [{ id: 'lowPower', label: 'Low power', control: 'switch' }] });
  assert.ok(result.ok);
  const low = result.ok ? result.declaration.parameters[0] : null as any;
  assert.deepEqual(writeParameter(low, true, freeze({ plugins: { visor: { id: 'v' } } }), { ownerKey: 'visor' }).manifest, { plugins: { visor: { id: 'v', run: { lowPower: true } } } });
  assert.equal(readParameter(low, { manifest: { plugins: { visor: { run: { lowPower: true } } } }, ownerKey: 'visor' }), true);
  assert.equal(readParameter(low, { manifest: { plugins: { other: { run: { lowPower: true } } } }, ownerKey: 'visor' }), false);
  assert.deepEqual(setPath(freeze({ a: { b: 1 } }), 'a.b', undefined), {}, 'deleting prunes emptied parents');
});

test('records keep each built-in kind\'s shape and read back the same values', () => {
  const registry = headsetRegistry();
  for (const [kind, record] of Object.entries(BASELINE_RECORDS)) {
    const { id: _id, name: _name, ...stored } = freeze(structuredClone(record)) as Record<string, unknown>;
    const found = classifyRecord(registry, stored);
    assert.ok('entry' in found && found.entry.declaration.presets.kind === kind, kind);
    if (!('entry' in found)) continue;
    assert.deepEqual(recordOf(found.entry, valuesOfRecord(found.entry, stored)), stored, `${kind} round-trips without a rewrite`);
  }
  const headset = registry.byKind('headset')!;
  assert.deepEqual(valuesOfRecord(headset, { display: 'desktop', monitor: 0, inputs: ['hand'], fullscreen: false, flat: false, headset: { controllers: false } }),
    { inputs: ['hand'], controllerModels: 'realistic', handRay: false }, 'absent fields read as defaults');
  assert.deepEqual(recordOf(registry.byKind('desktop')!, { display: { display: 'desktop', monitor: 0 }, inputs: ['mouse', 'keyboard'], fullscreen: false, flat: false, dev: true }), BASELINE_RESET.desktop, 'Dev server never enters a record');
  assert.deepEqual(recordOf(headset, valuesOfRecord(headset, BASELINE_RESET.headset)), BASELINE_RESET.headset);
});

test('classification: marker, match, fallback, owner-qualified and unavailable owners', () => {
  const withHeadset = headsetRegistry(), builtins = runRegistry([withHeadset.entries[0], withHeadset.entries[1]], { reservedMarkers: ['headset'] });
  const kind = (registry: any, record: object) => { const f = classifyRecord(registry, record); return 'entry' in f ? `${f.entry.declaration.presets.kind}${f.problem ? `!${f.problem}` : ''}` : `unavailable:${f.reason}`; };
  assert.equal(kind(withHeadset, BASELINE_RECORDS.headset), 'headset');
  assert.equal(kind(builtins, BASELINE_RECORDS.headset), 'unavailable:platform of headset settings is unavailable', 'never taken for Desktop while Headset is unavailable');
  assert.equal(kind(builtins, BASELINE_RECORDS.browser), 'browser');
  assert.equal(kind(builtins, { ...BASELINE_RECORDS.desktop, dev: true }), 'desktop', 'stray development fields are ignored');
  assert.equal(kind(builtins, { ...BASELINE_RECORDS.desktop, platform: 'phone' }), 'desktop!Run preset platform is invalid');
  assert.equal(kind(withHeadset, { ...BASELINE_RECORDS.headset, platform: 'browser' }), 'headset!A Browser run preset shows the app on a monitor', 'the base\'s envelope refusal comes first');
  assert.equal(kind(builtins, { runPlatform: 'workspace:visor/visor', parameters: {} }), 'unavailable:platform workspace:visor/visor is unavailable');
  assert.throws(() => valuesOfRecord(withHeadset.byKind('headset')!, { ...BASELINE_RECORDS.headset, headset: { startMode: 'framed' } }), /Run preset headset settings are invalid/);
  assert.throws(() => valuesOfRecord(withHeadset.byKind('headset')!, { ...BASELINE_RECORDS.headset, inputs: ['controller'] }), /Run preset headset inputs do not match its settings/);
  assert.equal(kind(builtins, { ...BASELINE_RECORDS.browser, display: 'sr-display' }), 'browser!A Browser run preset shows the app on a monitor', 'the version-one envelope, as the base');
  assert.equal(kind(withHeadset, { ...BASELINE_RECORDS.headset, monitor: 3, fullscreen: true, flat: true }), 'headset', 'host fields of a Headset record are not its to judge (review B1)');
});

test('Custom comparison follows each declaration and ignores development-only values', () => {
  const registry = headsetRegistry();
  // In-memory values (not stored records) may carry a monitor as text: compared as a number.
  assert.equal(sameParameterValue(param(desktop, 'display'), { display: 'desktop', monitor: 1 }, { display: 'desktop', monitor: '1' }), true);
  // Headset values hold no host fields at all, so host fields cannot make a Headset preset Custom.
  assert.deepEqual(Object.keys(valuesOfRecord(registry.byKind('headset')!, BASELINE_RESET.headset)), ['inputs', 'handRay', 'controllerModels']);
  for (const { name, a, b, same } of BASELINE_SAME.filter(c => !['monitor compares as a number', 'Headset ignores the constant host fields'].includes(c.name))) {
    const fa = classifyRecord(registry, a), fb = classifyRecord(registry, b);
    if (!('entry' in fa) || !('entry' in fb)) { assert.fail(name); continue; }
    if (fa.entry !== fb.entry) { assert.equal(same, false, name); continue; }
    assert.equal(sameValues(fa.entry.declaration, valuesOfRecord(fa.entry, a), valuesOfRecord(fb.entry, b)), same, name);
  }
});

// ---- Fields, locks, display options and tab selection (settings-run-lock-, run-field-layout-, live-input-,
// settings-tabs-browser state cases). Literal base answers from ui/app.js runFields/desktopRunSwitches/
// browserRunSwitches/runButtons/displayField/applySettingsView.
import { displayOptions, runFields, runSnapshot, settingsTabSelection } from '../ui/run-model.js';
const brief = (fields: any[]) => fields.map(f => [f.id, f.group, f.value, f.disabled, f.forced]);
const PROJECTION_TIP = BASELINE_FIELDS.desktop.switches[1].tip;

test('Desktop and Browser fields: dropdowns, then the switches line; Dev server on the Platform row of Run only', () => {
  for (const [d, kind] of [[desktop, 'desktop'], [browser, 'browser']] as const) {
    const values = freeze(runSnapshot(d, { manifest: { kind: 'app' }, preferences: { fullscreen: true } }).values);
    assert.deepEqual(brief(runFields(d, { values, facts: { devAvailable: true } })), [
      ['display', 'dropdowns', 'desktop:0', false, false], ['inputs', 'dropdowns', ['mouse', 'keyboard'], false, false],
      ['fullscreen', 'switches', true, false, false], ['flat', 'switches', false, false, false], ['dev', 'platform-row', false, false, false]], kind);
    assert.deepEqual(runFields(d, { values, facts: { devAvailable: true }, dialog: true }).map(f => f.id), ['display', 'inputs', 'fullscreen', 'flat'], 'the Run dialog never shows Dev server');
    assert.deepEqual(runFields(d, { values, facts: { devAvailable: false } }).map(f => f.id), ['display', 'inputs', 'fullscreen', 'flat'], 'no Dev server where the app cannot run from source');
  }
  const tips = (d: any, facts: object, values: object) => runFields(d, { values: { ...runSnapshot(d, {}).values, ...values }, facts: { ...facts, devAvailable: true } }).filter(f => f.control === 'switch').map(f => f.tooltip);
  assert.deepEqual(tips(desktop, {}, {}), ['Run borderless on the selected display.', PROJECTION_TIP, 'Run from source with live reload instead of the last build.']);
  assert.deepEqual(tips(browser, {}, {}), ['Open the browser preview in fullscreen on the selected display.', PROJECTION_TIP, 'Run from source with live reload instead of the last build.']);
});

test('a 3D display forces Fullscreen on and keeps the projection hint; a disabled display provider runs as the desktop', () => {
  const values = freeze({ ...runSnapshot(desktop, {}).values, display: { display: 'sr-display', monitor: 0 } });
  const [, , full, flat] = runFields(desktop, { values });
  assert.deepEqual([full.value, full.disabled, full.forced, full.tooltip], [true, true, true, '3D displays always run fullscreen.']);
  assert.equal(flat.tooltip, PROJECTION_TIP);
  assert.equal(runFields(desktop, { values, facts: { running: true, busy: true, viewSwitchable: true } })[3].tooltip, PROJECTION_TIP);
  const off = runFields(desktop, { values, facts: { displayUnavailable: true } });
  assert.deepEqual([off[2].value, off[2].forced, off[3].tooltip], [false, false, PROJECTION_TIP]);
  assert.equal(runSnapshot(desktop, { manifest: { display: 'sr-display' } }).effective.fullscreen, true, 'what Run starts and presets compare: always fullscreen');
});

// Runtime locks: [facts, Desktop fullscreen/2D/dev disabled, Browser fullscreen/2D/dev disabled].
const LOCKS: Array<[string, object, boolean[], boolean[]]> = [
  ['idle', {}, [false, false, false], [false, false, false]],
  ['another app runs', { busy: true }, [true, true, true], [true, false, true]],
  ['this app starting', { running: true, busy: true }, [true, true, true], [true, true, true]],
  ['running, not switchable yet', { running: true, busy: true, runReady: true }, [true, true, true], [true, false, true]],
  ['running and switchable', { running: true, busy: true, runReady: true, viewSwitchable: true }, [true, false, true], [true, false, true]],
];
test('runtime locks disable exactly the base switches, with their reasons', () => {
  for (const [name, facts, desktopLocks, browserLocks] of LOCKS) for (const [d, locks] of [[desktop, desktopLocks], [browser, browserLocks]] as const) {
    const fields = runFields(d, { values: runSnapshot(d, {}).values, facts: { ...facts, devAvailable: true } }).filter(f => f.control === 'switch');
    assert.deepEqual(fields.map(f => f.disabled), locks, `${d.platform}: ${name}`);
    for (const f of fields) assert.equal(!!f.reason, f.disabled);
  }
  assert.equal(runFields(desktop, { values: runSnapshot(desktop, {}).values, facts: { busy: true } })[2].reason, 'Stop the app to change its Run values.');
});

test('while the app runs, 2D and Dev server show the running app\'s view and mode; stopped, the saved choices', () => {
  const values = runSnapshot(desktop, { preferences: { flat: false, dev: false } }).values;
  const shown = (facts: object) => runFields(desktop, { values, facts: { ...facts, devAvailable: true }, live: { flat: true, dev: true } }).filter(f => f.control === 'switch').map(f => f.value);
  assert.deepEqual(shown({ running: true }), [false, true, true]);
  assert.deepEqual(shown({ busy: true }), [false, false, false]);
});

test('Headset fields: Input and Controller models share a row, Hand ray on the switches line, each shown with its input', () => {
  const fields = (manifest: object, facts = {}) => brief(runFields(HEADSET_DECLARATION, { values: runSnapshot(HEADSET_DECLARATION, { manifest }).values, facts }));
  assert.deepEqual(fields({}), [['inputs', 'dropdowns', ['hand', 'controller'], false, false], ['handRay', 'switches', false, false, false], ['controllerModels', 'dropdowns', 'realistic', false, false]]);
  assert.deepEqual(fields({ headset: { controllers: false, handRay: true } }), [['inputs', 'dropdowns', ['hand'], false, false], ['handRay', 'switches', true, false, false]]);
  assert.deepEqual(fields({ headset: { hands: false, controllerModels: 'off' } }), [['inputs', 'dropdowns', ['controller'], false, false], ['controllerModels', 'dropdowns', 'off', false, false]]);
  assert.deepEqual(fields({ headset: { hands: false, controllers: false } }), [['inputs', 'dropdowns', [], false, false]]);
  assert.deepEqual(fields({}, { running: true }).map(f => f[3]), [true, true, true], 'locked while the app runs');
  const models = runFields(HEADSET_DECLARATION, { values: runSnapshot(HEADSET_DECLARATION, {}).values }).find(f => f.id === 'controllerModels')!;
  assert.deepEqual(models.options, [{ value: 'off', label: 'Off' }, { value: 'realistic', label: 'Realistic' }, { value: 'simple', label: 'Simple ray' }]);
  assert.equal(models.tooltip, 'How controllers look in the headset: realistic models with their buttons moving, a simple ray, or no ray (only the cursor where it points).');
});

test('Input shows Refreshing until hand availability is known; option sources carry their own state', () => {
  const values = runSnapshot(desktop, {}).values;
  const sources = { displays: { options: [{ value: 'desktop:0', label: 'Primary monitor' }], value: 'desktop:0', refreshing: true } };
  const [display, inputs] = runFields(desktop, { values, sources, factsPending: true, facts: { handsAvailable: true } });
  assert.deepEqual([display.refreshing, display.options, inputs.refreshing], [true, [{ value: 'desktop:0', label: 'Primary monitor' }], true]);
  assert.equal(runFields(HEADSET_DECLARATION, { values: runSnapshot(HEADSET_DECLARATION, {}).values, factsPending: true })[0].refreshing, false, 'Headset Input depends on no facts');
});

test('Display offers monitors and display providers as the system names them', () => {
  const monitors = [{ index: 0, name: 'Office monitor', primary: true }, { index: 1, name: 'Studio 3D panel' }];
  const sr = { name: 'sr-display', role: 'display', screenName: 'Studio 3D', displayMode: '3D' };
  const list = (input: any) => { const r = displayOptions(input); return [r.value, r.options.map(o => `${o.value}=${o.label}`), r.refreshing]; };
  assert.deepEqual(list({ value: { display: 'desktop', monitor: 0 } }), ['desktop:0', ['desktop:0=Primary monitor'], false]);
  assert.deepEqual(list({ value: { display: 'sr-display', monitor: 1 }, monitors, providers: [sr] }), ['sr-display', ['desktop:0=Office monitor', 'desktop:1=Studio 3D panel (2D)', 'sr-display=Studio 3D panel (3D)'], false]);
  assert.deepEqual(list({ value: { display: 'sr-display', monitor: 1 }, monitors, providers: [sr], monitorsOnly: true }), ['desktop:1', ['desktop:0=Office monitor', 'desktop:1=Studio 3D panel'], false], 'Browser: monitors only');
  assert.deepEqual(list({ value: { display: 'sr-display', monitor: 0 }, monitors, providers: [sr], disabled: ['sr-display'] }), ['sr-display', ['desktop:0=Office monitor', 'desktop:1=Studio 3D panel'], false], 'a disabled provider stays selected and is not offered');
  assert.deepEqual(list({ value: { display: 'desktop', monitor: 3 }, monitors, loaded: false }), ['desktop:3', ['desktop:0=Office monitor', 'desktop:1=Studio 3D panel'], true]);
  assert.deepEqual(list({ value: { display: 'gone-display', monitor: 0 }, monitors }), ['gone-display', ['desktop:0=Office monitor', 'desktop:1=Studio 3D panel'], false]);
  // Screens chosen on this page are named by what the panel gave them; the saved one that is gone keeps its name.
  const named = monitors.map(screen => ({ ...screen, option: screen.primary ? 'primary' : 'handle-1' }));
  assert.deepEqual(list({ value: { display: 'desktop' }, monitor: { option: 'handle-1' }, monitors: named }), ['desktop:handle-1', ['desktop:primary=Office monitor', 'desktop:handle-1=Studio 3D panel'], false]);
  const gone = displayOptions({ value: { display: 'desktop' }, monitor: { option: 'slot:gone', label: 'Wall' }, monitors: named });
  assert.deepEqual([gone.value, gone.valueLabel, gone.options.length], ['desktop:slot:gone', 'Wall (not available)', 2]);
  const lone = { name: 'looking-glass', role: 'display', displayMode: '3D' };
  assert.deepEqual(list({ value: { display: 'desktop', monitor: 0 }, monitors, providers: [lone, { name: 'builtin', role: 'display', builtin: true }] })[1],
    ['desktop:0=Office monitor', 'desktop:1=Studio 3D panel (2D)', 'looking-glass=Studio 3D panel (3D)'], 'one provider and one secondary screen pair up');
});

test('the settings tab shown: the remembered one while present, else RUN, remembered instead', () => {
  assert.deepEqual(settingsTabSelection(['run', 'cursor', 'controllers'], 'controllers'), { active: 'controllers', remember: null });
  assert.deepEqual(settingsTabSelection(['run', 'cursor'], 'controllers'), { active: 'run', remember: 'run' });
  assert.deepEqual(settingsTabSelection(['run'], null), { active: 'run', remember: null });
  assert.deepEqual(settingsTabSelection([], 'run'), { active: null, remember: null });
});

// ---- Review fixes (B2, B3, F1) ----
import { effectiveValues as effective, sameValues as same } from '../ui/run-model.js';
const plugin = (parameters: unknown[]) => validateRunDeclaration({ version: 1, platform: 'visor', presets: { kind: 'visor' }, parameters });

test('admission refuses forced values and default sources its own codec would refuse (B2)', () => {
  const low = [{ value: 'low', label: 'Low' }], hand = [{ value: 'hand', label: 'Hands' }];
  const when = { equals: [{ fact: 'running' }, true] };
  for (const [name, p] of [
    ['dropdown forced outside its options', { id: 'q', label: 'Q', control: 'dropdown', options: low, forced: { when, value: 'ultra', reason: 'r' } }],
    ['multi-select forced with a non-string', { id: 'i', label: 'I', control: 'multi-select', options: hand, forced: { when, value: [42], reason: 'r' } }],
    ['multi-select forced with an unknown option', { id: 'i', label: 'I', control: 'multi-select', options: hand, forced: { when, value: ['unknown'], reason: 'r' } }],
    ['multi-select forced with a repeat', { id: 'i', label: 'I', control: 'multi-select', options: hand, forced: { when, value: ['hand', 'hand'], reason: 'r' } }],
    ['dropdown default from the run defaults', { id: 'q', label: 'Q', control: 'dropdown', options: low, defaultSource: 'runDefaults' }],
    ['dropdown without options', { id: 'q', label: 'Q', control: 'dropdown', options: [] }],
  ] as const) assert.equal(plugin([p]).ok, false, name);
  assert.equal(plugin([{ id: 'q', label: 'Q', control: 'dropdown', options: low, forced: { when, value: 'low', reason: 'r' } }]).ok, true);
});

test('a forced parameter depending on another forced one sees its effective value, in any declaration order (B3)', () => {
  const a = { id: 'a', label: 'A', control: 'switch', forced: { when: { equals: [{ fact: 'running' }, true] }, value: true, reason: 'r' } };
  const b = { id: 'b', label: 'B', control: 'switch', forced: { when: { equals: [{ param: 'a' }, true] }, value: true, reason: 'r' } };
  for (const order of [[a, b], [b, a]]) {
    const checked = plugin(order);
    assert.ok(checked.ok);
    const d = (checked as any).declaration;
    assert.deepEqual(effective(d, freeze({ a: false, b: false }), { running: true }), { a: true, b: true });
    assert.deepEqual(effective(d, { a: false, b: false }, {}), { a: false, b: false });
    assert.equal(same(d, { a: false, b: false }, { a: true, b: true }, { running: true }), true);
    assert.deepEqual(runFields(d, { values: { a: false, b: false }, facts: { running: true } }).map(f => [f.id, f.value, f.forced]), order.map(p => [p.id, true, true]));
  }
});

test('Fullscreen without a saved preference follows the app\'s run defaults or its manifest fullscreen, as the base (F1)', () => {
  for (const d of [desktop, browser]) {
    const fullscreen = param(d, 'fullscreen');
    assert.equal(readParameter(fullscreen, { manifest: { plugins: { desktop: { fullscreen: true } } }, preferences: {} }), true, d.platform);
    assert.equal(readParameter(fullscreen, { manifest: { plugins: { desktop: { fullscreen: true } } }, preferences: { fullscreen: false } }), false, 'a saved choice wins');
    assert.equal(readParameter(fullscreen, { manifest: {}, preferences: {} }), false);
    assert.equal(readParameter(param(d, 'flat'), { manifest: { plugins: { desktop: { fullscreen: true } } }, preferences: {} }), false, 'only Fullscreen has the manifest fallback');
  }
});

// ---- Migration audit (task 3.6): literal answers copied from headset-inputs- and run-field-layout-browser ----
test('Headset Input combinations: the same fields in the Run tab and the Run dialog, stored as membership flags', () => {
  const inputs = param(HEADSET_DECLARATION, 'inputs');
  const rows: Array<[string[], string[], object]> = [
    [[], ['inputs'], { headset: { hands: false, controllers: false } }],
    [['hand'], ['inputs', 'handRay'], { headset: { controllers: false } }],
    [['controller'], ['inputs', 'controllerModels'], { headset: { hands: false } }],
    [['hand', 'controller'], ['inputs', 'handRay', 'controllerModels'], {}],
  ];
  for (const [chosen, ids, manifest] of rows) {
    const values = freeze({ ...runSnapshot(HEADSET_DECLARATION, {}).values, inputs: chosen });
    assert.deepEqual(runFields(HEADSET_DECLARATION, { values }).map(f => f.id), ids, `Run tab ${chosen}`);
    assert.deepEqual(runFields(HEADSET_DECLARATION, { values, dialog: true }).map(f => f.id), ids, `Run dialog ${chosen}`);
    assert.deepEqual(writeParameter(inputs, chosen, freeze({})).manifest, manifest, `stored ${chosen}`);
  }
});

test('Headset edits in the headset-inputs browser order store only what differs from the defaults', () => {
  const [inputs, ray, models] = ['inputs', 'handRay', 'controllerModels'].map(id => param(HEADSET_DECLARATION, id));
  const steps: Array<[any, unknown, object]> = [
    [inputs, ['hand'], { headset: { controllers: false } }],
    [inputs, ['hand', 'controller'], {}],
    [ray, true, { headset: { handRay: true } }],
    [inputs, ['controller'], { headset: { handRay: true, hands: false } }],
    [models, 'off', { headset: { handRay: true, hands: false, controllerModels: 'off' } }],
    [models, 'realistic', { headset: { handRay: true, hands: false } }],
  ];
  let manifest: object = freeze({});
  for (const [p, value, expected] of steps) { manifest = freeze(writeParameter(p, value, manifest).manifest); assert.deepEqual(manifest, expected, `${p.id} = ${JSON.stringify(value)}`); }
});
