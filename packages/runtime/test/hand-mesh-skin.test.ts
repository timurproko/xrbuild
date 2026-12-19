import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { meshMotion } from '../src/hand-mesh-motion.ts';
import { buildMeshSkin, skinHeldMesh } from '../src/hand-mesh-skin.ts';
import type { Vec3 } from '../src/protocol.ts';
import { openHand } from './fixtures.ts';

// Intent (task XR2-98 from XR2-89): a held fit follows each finger bone from the skeleton it was fitted from to the
// current one, instead of moving as one rigid piece with the palm.
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];
/** Vertices on every joint and at the middle of every bone: a stand-in skin whose correct place on a moved skeleton is known. */
function skinOn(hand: Vec3[]): Float32Array {
  const points = [...hand, ...BONES.map(([a, b]) => hand[a].map((v, i) => (v + hand[b][i]) / 2) as Vec3)];
  return new Float32Array(points.flat());
}
const point = (positions: Float32Array, i: number) => new THREE.Vector3(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]);
const curl = (hand: Vec3[], chain: number[], pivot: number, rad: number): Vec3[] => {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), rad), origin = new THREE.Vector3(...hand[pivot]);
  return hand.map((p, i) => chain.includes(i) ? new THREE.Vector3(...p).sub(origin).applyQuaternion(q).add(origin).toArray() as Vec3 : p);
};
const rigidly = (hand: Vec3[]): Vec3[] => {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(.1, -.05, .02), new THREE.Quaternion().setFromEuler(new THREE.Euler(.4, -.7, .3)), new THREE.Vector3(1, 1, 1));
  return hand.map(p => new THREE.Vector3(...p).applyMatrix4(m).toArray() as Vec3);
};

test('a curled finger drags its fingertip vertex along while the palm vertices follow the palm', () => {
  const source = openHand([0, 0, .2]);
  const bent = curl(curl(source, [6, 7, 8], 5, 1.1), [7, 8], 6, .7), current = rigidly(bent);
  const positions = skinOn(source), motion = meshMotion({ id: 1, handedness: 'right', keypoints: source }, { id: 1, handedness: 'right', keypoints: current })!;
  const skinned = skinHeldMesh(buildMeshSkin(source, positions), source, current, motion.transform, positions);
  const toWorld = new THREE.Matrix4().fromArray(motion.transform);
  const placed = (i: number) => point(skinned, i).applyMatrix4(toWorld), rigid = (i: number) => point(positions, i).applyMatrix4(toWorld);
  const tip = placed(8).distanceTo(new THREE.Vector3(...current[8]));
  assert.ok(tip < .002, `index tip lands within 2 mm of the current tip, off by ${(tip * 1000).toFixed(1)} mm`);
  assert.ok(rigid(8).distanceTo(new THREE.Vector3(...current[8])) > .05, 'the rigid palm motion leaves the same vertex far off');
  for (const joint of [0, 5, 9, 17]) assert.ok(placed(joint).distanceTo(rigid(joint)) < 1e-6, 'palm vertices stay on the rigid palm motion');
  // The fixture's fingers are only 15 mm apart, so the weight a neighbouring bent finger keeps (exp(-15/4)) shows as a small pull.
  for (const joint of [9, 10, 11, 12]) assert.ok(placed(joint).distanceTo(new THREE.Vector3(...current[joint])) < .003, 'an unbent finger stays with the palm');
});

test('a skeleton that only moved rigidly returns the fit\'s own vertices', () => {
  const source = openHand([0, 0, .2]), current = rigidly(source), positions = skinOn(source);
  const motion = meshMotion({ id: 1, handedness: 'right', keypoints: source }, { id: 1, handedness: 'right', keypoints: current })!;
  assert.equal(skinHeldMesh(buildMeshSkin(source, positions), source, current, motion.transform, positions), positions);
});

test('weights of every vertex sum to one over at most three segments', () => {
  const source = openHand([0, 0, .2]), skin = buildMeshSkin(source, skinOn(source));
  for (let v = 0; v < skin.weights.length / 3; v++) assert.ok(Math.abs(skin.weights[3 * v] + skin.weights[3 * v + 1] + skin.weights[3 * v + 2] - 1) < 1e-6);
});

test('a finger folded straight back (opposite direction) still skins to finite vertices', () => {
  const source = openHand([0, 0, .2]), current = curl(source, [6, 7, 8], 5, Math.PI), positions = skinOn(source);
  const skinned = skinHeldMesh(buildMeshSkin(source, positions), source, current, new THREE.Matrix4().elements, positions);
  assert.ok(skinned.every(Number.isFinite));
  assert.ok(point(skinned, 8).distanceTo(new THREE.Vector3(...current[8])) < .004, 'the tip follows even a 180-degree fold, within the neighbouring finger\'s small pull');
});
