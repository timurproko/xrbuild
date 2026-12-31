import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { Panel } from '../src/panel.ts';
import { readHandsState, resolveHeadsetInput, saveHandsState } from '../src/hands-state.ts';
import { headsetInputsOf, isHeadsetBuild, readProject, validateManifest, type Manifest } from '../src/projects.ts';
import type { HandProvider, HandRegistry } from '../src/hand-providers.ts';
import type { ProviderList } from '../src/host-build.ts';
import { handPolicyDocument } from '../src/hand-policy-document.ts';
import { stagePackagerInputs } from '../src/package-staging.ts';
import { hostSelection } from './host-selection.ts';
import { projectRunOperation } from '../src/run-operation-snapshot.ts';
import { admittedSelection, admitDelivery, deliverySelection } from '../src/features/packaging/service.ts';
import type { PackagingDeliveryPort } from '../src/features/packaging/contracts.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

const webxr: HandProvider = { owner: 'core', id: 'webxr', label: 'WebXR hands', transport: 'webxr', purpose: 'tracked', available: true, reason: '', aliases: [] };
const native: HandProvider = { owner: 'workspace:input-example', id: 'live', label: 'Desktop tracker', transport: 'native', runtimeName: 'live', purpose: 'tracked', available: true, reason: '', aliases: ['live'] };
const registry = (providers: HandProvider[]): HandRegistry => ({ providers, revision: 'fixture', problems: [] });

test('headset setting: both inputs on unless explicitly false, the hand ray off unless true, and only booleans', () => {
  assert.deepEqual(headsetInputsOf({}), { hands: true, controllers: true, handRay: false, controllerModels: 'realistic', mode: 'mr', pointer: { rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' } });
  assert.deepEqual(headsetInputsOf({ headset: { controllers: false } }), { hands: true, controllers: false, handRay: false, controllerModels: 'realistic', mode: 'mr', pointer: { rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' } });
  assert.deepEqual(headsetInputsOf({ headset: { hands: false, controllers: true } }), { hands: false, controllers: true, handRay: false, controllerModels: 'realistic', mode: 'mr', pointer: { rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' } });
  assert.deepEqual(headsetInputsOf({ headset: { handRay: true } }), { hands: true, controllers: true, handRay: true, controllerModels: 'realistic', mode: 'mr', pointer: { rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' } });
  assert.equal(headsetInputsOf({ headset: { controllerModels: 'simple' } }).controllerModels, 'simple');
  assert.equal(headsetInputsOf({ headset: { controllerModels: 'off' } }).controllerModels, 'off');
  // The Controller switch on with no ray in Ray pointer's Mode (the approved Pointer tab): only false is carried.
  assert.equal(headsetInputsOf({ headset: { controllerRay: false } }).controllerRay, false);
  assert.equal('controllerRay' in headsetInputsOf({ headset: { controllerRay: true } }), false);
  // Mode is MR unless the manifest says vr; an unknown value is refused on validation and reads as MR.
  assert.equal(headsetInputsOf({ headset: { mode: 'vr' } }).mode, 'vr');
  assert.equal(headsetInputsOf({ headset: { mode: 'mr' } }).mode, 'mr');
  assert.equal(headsetInputsOf({ headset: { mode: 'ar' as never } }).mode, 'mr');
  const base = { name: 'App', kind: 'app' };
  assert.deepEqual(validateManifest({ ...base, headset: { hands: false, controllers: true } }, '.'), []);
  assert.deepEqual(validateManifest({ ...base, headset: { handRay: true } }, '.'), []);
  assert.deepEqual(validateManifest({ ...base, headset: {} }, '.'), []);
  for (const mode of ['vr', 'mr']) assert.deepEqual(validateManifest({ ...base, headset: { mode } }, '.'), []);
  assert.deepEqual(validateManifest({ ...base, headset: { mode: 'ar' } }, '.').map(e => e.field), ['headset.mode']);
  for (const controllerModels of ['realistic', 'simple', 'off']) assert.deepEqual(validateManifest({ ...base, headset: { controllerModels } }, '.'), []);
  assert.deepEqual(validateManifest({ ...base, headset: { controllerRay: false, pointer: { handDot: true, controllerDot: false } } }, '.'), []);
  assert.deepEqual(validateManifest({ ...base, headset: { controllerRay: 'no', pointer: { handDot: 1 } } }, '.').map(e => e.field), ['headset.controllerRay', 'headset.pointer.handDot']);
  for (const [headset, field] of [[[], 'headset'], ['on', 'headset'], [{ hands: 'false' }, 'headset.hands'], [{ controller: true }, 'headset.controller'], [{ handRay: 'yes' }, 'headset.handRay'], [{ handRay: 1 }, 'headset.handRay'], [{ controllerModels: 'models' }, 'headset.controllerModels'], [{ controllerModels: true }, 'headset.controllerModels']] as const)
    assert.deepEqual(validateManifest({ ...base, headset }, '.').map(e => e.field), [field]);
  assert.equal(isHeadsetBuild({ target: 'webxr', platform: 'headset' }), true);
  assert.equal(isHeadsetBuild({ target: 'webxr' }), false, 'the Browser target is not a headset');
  assert.equal(isHeadsetBuild({ platform: 'station' }), false);
});

test('headset resolution takes core WebXR hands whatever the inputs say, or none when hands are off', () => {
  assert.deepEqual(resolveHeadsetInput(['mouse'], true, registry([native, webxr])), { inputs: ['mouse'], input: 'none', source: webxr, policy: 'webxr' });
  assert.deepEqual(resolveHeadsetInput(['mouse', 'hand'], false, registry([native, webxr])), { inputs: ['mouse'], input: 'none', source: null, policy: 'off' });
  assert.equal(resolveHeadsetInput([], true, registry([native])).policy, 'off', 'no WebXR source registered: no hands');
});

test('a headset build gets WebXR hands by default without touching Hands; host and Browser targets are unchanged', async t => {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'headset-input' }));
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace'), plugin = path.join(workspace, 'plugins', 'input-example');
  await fs.mkdir(core); await fs.mkdir(path.join(plugin, 'bin'), { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Desktop tracker', type: 'input', version: '1.0.0',
    handProviders: [{ version: 1, id: 'live', runtimeName: 'live', transport: 'native', purpose: 'tracked' }] }));
  const list: ProviderList = { providers: [{ name: 'live', role: 'input', builtin: false, path: path.join(plugin, 'bin/live.dll'), description: '', version: '1' }], error: null, rejected: [], pluginBins: [path.join(plugin, 'bin')] };
  const panel = new Panel(core, workspace, { send() {} } as ConstructorParameters<typeof Panel>[2]);
  panel.nativeProviders = async () => list;
  onTeardown(t, () => panel.dispose());
  panel.packagers = { found: [{ dir: workspace, run: HEADSET_DECLARATION, plugin: { key: 'bundled:platform-headset' },
    packager: { name: 'headset', label: 'Headset', target: 'webxr', identityFields: [], validate: () => [], build: async () => ({}) } } as any], problems: [] };
  // What Publish stages for the app, from its admitted Run settings.
  const delivery: PackagingDeliveryPort = {
    runSettings: panel.runSettings,
    registry: panel.packagers,
    admittedSelection,
    manifestOf: project => project.manifest!,
    appControllerMapping: manifest => panel.appControllerMapping(manifest),
    requirePlatform: async () => {},
    runtimeConfig: async () => ({ input: 'none', inputs: [], display: 'desktop', platform: '', plugins: {} }),
  };
  const select = async (m: Manifest) => {
    const dir = path.join(workspace, 'projects/unsorted/fresh'); await fs.mkdir(dir, { recursive: true }); await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify(m));
    const p = (await readProject(dir, 'fresh', 'unsorted'))!, { settings } = await admitDelivery(delivery, p, 'publish', {});
    return { ...deliverySelection(delivery, projectRunOperation(p.manifest!, settings), settings), notices: settings.notices };
  };

  // A fresh app (Mouse only) built for the headset, with no Hands choice saved yet.
  const fresh: Manifest = { name: 'Fresh', kind: 'app', inputs: ['mouse'], target: 'webxr', platform: 'headset' };
  const before = await readHandsState(core, workspace);
  const selected = await select(fresh);
  assert.equal(selected.handPolicy, 'webxr');
  assert.equal(selected.notices.length, 0);
  assert.deepEqual(selected.headsetInputs, { hands: true, controllers: true, handRay: false, controllerModels: 'realistic', mode: 'mr', pointer: { rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' } });
  assert.deepEqual((await select({ ...fresh, headset: { controllers: false } })).headsetInputs, { hands: true, controllers: false, handRay: false, controllerModels: 'realistic', mode: 'mr', pointer: { rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' } });
  assert.deepEqual((await select({ ...fresh, headset: { handRay: true } })).headsetInputs, { hands: true, controllers: true, handRay: true, controllerModels: 'realistic', mode: 'mr', pointer: { rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' } });
  assert.deepEqual(await readHandsState(core, workspace), before, 'a headset build never pins or writes the Hands choice');

  // The Hands preset names a desktop-only tracker: the headset still takes WebXR hands, without a skipped notice.
  await saveHandsState(core, workspace, { owner: 'workspace:input-example', id: 'live' }, before.revision);
  const pinned = await readHandsState(core, workspace);
  const tracked = await select({ ...fresh, inputs: ['mouse', 'hand'] });
  assert.equal(tracked.handPolicy, 'webxr'); assert.equal(tracked.notices.length, 0);
  assert.deepEqual((await readHandsState(core, workspace)).provider, pinned.provider);

  // The author turns hands off for the headset.
  assert.equal((await select({ ...fresh, inputs: ['mouse', 'hand'], headset: { hands: false } })).handPolicy, 'off');

  // Not a headset: the Browser target and host targets resolve exactly as before.
  const plain = await select({ name: 'Browser', kind: 'app', inputs: ['mouse'], target: 'webxr', headset: { hands: true } });
  assert.equal(plain.handPolicy, 'off'); assert.equal(plain.headsetInputs, undefined, 'only a headset build declares headset inputs');
  const browser = await select({ name: 'Browser', kind: 'app', inputs: ['mouse', 'hand'], target: 'webxr' });
  assert.equal(browser.handPolicy, 'off'); assert.match(browser.notices[0], /does not run in the browser/);
  const host = { name: 'Host', kind: 'app' as const, inputs: ['mouse'], headset: { hands: true } };
  assert.equal((await hostSelection(panel, host)).handPolicy, 'off'); assert.equal((await hostSelection(panel, { ...host, inputs: ['mouse', 'hand'] })).handPolicy, 'native');
});

test('headset pages stamp their declared inputs next to the hand policy; other pages carry none', async t => {
  const root = await temporaryDirectory(t, { prefix: 'headset-stamp' });
  const html = '<!doctype html><html><head><script type="module" src="main.js"></script></head><body></body></html>';
  const stamped = handPolicyDocument(html, 'webxr', undefined, true, true, { hands: true, controllers: false, handRay: false, controllerModels: 'off', mode: 'mr' });
  const look = '"pointer":{"rayColor":"#ffffff","rayDot":true,"dotStyle":"dot","dotScale":1,"dotColor":"#7cc4ff"}';
  assert.ok(stamped.includes(`__APP_HAND_POLICY__="webxr";globalThis.__APP_XR_INPUTS__={"hands":true,"controllers":false,"handRay":false,"controllerModels":"off","mode":"mr",${look}};`));
  assert.ok(stamped.indexOf('__APP_XR_INPUTS__') < stamped.indexOf('type="module"'), 'declared before the app module runs');
  assert.equal(handPolicyDocument(stamped, 'webxr', undefined, true, true, { hands: true, controllers: false, handRay: false, controllerModels: 'off', mode: 'mr' }), stamped, 'restaging is idempotent');
  assert.ok(handPolicyDocument(html, 'webxr', undefined, true, true, { hands: true, controllers: true, handRay: true, controllerModels: 'realistic', mode: 'mr' }).includes(`__APP_XR_INPUTS__={"hands":true,"controllers":true,"handRay":true,"controllerModels":"realistic","mode":"mr",${look}};`));
  assert.ok(handPolicyDocument(html, 'webxr', undefined, true, true, { hands: true, controllers: true, handRay: false, controllerModels: 'realistic', controllerRay: false, mode: 'mr' })
    .includes(`"controllerModels":"realistic","controllerRay":false,"mode":"mr"`), 'a model without its ray is stamped; an absent one reads as on');
  // Intent: a Run's page marks itself live so its session asks for hand tracking whatever Input it started with; a Build's page does not.
  assert.ok(handPolicyDocument(html, 'webxr', undefined, true, true, { hands: false, controllers: false, handRay: false, controllerModels: 'simple', mode: 'mr', live: true }).includes(`"mode":"mr",${look},"live":true};`));
  assert.equal(stamped.includes('"live"'), false, 'a page that is not a Run carries no marker');
  assert.equal(handPolicyDocument(stamped, 'webxr').includes('__APP_XR_INPUTS__'), false, 'restaging without it removes the declaration');
  assert.throws(() => handPolicyDocument(html, 'off', undefined, true, true, { hands: 'no' } as never), /Invalid headset inputs/);
  assert.throws(() => handPolicyDocument(html, 'webxr', undefined, true, true, { hands: true, controllers: true } as never), /Invalid headset inputs/, 'the hand ray must be declared');
  assert.throws(() => handPolicyDocument(html, 'webxr', undefined, true, true, { hands: true, controllers: true, handRay: false } as never), /Invalid headset inputs/, 'the controller models must be declared');
  assert.throws(() => handPolicyDocument(html, 'webxr', undefined, true, true, { hands: true, controllers: true, handRay: false, controllerModels: 'cdn', mode: 'mr' } as never), /Invalid headset inputs/);
  assert.throws(() => handPolicyDocument(html, 'webxr', undefined, true, true, { hands: true, controllers: true, handRay: false, controllerModels: 'off' } as never), /Invalid headset inputs/, 'the Mode must be declared');
  assert.ok(handPolicyDocument(html, 'webxr', undefined, true, true, { hands: true, controllers: true, handRay: false, controllerModels: 'off', mode: 'vr' }).includes('"controllerModels":"off","mode":"vr","pointer"'));
  const app = path.join(root, 'source'); await fs.mkdir(app);
  await fs.writeFile(path.join(app, 'index.html'), html); await fs.writeFile(path.join(app, 'main.js'), 'export const app=true;');
  const stage = (name: string, extra: object) => stagePackagerInputs({ app, runtimeDir: '', plugins: [], selection: { input: 'none', inputs: [], display: 'desktop', platform: '' }, handPolicy: 'off',
    projectName: 'Example', identity: {}, out: path.join(root, name, 'out'), workDir: path.join(root, name, 'work'), log() {}, ...extra }, path.join(root, name, 'snapshot'));
  const headset = await stage('headset', { headsetInputs: { hands: false, controllers: true, handRay: false, controllerModels: 'simple', mode: 'mr' } });
  assert.ok((await fs.readFile(path.join(headset.app, 'index.html'), 'utf8')).includes('__APP_XR_INPUTS__={"hands":false,"controllers":true,"handRay":false,"controllerModels":"simple","mode":"mr","pointer":{"rayColor":"#ffffff","rayDot":true,"dotStyle":"dot","dotScale":1,"dotColor":"#7cc4ff"}}'));
  assert.deepEqual(headset.headsetInputs, { hands: false, controllers: true, handRay: false, controllerModels: 'simple', mode: 'mr' });
  const host = await stage('host', {});
  assert.equal((await fs.readFile(path.join(host.app, 'index.html'), 'utf8')).includes('__APP_XR_INPUTS__'), false);
});
