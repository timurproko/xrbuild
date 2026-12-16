// Literal answers executed against main 587cc337's ACTUAL page seams before replacing consumers.
// This ordinary Node suite reads app.js; it is deliberately outside test:run-model's IO-free set.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as pageModel from '../ui/run-page-model.js';
import * as presetModel from '../ui/run-preset-model.js';
import * as runModel from '../ui/run-model.js';
import { resolveRun } from '../ui/run-resolver.js';
import { validateRunDeclaration } from '../ui/run-declaration.js';
import { runValues, sameRunValues, runPresetKind } from '../ui/run-presets.js';
import { headsetRunValues } from '../ui/headset-inputs.js';
import { logicalInputNames } from '../ui/provider-choice.js';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { BASELINE_CHIPS, BASELINE_PAGE_CHIPS, BASELINE_DISABLED_PROVIDER, BASELINE_RESET } from './fixtures/run-model-baseline.ts';

const source = await readFile(new URL('../ui/app.js', import.meta.url), 'utf8');
const between = (start: string, end: string) => {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `page seam ${start}`);
  return source.slice(a, b);
};
const seams = between('/** Run toggles', '/** Launch backend: what the running app reports') +
  between('// Run presets (workspace-wide)', '// The runtime\'s cursor styles') +
  between('const autoCursorFor =', '/**\n * The cursor itself');
const models = { ...pageModel, ...presetModel, ...runModel, runValues, sameRunValues, runPresetKind, headsetRunValues };

test('Run dispatch reads Perspective polarity and an untouchable fullscreen fallback without changing either switch', async () => {
  const switches = Object.freeze({ '#act-flat': Object.freeze({ checked: true, hasAttribute: (name: string) => name === 'data-run-inverted' }),
    '#act-dev': Object.freeze({ checked: true, hasAttribute: () => false }) });
  const requests: unknown[] = [];
  const io = { resolveRun, $: (id: keyof typeof switches) => switches[id], isPackagedHeadset: () => false,
    isHeadset: () => false, displayProviderOff: () => false, flatMode: () => true, devMode: () => false, fullscreenMode: () => false,
    resolvedDebug: () => ({ id: 'performance' }), runPin: () => null, projectUrl: (id: string) => `/projects/${id}`,
    startManagedRun: (_p: unknown, mode: string, flat: boolean, start: () => Promise<unknown>) => { requests.push([mode, flat]); return start(); },
    api: (...request: unknown[]) => { requests.push(request); } };
  const start = new Function('io', `const {${Object.keys(io)}}=io; ${between('function startProjectRun(', '/** Whether a project is built for a WebXR headset')}
    return startProjectRun;`)(io);
  await start({ id: 'app-id', canDev: true, entryExists: true, manifest: { display: 'stereo-panel' } });
  assert.deepEqual(requests, [['dev', false], ['POST', '/projects/app-id/run', { mode: 'dev', flat: false, fullscreen: true, monitor: 0, debugPreset: 'performance' }]]);
});

function fixture(manifest: any = { kind: 'app' }, options: any = {}) {
  const p: any = { id: 'app-id', manifest: structuredClone(manifest), entryExists: options.entryExists ?? true, canDev: options.canDev, runDefaults: options.runDefaults };
  const trace: any[] = [], prefs = new Map<string, string>(Object.entries(options.prefs ?? {}));
  let pending: any, settle!: () => void, reject!: (e: Error) => void;
  const saving = new Promise<void>((yes, no) => { settle = yes; reject = no; });
  const plugins: any = { platformRuns: { headset: HEADSET_DECLARATION }, platformRunOwners: { headset: { runPlatform: 'bundled:platform-headset/headset', builds: { target: 'webxr' } } }, providers: options.providers ?? [], disabled: options.disabled ?? [] };
  const io = {
    localStorage: { getItem: (key: string) => prefs.get(key) ?? null, setItem: (key: string, v: string) => { trace.push(['set', key, v]); prefs.set(key, v); }, removeItem: (key: string) => { trace.push(['remove', key]); prefs.delete(key); } },
    preferenceId: () => 'pref-id', platformChoiceOf: (m: any) => m.target === 'webxr' ? `webxr:${m.platform ?? ''}` : `host:${m.platform ?? ''}`,
    isHeadset: (m: any) => m?.target === 'webxr', isPackagedHeadset: (m: any) => m?.target === 'webxr' && !!m.platform,
    appInputs: (m: any) => logicalInputNames(m.inputs ?? ['mouse', 'keyboard', ...(m.input && m.input !== 'none' ? [m.input] : [])]),
    handsOffered: () => options.hands !== false, handsRunOnPlatform: () => options.hands !== false,
    offeredInputs: (_: any, m: any) => io.appInputs(m).filter((v: string) => options.hands !== false || v !== 'hand'),
    projectRunning: () => !!options.running, projectSurface: () => options.surface ?? 'display', buildsForHeadset: () => false,
    state: { projects: [p], archived: [], plugins, monitors: options.monitors ?? [], pluginsLoaded: options.loaded !== false, monitorsLoaded: options.loaded !== false, run: { phase: 'idle' } }, activity: { debug: { available: false } }, pluginsView: () => plugins,
    runPresetStore: () => ({ get: () => options.loadingPresets ? null : ({ presets: options.presets ?? [], revision: 'v1' }), ensure: async () => {} }),
    selected: () => null, esc: (s: any) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;'),
    field: (_label: string, _name: string, _value: string, opts: any) => opts.after ?? '', moreChipHtml: () => '', iconSvg: () => '',
    allProjects: () => [p], settingsWriter: {
      enqueue: (id: string, previous: any, next: any) => { pending = next; trace.push(['enqueue', id, structuredClone(previous), structuredClone(next)]); return saving; },
      overlay: () => pending,
    },
    renderDetail: () => trace.push(['render']), loadProjects: async () => { trace.push(['reload']); }, report: () => {},
  };
  const api = new Function('io', 'model', `const {${Object.keys(io)}}=io; const {${Object.keys(models)}}=model; ${seams}
    return { currentRunValues, applyRunValues, appRunOption, setAppRunOption, runPresetKey, appRunPreset, runPresetOptions, chooseRunPreset, projectRunView, autoCursorFor, runSettingsField };`)(io, models);
  return { p, api, trace, prefs, plugins, settle, reject };
}

for (const row of [
  { name: 'Desktop defaults', manifest: { kind: 'app' }, expected: { display: 'desktop', monitor: 0, inputs: ['mouse', 'keyboard'], fullscreen: false, flat: false } },
  { name: 'Browser retains display but snapshots monitor only', manifest: { kind: 'app', target: 'webxr', display: 'stereo-panel', plugins: { desktop: { monitor: '2' } }, inputs: ['hand', 'mouse'] }, hands: false, expected: { platform: 'browser', display: 'desktop', monitor: 2, inputs: ['mouse'], fullscreen: false, flat: false } },
  { name: 'Desktop legacy provider input and manifest fullscreen', manifest: { kind: 'app', input: 'tracker', plugins: { desktop: { fullscreen: true } } }, expected: { display: 'desktop', monitor: 0, inputs: ['mouse', 'keyboard', 'hand'], fullscreen: true, flat: false } },
  { name: 'disabled external provider snapshot is still fullscreen', manifest: BASELINE_DISABLED_PROVIDER.manifest, prefs: { 'panel.fullscreen.pref-id': '0' }, hands: false, expected: BASELINE_DISABLED_PROVIDER.current },
  { name: 'Headset ignores host values', manifest: { kind: 'app', target: 'webxr', platform: 'headset', inputs: ['mouse'], headset: { hands: false, handRay: true, controllerModels: 'off' } }, expected: { display: 'desktop', monitor: 0, inputs: ['controller'], fullscreen: false, flat: false, headset: { hands: false, controllers: true, handRay: true, controllerModels: 'off' } } },
]) test(`literal page snapshot: ${row.name}`, () => {
  const f = fixture(row.manifest, row);
  if (row.name.startsWith('disabled')) f.plugins.disabled = [{ role: 'display', name: 'sr-display' }];
  assert.deepEqual(f.api.currentRunValues(f.p), row.expected);
  assert.deepEqual(f.trace, [], 'ordinary reads never write');
});

test('an unbuilt app forces Dev server without reporting a missing or explicitly off choice as saved on', () => {
  for (const saved of [undefined, false]) {
    const prefs = saved === undefined ? {} : { 'panel.dev.pref-id': '0' };
    const f = fixture({ kind: 'app' }, { entryExists: false, canDev: true, prefs });
    const view = f.api.projectRunView(f.p);
    assert.equal(view.saved.dev, saved);
    assert.equal(Object.hasOwn(view.saved, 'dev'), saved !== undefined);
    assert.equal(view.snapshot.effective.dev, true);
    assert.equal(view.forced.dev, true);
    assert.deepEqual(f.trace, [], 'resolving the forced value never writes the preference');
    f.p.entryExists = true;
    assert.equal(f.api.projectRunView(f.p).snapshot.effective.dev, false);
  }
});

test('literal selected-preset suffixes and current/legacy preference precedence, copying only the selected legacy alias', () => {
  for (const [manifest, key] of [[{}, 'panel.runPreset.pref-id'], [{ target: 'webxr' }, 'panel.runPreset.pref-id.browser'], [{ target: 'webxr', platform: 'headset' }, 'panel.runPreset.pref-id.headset']] as any) {
    const f = fixture(manifest); assert.equal(f.api.runPresetKey(f.p), key); assert.deepEqual(f.trace, []);
  }
  for (const [prefs, expected, writes] of [
    [{}, undefined, []],
    [{ 'panel.flat.pref-id': '0', 'panel.flat.app-id': '1' }, false, []],
    [{ 'panel.flat.app-id': '0', 'panel.flat.app-id.host:': '1' }, false, [['set', 'panel.flat.pref-id', '0']]],
    [{ 'panel.flat.app-id.host:': '1' }, true, [['set', 'panel.flat.pref-id', '1']]],
  ] as any) {
    const f = fixture({}, { prefs }); assert.equal(f.api.appRunOption('flat', f.p), expected); assert.deepEqual(f.trace, writes);
    f.trace.length = 0; f.api.appRunOption('flat', f.p); assert.deepEqual(f.trace, [], 'legacy copies only once');
  }
});

test('literal reset defaults and manifest fullscreen fallback with explicit false winning', () => {
  for (const [manifest, expected] of [[{}, BASELINE_RESET.desktop], [{ target: 'webxr' }, BASELINE_RESET.browser], [{ target: 'webxr', platform: 'headset' }, BASELINE_RESET.headset]] as any) {
    const f = fixture(manifest);
    // The old page's unused callback is removed after migration; the same menu reset is model-owned on main already.
    const opts = f.api.runPresetOptions(f.p.id);
    const context = opts.context?.();
    const defaults = opts.defaults ? opts.defaults() : presetModel.presetRecord(context.entry, presetModel.resetValues(context.entry, { runDefaults: f.p.runDefaults }));
    assert.deepEqual(defaults, expected);
  }
  const f = fixture({ plugins: { desktop: { fullscreen: true } } }, { prefs: { 'panel.fullscreen.pref-id': '0' }, runDefaults: { fullscreen: true, flat: true } });
  assert.deepEqual(f.api.currentRunValues(f.p), { display: 'desktop', monitor: 0, inputs: ['mouse', 'keyboard'], fullscreen: false, flat: true });
  const opts = f.api.runPresetOptions(f.p.id), ctx = opts.context?.();
  assert.deepEqual(opts.defaults ? opts.defaults() : presetModel.presetRecord(ctx.entry, presetModel.resetValues(ctx.entry, { runDefaults: f.p.runDefaults })), BASELINE_RESET.desktopWithRunDefaults);
});

for (const row of [
  { name: 'Desktop retains hidden Hands and siblings', manifest: { kind: 'app', input: 'tracker', plugins: { desktop: { fullscreen: true, keep: 7 }, other: { keep: true } } }, hands: false, values: { display: 'stereo-panel', monitor: 2, inputs: ['keyboard'], fullscreen: false, flat: true }, expected: { kind: 'app', display: 'stereo-panel', inputs: ['keyboard', 'hand'], plugins: { desktop: { fullscreen: true, keep: 7, monitor: 2 }, other: { keep: true } } }, writes: [['set', 'panel.fullscreen.pref-id', '0'], ['set', 'panel.flat.pref-id', '1']] },
  { name: 'Browser never overwrites host display', manifest: { kind: 'app', target: 'webxr', display: 'stereo-panel', inputs: ['hand'] }, hands: false, values: { platform: 'browser', display: 'desktop', monitor: 1, inputs: [], fullscreen: true, flat: false }, expected: { kind: 'app', target: 'webxr', display: 'stereo-panel', inputs: ['hand'], plugins: { desktop: { monitor: 1 } } }, writes: [['set', 'panel.fullscreen.pref-id', '1'], ['set', 'panel.flat.pref-id', '0']] },
  { name: 'Headset writes explicit defaults and keeps siblings', manifest: { kind: 'app', target: 'webxr', platform: 'headset', inputs: ['mouse'], headset: { extra: 'keep' } }, values: BASELINE_RESET.headset, expected: { kind: 'app', target: 'webxr', platform: 'headset', inputs: ['mouse'], headset: { extra: 'keep', hands: true, controllers: true, handRay: false, controllerModels: 'realistic' } }, writes: [] },
]) test(`literal page application and timing: ${row.name}`, async () => {
  const f = fixture(row.manifest, row), previous = structuredClone(f.p.manifest);
  const applying = f.api.applyRunValues(f.p.id, row.values);
  assert.deepEqual(f.trace, [...row.writes, ['enqueue', 'app-id', previous, row.expected], ['render']]);
  assert.deepEqual(f.p.manifest, row.expected);
  f.settle(); await applying;
  assert.deepEqual(f.trace.at(-1), ['reload']);
});

test('literal failure: choose happens before apply, failed save keeps preference and remembered origin, without reload', async () => {
  const preset = { id: 'saved', name: 'Saved', display: 'desktop', monitor: 0, inputs: [], fullscreen: true, flat: true };
  const f = fixture({}, { presets: [preset] });
  const applying = f.api.chooseRunPreset(f.p.id, preset.id);
  assert.deepEqual(f.trace.slice(0, 3), [['set', 'panel.runPreset.pref-id', 'saved'], ['set', 'panel.fullscreen.pref-id', '1'], ['set', 'panel.flat.pref-id', '1']]);
  f.reject(new Error('save refused')); await assert.rejects(applying, /save refused/);
  assert.equal(f.prefs.get('panel.runPreset.pref-id'), 'saved');
  assert.equal(f.trace.some(row => row[0] === 'reload'), false);
});

test('literal wrong-owner and running refusals happen before any write, even with legacy-only preferences', async () => {
  const f = fixture({ target: 'webxr' }, { prefs: { 'panel.fullscreen.app-id': '1', 'panel.flat.app-id.webxr:': '1' } });
  const before = structuredClone(f.p.manifest), prefs = [...f.prefs];
  await assert.rejects(f.api.applyRunValues(f.p.id, BASELINE_RESET.desktop), /^Error: Choose a Run preset for the selected platform$/);
  assert.deepEqual(f.trace, []);
  assert.deepEqual(f.p.manifest, before);
  assert.deepEqual([...f.prefs], prefs);
  const running = fixture({}, { running: true });
  await assert.rejects(running.api.applyRunValues(running.p.id, BASELINE_RESET.desktop), /^Error: Stop the app to change its Run values$/);
  assert.deepEqual(running.trace, []);
});

test('the actual page binds a plugin preset to its served owner, not the legacy Headset or another owner', async () => {
  const checked = validateRunDeclaration({ version: 1, platform: 'visor', presets: { kind: 'visor' }, parameters: [{ id: 'flat', label: '2D', control: 'switch', default: false }], tabs: [] });
  assert.ok(checked.ok);
  const preset = { id: 'plugin', name: 'Plugin', runPlatform: 'workspace:packager/visor', parameters: { flat: true } };
  const f = fixture({ kind: 'app', target: 'webxr', platform: 'visor', plugins: { other: { keep: true } } }, { presets: [preset] });
  f.plugins.platformRuns.visor = checked.declaration;
  f.plugins.platformRunOwners.visor = { runPlatform: 'workspace:packager/visor', builds: { target: 'webxr' } };
  assert.equal(f.api.runPresetKey(f.p), 'panel.runPreset.pref-id.visor');
  assert.deepEqual(f.api.currentRunValues(f.p), { runPlatform: 'workspace:packager/visor', parameters: { flat: false } });
  const applying = f.api.chooseRunPreset(f.p.id, preset.id);
  assert.deepEqual(f.p.manifest, { kind: 'app', target: 'webxr', platform: 'visor', plugins: { other: { keep: true }, visor: { run: { flat: true } } } });
  assert.deepEqual(f.api.appRunPreset(f.p), preset);
  f.settle(); await applying;
  const before = structuredClone(f.p.manifest), length = f.trace.length;
  await assert.rejects(f.api.applyRunValues(f.p.id, { ...preset, runPlatform: 'workspace:other/visor' }), /Choose a Run preset for the selected platform/);
  assert.deepEqual(f.p.manifest, before); assert.equal(f.trace.length, length);
});

// Read rendered chip spans from the ACTUAL page seam, not a second chip renderer or model-derived expectation.
const chips = (f: ReturnType<typeof fixture>) => [...f.api.runSettingsField(f.p).matchAll(/<span class="state neutral">(.*?)<\/span>/g)].map((m: RegExpMatchArray) => m[1]);
for (const row of BASELINE_CHIPS) test(`literal page chips: ${row.platform} ${row.chips.join(' / ')}`, () => {
  const v: any = row.values;
  const manifest = { kind: 'app', ...(row.platform !== 'desktop' ? { target: 'webxr' } : {}), ...(row.platform === 'headset' ? { platform: 'headset', headset: v.headset } : { display: v.display, inputs: v.inputs, plugins: { desktop: { monitor: v.monitor } } }) };
  const f = fixture(manifest, { prefs: { 'panel.fullscreen.pref-id': v.fullscreen ? '1' : '0', 'panel.flat.pref-id': v.flat ? '1' : '0' } });
  assert.deepEqual(chips(f), row.chips);
});
for (const row of BASELINE_PAGE_CHIPS) test(`literal page chip context: ${row.name}`, () => {
  for (const loadingPresets of [false, true]) {
    const f = fixture({ kind: 'app', ...row.manifest }, { ...row, loadingPresets });
    assert.deepEqual(chips(f), row.chips, `presets loading=${loadingPresets}`);
  }
});
test('actual page keeps an uncached prototype-named display ID, while own cached names still win', () => {
  const uncached = fixture({ display: 'constructor' });
  assert.deepEqual(chips(uncached), ['constructor', 'Mouse, Keyboard', 'Fullscreen', '3D']);
  assert.deepEqual(uncached.trace, []);
  const cached = fixture({ display: 'constructor' }, { prefs: { 'panel.displayLabel.constructor': 'Saved screen' } });
  assert.deepEqual(chips(cached), ['Saved screen', 'Mouse, Keyboard', 'Fullscreen', '3D']);
});

test('literal provider label cache: remember a known name, then keep it while providers load', () => {
  const f = fixture({ display: 'stereo-panel' }, { providers: [{ role: 'display', name: 'stereo-panel', screenName: 'Wall', displayMode: '3D' }] });
  assert.deepEqual(chips(f), ['Wall', 'Mouse, Keyboard', 'Fullscreen', '3D']);
  assert.deepEqual(f.trace, [['set', 'panel.displayLabel.stereo-panel', 'Wall']]);
  f.plugins.providers = [];
  assert.deepEqual(chips(f), ['Wall', 'Mouse, Keyboard', 'Fullscreen', '3D']);
});

test('Auto cursor preview uses backend model values, not an owner-qualified preset or similarly named plugin parameter', () => {
  const checked = validateRunDeclaration({ version: 1, platform: 'visor', presets: { kind: 'visor' }, parameters: [{ id: 'flat', label: 'Plugin flag', control: 'switch', default: true }], tabs: [{ feature: 'mouse' }] });
  assert.ok(checked.ok);
  for (const [platform, display, flat, expected] of [
    [undefined, 'desktop', false, 'system'], [undefined, 'stereo-panel', false, 'arrow'], [undefined, 'stereo-panel', true, 'system'],
    ['visor', 'desktop', false, 'system'], ['visor', 'stereo-panel', false, 'arrow'], ['visor', 'stereo-panel', true, 'system'],
  ] as const) {
    const f = fixture({ kind: 'app', platform, display, inputs: ['mouse'] }, { prefs: { 'panel.flat.pref-id': flat ? '1' : '0' } });
    f.plugins.platformRuns.visor = checked.declaration;
    f.plugins.platformRunOwners.visor = { runPlatform: 'workspace:packager/visor', builds: { target: 'host' } };
    if (platform) assert.deepEqual(f.api.currentRunValues(f.p), { runPlatform: 'workspace:packager/visor', parameters: { flat: true } });
    assert.equal(f.api.autoCursorFor(f.p), expected, `${platform ?? 'Desktop'} ${display} flat=${flat}`);
  }
});

test('literal selected/Custom comparison: sets, forced fullscreen and Dev server exclusion', () => {
  const preset = { id: 'saved', name: 'Saved', display: 'stereo-panel', monitor: 0, inputs: ['keyboard', 'mouse'], fullscreen: false, flat: false };
  const f = fixture({ display: 'stereo-panel' }, { presets: [preset], prefs: { 'panel.runPreset.pref-id': 'saved', 'panel.dev.pref-id': '1' } });
  assert.deepEqual(f.api.appRunPreset(f.p), preset);
  f.p.manifest.inputs = []; assert.equal(f.api.appRunPreset(f.p), null);
});
