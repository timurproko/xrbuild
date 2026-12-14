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

test('loop time: eased passes with a hold at each end, never a jump (repeat returns to the start in an eased move)', () => {
  assert.equal(Kit.loopTime(0.1, 1, 'repeat', 0.2), 0, 'held at the start');
  assert.ok(Math.abs(Kit.loopTime(0.7, 1, 'repeat', 0.2) - 0.5) < 1e-9, 'half way at the middle of the pass');
  assert.equal(Kit.loopTime(1.3, 1, 'repeat', 0.2), 1, 'held at the end');
  assert.ok(Kit.loopTime(1.6, 1, 'repeat', 0.2) < 1 && Kit.loopTime(1.6, 1, 'repeat', 0.2) > 0, 'then eases back, not a snap');
  for (const mode of ['repeat', 'pingpong'] as const) {
    let previous = Kit.loopTime(0, 1, mode, 0.2), worst = 0;
    for (let t = 0.002; t < 8; t += 0.002) { const now = Kit.loopTime(t, 1, mode, 0.2); worst = Math.max(worst, Math.abs(now - previous)); previous = now; }
    assert.ok(worst < 0.01, `${mode}: continuous (largest step ${worst.toFixed(4)} s of clip per 2 ms)`);
  }
  // Rest at every turn: the clip time barely moves just after a hold ends (zero speed there).
  assert.ok(Kit.loopTime(0.21, 1, 'pingpong', 0.2) < 1e-4, 'eases out of the hold');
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
    plain.setProgress(1); plain.update(1);
    assert.equal((plain as unknown as { check: Kit.Icon }).check.visible, true, 'line gesture becomes a line check');
    assert.equal(plain.getObjectByName('GestureCheck'), undefined);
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
    bar.update(0.1);
    assert.ok(hand.opacity > 0 && hand.opacity < 1, 'hand fades in over the fallback');
    for (let i = 0; i < 10; i++) bar.update(1 / 60);
    assert.ok(meshes((bar as unknown as { icon: Kit.Icon }).icon).every((m) => (m.material as THREE.MeshBasicMaterial).opacity < 0.01), 'the line icon gives way to the hand');
    assert.ok(hand.opacity > 0.5, 'the hand shows');
    assert.ok(Math.abs(hand.position.x - (bar as unknown as { icon: Kit.Icon }).icon.position.x) < 1e-9, 'in the icon slot');
    const root = (hand as unknown as { rig: { root: THREE.Object3D } }).rig.root;
    // The kit model's view for the gesture, turned to the user's own view (half a turn about the vertical) by default.
    const expected = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.5, 0)));
    assert.ok(root.quaternion.angleTo(expected) < 1e-6, 'the kit model\'s view for the gesture, seen as the user sees their hand');
    bar.setContent({ label: 'Press', text: 'Start', gesture: 'press' });
    for (let i = 0; i < 40; i++) bar.update(1 / 60);
    assert.equal(hand.gesture, 'press', 'a new instruction switches the gesture with the text');
    bar.dispose();
    assert.equal(hand.parent, null, 'disposed with the bar');
  } finally { console.warn = quiet; Kit.setGestureHandLoader(null); Kit.setGestureHandModel(null); }
});

test('the model becomes a centred relief check without fading or moving its well', async () => {
  Kit.setGestureHandLoader(async () => placeholderRig());
  const bar = new Kit.GuideBar({ text: 'Wipe', gesture: 'wipe', handModel: 'rig', theme: 'glass', shown: true, progress: 0.99 });
  try {
    const { hand, check: line } = bar as unknown as { hand: Kit.GestureHand; check: Kit.Icon };
    await settle(hand); bar.update(0.5);
    const well = meshes(hand).find(m => m.geometry instanceof THREE.CircleGeometry)!;
    const opacity = (well.material as THREE.Material).opacity;
    const skin = meshes(hand).find(m => (m as THREE.SkinnedMesh).isSkinnedMesh)!.material as THREE.ShaderMaterial;
    bar.setProgress(1); bar.hide(); bar.update(0.1);
    const check = hand.getObjectByName('GestureCheck') as THREE.Mesh<THREE.ExtrudeGeometry, THREE.ShaderMaterial>;
    assert.ok(check.visible && !line.visible);
    assert.equal(check.parent, well.parent);
    assert.equal(check.position.x, well.position.x); assert.equal(check.position.y, well.position.y);
    assert.ok(check.geometry instanceof THREE.ExtrudeGeometry);
    const size = new THREE.Box3().setFromObject(check).getSize(new THREE.Vector3());
    assert.ok(size.x > hand.size * 0.5 && size.x < hand.size * 0.8 && size.z > 0.001);
    assert.equal(check.material.fragmentShader, skin.fragmentShader);
    for (const key of ['uColor', 'uRim', 'uLight']) assert.equal(check.material.uniforms[key], skin.uniforms[key]);
    assert.equal(check.material.blending, skin.blending);
    assert.equal(check.material.uniforms.uOpacity.value, 0.5); assert.equal(skin.uniforms.uOpacity.value, 0.5);
    assert.equal((well.material as THREE.Material).opacity, opacity);
    bar.update(0.1); bar.update(1.19);
    assert.ok(bar.isShown && check.visible && !line.visible);
    assert.equal(check.rotation.y, 0); assert.equal(check.material.uniforms.uOpacity.value, 1);
    assert.equal(skin.uniforms.uOpacity.value, 0); assert.equal((well.material as THREE.Material).opacity, opacity);
    bar.update(0.02); assert.equal(bar.isShown, false);
    bar.update(0.05); assert.ok(check.material.uniforms.uOpacity.value < 1);
    bar.setProgress(null); bar.show(); bar.update(0.5); assert.equal(check.visible, false);
    let released = 0;
    check.geometry.addEventListener('dispose', () => released++); check.material.addEventListener('dispose', () => released++);
    bar.dispose(); bar.dispose(); assert.equal(released, 2);
  } finally { bar.dispose(); Kit.setGestureHandLoader(null); }
});

test('the actual skinned pose stays continuous through holds, turns, clip boundaries and a new view', async () => {
  Kit.setGestureHandLoader(async () => placeholderRig());
  try {
    const hand = new Kit.GestureHand({ gesture: 'press', model: 'rig', views: { wipe: [0, 0.6, 0] } });
    await settle(hand);
    const mesh = meshes(hand).find(m => (m as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh;
    function pose(dt: number) {
      hand.update(dt); hand.updateMatrixWorld(true);
      return Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) =>
        mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld));
    }
    let last = pose(0);
    for (let i = 0; i < 800; i++) {
      if (i === 290) hand.setGesture('wipe');
      const next = pose(1 / 120);
      const distance = Math.max(...last.map((v, j) => v.distanceTo(next[j])));
      assert.ok(distance < 0.002, `posed vertex moved ${distance} at sample ${i}`);
      last = next;
    }
    hand.dispose();
  } finally { Kit.setGestureHandLoader(null); }
});

test('a sideways rig is framed from the wrist to the knuckles, upright and close in the glass well', async () => {
  Kit.setGestureHandLoader(async () => {
    const rig = placeholderRig(), mesh = rig.scene.children[0] as THREE.SkinnedMesh;
    for (let i = 0; i < 4; i++) {
      const base = new THREE.Bone(), tip = new THREE.Bone();
      base.name = `knuckle${i}`; base.position.set(0.5, (i - 1.5) * 0.1, 0); tip.position.x = 0.4;
      base.add(tip); mesh.skeleton.bones[0].add(base);
    }
    return rig;
  });
  try {
    const hand = new Kit.GestureHand({ gesture: 'wipe', model: 'sideways', playing: false });
    await settle(hand); hand.update(0.1);
    const at = (name: string) => hand.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
    const base = at('wrist'), tip = at('knuckle1');
    assert.ok(tip.y - base.y > hand.size * 0.36, 'fingers point up and fill the slot');
    assert.ok(Math.abs(tip.x - base.x) < hand.size * 0.06);
    hand.update(1); assert.ok(at('knuckle1').distanceTo(tip) < 1e-8, 'reduced motion holds a pose');
    hand.setGesture('pinch'); assert.equal(hand.ready, false, 'missing clip leaves the line fallback');
    hand.setGesture('press'); assert.equal(hand.ready, true);
    hand.dispose();
  } finally { Kit.setGestureHandLoader(null); }
});

test('orientation: the user\'s view by default, as authored on request; the lens is a soft inset unless asked otherwise', async () => {
  Kit.setGestureHandLoader(async () => placeholderRig());
  try {
    const user = new Kit.GestureHand({ gesture: 'press', model: 'assets/models/hand.glb' });
    const model = new Kit.GestureHand({ gesture: 'press', model: 'assets/models/hand.glb', orientation: 'model', lens: 'dark' });
    await settle(user); await settle(model);
    const rootOf = (h: Kit.GestureHand) => (h as unknown as { rig: { root: THREE.Object3D } }).rig.root;
    assert.ok(Math.abs(rootOf(user).quaternion.angleTo(rootOf(model).quaternion) - Math.PI) < 1e-6, 'half a turn apart');
    const lensOf = (h: Kit.GestureHand) => (h as unknown as { lens: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }).lens.material;
    assert.ok(lensOf(user).opacity < 0.2, 'the inset is a faint well, not a dark disc');
    assert.ok(lensOf(model).opacity > 0.8, 'the dark lens stays available');
    user.setLightSurface(true);
    const material = (user as unknown as { material: THREE.ShaderMaterial }).material;
    assert.equal(material.blending, THREE.NormalBlending, 'on light glass the hand is a tinted body, not an additive glow');
    user.setLightSurface(false);
    assert.equal(material.blending, THREE.AdditiveBlending);
    user.dispose(); model.dispose();
  } finally { Kit.setGestureHandLoader(null); }
});
