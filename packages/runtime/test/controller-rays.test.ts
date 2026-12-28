import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Interactor, FIRST_CONTROLLER_ID } from '../src/interaction/core/interactor.ts';
import { PokeTarget } from '../src/interaction/core/targets.ts';
import { ControllerRays, CONTROLLER_RAY_LOOK } from '../src/xr-controller-rays.ts';

const ID = FIRST_CONTROLLER_ID;
const ray = (x: number) => new THREE.Ray(new THREE.Vector3(x, 0, 0.3), new THREE.Vector3(0, 0, -1));
const shown = (rays: ControllerRays) => rays.children.filter((o) => o.visible).length;

function setup() {
  const ix = new Interactor();
  ix.add(new PokeTarget(new THREE.Object3D(), { inside: (x, y) => Math.abs(x) < 0.02 && Math.abs(y) < 0.02, top: 0.02, travel: 0.008 }));
  ix.update([], 1);
  return { ix, rays: new ControllerRays() };
}

test('controller rays: the beam ends at the hovered target and the cursor sits there', () => {
  const { ix, rays } = setup();
  ix.rayMove(ID, ray(0));
  ix.update([], 1);
  rays.update([{ id: ID, ray: ray(0) }], ix, 1);
  const [beam, cursor] = rays.children as THREE.Mesh[];
  assert.ok(Math.abs(beam.scale.y - 0.28) < 1e-9, `beam length ${beam.scale.y}`);
  assert.ok(Math.abs(beam.position.z - 0.16) < 1e-9, 'centred between the controller and the hit');
  assert.ok(cursor.visible);
  assert.ok(Math.abs(cursor.position.z - 0.021) < 1e-9, 'a millimetre in front of the surface');
});

test('controller rays: without a hit the beam has a fixed length and no cursor; scale follows the scene', () => {
  const { ix, rays } = setup();
  rays.update([{ id: ID, ray: ray(0.5) }], ix, 10);
  const [beam, cursor] = rays.children as THREE.Mesh[];
  assert.ok(Math.abs(beam.scale.y - CONTROLLER_RAY_LOOK.length * 10) < 1e-9);
  assert.ok(Math.abs(beam.scale.x - CONTROLLER_RAY_LOOK.beamRadius * 10) < 1e-12);
  assert.equal(cursor.visible, false);
  assert.ok(rays.showing);
});

test('controller rays: hidden without a pose, removed when the controller is gone', () => {
  const { ix, rays } = setup();
  rays.update([{ id: ID, ray: ray(0) }, { id: ID - 1, ray: ray(0.5) }], ix, 1);
  assert.equal(rays.children.length, 4);
  rays.update([{ id: ID, ray: null }, { id: ID - 1, ray: ray(0.5) }], ix, 1);
  assert.equal(shown(rays), 1, 'only the second beam');
  rays.update([], ix, 1);
  assert.equal(rays.children.length, 0);
  assert.equal(rays.showing, false);
});

test('approved headset dot faces each eye and draws without depth occlusion', () => {
  const { ix, rays } = setup();
  ix.rayMove(ID, ray(0)); ix.update([], 1);
  rays.update([{ id: ID, ray: ray(0) }], ix, 1);
  const cursor = rays.children[1] as THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0.4, 0.7, 1); camera.updateMatrixWorld();
  let cleared = false, writeEnabled = false;
  const renderer = { state: { buffers: { depth: { setMask: (value: boolean) => { writeEnabled = value; } } } }, clearDepth: () => { cleared = true; } };
  (cursor.onBeforeRender as Function)(renderer, new THREE.Scene(), camera, cursor.geometry, cursor.material, null);
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(cursor.quaternion);
  const expected = camera.position.clone().sub(cursor.position).normalize();
  assert.ok(normal.distanceTo(expected) < 1e-9);
  assert.equal(cursor.material.depthTest, false);
  assert.equal(cursor.material.depthWrite, false);
  assert.equal(cursor.scale.x, 0.005);
  assert.ok(writeEnabled && cleared);
});
