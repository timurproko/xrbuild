// Pure Run value bindings and preset records through declarations. Inputs are frozen to catch mutation; expected
// answers are literal base behavior (test/fixtures/run-model-baseline.ts), never computed by the model under test.
import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILTIN_RUN_DECLARATIONS } from '../ui/platform-declarations.js';
import { classifyRecord, sameParameterValue, readParameter, recordOf, runRegistry, sameValues, setPath, valuesOfRecord, writeParameter, defaultValue } from '../ui/run-model.js';
import { validateRunDeclaration } from '../ui/run-declaration.js';
import { HEADSET_DECLARATION, headsetRegistry } from './fixtures/headset-run-declaration.ts';
import { BASELINE_RECORDS, BASELINE_RESET, BASELINE_SAME } from './fixtures/run-model-baseline.ts';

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
  assert.equal(kind(withHeadset, { ...BASELINE_RECORDS.headset, platform: 'browser' }), 'headset!Run preset platform is invalid');
  assert.equal(kind(builtins, { runPlatform: 'workspace:visor/visor', parameters: {} }), 'unavailable:platform workspace:visor/visor is unavailable');
  assert.throws(() => valuesOfRecord(withHeadset.byKind('headset')!, { ...BASELINE_RECORDS.headset, headset: { startMode: 'framed' } }), /Run preset headset settings are invalid/);
  assert.throws(() => valuesOfRecord(withHeadset.byKind('headset')!, { ...BASELINE_RECORDS.headset, inputs: ['controller'] }), /Run preset headset inputs do not match its settings/);
  assert.throws(() => valuesOfRecord(builtins.byKind('browser')!, { ...BASELINE_RECORDS.browser, display: 'sr-display' }), /Run preset display is invalid/);
});

test('Custom comparison follows each declaration and ignores development-only values', () => {
  const registry = headsetRegistry();
  // In-memory values (not stored records) may carry a monitor as text: compared as a number.
  assert.equal(sameParameterValue(param(desktop, 'display'), { display: 'desktop', monitor: 1 }, { display: 'desktop', monitor: '1' }), true);
  // Headset values hold no host fields at all, so host fields cannot make a Headset preset Custom.
  assert.deepEqual(Object.keys(valuesOfRecord(registry.byKind('headset')!, BASELINE_RESET.headset)), ['inputs', 'controllerModels', 'handRay']);
  for (const { name, a, b, same } of BASELINE_SAME.filter(c => !['monitor compares as a number', 'Headset ignores the constant host fields'].includes(c.name))) {
    const fa = classifyRecord(registry, a), fb = classifyRecord(registry, b);
    if (!('entry' in fa) || !('entry' in fb)) { assert.fail(name); continue; }
    if (fa.entry !== fb.entry) { assert.equal(same, false, name); continue; }
    assert.equal(sameValues(fa.entry.declaration, valuesOfRecord(fa.entry, a), valuesOfRecord(fb.entry, b)), same, name);
  }
});
