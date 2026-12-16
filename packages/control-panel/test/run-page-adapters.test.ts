// The page's own Run seams, evaluated from app.js over a small page: what it reads from the saved Run settings, the chips it
// renders, and what a start sends. This ordinary Node suite reads app.js; it is deliberately outside test:run-model's set.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as pageModel from '../ui/run-page-model.js';
import * as presetModel from '../ui/run-preset-model.js';
import * as runModel from '../ui/run-model.js';
import { validateRunDeclaration } from '../ui/run-declaration.js';
import { runPlatformOn } from '../ui/portable-run-adapter.js';
import { logicalInputNames } from '../ui/provider-choice.js';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { BASELINE_CHIPS, BASELINE_PAGE_CHIPS, BASELINE_DISABLED_PROVIDER } from './fixtures/run-model-baseline.ts';

const source = await readFile(new URL('../ui/app.js', import.meta.url), 'utf8');
const between = (start: string, end: string) => {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `page seam ${start}`);
  return source.slice(a, b);
};
const seams = between('/** Dev server is how this browser', '/** Launch backend: what the running app reports') +
  between('/**\n * Whether the fields Run shows', '// The runtime\'s cursor styles') +
  between('const autoCursorFor =', '/**\n * The cursor itself');
const models = { ...pageModel, ...presetModel, ...runModel, runPlatformOn };

/** The start seam over recorded requests: `saved` is what the app runs on, whatever tab the page shows. */
function starter(saved: string, options: any = {}) {
  const requests: unknown[] = [], receipt = { platform: saved, revision: 'r7' };
  const io = { platformFlow: { settled: async () => { requests.push('settled'); } }, runSettings: { ensure: async () => ({ platform: saved }) },
    withRunReceipt: async (_id: string, send: (receipt: unknown) => unknown) => send(receipt), presentProject: (p: any, surface: string) => { assert.equal(surface, 'display'); return p; },
    flatMode: () => !!options.flat, devMode: () => !!options.dev, runPin: () => options.pin ?? null, projectUrl: (id: string) => `/projects/${id}`,
    previewTokenKey: () => 'token-key', sessionStorage: { setItem: (key: string, value: string) => requests.push([key, value]) }, crypto: { randomUUID: () => 'token' },
    startManagedRun: (_p: unknown, mode: string, flat: boolean, start: () => Promise<unknown>) => { requests.push([mode, flat]); return start(); },
    api: async (...request: unknown[]) => { requests.push(request); } };
  const start = new Function('io', `const {${Object.keys(io)}}=io; ${between('async function startProjectRun(', '/** Whether a project is built for a WebXR headset')}
    return startProjectRun;`)(io);
  return { requests, receipt, start: (project: any = {}, ...rest: unknown[]) => start({ id: 'app-id', canDev: true, entryExists: true, manifest: {}, ...project }, ...rest) };
}

test('a start sends the receipt of the saved settings and how it is started, never the values', async () => {
  const desktop = starter('desktop', { dev: true, flat: true });
  await desktop.start();
  assert.deepEqual(desktop.requests, ['settled', ['dev', true], ['POST', '/projects/app-id/run', { receipt: desktop.receipt, mode: 'dev' }]]);
  const pinned = starter('desktop', { pin: { surface: 'build', choice: 'host:station' } });
  await pinned.start({ canDev: false }, true);
  assert.deepEqual(pinned.requests.at(-1), ['POST', '/projects/app-id/run', { receipt: pinned.receipt, mode: 'built', handTimeline: true, versionFrom: 'host:station' }]);
  const browser = starter('browser');
  await browser.start({ entryExists: false });
  assert.deepEqual(browser.requests.slice(1), [['dev', false], ['POST', '/projects/app-id/preview', { receipt: browser.receipt, mode: 'dev', token: 'token' }], ['token-key', 'token']]);
});
test('an app on Headset starts nothing', async () => {
  const headset = starter('headset');
  await assert.rejects(headset.start(), /Running on a headset is not supported yet/);
  assert.deepEqual(headset.requests, ['settled']);
});

/** `prefs` are this browser's; `panel.fullscreen/flat` ones stand for the app's saved choices. A numeric monitor is the saved screen. */
function fixture(manifest: any = { kind: 'app' }, options: any = {}) {
  const prefs = new Map<string, string>(Object.entries(options.prefs ?? {})), saved = (name: string) => { const value = prefs.get(`panel.${name}.pref-id`); prefs.delete(`panel.${name}.pref-id`); return value === undefined ? undefined : value === '1'; };
  const p: any = { id: 'app-id', manifest: structuredClone(manifest), entryExists: options.entryExists ?? true, canDev: options.canDev, runShown: true, runChoices: { fullscreen: saved('fullscreen'), flat: saved('flat') } };
  const trace: any[] = [], fields: string[] = [], number = Number(manifest.plugins?.desktop?.monitor ?? 0);
  const monitors = (options.monitors ?? []).map((screen: any) => ({ ...screen, option: screen.primary ? 'primary' : `handle-${screen.index}`, slots: [`slot:${screen.index}`] }));
  const view = options.view ?? { platform: 'desktop', presets: options.presets ?? [], choice: options.choice ?? { kind: 'custom' }, values: { general: number ? { monitor: `slot:${number}` } : {} }, monitor: { label: `Monitor ${number + 1}` } };
  const plugins: any = { platformRuns: { headset: HEADSET_DECLARATION }, platformRunOwners: { headset: { runPlatform: 'bundled:platform-headset/headset', builds: { target: 'webxr' } } }, providers: options.providers ?? [], disabled: options.disabled ?? [] };
  const io = {
    localStorage: { getItem: (key: string) => prefs.get(key) ?? null, setItem: (key: string, v: string) => { trace.push(['set', key, v]); prefs.set(key, v); } },
    preferenceId: () => 'pref-id', platformChoiceOf: (m: any) => m.target === 'webxr' ? `webxr:${m.platform ?? ''}` : `host:${m.platform ?? ''}`,
    isHeadset: (m: any) => m?.target === 'webxr', isPackagedHeadset: (m: any) => m?.target === 'webxr' && !!m.platform,
    appInputs: (m: any) => logicalInputNames(m.inputs ?? ['mouse', 'keyboard', ...(m.input && m.input !== 'none' ? [m.input] : [])]),
    handsOffered: () => options.hands !== false, handsRunOnPlatform: () => options.hands !== false,
    offeredInputs: (_: any, m: any) => io.appInputs(m).filter((v: string) => options.hands !== false || v !== 'hand'),
    projectRunning: () => !!options.running, projectSurface: () => options.surface ?? 'display', buildsForHeadset: () => false,
    state: { projects: [p], archived: [], plugins, monitors, pluginsLoaded: options.loaded !== false, monitorsLoaded: options.loaded !== false, run: { phase: 'idle' } }, activity: { debug: { available: false } }, pluginsView: () => plugins,
    runSettings: { view: () => options.loadingSettings ? null : view, problem: () => null },
    selected: () => null, esc: (s: any) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;'),
    field: (_label: string, _name: string, value: string, opts: any) => { fields.push(value); return opts.after ?? ''; }, moreChipHtml: () => '', iconSvg: () => '',
    renderDetail: () => trace.push(['render']), report: () => {},
  };
  const api = new Function('io', 'model', `const {${Object.keys(io)}}=io; const {${Object.keys(models)}}=model; ${seams}
    return { currentRunValues, devPreference, appRunPreset, projectRunView, pickedMonitor, autoCursorFor, runSettingsField };`)(io, models);
  return { p, api, trace, fields, prefs, plugins };
}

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

test('Dev server is this browser\'s own choice: an older key is read once and kept under the app\'s', () => {
  for (const [prefs, expected, writes] of [
    [{}, undefined, []],
    [{ 'panel.dev.pref-id': '0', 'panel.dev.app-id': '1' }, false, []],
    [{ 'panel.dev.app-id': '1' }, true, [['set', 'panel.dev.pref-id', '1']]],
  ] as any) {
    const f = fixture({}, { prefs }); assert.equal(f.api.devPreference(f.p), expected); assert.deepEqual(f.trace, writes);
    f.trace.length = 0; f.api.devPreference(f.p); assert.deepEqual(f.trace, [], 'copied only once');
  }
});

test('the switches are the app\'s saved ones; what this browser kept before is not read', () => {
  const f = fixture({ kind: 'app' }, { prefs: { 'panel.flat.app-id': '1', 'panel.fullscreen.app-id.host:': '1' } });
  const { effective } = f.api.projectRunView(f.p).snapshot;
  assert.deepEqual([effective.flat, effective.fullscreen], [false, false]);
  f.p.runChoices = { flat: true, fullscreen: true };
  const next = f.api.projectRunView(f.p).snapshot.effective;
  assert.deepEqual([next.flat, next.fullscreen], [true, true]);
  assert.deepEqual(f.trace, [], 'reading writes nothing');
});

test('the saved screen: by what choosing it sends while it is connected, by its name once it is gone', () => {
  const monitors = [{ index: 0, name: 'Main', primary: true }, { index: 2, name: 'Work screen' }];
  assert.deepEqual(fixture({ kind: 'app' }, { monitors }).api.pickedMonitor({ id: 'app-id', runShown: true }), { option: 'primary' });
  const second = { kind: 'app', plugins: { desktop: { monitor: 2 } } };
  assert.deepEqual(fixture(second, { monitors }).api.pickedMonitor({ id: 'app-id', runShown: true }), { option: 'handle-2' });
  assert.deepEqual(fixture(second, { monitors: monitors.slice(0, 1) }).api.pickedMonitor({ id: 'app-id', runShown: true }), { option: 'slot:2', label: 'Monitor 3' });
  assert.deepEqual(fixture(second, { monitors, view: { pendingMonitor: 'handle-9', values: {} } }).api.pickedMonitor({ id: 'app-id', runShown: true }), { option: 'handle-9' }, 'a screen just chosen shows before it is saved');
});

test('RUN names the preset the panel matched, and Custom for another platform\'s values', () => {
  const presets = [{ id: 'saved', name: 'Saved', values: {} }], choice = { kind: 'preset', id: 'saved', name: 'Saved' };
  const f = fixture({ kind: 'app' }, { presets, choice });
  assert.deepEqual(f.api.appRunPreset(f.p), choice);
  f.api.runSettingsField(f.p); assert.deepEqual(f.fields, ['saved']);
  f.p.runShown = false; assert.equal(f.api.appRunPreset(f.p), null);
});

// Read rendered chip spans from the ACTUAL page seam, not a second chip renderer or model-derived expectation.
const chips = (f: ReturnType<typeof fixture>): string[] => [...f.api.runSettingsField(f.p).matchAll(/<span class="state neutral">(.*?)<\/span>/g)].map((m: RegExpMatchArray) => m[1]);
for (const row of BASELINE_CHIPS) test(`literal page chips: ${row.platform} ${row.chips.join(' / ')}`, () => {
  const v: any = row.values;
  const manifest = { kind: 'app', ...(row.platform !== 'desktop' ? { target: 'webxr' } : {}), ...(row.platform === 'headset' ? { platform: 'headset', headset: v.headset } : { display: v.display, inputs: v.inputs, plugins: { desktop: { monitor: v.monitor } } }) };
  const f = fixture(manifest, { prefs: { 'panel.fullscreen.pref-id': v.fullscreen ? '1' : '0', 'panel.flat.pref-id': v.flat ? '1' : '0' } });
  assert.deepEqual(chips(f), row.chips);
});
for (const row of BASELINE_PAGE_CHIPS) test(`literal page chip context: ${row.name}`, () => {
  for (const loadingSettings of [false, true]) {
    const f = fixture({ kind: 'app', ...row.manifest }, { ...(row as any), loadingSettings });
    // Which screen was chosen is known once the app's settings are read; one that is gone says so.
    const screen = !!Number((row.manifest as any).plugins?.desktop?.monitor), [first, ...rest] = row.chips;
    const missing = /missing/.test(row.name);
    const expected = !screen ? row.chips : [loadingSettings ? 'Primary monitor' : missing && row.loaded !== false ? `${first} (not available)` : first, ...rest];
    if (loadingSettings && screen) assert.deepEqual(chips(f).slice(1), rest); else assert.deepEqual(chips(f), expected, `settings loading=${loadingSettings}`);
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
