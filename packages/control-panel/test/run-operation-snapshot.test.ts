import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import type { DebugOperationState } from '../src/debug-layouts.ts';
import { discoverProjectCatalog } from '../src/extension-catalog.ts';
import type { HandProvider } from '../src/hand-providers.ts';
import { readHandPresetsState, writeHandPresetsState } from '../src/hands-presets-state.ts';
import { meshChoice } from '../src/hand-mesh-state.ts';
import { readHandsState, writeHandsState } from '../src/hands-state.ts';
import type { Monitor } from '../src/monitors.ts';
import { checkPortableRunAppScope, mutatePortableRunLibrary, readPortableRunLibrary, readPortableRunWorkingCopy, writePortableRunWorkingCopy } from '../src/portable-run-store.ts';
import { admitRunDeclaration, runRegistryOf } from '../src/run-declarations.ts';
import { bindMonitor } from '../src/run-local-bindings.ts';
import { readActiveRunSlot, readRunLocalSettings, runSlotSeed, saveActiveRunSlot, saveRunLocalSettings } from '../src/run-local-settings.ts';
import { captureRunOperation, parseRunReceipt, projectRunOperation, readRunIntentView, recheckRunCapabilities, type RunDisplay, type RunOperationSources } from '../src/run-operation-snapshot.ts';
import { handsProblem } from '../ui/shared/models/headset-inputs.ts';
import { matchingPortablePreset, projectPortableValues } from '../ui/shared/models/portable-run-adapter.ts';
import { HEADSET_RUN } from './fixtures/headset-run-declaration.ts';

const status = (code: number, message?: RegExp) => (error: any) => { assert.equal(error.status, code, error.stack); if (message) assert.match(error.message, message); return true; };
const provider = (id: string, transport: 'native' | 'webxr', extra: Partial<HandProvider> = {}): HandProvider => ({ owner: 'workspace:trackers', id, label: id, transport, ...(transport === 'native' ? { runtimeName: id } : {}), purpose: 'tracked', available: true, reason: '', aliases: [], ...extra });
const layout = (id: string, count = 1, extra: object = {}) => ({ id, name: id, cards: Array.from({ length: count }, (_, index) => ({ id: `c${index}`, topic: 'core.fps' })), ...extra });
const screen = (index: number, targetKey: string | null, extra: Partial<Monitor> = {}): Monitor => ({ index, device: `\\\\.\\DISPLAY${index + 1}`, name: `Screen ${index + 1}`, primary: index === 0, width: 1920, height: 1080, targetKey, ...extra });
const A = 'a'.repeat(64), B = 'b'.repeat(64);

async function fixture(t: TestContext, manifest: object = {}) {
  const root = await temporaryDirectory(t, { prefix: 'ro' }), core = path.join(root, 'core'), workspace = path.join(root, 'ws'), projects = path.join(root, 'apps'), dir = path.join(projects, 'projects/First/demo');
  for (const item of [path.join(core, 'embedded'), workspace, dir]) await fs.mkdir(item, { recursive: true });
  const save = (value: object) => fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: 'Demo', kind: 'app', ...value }));
  await save(manifest);
  const declared = admitRunDeclaration(HEADSET_RUN, { pluginKey: 'bundled:platform-headset', platform: 'headset', where: 'fixture' });
  assert.equal(declared.problem, null);
  const headset = { packager: { name: 'headset', target: 'webxr' }, run: declared.declaration!, plugin: { key: 'bundled:platform-headset' } };
  const world = {
    packagers: [headset], hands: [provider('native-a', 'native')], displays: [{ name: 'holo', owner: 'workspace:holo', label: 'Holo', available: true }] as RunDisplay[], monitors: [screen(0, A), screen(1, B)],
    debug: { owner: 'bundled:debug', libraryRevision: 'd1', shortcutRevision: 's1', shortcut: 'Ctrl+KeyD', layouts: [layout('one'), layout('two')], overlay: { position: 'top', opacity: 0.7, size: 'medium' } } as DebugOperationState | null,
  };
  const app = async () => {
    const catalog = await discoverProjectCatalog(core, workspace, projects), selected = catalog.projects.find(item => item.key === 'workspace:demo')!;
    return { scope: await checkPortableRunAppScope(core, projects, selected, catalog), key: selected.key, project: selected.project };
  };
  const sources: RunOperationSources = { core, workspace, app, owners: () => runRegistryOf(world.packagers), hands: async () => ({ providers: world.hands, revision: '', problems: [] }), displays: async () => world.displays, monitors: async () => world.monitors, debug: async () => structuredClone(world.debug) };
  const choose = async (platform: string) => { const { scope, project } = await app(), seed = runSlotSeed(project.manifest); return saveActiveRunSlot(workspace, scope, platform, (await readActiveRunSlot(workspace, scope, seed)).revision, seed); };
  const write = async (platform: 'desktop' | 'browser' | 'headset', values: object, previousPresetId?: string) => { const { scope } = await app(); return writePortableRunWorkingCopy(workspace, scope, platform, (await readPortableRunWorkingCopy(workspace, scope)).revision, { action: 'write', values, ...(previousPresetId ? { previousPresetId } : {}) }); };
  const add = async (platform: 'desktop' | 'browser' | 'headset', name: string, values: object) => (await mutatePortableRunLibrary(core, workspace, platform, (await readPortableRunLibrary(core, workspace)).revision, { action: 'add', name, values })).createdId!;
  const overlay = async (on: boolean) => { const { scope } = await app(); await saveRunLocalSettings(workspace, scope, on, (await readRunLocalSettings(workspace, scope)).revision); };
  const base = (await readHandsState(core, workspace)).profile;
  const hands = async (update: (presets: any[]) => void) => writeHandPresetsState(core, workspace, (await readHandPresetsState(core, workspace)).revision, state => update(state.presets));
  const preset = (id: string, key: string | null, name = id) => ({ id, name, provider: key ? { owner: 'workspace:trackers', id: key } : null, profile: structuredClone(base), postprocessing: meshChoice(undefined) });
  const bytes = async () => Object.fromEntries(await Promise.all((await fs.readdir(path.join(workspace, 'config'), { recursive: true, withFileTypes: true }).catch(() => [])).filter(item => item.isFile()).map(async item => { const file = path.join(item.parentPath, item.name); return [file, await fs.readFile(file, 'utf8')]; })));
  return { core, workspace, dir, save, world, sources, choose, write, add, overlay, hands, preset, bytes, view: (surface?: 'run' | 'build') => readRunIntentView(sources, surface), capture: (operation: Parameters<typeof captureRunOperation>[1], receipt?: unknown) => captureRunOperation(sources, operation, receipt === undefined ? undefined : parseRunReceipt(receipt)) };
}

test('matching prefers the previous choice only among equal presets, then list order, and keeps explicit values distinct', () => {
  const list = [{ id: 'a', values: { general: { fullscreen: false } } }, { id: 'b', values: { general: { fullscreen: false } } }, { id: 'c', values: {} }];
  assert.equal(matchingPortablePreset(list, { general: { fullscreen: false } }, 'b')?.id, 'b');
  assert.equal(matchingPortablePreset(list, { general: { fullscreen: false } }, 'c')?.id, 'a');
  assert.equal(matchingPortablePreset(list, {}, 'a')?.id, 'c'); assert.equal(matchingPortablePreset(list, { general: { fullscreen: true } }, 'a'), null);
  assert.equal(matchingPortablePreset([{ id: 'r', values: {} }], { render: { antialias: 'auto' } }), null);
  assert.equal(matchingPortablePreset([{ id: 'e', values: {} }], { general: { inputs: [] } }), null);
  const layouts = [{ id: 'd', values: { debug: { layoutIds: ['gone', 'one'] } } }];
  assert.equal(matchingPortablePreset(layouts, { debug: { layoutIds: ['one'] } }, undefined, ['one'])?.id, 'd'); assert.equal(matchingPortablePreset(layouts, { debug: { layoutIds: ['one'] } }), null);
});
test('projection carries explicit values over authored ones and never a screen number', () => {
  const authored: any = { name: 'Demo', kind: 'app', inputs: ['mouse'], handPreset: 'p-old', rendering: { antialias: 'fxaa', renderScale: 2 }, plugins: { desktop: { monitor: 2, fullscreen: true } } };
  const result = projectPortableValues('desktop', authored, { general: { inputs: [], fullscreen: false, perspective: false }, render: { renderScale: 1 } });
  assert.deepEqual(result.manifest.inputs, []); assert.equal(result.flat, true); assert.equal(result.fullscreen, false);
  assert.deepEqual(result.manifest.plugins!.desktop, { fullscreen: false }); assert.deepEqual(result.manifest.rendering, { antialias: 'fxaa', renderScale: 1 }); assert.equal(result.manifest.handPreset, undefined);
  assert.equal(authored.plugins.desktop.monitor, 2);
  assert.deepEqual(projectPortableValues('headset', { ...authored, headset: {} }, { general: { inputs: ['controller'], handRay: true, controllerModels: 'simple' } }).manifest.headset, { hands: false, controllers: true, controllerModels: 'simple' });
});
test('each platform admits its own values and writes nothing', async t => {
  const f = await fixture(t, { inputs: ['mouse'] });
  const id = await f.add('desktop', 'Flat', { general: { perspective: false, fullscreen: false } }); await f.write('desktop', { general: { perspective: false, fullscreen: false } });
  await f.write('browser', { general: { inputs: [], perspective: true } }); await f.write('headset', { general: { inputs: ['hand'], controllerModels: 'off' } });
  let before = await f.bytes(), view = await f.view();
  assert.deepEqual(view.choice, { kind: 'preset', id, name: 'Flat' }); assert.deepEqual(view.problems, []);
  const desktop = await f.capture('native-run', view.receipt);
  assert.equal(desktop.flat, true); assert.equal(desktop.fullscreen, false); assert.deepEqual(desktop.bindings.monitor, { kind: 'primary' }); assert.ok(Object.isFrozen(desktop.intent) && Object.isFrozen(desktop.selection.inputs));
  assert.deepEqual(await f.bytes(), before);
  await f.choose('browser'); view = await f.view();
  assert.deepEqual(view.choice, { kind: 'custom' }); assert.deepEqual((await f.capture('browser-preview', view.receipt)).selection.inputs, []);
  await assert.rejects(f.capture('native-run', view.receipt), status(409, /Browser/));
  await f.choose('headset'); before = await f.bytes(); view = await f.view();
  await assert.rejects(f.capture('browser-preview', view.receipt), status(409, /Run platform is Headset/));
  assert.equal((await f.capture('headset-run', view.receipt)).platform, 'headset');
  const published = await f.capture('publish', view.receipt);
  assert.equal(published.target, 'webxr:headset');
  // The headset's hands come from WebXR; with no preset chosen the Hands library's Default values (its layers) still go with the page.
  assert.deepEqual([published.hands!.policy, published.hands!.presetId, published.hands!.source], ['webxr', 'default', { owner: 'core', id: 'webxr' }]); assert.deepEqual(Object.keys(published.references), ['hands']);
  assert.deepEqual(projectRunOperation((await f.sources.app()).project.manifest!, published).headset, { hands: true, controllers: false });
  assert.deepEqual(await f.bytes(), before);
});
test('a malformed receipt is refused, and any change after the view asks to reload', async t => {
  const f = await fixture(t);
  for (const bad of [undefined, null, 'x', {}, { platform: 'desktop' }, { platform: 'host:', revision: A }, { platform: 'desktop', revision: 'short' }, { platform: 'desktop', revision: A, runPreset: 'x' }]) assert.throws(() => parseRunReceipt(bad), status(400));
  let { receipt } = await f.view('build');
  const refused = async (change: () => Promise<unknown>) => { await change(); await assert.rejects(f.capture('build', receipt), status(409, /reload/)); receipt = (await f.view('build')).receipt; await f.capture('build', receipt); };
  await assert.rejects(f.capture('build', { platform: 'browser', revision: receipt.revision }), status(409, /reload/));
  await refused(() => f.write('desktop', { mouse: { cursorScale: 2 } })); await refused(() => f.add('desktop', 'Other', {})); await refused(() => f.overlay(true));
  await refused(() => f.save({ plugins: { desktop: { fullscreen: true } } }));
  // Choosing Run's platform, or settings that only packaging or publishing owns, do not make the shown Build settings stale.
  await f.choose('browser'); await f.capture('build', receipt);
  await f.save({ plugins: { desktop: { fullscreen: true }, station: { version: '2.0.0' } } }); await f.capture('build', receipt);
});
test('a Hands or Debug library change before admission refuses, and after it never reaches the operation', async t => {
  const f = await fixture(t, { inputs: ['mouse', 'hand'] });
  await f.hands(presets => { presets.push(f.preset('p-one', 'native-a'), f.preset('p-two', 'native-a')); });
  await f.write('desktop', { debug: { layoutIds: ['one', 'two'] } }); await f.overlay(true);
  const stored = await f.bytes(); let { receipt } = await f.view();
  const admitted = await f.capture('native-run', receipt), copy = structuredClone(admitted);
  assert.equal(admitted.hands!.presetId, 'p-one'); assert.equal(admitted.hands!.runtimeName, 'native-a'); assert.deepEqual(admitted.debug!.layoutIds, ['one', 'two']); assert.equal(admitted.debug!.preset!.cards.length, 2);
  for (const change of [() => f.hands(presets => { presets[0].profile.sizeFactor = 1.1; }), () => f.hands(presets => { presets.splice(0, 1); }),
    async () => { f.world.debug!.layouts.splice(0, 1); f.world.debug!.libraryRevision = 'd2'; }, async () => { f.world.debug!.shortcut = 'F9'; f.world.debug!.shortcutRevision = 's2'; }]) {
    await change(); await assert.rejects(f.capture('native-run', receipt), status(409, /reload/)); receipt = (await f.view()).receipt;
  }
  assert.deepEqual(admitted, copy);
  const later = await f.capture('native-run', receipt);
  assert.equal(later.hands!.presetId, 'p-two'); assert.deepEqual(later.debug!.layoutIds, ['two']); assert.equal(later.debug!.shortcut, 'F9');
  const now = await f.bytes(); for (const file of Object.keys(stored).filter(name => name.includes('portable'))) assert.equal(now[file], stored[file]);
  await f.hands(presets => { presets.splice(0); }); receipt = (await f.view()).receipt;
  await writeHandsState(f.core, f.workspace, (await readHandsState(f.core, f.workspace)).revision, () => ({ provider: { owner: 'workspace:trackers', id: 'native-a' } }));
  await assert.rejects(f.capture('native-run', receipt), status(409, /reload/)); assert.ok((await f.capture('native-run')).references.hands!.baseRevision);
});
// Asked for: "headset gets hands tab with presets that other platforms get". A preset made for a camera tracker still gives the
// headset page its appearance, drawing and correction.
test('a Headset takes the chosen Hands preset\'s layers through WebXR, whatever tracker the preset names, and a deleted preset refuses', async t => {
  const f = await fixture(t, { target: 'webxr', platform: 'headset', inputs: ['hand'] }); await f.choose('headset');
  await f.hands(presets => { const one = f.preset('p-one', 'native-a'); one.profile.sizeFactor = 1.25; presets.push(one, f.preset('p-two', null)); });
  await f.write('headset', { hands: { presetId: 'p-one' } });
  const { receipt } = await f.view(), built = (await f.view('build')).receipt;
  for (const [operation, given] of [['headset-run', receipt], ['publish', receipt]] as const) {
    const admitted = await f.capture(operation, given);
    assert.deepEqual([admitted.hands!.policy, admitted.hands!.presetId, admitted.hands!.source, admitted.hands!.runtimeName], ['webxr', 'p-one', { owner: 'core', id: 'webxr' }, undefined], operation);
    assert.equal(admitted.hands!.profile.sizeFactor, 1.25, `${operation} carries the preset's profile`);
  }
  assert.equal((await f.capture('build', built)).hands!.presetId, 'p-one');
  await f.hands(presets => { presets.splice(0, 1); });
  await assert.rejects(f.capture('build', built), status(409, /reload/));
  const fresh = (await f.view()).receipt;
  await assert.rejects(f.capture('headset-run', fresh), status(409, /Hands preset/));
});
// Source: part live-input: a Headset Run can turn Hands on while it plays, so only it admits the Hands preset whatever Input was saved.
test('a Headset with Hands off reads no Hands preset for Build or Publish, a Headset Run does, and the Debug library never matters', async t => {
  const f = await fixture(t, { target: 'webxr', platform: 'headset', inputs: ['hand'], headset: { hands: false } }); await f.choose('headset');
  const { receipt } = await f.view(), built = (await f.view('build')).receipt;
  await f.hands(presets => { presets.push(f.preset('p-one', 'native-a')); }); f.world.debug!.libraryRevision = 'd2'; f.world.hands = [];
  const admitted = await f.capture('publish', receipt); assert.equal(admitted.hands, undefined); assert.deepEqual(admitted.references, {});
  await assert.rejects(f.capture('headset-run', receipt), status(409, /changed/), 'a Run checks the preset it reads, which the shown receipt did not have');
  assert.equal((await f.capture('headset-run', (await f.view()).receipt)).hands?.presetId, 'p-one');
  f.world.debug = null; await f.capture('build', built); assert.deepEqual((await f.capture('build', built)).references, {});
  f.world.packagers = []; await assert.rejects(f.capture('build', built), status(409, /not available/));
  assert.equal((await f.view('build')).problems[0].field, 'platform');
});
test('with Hands off a Run needs the receipt\'s preset stamp, Publish survives a damaged Hands store, and the view tells damage from deletion', async t => {
  const f = await fixture(t, { target: 'webxr', platform: 'headset', inputs: ['hand'], headset: { hands: false } }); await f.choose('headset');
  await f.hands(presets => { presets.push(f.preset('p-one', 'native-a')); });
  await f.write('headset', { hands: { presetId: 'p-one' } });
  const { receipt } = await f.view(), { hands: stamp, ...bare } = receipt as any;
  assert.ok(stamp, 'the Run view stamps the preset it read');
  await f.capture('headset-run', receipt);
  await assert.rejects(f.capture('headset-run', bare), status(409, /changed/), 'a receipt without the stamp is old');
  // Every read of the app moves the Hands library on, so no two consecutive reads agree on the Run-only stamp.
  let turn = 0;
  const flapping = { ...f.sources, app: async () => { turn++; await f.hands(presets => { presets[0].profile.sizeFactor = 1 + turn / 100; }); return f.sources.app(); } };
  const flappingView = await readRunIntentView(flapping, 'run');
  assert.equal((await captureRunOperation(flapping, 'publish', flappingView.receipt)).hands, undefined, 'cold receipt acquisition and Publish succeed while the Hands library keeps changing');
  await assert.rejects(captureRunOperation(flapping, 'headset-run', flappingView.receipt), status(409, /changed/), 'a Headset Run still needs a stable matching stamp');
  await fs.writeFile(path.join(f.workspace, 'config', 'hands', 'presets.json'), '{ not json');
  assert.equal((await f.capture('publish', receipt)).hands, undefined, 'Publish never reads the Hands store');
  const cold = await f.view(), damaged = handsProblem(cold)!;
  assert.equal((await f.capture('publish', cold.receipt)).hands, undefined, 'a receipt taken cold while the store is damaged still publishes');
  await assert.rejects(f.capture('headset-run', cold.receipt), status(409, /invalid/), 'a Run on that receipt is refused with the store\'s own problem');
  assert.match(damaged, /invalid/);
  await fs.rm(path.join(f.workspace, 'config', 'hands', 'presets.json'));
  await f.hands(presets => { presets.splice(0, presets.length); });
  const deleted = handsProblem(await f.view())!;
  assert.match(deleted, /deleted/); assert.notEqual(deleted, damaged);
  assert.equal(handsProblem(await f.view('build')), null, 'what Start shows comes from the Run view; Build\'s own view says nothing about it');
});
// Asked for: "make hands hidden if they not avaliable on some platform ... so i will not have this modal eather". Run's Input
// hides Hands while no tracker can be taken, so the run leaves it out and says why instead of refusing.
test('a deleted Hands preset stays chosen and refuses; an unset one uses the only tracker without saving it, and none of two', async t => {
  const f = await fixture(t, { inputs: ['hand'] });
  const before = await f.bytes(); assert.deepEqual((await f.capture('native-run')).hands!.source, { owner: 'workspace:trackers', id: 'native-a' }); assert.deepEqual(await f.bytes(), before);
  f.world.hands.push(provider('native-b', 'native')); const unchosen = await f.capture('native-run');
  assert.deepEqual([unchosen.selection.inputs, unchosen.hands, unchosen.notices], [[], undefined, ['Hands: Hand requires a provider choice in Hands; running without hand input.']]);
  await f.hands(presets => { presets.push(f.preset('p-one', 'native-b')); }); await f.write('desktop', { hands: { presetId: 'p-gone' } });
  await assert.rejects(f.capture('native-run'), status(409, /deleted/));
  const view = await f.view(); assert.deepEqual((view.values as any).hands, { presetId: 'p-gone' }); assert.equal(view.problems[0].field, 'hand');
});
// Asked for: "make hands hidden if they not avaliable on some platform ... so i will not have this modal eather".
test('a native-only tracker is left out of a browser run and of a published page, each saying why', async t => {
  const f = await fixture(t, { target: 'webxr', inputs: ['mouse', 'hand'] });
  await f.hands(presets => { presets.push(f.preset('p-one', 'native-a'), f.preset('p-two', 'web-a'), f.preset('p-three', 'lost')); });
  const run = await f.capture('browser-preview');
  assert.deepEqual([run.selection.inputs, run.hands, run.notices], [['mouse'], undefined, ['Hands: native-a does not run in the browser; running without hand input.']]);
  const published = await f.capture('publish'); assert.deepEqual(published.selection.inputs, ['mouse']); assert.equal(published.hands, undefined); assert.equal(published.notices.length, 1);
  await f.write('browser', { hands: { presetId: 'p-three' } }); await assert.rejects(f.capture('publish'), status(409, /missing/));
  f.world.hands.push(provider('web-a', 'webxr')); await f.write('browser', { hands: { presetId: 'p-two' } }); assert.equal((await f.capture('browser-preview')).hands!.policy, 'webxr');
});
test('a missing display or screen refuses and stays selected; a renumbered screen is the same one', async t => {
  const f = await fixture(t); await f.write('desktop', { general: { display: 'provider:holo' } });
  const admitted = await f.capture('native-run'); assert.deepEqual(admitted.bindings, { display: { owner: 'workspace:holo', name: 'holo' } });
  f.world.displays[0].owner = 'workspace:other'; await assert.rejects(recheckRunCapabilities(admitted, f.sources), status(409, /another plugin/));
  f.world.displays[0].available = false; await assert.rejects(recheckRunCapabilities(admitted, f.sources), status(409, /Holo \(not available\)/)); await assert.rejects(f.capture('build'), status(409, /Holo/));
  const { slotId } = await bindMonitor(f.core, f.workspace, { targetKey: B, label: 'Second' }); await f.write('desktop', { general: { monitor: slotId as any } });
  const bound = await f.capture('native-run'); assert.deepEqual(bound.bindings.monitor, { kind: 'bound', targetKey: B });
  f.world.monitors = [screen(0, B)]; await recheckRunCapabilities(bound, f.sources);
  for (const monitors of [[screen(0, A), screen(1, 'c'.repeat(64))], [screen(0, A)], [screen(0, B), screen(1, B)], [screen(0, B, { mirrored: true })]]) {
    f.world.monitors = monitors; await assert.rejects(recheckRunCapabilities(bound, f.sources), status(409, /Second \(not available\)/)); await assert.rejects(f.capture('native-run'), status(409, /Second/));
  }
  const view = await f.view(); assert.deepEqual(view.monitor, { slot: slotId, label: 'Second' }); assert.equal(JSON.stringify(view).includes(B), false);
  assert.deepEqual((await f.capture('build')).bindings, {}); // a package has its own screen policy
  await f.write('desktop', { general: { monitor: 'slot:elsewhere' } }); await assert.rejects(f.capture('native-run'), status(409, /not available/));
});
test('A Station build packages Desktop\'s values, whichever platform Run is on', async t => {
  const f = await fixture(t, { target: 'host', platform: 'station', inputs: ['mouse', 'keyboard'], plugins: { desktop: { fullscreen: true } } });
  await f.write('browser', { general: { inputs: ['mouse', 'hand'], fullscreen: false, perspective: false }, mouse: { cursorScale: 2 }, render: { preset: 'high' } });
  await f.write('desktop', { general: { inputs: ['mouse'], fullscreen: false, perspective: false }, mouse: { cursorScale: 3 }, render: { preset: 'low' }, debug: { layoutIds: ['one'] } }); await f.overlay(true);
  await f.choose('browser');
  const shown = await f.view('build'), built = await f.capture('build', shown.receipt), manifest = projectRunOperation((await f.sources.app()).project.manifest!, built);
  assert.equal((await f.view()).platform, 'browser'); assert.equal(shown.platform, 'desktop');
  assert.equal(built.platform, 'desktop'); assert.equal(built.target, 'host:station'); assert.deepEqual(built.selection, { inputs: ['mouse'], display: 'desktop', platform: 'station' });
  assert.equal(built.flat, true); assert.equal(built.fullscreen, false); assert.equal(manifest.cursorScale, 3); assert.equal(manifest.renderingPreset, 'low'); assert.deepEqual(built.debug!.layoutIds, ['one']);
  await assert.rejects(f.capture('build', (await f.view()).receipt), status(409, /reload/));
});
test('Desktop\'s stored Overlay and Close button decide Run and Build; without them the app\'s own choice applies, as earlier versions saved it', async t => {
  const f = await fixture(t, { target: 'host', platform: 'station', closeButton: true }); await f.choose('desktop');
  const admitted = async (operation: 'native-run' | 'build') => { const settings = await f.capture(operation); return { layouts: settings.debug?.layoutIds ?? [], closeButton: projectRunOperation((await f.sources.app()).project.manifest!, settings).closeButton }; };
  // An app from an earlier version: layouts chosen, the overlay switched on on this computer, the close X in its app.json.
  await f.write('desktop', { debug: { layoutIds: ['one'] } }); await f.overlay(true);
  let view = await f.view(); assert.equal(view.debugOverlayEnabled, true); assert.equal(view.defaults.overlay, true);
  for (const operation of ['native-run', 'build'] as const) assert.deepEqual(await admitted(operation), { layouts: ['one'], closeButton: true }, operation);
  // Stored with the Run values, both win over the app's own choices, for every operation.
  await f.write('desktop', { debug: { layoutIds: ['one'], overlay: false, closeButton: false } });
  view = await f.view(); assert.equal(view.debugOverlayEnabled, false); assert.equal(view.defaults.overlay, true, 'the app\'s own choice stays what Reset returns to');
  for (const operation of ['native-run', 'build'] as const) assert.deepEqual(await admitted(operation), { layouts: [], closeButton: false }, operation);
  await f.overlay(false); await f.write('desktop', { debug: { layoutIds: ['one'], overlay: true } });
  assert.deepEqual(await admitted('native-run'), { layouts: ['one'], closeButton: true }, 'a stored On shows the overlay; an unset Close button is the app\'s');
  assert.equal((await f.capture('publish')).debug, undefined, 'a web page has no overlay');
});
test('Debug is off until switched on, refuses too many cards and keeps ids of an unavailable plugin', async t => {
  const f = await fixture(t); await f.write('desktop', { debug: { layoutIds: ['gone', 'one', 'two'] } });
  f.world.debug!.layouts = [layout('two', 32), layout('one', 33)];
  assert.equal((await f.capture('native-run')).debug!.preset, null); await f.overlay(true);
  for (const operation of ['native-run', 'build', 'export'] as const) await assert.rejects(f.capture(operation), (error: any) => status(409, /65 cards \(limit 64\)/)(error) && (assert.deepEqual(error.details, { reason: 'debug-card-limit', count: 65, limit: 64 }), true));
  assert.equal((await f.capture('publish')).debug, undefined);
  f.world.debug!.layouts[1].cards.pop(); f.world.debug!.libraryRevision = 'd2';
  const { preset, layoutIds } = (await f.capture('native-run')).debug!; assert.deepEqual(layoutIds, ['two', 'one']); assert.equal(preset!.cards.length, 64);
  assert.deepEqual((await f.view()).missingLayouts, ['gone']); f.world.debug = null;
  const view = await f.view(); assert.equal(view.missingLayouts, null); assert.deepEqual((view.values as any).debug.layoutIds, ['gone', 'one', 'two']); assert.equal(view.problems[0].field, 'debug');
  await assert.rejects(f.capture('build'), status(409, /Debug/)); await f.overlay(false); assert.equal((await f.capture('build')).debug, undefined);
});
