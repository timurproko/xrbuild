import './dom-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as Kit from '../src/index.ts';
import { setMuted } from '../src/sound.ts';

setMuted(true);
// A primitive placeholder rig made here: a box skinned to a wrist and a finger bone, with clips named like an app's
// model ('Click', 'Touch', 'Grab'). No hand model is part of the kit or its tests.
function placeholderRig(): Kit.GestureHandModel {
  const geometry = new THREE.BoxGeometry(0.2, 1, 0.1, 1, 4, 1);
  const position = geometry.attributes.position, index: number[] = [], weight: number[] = [];
  for (let i = 0; i < position.count; i++) { const finger = position.getY(i) > 0 ? 1 : 0; index.push(finger, 0, 0, 0); weight.push(1, 0, 0, 0); }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
  const wrist = new THREE.Bone(), finger = new THREE.Bone();
  wrist.name = 'wrist'; finger.name = 'finger'; wrist.position.y = -0.5; finger.position.y = 0.5; wrist.add(finger);
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
  mesh.add(wrist); mesh.bind(new THREE.Skeleton([wrist, finger]));
  const scene = new THREE.Group(); scene.add(mesh);
  const bend = (name: string, angle: number) => new THREE.AnimationClip(name, 1, [
    new THREE.QuaternionKeyframeTrack('finger.quaternion', [0, 1], [0, 0, 0, 1, ...new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), angle).toArray()]),
    new THREE.VectorKeyframeTrack('wrist.position', [0, 1], [0, -0.5, 0, 0.4, -0.5, 0]),
  ]);
  return { scene, animations: [bend('Click', 1.2), bend('Touch', 0.4), bend('Grab', 1.5)] };
}
const settle = async (hand: Kit.GestureHand) => { for (let i = 0; i < 100 && !hand.ready && !hand.failed; i++) await new Promise((r) => setTimeout(r, 5)); };
const meshes = (root: THREE.Object3D) => { const out: THREE.Mesh[] = []; root.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); }); return out; };

test('loop time: seamless clips repeat, one-way clips play back and forth, with a hold at each end', () => {
  assert.equal(Kit.loopTime(0.5, 1, 'repeat', 0.2), 0.5);
  assert.equal(Kit.loopTime(1.1, 1, 'repeat', 0.2), 1, 'held at the end');
  assert.ok(Math.abs(Kit.loopTime(1.3, 1, 'repeat', 0.2) - 0.1) < 1e-9, 'then again from the start');
  assert.equal(Kit.loopTime(0.1, 1, 'pingpong', 0.2), 0, 'held at the start');
  assert.ok(Math.abs(Kit.loopTime(0.7, 1, 'pingpong', 0.2) - 0.5) < 1e-9);
  assert.ok(Math.abs(Kit.loopTime(1.9, 1, 'pingpong', 0.2) - 0.5) < 1e-9, 'and back');
  assert.deepEqual([...Kit.GESTURE_NAMES], ['press', 'wipe', 'grab', 'rotate', 'pinch']);
});

test('a gesture hand loads the app\'s model, plays the gesture\'s clip in a holographic material inside its lens', async () => {
  Kit.setGestureHandLoader(async () => placeholderRig());
  try {
    const hand = new Kit.GestureHand({ gesture: 'press', model: 'assets/models/hand.glb', size: 0.032, color: '#5b8cff' });
    assert.equal(hand.ready, false, 'not until the model has loaded');
    await settle(hand);
    assert.equal(hand.ready, true);
    hand.update(0.1);
    const skinned = meshes(hand).filter((m) => (m as THREE.SkinnedMesh).isSkinnedMesh);
    assert.equal(skinned.length, 1);
    const material = skinned[0].material as THREE.ShaderMaterial;
    assert.equal(material.blending, THREE.AdditiveBlending, 'additive: see-through body, bright rim');
    assert.equal(material.depthWrite, false); assert.equal(material.side, THREE.DoubleSide);
    assert.equal(material.uniforms.uLens.value, 0.016, 'clipped to the lens');
    assert.ok(material.uniforms.uFade.value > 0, 'fades toward the forearm');
    // Fit: the posed hand stays within the lens (80% of its diameter).
    const box = new THREE.Box3().setFromObject(skinned[0], true);
    const size = box.getSize(new THREE.Vector3());
    assert.ok(Math.max(size.x, size.y) <= 0.032 && Math.max(size.x, size.y) > 0.01, `fits the lens: ${size.x.toFixed(4)} x ${size.y.toFixed(4)}`);
    const mixer = (hand as unknown as { rig: { mixer: THREE.AnimationMixer } }).rig.mixer;
    const playing = () => (mixer as unknown as { _actions: THREE.AnimationAction[] })._actions.filter((a) => a.isRunning() || a.getEffectiveWeight() > 0).map((a) => a.getClip().name);
    assert.deepEqual(playing(), ['Click'], 'press plays Click');
    hand.setGesture('wipe'); hand.update(0.1);
    assert.deepEqual(playing().sort(), ['Click', 'Touch'], 'crossfading to Touch');
    hand.update(0.5);
    assert.deepEqual(playing(), ['Touch'], 'then Touch alone');
    hand.setColor('#ff0000');
    assert.equal(material.uniforms.uColor.value.getHexString(), 'ff0000', 'follows the theme accent');
    hand.dispose(); hand.dispose();
  } finally { Kit.setGestureHandLoader(null); }
});

test('without a model, or when it fails, the guide bar keeps its line icon; with one the hand takes the icon slot', async () => {
  const quiet = console.warn; console.warn = () => {};
  try {
    const plain = new Kit.GuideBar({ text: 'Wipe', gesture: 'wipe', shown: true });
    plain.update(1);
    const icon = (plain as unknown as { icon: Kit.Icon }).icon;
    assert.equal(icon.visible, true, 'the gesture\'s line icon');
    assert.equal((plain as unknown as { hand: unknown }).hand, null, 'no hand without a model');
    plain.dispose();

    Kit.setGestureHandLoader(async () => { throw new Error('404'); });
    const broken = new Kit.GuideBar({ text: 'Wipe', gesture: 'wipe', handModel: 'missing.glb', shown: true });
    const brokenHand = (broken as unknown as { hand: Kit.GestureHand }).hand;
    await settle(brokenHand);
    broken.update(1 / 60);
    assert.equal(brokenHand.failed, true);
    assert.ok(meshes((broken as unknown as { icon: Kit.Icon }).icon).every((m) => (m.material as THREE.MeshBasicMaterial).opacity > 0.5), 'the icon stays');
    broken.dispose();

    Kit.setGestureHandLoader(async () => placeholderRig());
    Kit.setGestureHandModel('assets/models/hand.glb', { views: { grab: [0, 0.5, 0] } });
    const bar = new Kit.GuideBar({ label: 'Grab', text: 'Hold the molecule', gesture: 'grab', shown: true });
    const hand = (bar as unknown as { hand: Kit.GestureHand }).hand;
    await settle(hand);
    for (let i = 0; i < 10; i++) bar.update(1 / 60);
    assert.ok(meshes((bar as unknown as { icon: Kit.Icon }).icon).every((m) => (m.material as THREE.MeshBasicMaterial).opacity < 0.01), 'the line icon gives way to the hand');
    assert.ok(hand.opacity > 0.5, 'the hand shows');
    assert.ok(Math.abs(hand.position.x - (bar as unknown as { icon: Kit.Icon }).icon.position.x) < 1e-9, 'in the icon slot');
    const root = (hand as unknown as { rig: { root: THREE.Object3D } }).rig.root;
    assert.ok(Math.abs(root.rotation.y - 0.5) < 1e-9, 'the kit model\'s view for the gesture');
    bar.setContent({ label: 'Press', text: 'Start', gesture: 'press' });
    for (let i = 0; i < 40; i++) bar.update(1 / 60);
    assert.equal(hand.gesture, 'press', 'a new instruction switches the gesture with the text');
    bar.dispose();
    assert.equal(hand.parent, null, 'disposed with the bar');
  } finally { console.warn = quiet; Kit.setGestureHandLoader(null); Kit.setGestureHandModel(null); }
});
