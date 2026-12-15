import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { HANDS_RENDER_ORDER, HandVisual } from '../src/hand-visual.ts';
import { HAND_APPEARANCE_DEFAULTS } from '../src/hand-profile.ts';
import { HandInput } from '../src/hands.ts';
import { PanelFrame } from '../src/stereo.ts';
import { projectToPanel } from '../src/pointer.ts';
import { DEFAULT_DISPLAY } from '../src/host.ts';
import { decodeMessage, type HandsMessage } from '../src/protocol.ts';
import { handsMessage } from './fixtures.ts';
function fixture() {
  const input = new HandInput({ smoothing: false, prediction: false });
  input.push(decodeMessage(handsMessage([{ id: 1, grabbing: true }], 0)) as HandsMessage, 0);
  const hands = input.sample(0), panel = new PanelFrame(); return { input, hands, panel };
}
const snapshot = (v: HandVisual) => v.children.map(c => ({ visible: c.visible, matrix: (c as THREE.InstancedMesh).instanceMatrix ? Array.from((c as THREE.InstancedMesh).instanceMatrix.array) : c.position.toArray(), colour: ((c as THREE.Mesh).material as THREE.MeshStandardMaterial).color.toArray(), opacity: ((c as THREE.Mesh).material as THREE.MeshStandardMaterial).opacity }));
test('absent and exact default appearance leave material values and drawing matrices unchanged', () => {
  const { hands, panel } = fixture(), original = new HandVisual(), defaults = new HandVisual();
  original.update(hands, panel); defaults.applyAppearance(HAND_APPEARANCE_DEFAULTS); defaults.update(hands, panel);
  assert.deepEqual(snapshot(defaults), snapshot(original));
  defaults.applyAppearance(); defaults.update(hands, panel); assert.deepEqual(snapshot(defaults), snapshot(original));
  assert.equal((defaults.children[0] as THREE.InstancedMesh).count, 21);
  assert.equal(defaults.children[2].visible, true, 'grab alone shows existing indicator');
});
test('appearance mutates drawing only and retains constructor styles when overrides are removed', () => {
  const { input, hands, panel } = fixture(), v = new HandVisual({ jointDiameterM: .02, opacity: .7 });
  const before = structuredClone(hands), pointer = projectToPanel([0, 0, .6], hands[0].keypoints[8], DEFAULT_DISPLAY);
  const material = (v.children[0] as THREE.Mesh).material;
  v.applyAppearance({ showJoints: false, showBones: false, showPinchGrabIndicator: false, jointDiameterMm: 30, opacity: .1, jointColorLinear: [1, 0, 0] });
  v.update(hands, panel);
  assert.equal(v.children[0].visible, false); assert.equal(v.children[1].visible, false); assert.equal(v.children[2].visible, false);
  assert.equal((v.children[0] as THREE.Mesh).material, material);
  assert.deepEqual(hands, before); assert.equal(input.count, 1);
  assert.deepEqual(projectToPanel([0, 0, .6], hands[0].keypoints[8], DEFAULT_DISPLAY), pointer);
  v.applyAppearance(); v.update(hands, panel); assert.equal(v.style.jointDiameterM, .02); assert.equal(v.style.opacity, .7);
  assert.ok(v.children.slice(0, 3).every(c => c.visible));
  assert.equal(v.children[3].visible, false, 'unused second-hand marker stays hidden');
});

test('shininess changes only skeleton roughness, and its default keeps the original look', () => {
  const v = new HandVisual(), roughness = () => [0, 1].map(i => ((v.children[i] as THREE.Mesh).material as THREE.MeshStandardMaterial).roughness);
  const original = roughness();
  assert.ok(Math.abs(original[0] - .5) < 1e-9 && Math.abs(original[1] - .1) < 1e-9, 'joints .5 and bones .1 by default');
  v.applyAppearance({ shininess: 1 }); assert.deepEqual(roughness().map(r => +r.toFixed(3)), [.444, 0]);
  v.applyAppearance({ shininess: 0 }); assert.deepEqual(roughness(), [1, 1]);
  v.applyAppearance(); assert.deepEqual(roughness(), original);
});

test('hands are the top layer: every part sorts after the scene and a depth clear runs right before them', () => {
  const visual = new HandVisual();
  const clear = visual.getObjectByName('app-hands-depth-clear') as THREE.Mesh;
  assert.ok(clear, 'a depth clear object');
  assert.equal(clear.renderOrder, HANDS_RENDER_ORDER);
  assert.equal((clear.material as THREE.Material).transparent, true, 'sorted with the hand parts in the last pass');
  // An app's last transparent object with depthWrite false leaves depth writes masked off, and WebGL then skips a depth
  // clear (three.js's clearDepth() does not unmask): fingers were cut by the scene. Writes are enabled before the clear.
  let depthMask = false; const cleared: boolean[] = [];
  const renderer = { state: { buffers: { depth: { setMask: (on: boolean) => { depthMask = on; } } } }, clearDepth: () => cleared.push(depthMask) };
  clear.onBeforeRender(renderer as never, null as never, null as never, null as never, null as never, null as never);
  assert.deepEqual(cleared, [true], 'cleared once, with depth writes enabled');
  visual.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh === clear) return;
    assert.ok(mesh.renderOrder > HANDS_RENDER_ORDER, `${mesh.name || mesh.type} draws after the depth clear`);
    assert.equal((mesh.material as THREE.Material).transparent, true, 'in the last (transparent) pass');
  });
});

test('every appearance field a preset can carry is accepted by the native host (no "invalid managed Hands profile")', async () => {
  const native = await import('node:fs/promises').then(fs => fs.readFile(new URL('../../../native/host/src/hand_profile.h', import.meta.url), 'utf8'));
  const validator = native.slice(native.indexOf('inline bool validProfile'), native.indexOf('inline bool validEnvelope'));
  for (const key of Object.keys(HAND_APPEARANCE_DEFAULTS)) assert.match(validator, new RegExp(`"${key}"`), `native host accepts appearance.${key}`);
});

test('an app can let the scene occlude its hands; by default they are drawn over it', () => {
  const visual = new HandVisual(), clear = visual.getObjectByName('app-hands-depth-clear') as THREE.Mesh;
  assert.equal(visual.overScene, true, 'default: over the scene');
  visual.overScene = false;
  assert.equal(clear.visible, false, 'no depth clear: the scene depth stays and occludes the hands');
  visual.overScene = true;
  assert.equal(clear.visible, true);
});
