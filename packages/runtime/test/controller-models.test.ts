import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import * as THREE from 'three';
import { ControllerModels, parseControllerModelsManifest, resolveControllerProfile, type ControllerModelInput, type ControllerModelsManifest } from '../src/xr-controller-models.ts';

// Made-up profile ids: the resolution rules, independent of any device.
const manifest: ControllerModelsManifest = { version: 1, profiles: [
  { id: 'maker-pad-3', path: 'p/maker-pad-3', fallbacks: ['maker-pad-2', 'generic-trigger'], hands: ['left', 'right'] },
  { id: 'maker-pad-2', path: 'p/maker-pad-2', fallbacks: ['generic-trigger'], hands: ['left', 'right'] },
  { id: 'lefty', path: 'p/lefty', fallbacks: [], hands: ['left'] },
  { id: 'generic-trigger', path: 'p/generic', fallbacks: [], hands: ['left', 'right'] },
] };
const idOf = (p: ReturnType<typeof resolveControllerProfile>) => p?.id ?? null;

test('a controller resolves to its first staged profile for its hand, else the ray', () => {
  assert.equal(idOf(resolveControllerProfile(['maker-pad-3', 'maker-pad-2'], manifest, 'right')), 'maker-pad-3', 'device id staged');
  assert.equal(idOf(resolveControllerProfile(['maker-pad-4', 'maker-pad-3', 'generic-trigger'], manifest, 'left')), 'maker-pad-3', 'newer unstaged id falls back');
  assert.equal(resolveControllerProfile(['someone-else', 'another'], manifest, 'right'), null, 'unknown controller keeps the ray');
  assert.equal(resolveControllerProfile(['generic-trigger'], manifest, 'right'), null, 'generic ids never match');
  assert.equal(resolveControllerProfile([], manifest, 'right'), null);
  assert.equal(resolveControllerProfile(['lefty'], manifest, 'right'), null, 'no model for that hand');
  assert.equal(idOf(resolveControllerProfile(['lefty'], manifest, 'left')), 'lefty');
  assert.equal(resolveControllerProfile(['maker-pad-3'], manifest, 'none'), null, 'a controller without a hand');
});

test('a failed profile tries its own staged fallbacks, then the rest of the list', () => {
  assert.equal(idOf(resolveControllerProfile(['maker-pad-3'], manifest, 'right', new Set(['maker-pad-3']))), 'maker-pad-2');
  assert.equal(resolveControllerProfile(['maker-pad-3'], manifest, 'right', new Set(['maker-pad-3', 'maker-pad-2'])), null);
  assert.equal(idOf(resolveControllerProfile(['maker-pad-2', 'lefty'], manifest, 'left', new Set(['maker-pad-2']))), 'lefty');
});

test('the manifest is accepted only with relative paths and the expected shape', () => {
  assert.deepEqual(parseControllerModelsManifest(manifest), manifest);
  for (const bad of ['/abs', '../up', 'https://cdn.example/x', 'a//b', 'a\\b'])
    assert.equal(parseControllerModelsManifest({ version: 1, profiles: [{ ...manifest.profiles[0], path: bad }] }), null, bad);
  assert.equal(parseControllerModelsManifest({ version: 2, profiles: [] }), null);
  assert.equal(parseControllerModelsManifest({ version: 1, profiles: [{ ...manifest.profiles[0], hands: ['both'] }] }), null);
  assert.equal(parseControllerModelsManifest(null), null);
});

// The real chains from the vendored profiles: each device's WebXR list (its id, then its fallbacks) finds its own model,
// a newer unstaged id falls back to it, and its fallbacks alone (older or generic controllers) keep the ray.
test('the vendored profiles resolve from their own WebXR profile lists', async () => {
  const root = path.resolve(import.meta.dirname, '../../../third_party/controller-profiles/files/dist/profiles');
  const real: ControllerModelsManifest = { version: 1, profiles: [] };
  const lists: string[][] = [];
  for (const folder of (await fs.readdir(root)).sort()) {
    const json = JSON.parse(await fs.readFile(path.join(root, folder, 'profile.json'), 'utf8')) as { profileId: string; fallbackProfileIds: string[] };
    (real.profiles as unknown[]).push({ id: json.profileId, path: `dist/profiles/${folder}`, fallbacks: json.fallbackProfileIds, hands: ['left', 'right'] });
    lists.push([json.profileId, ...json.fallbackProfileIds]);
  }
  assert.equal(real.profiles.length, 3);
  for (const list of lists) {
    for (const hand of ['left', 'right']) {
      assert.equal(idOf(resolveControllerProfile(list, real, hand)), list[0]);
      assert.equal(idOf(resolveControllerProfile(['a-newer-device', ...list], real, hand)), list[0]);
    }
    const older = list.slice(1).filter((id) => !real.profiles.some((p) => p.id === id));
    assert.equal(resolveControllerProfile(older, real, 'right'), null, `${list[0]} fallbacks alone`);
  }
});

// ---- loading, animation and visibility with made-up files -----------------------------------------------------------

const profileJson = (id: string) => ({ profileId: id, layouts: Object.fromEntries(['left', 'right'].map((hand) => [hand, { components: {
  trigger: { gamepadIndices: { button: 0 }, visualResponses: { trigger_pressed: { componentProperty: 'button', states: ['default', 'touched', 'pressed'], valueNodeProperty: 'transform', valueNodeName: 'trigger_value', minNodeName: 'trigger_min', maxNodeName: 'trigger_max' } } },
  thumbstick: { gamepadIndices: { button: 3, xAxis: 2, yAxis: 3 }, visualResponses: {
    stick_x: { componentProperty: 'xAxis', states: ['default', 'touched', 'pressed'], valueNodeProperty: 'transform', valueNodeName: 'x_value', minNodeName: 'x_min', maxNodeName: 'x_max' },
    menu_pressed: { componentProperty: 'button', states: ['pressed'], valueNodeProperty: 'transform', valueNodeName: 'missing_value', minNodeName: 'missing_min', maxNodeName: 'missing_max' } } },
} }])) });

function fakeModel(): THREE.Object3D {
  const root = new THREE.Group();
  const node = (name: string, y = 0, angle = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), new THREE.MeshBasicMaterial()); o.name = name; o.position.y = y; o.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), angle); root.add(o); return o; };
  node('trigger_value'); node('trigger_min', 0, 0); node('trigger_max', -0.01, 0.4);
  node('x_value'); node('x_min', -0.005); node('x_max', 0.005);
  return root;
}

function harness(files: Record<string, unknown>, failing = new Set<string>()) {
  const fetched: string[] = [], loaded: string[] = [], warnings: string[] = [];
  const models = new ControllerModels({
    base: 'https://app.local/index.html',
    fetchJson: async (url) => { fetched.push(url); if (!(url in files)) throw new Error('HTTP 404'); return structuredClone(files[url]); },
    loadModel: async (url) => { loaded.push(url); if ([...failing].some((f) => url.includes(f))) throw new Error('bad glb'); return fakeModel(); },
    warn: (m) => warnings.push(m), debug: () => {},
  });
  return { models, fetched, loaded, warnings };
}
const files = (ids: string[]): Record<string, unknown> => ({
  'https://app.local/xr-controllers/manifest.json': { version: 1, profiles: ids.map((id, i) => ({ id, path: `p/${id}`, fallbacks: ids.slice(i + 1), hands: ['left', 'right'] })) },
  ...Object.fromEntries(ids.map((id) => [`https://app.local/xr-controllers/p/${id}/profile.json`, profileJson(id)])),
});
const pad = (trigger = 0, x = 0) => ({ buttons: [{ value: trigger, pressed: trigger === 1, touched: trigger > 0 }, { value: 0, pressed: false, touched: false }, { value: 0, pressed: false, touched: false }, { value: 0, pressed: false, touched: false }], axes: [0, 0, x, 0] });
const input = (over: Partial<ControllerModelInput> = {}): ControllerModelInput => ({ id: -1, handedness: 'right', profiles: ['maker-pad-3'], grip: { position: [0.1, -0.2, 0.3], orientation: [0, 0, 0, 1] }, gamepad: pad(), ...over });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const shownRoot = (models: ControllerModels) => (models.children.at(-1) as THREE.Group).children[0];

test('nothing is fetched before a controller appears, and the model loads from the app folder', async () => {
  const h = harness(files(['maker-pad-3']));
  const world = new THREE.Matrix4();
  h.models.update([], world);
  await settle();
  assert.deepEqual(h.fetched, [], 'no controller: no request');
  h.models.update([input()], world);
  await settle(); await settle();
  h.models.update([input()], world);
  assert.deepEqual(h.fetched, ['https://app.local/xr-controllers/manifest.json', 'https://app.local/xr-controllers/p/maker-pad-3/profile.json']);
  assert.deepEqual(h.loaded, ['https://app.local/xr-controllers/p/maker-pad-3/right.glb']);
  assert.ok(h.models.showing);
  assert.equal(h.models.loadState(-1),'loaded', 'Debug Test reports a loaded model only after it is present');
  const root = shownRoot(h.models);
  assert.deepEqual(new THREE.Vector3().setFromMatrixPosition(root.matrix).toArray(), [0.1, -0.2, 0.3], 'at the grip pose');
  assert.equal(h.warnings.length, 1, 'one warning for the response without nodes');
  assert.match(h.warnings[0], /menu_pressed/);
});

test('a missing manifest gives one warning and no model; controllers keep the ray', async () => {
  const h = harness({});
  const world = new THREE.Matrix4();
  h.models.update([input(), input({ id: -2, handedness: 'left' })], world);
  assert.equal(h.models.loadState(-1),'pending');
  await settle(); await settle();
  h.models.update([input(), input({ id: -2, handedness: 'left' })], world);
  assert.equal(h.models.showing, false);
  assert.equal(h.warnings.length, 1);
  assert.match(h.warnings[0], /controller models unavailable/);
  assert.deepEqual(h.loaded, []);
  assert.equal(h.models.loadState(-1),'failed');
  h.models.setEnabled(false); assert.equal(h.models.loadState(-1),'off');
});

test('a model that fails to load is replaced by its staged fallback', async () => {
  const h = harness(files(['maker-pad-3', 'maker-pad-2']), new Set(['maker-pad-3']));
  const world = new THREE.Matrix4();
  h.models.update([input()], world);
  for (let i = 0; i < 6; i++) await settle();
  h.models.update([input()], world);
  assert.ok(h.models.showing);
  assert.deepEqual(h.loaded, ['https://app.local/xr-controllers/p/maker-pad-3/right.glb', 'https://app.local/xr-controllers/p/maker-pad-2/right.glb']);
  assert.ok(h.warnings.some((w) => /maker-pad-3 \(right\) failed to load/.test(w)));
});

test('trigger and thumbstick move their nodes; hands hide the models; models take no ray hits', async () => {
  const h = harness(files(['maker-pad-3']));
  const world = new THREE.Matrix4();
  h.models.update([input()], world);
  await settle(); await settle();
  h.models.update([input({ gamepad: pad(0, -1) })], world, true);
  assert.equal(h.models.visibleCount, 1);
  assert.equal(h.models.buttonMotion, 0, 'a moving stick is not a button press');
  const root = shownRoot(h.models);
  const node = (name: string) => root.getObjectByName(name)!;
  assert.equal(node('trigger_value').position.y, 0);
  assert.equal(node('x_value').position.y, -0.005, 'stick left: x at its minimum');
  h.models.update([input({ gamepad: pad(1, 1) })], world, true);
  assert.equal(h.models.buttonMotion, 1);
  assert.ok(Math.abs(node('trigger_value').position.y - -0.01) < 1e-9, 'trigger pulled: at its maximum');
  assert.ok(node('trigger_value').quaternion.angleTo(node('trigger_max').quaternion) < 1e-6);
  assert.ok(Math.abs(node('x_value').position.y - 0.005) < 1e-9, 'stick right: x at its maximum');
  h.models.update([input({ gamepad: pad(0.5) })], world, true);
  assert.ok(Math.abs(node('trigger_value').position.y - -0.005) < 1e-9, 'half pulled: half way');
  assert.equal(h.models.buttonMotion, 1, 'a held button is not counted again');

  h.models.update([input({ hidden: true })], world);
  assert.equal(h.models.showing, false, 'a tracked hand of its side hides the model');
  h.models.update([input({ hidden: true }), input({ id: -2, handedness: 'left' })], world);
  await settle(); await settle();
  h.models.update([input({ hidden: true }), input({ id: -2, handedness: 'left' })], world);
  assert.ok(h.models.showing, 'the other controller stays drawn');
  h.models.update([input()], world);
  assert.ok(h.models.showing, 'shown again without hands');
  h.models.update([input({ grip: null })], world);
  assert.equal(h.models.showing, false, 'no grip pose: hidden');

  h.models.update([input()], world);
  h.models.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(0.1, -0.2, 1), new THREE.Vector3(0, 0, -1));
  assert.deepEqual(ray.intersectObject(h.models, true), [], 'rays pass through the model');

  h.models.update([], world);
  assert.equal((h.models.children.at(-1) as THREE.Group).children.length, 0, 'removed with the controller');
  h.models.clearModels();
});

test('the loader names no remote host, no remote profile list and no model factory, and imports the glTF loader lazily', async () => {
  const source = await fs.readFile(path.resolve(import.meta.dirname, '../src/xr-controller-models.ts'), 'utf8');
  assert.doesNotMatch(source, /https:\/\/|cdn|jsdelivr|unpkg|profilesList|XRControllerModelFactory|motion-controllers/i);
  assert.doesNotMatch(source, /^import .*GLTFLoader/m, 'no static import of the glTF loader');
  assert.match(source, /await import\('three\/examples\/jsm\/loaders\/GLTFLoader\.js'\)/);
});

// Intent: Controller models can be switched at runtime. Off loads nothing and shows nothing; turning Realistic on loads the models then.
test('models switched off load nothing and hide the shown model; switching them on loads on first use', async () => {
  const h = harness(files(['maker-pad-3']));
  const world = new THREE.Matrix4();
  h.models.setEnabled(false);
  h.models.update([input()], world); await settle(); await settle(); h.models.update([input()], world);
  assert.deepEqual(h.fetched, [], 'Off: no request');
  assert.equal(h.models.showing, false);
  h.models.setEnabled(true);
  h.models.update([input()], world); await settle(); await settle(); h.models.update([input()], world);
  assert.deepEqual(h.loaded, ['https://app.local/xr-controllers/p/maker-pad-3/right.glb']);
  assert.ok(h.models.showing);
  h.models.setEnabled(false);
  h.models.update([input()], world);
  assert.equal(h.models.showing, false, 'turned off again while a model is loaded');
});
