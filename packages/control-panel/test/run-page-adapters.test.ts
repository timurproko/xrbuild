// The page's own Run seams, evaluated from app.js over a small page: what it reads from the saved Run settings, the chips it
// renders, and what a start sends. This ordinary Node suite reads app.js; it is deliberately outside test:run-model's set.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as pageModel from '../ui/shared/models/run-page-model.ts';
import * as runModel from '../ui/shared/models/run-model.ts';
import * as renderSettings from '../ui/shared/models/render-settings.ts';
import { validateRunDeclaration } from '../ui/shared/models/run-declaration.js';
import { runPlatformOn } from '../ui/shared/models/portable-run-adapter.ts';
import { logicalInputNames } from '../ui/shared/models/provider-choice.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { appCode } from './app-source.ts';

const source = await appCode();
const between = (start: string, end: string) => {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `page seam ${start}`);
  return source.slice(a, b);
};
const seams = between('/** Dev server is how this browser', '/** Launch backend: what the running app reports') +
  between('/**\n * Whether the fields Run shows', '// The runtime\'s cursor styles') +
  between('const autoCursorFor =', '/**\n * Whether the Build tab packages');
const models = { ...pageModel, ...runModel, ...renderSettings, runPlatformOn };

/** The start seam over recorded requests: `saved` is what the app runs on, whatever tab the page shows. */
function starter(saved: string, options: any = {}) {
  const requests: unknown[] = [], receipt = { platform: saved, revision: 'r7' };
  const io = { platformFlow: { settled: async () => { requests.push('settled'); } }, runSettings: { ensure: async () => ({ platform: saved }) },
    withRunReceipt: async (_id: string, send: (receipt: unknown) => unknown) => send(receipt), presentProject: (p: any, surface: string) => { assert.equal(surface, 'display'); return p; },
    flatMode: () => !!options.flat, devMode: () => !!options.dev, runPin: () => options.pin ?? null, projectUrl: (id: string) => `/projects/${id}`,
    assertPressLive: () => undefined, previewTokenKey: () => 'token-key', sessionStorage: { setItem: (key: string, value: string) => requests.push([key, value]) }, crypto: { randomUUID: () => 'token' }, headsetConnection: () => options.connection ?? 'cable',
    startManagedRun: (_p: unknown, mode: string, flat: boolean, start: () => Promise<unknown>) => { requests.push([mode, flat]); return start(); },
    api: async (...request: unknown[]) => { requests.push(request); } };
  const start = new Function('io', `const {${Object.keys(io)}}=io; ${between('async function startProjectRun(', '/** Whether a project is built for a WebXR headset')}
    return startProjectRun;`)(io);
  return { requests, receipt, start: (project: object = {}) => start({ id: 'app-id', canDev: true, entryExists: true, manifest: {}, ...project }) };
}

/** Start's Headset Hands blocker over a served project whose Run and Build views disagree. */
function blocker(views: { run?: any; build?: any }) {
  const io = { handsProblem: (view: any) => view?.problems?.find((problem: any) => problem.field === 'hand')?.message ?? null,
    presentProject: (p: any, surface: string) => { assert.equal(surface, 'display'); return p; } };
  const fn = new Function('io', `const {${Object.keys(io)}}=io; ${between('const headsetRunBlocker =', '/**\n * Why Start cannot run')}
    return headsetRunBlocker;`)(io);
  return fn({ served: { runSettingsView: views.run, buildSettingsView: views.build } });
}
// Source: review of the Hands blocker: Start launches the Run view, so its message is the Run view's, whichever tab is shown.
test('Start shows the Run view\'s own Hands problem, never the Build view\'s', () => {
  const run = { problems: [{ field: 'hand', message: 'Hands preset store is invalid; review config/hands/presets.json' }] };
  assert.equal(blocker({ run, build: { problems: [{ field: 'hand', message: 'Selected Hands preset (not available): it was deleted' }] } }), run.problems[0].message);
  assert.equal(blocker({ run: { problems: [] }, build: { problems: [{ field: 'hand', message: 'Selected Hands preset (not available): it was deleted' }] } }), null);
  assert.equal(blocker({ run: { problems: [{ field: 'platform', message: 'Headset is not available' }] } }), null, 'only a Hands problem blocks this way');
});

// XR2-211 removes diagnostic capture from ordinary Start; the explicit capture API has its own tests.
test('a start sends the receipt and launch mode without settings values or diagnostic capture', async () => {
  const desktop = starter('desktop', { dev: true, flat: true });
  await desktop.start();
  assert.deepEqual(desktop.requests, ['settled', ['dev', true], ['POST', '/projects/app-id/run', { receipt: desktop.receipt, mode: 'dev' }]]);
  const pinned = starter('desktop', { pin: { surface: 'build', choice: 'host:station' } });
  await pinned.start({ canDev: false });
  assert.deepEqual(pinned.requests.at(-1), ['POST', '/projects/app-id/run', { receipt: pinned.receipt, mode: 'built', versionFrom: 'host:station' }]);
  const browser = starter('browser');
  await browser.start({ entryExists: false });
  assert.deepEqual(browser.requests.slice(1), [['dev', false], ['POST', '/projects/app-id/preview', { receipt: browser.receipt, mode: 'dev', token: 'token' }], ['token-key', 'token']]);
});
test('an app on Headset starts on the chosen connection, from source when Dev server is on', async () => {
  const cable = starter('headset', { dev: true });
  await cable.start();
  assert.deepEqual(cable.requests.slice(1, 2), [['dev', false]]);
  for (const [run, mode, connection] of [[cable, 'dev', 'cable'], [starter('headset', { connection: 'wifi' }), 'built', 'wifi']] as const) {
    if (run !== cable) await run.start();
    const [method, route, { clickedAt, sentAt, clientSteps, ...body }] = run.requests.at(-2)!;
    assert.deepEqual([method, route, body], ['POST', '/projects/app-id/headset-run', { receipt: run.receipt, mode, token: 'token', connection }]);
    assert.ok(Number.isFinite(clickedAt) && sentAt >= clickedAt);
    assert.equal(clientSteps.length, 4);
    assert.ok(clientSteps.every((ms: number) => Number.isInteger(ms) && ms >= 0));
    assert.deepEqual(run.requests.at(-1), ['token-key', 'token']);
  }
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
    projectRunning: () => !!options.running, headsetRunning: () => !!options.headsetRunning, projectSurface: () => options.surface ?? 'display', buildsForHeadset: () => false,
    state: { projects: [p], archived: [], plugins, monitors, pluginsLoaded: options.loaded !== false, monitorsLoaded: options.loaded !== false, run: { phase: 'idle' } }, activity: { debug: { available: false } }, pluginsView: () => plugins, settledPluginsView: () => plugins, pluginsRebuilding: () => !!options.rebuilding,
    shownSettings: () => ({ view: () => options.loadingSettings ? null : view, problem: () => null }),
    selected: () => null, esc: (s: any) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;'),
    field: (_label: string, _name: string, value: string, opts: any) => { fields.push(value); return opts.after ?? ''; }, moreChipHtml: () => '', iconSvg: () => '',
    renderDetail: () => trace.push(['render']), report: () => {},
  };
  const api = new Function('io', 'model', `const {${Object.keys(io)}}=io; const {${Object.keys(models)}}=model; ${seams}
    return { devPreference, projectRunView, pickedMonitor, autoCursorFor };`)(io, models);
  p.runSettingsView = view;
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
  const picked = (f: ReturnType<typeof fixture>) => f.api.pickedMonitor(f.p);
  assert.deepEqual(picked(fixture({ kind: 'app' }, { monitors })), { option: 'primary' });
  const second = { kind: 'app', plugins: { desktop: { monitor: 2 } } };
  assert.deepEqual(picked(fixture(second, { monitors })), { option: 'handle-2' });
  assert.deepEqual(picked(fixture(second, { monitors: monitors.slice(0, 1) })), { option: 'slot:2', label: 'Monitor 3' });
  assert.deepEqual(picked(fixture(second, { monitors, view: { pendingMonitor: 'handle-9', values: {} } })), { option: 'handle-9' }, 'a screen just chosen shows before it is saved');
});

// The page draws no summary chips: the Settings header's Run presets menu says which preset the values equal
// (run-settings-view.test.ts); the chip model keeps its own tests in run-model.test.ts.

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
    assert.equal(f.api.autoCursorFor(f.p), expected, `${platform ?? 'Desktop'} ${display} flat=${flat}`);
  }
});
