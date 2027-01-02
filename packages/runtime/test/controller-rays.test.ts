import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Interactor, FIRST_CONTROLLER_ID } from '../src/interaction/core/interactor.ts';
import { PokeTarget } from '../src/interaction/core/targets.ts';
import { ControllerRays, CONTROLLER_RAY_LOOK } from '../src/xr-controller-rays.ts';
import { RING_HOVER_SCALE } from '../src/interaction/core/cursor-drawing.ts';
import { DEFAULT_POINTER_LOOK } from '../src/pointer-look.ts';
import { rigMatrix, VirtualPanel } from '../src/webxr.ts';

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

test('Debug Test distinguishes an actual dot offset in millimetres from a missing dot', () => {
  const {ix,rays}=setup(), input={id:ID,ray:ray(0)};
  ix.rayMove(ID,input.ray); ix.update([],1); rays.update([input],ix,1);
  assert.deepEqual(rays.diagnostic(input,1),{hit:true,offsetMm:0,tipGapMm:null});
  assert.deepEqual(rays.diagnostic({id:ID,ray:ray(0.012)},2),{hit:true,offsetMm:6,tipGapMm:null});
  rays.clearRays(); assert.deepEqual(rays.diagnostic(input,1),{hit:false,offsetMm:null,tipGapMm:null});
});

test('Debug Test reads the controller whose dot is on a control, whichever hand holds it', () => {
  const {ix,rays}=setup(), idle={id:ID,ray:ray(0.5)}, pointing={id:ID-1,ray:ray(0)};
  for (const c of [idle,pointing]) ix.rayMove(c.id,c.ray);
  ix.update([],1); rays.update([idle,pointing],ix,1);
  assert.equal(rays.pointing([idle,pointing]),pointing);
  assert.equal(rays.pointing([{id:ID-2,ray:null},idle]),idle,'with no dot on a control, the first controller with a ray');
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
  assert.equal(cursor.scale.x, 0.005 * RING_HOVER_SCALE, 'tightened over a target');
  assert.ok(writeEnabled && cleared);
});

// The reported bug: in a headset the dot was drawn away from the tip of its ray. three draws the dot with each eye
// camera of its XR camera; that camera has no parent, and WebXRManager.updateCamera sets its matrixWorld to the rig
// (the app camera's parent) times the eye pose, the way this test builds it.
test('headset dot faces the eye where the rig puts it and keeps the view three draws it with', () => {
  const { ix, rays } = setup();
  ix.rayMove(ID, ray(0)); ix.update([], 1);
  rays.update([{ id: ID, ray: ray(0) }], ix, 1);
  const cursor = rays.children[1] as THREE.Mesh;
  // UI Kit's mapping: scene units are panel metres from the panel centre, anchored in front of the first head pose.
  const panel = new VirtualPanel({ distanceM: 0.45, dropM: 0.15 });
  panel.anchor(new THREE.Vector3(0, 1.6, 0), new THREE.Quaternion());
  const rig = rigMatrix(new THREE.Matrix4(), panel);
  // The left eye, with the head 25 cm behind where the session started.
  const eyeCamera = new THREE.PerspectiveCamera();
  eyeCamera.position.set(-0.032, 1.6, 0.25); eyeCamera.updateMatrix();
  eyeCamera.matrixWorld.multiplyMatrices(rig, eyeCamera.matrix);
  eyeCamera.matrixWorldInverse.copy(eyeCamera.matrixWorld).invert();
  const view = eyeCamera.matrixWorldInverse.clone();
  const renderer = { state: { buffers: { depth: { setMask: () => {} } } }, clearDepth: () => {} };
  (cursor.onBeforeRender as Function)(renderer, new THREE.Scene(), eyeCamera, cursor.geometry, cursor.material, null);
  assert.ok(eyeCamera.matrixWorldInverse.equals(view), 'the eye camera keeps the rig in the view the dot is drawn with');
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(cursor.quaternion);
  const eyeInScene = new THREE.Vector3(-0.032, 0.15, 0.7);  // 15 cm above the panel centre, 0.45 + 0.25 m in front
  assert.ok(normal.distanceTo(eyeInScene.sub(cursor.position).normalize()) < 1e-9, 'the dot faces the rigged eye');
});

// The ask: the live Pointer and Input test logs how far the dot is drawn from its ray's tip, so a headset run catches
// a dot drawn away from the tip although its scene position is right, as it was when the dot turned to the eye with
// camera.getWorldPosition.
test('the drawn dot-to-tip gap reads the dot on the tip, and about 480 mm with the dot drawn through a view without the rig', () => {
  const { ix, rays } = setup(), input = { id: ID, ray: ray(0) };
  ix.rayMove(ID, input.ray); ix.update([], 1);
  rays.update([input], ix, 1);
  rays.updateMatrixWorld(true);
  const [beam, cursor] = rays.children as THREE.Mesh[];
  // A headset session in the 'local' space starts with the head at its origin; UI Kit's panel is anchored in front of it.
  const panel = new VirtualPanel();
  panel.anchor(new THREE.Vector3(), new THREE.Quaternion());
  const rig = rigMatrix(new THREE.Matrix4(), panel);
  const renderer = { state: { buffers: { depth: { setMask: () => {} } } }, clearDepth: () => {} }, scene = new THREE.Scene();
  // What three does for each eye: WebXRManager sets the eye camera's matrixWorld to the rig times the eye pose, then
  // renderObject runs onBeforeRender, builds modelViewMatrix and runs onAfterRender, the beam before the dot.
  const draw = () => {
    const eyeCamera = new THREE.PerspectiveCamera();
    eyeCamera.position.set(-0.032, 0, 0.25); eyeCamera.updateMatrix();
    eyeCamera.matrixWorld.multiplyMatrices(rig, eyeCamera.matrix);
    eyeCamera.matrixWorldInverse.copy(eyeCamera.matrixWorld).invert();
    for (const mesh of [beam, cursor]) {
      mesh.onBeforeRender(renderer as unknown as THREE.WebGLRenderer, scene, eyeCamera, mesh.geometry, mesh.material as THREE.Material, null);
      mesh.modelViewMatrix.multiplyMatrices(eyeCamera.matrixWorldInverse, mesh.matrixWorld);
      mesh.onAfterRender(renderer as unknown as THREE.WebGLRenderer, scene, eyeCamera, mesh.geometry, mesh.material as THREE.Material, null);
    }
  };
  assert.equal(rays.diagnostic(input, 1).tipGapMm, null, 'nothing drawn yet');
  draw();
  assert.deepEqual(rays.diagnostic(input, 1), { hit: true, offsetMm: 0, tipGapMm: 1 }, 'the dot sits 1 mm in front of the hit its beam ends at');
  // The old fault: getWorldPosition rebuilds the eye camera's matrices from its pose alone, dropping the rig.
  cursor.onBeforeRender = (_renderer, _scene, camera) => { cursor.lookAt(camera.getWorldPosition(new THREE.Vector3())); cursor.updateMatrixWorld(true); };
  draw();
  // The rig puts the panel 0.45 m ahead of and 0.15 m below the head's start; dropping it moves the dot by that much,
  // and the dot is 1 mm nearer than the tip.
  assert.deepEqual(rays.diagnostic(input, 1), { hit: true, offsetMm: 0, tipGapMm: Math.round(Math.hypot(0.15, 0.451) * 1000) }, 'the scene offset still reads 0 mm');
});

// XR2-806: the Pointer tab's ray and dot settings reach every pointer drawn in the headset.
const mesh = (rays: ControllerRays, i: number) => rays.children[i] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
const hovering = (down = false) => {
  const { ix, rays } = setup();
  ix.rayMove(ID, ray(0)); if (down) ix.rayDown(ID, ray(0)); ix.update([], 1);
  return { ix, rays };
};

test('pointer look: the ray takes its colour, brightens over a control and keeps its colour there', () => {
  const { ix, rays } = hovering();
  rays.setLook({ ...DEFAULT_POINTER_LOOK, rayColor: '#ff0000' });
  rays.update([{ id: ID, ray: ray(0) }], ix, 1);
  assert.equal(mesh(rays, 0).material.color.getHexString(), 'ff0000');
  assert.equal(mesh(rays, 0).material.opacity, 1, 'bright over a control');
  ix.rayMove(ID, ray(0.5)); ix.update([], 1);
  rays.update([{ id: ID, ray: ray(0.5) }], ix, 1);
  assert.equal(mesh(rays, 0).material.color.getHexString(), 'ff0000');
  assert.equal(mesh(rays, 0).material.opacity, 0.55, 'dimmer off a control');
});

// Intent: the Pointer tab's Dot Mode picks each input's dot apart from its ray (the approved Pointer tab design).
test('pointer look: each input shows its dot with or without its beam, and Dot off hides every dot', () => {
  const { ix, rays } = hovering();
  rays.setLook({ ...DEFAULT_POINTER_LOOK, controllerDot: false });
  rays.update([{ id: ID, ray: ray(0), beam: false }], ix, 1);
  assert.equal(mesh(rays, 1).visible, false, 'a controller without its dot shows none, beam or not');
  rays.setLook(DEFAULT_POINTER_LOOK);
  rays.update([{ id: ID, ray: ray(0), beam: false }], ix, 1);
  assert.deepEqual([mesh(rays, 0).visible, mesh(rays, 1).visible], [false, true], 'the dot alone, without a beam');
  rays.update([{ id: ID, ray: ray(0), dot: false }], ix, 1);
  assert.deepEqual([mesh(rays, 0).visible, mesh(rays, 1).visible], [true, false], 'an input that says no dot shows its beam alone');
  rays.setLook({ ...DEFAULT_POINTER_LOOK, rayDot: false });
  rays.update([{ id: ID, ray: ray(0), beam: false }], ix, 1);
  assert.equal(mesh(rays, 1).visible, false, 'Dot off: no dot even without a beam');
});

test('pointer look: the dot takes its style, colour and scale, and dips while pressed', () => {
  const { ix, rays } = hovering();
  const look = { ...DEFAULT_POINTER_LOOK, dotStyle: 'ring-dot' as const, dotColor: '#00ff00', dotScale: 2.5 };
  rays.setLook(look);
  rays.update([{ id: ID, ray: ray(0) }], ix, 1);
  const dot = mesh(rays, 1), still = dot.scale.x;
  assert.equal(dot.material.color.getHexString(), '00ff00');
  assert.ok(Math.abs(still - 0.005 * 2.5 * RING_HOVER_SCALE) < 1e-12);
  // a ring with a dot is two shapes, a plain ring one: more triangles than a ring alone
  const ringDotTriangles = dot.geometry.getIndex()!.count;
  rays.setLook({ ...look, dotStyle: 'ring' });
  const input = { id: ID, ray: ray(0) };
  rays.update([input], ix, 1);
  assert.ok(dot.geometry.getIndex()!.count < ringDotTriangles);
  const appearance = rays.appearance(input);
  assert.deepEqual([appearance?.dot, appearance?.dotStyle, appearance?.dotScale, appearance?.dotColor], [true, 'ring', 250, '00ff00']);
  rays.update([{ ...input, dot: false }], ix, 1);
  assert.deepEqual([rays.appearance(input)?.dot, rays.appearance(input)?.dotStyle], [false, '-']);
  const pressed = hovering(true);
  pressed.rays.setLook(look);
  pressed.rays.update([{ id: ID, ray: ray(0) }], pressed.ix, 1);
  assert.ok(mesh(pressed.rays, 1).scale.x < still);
});
