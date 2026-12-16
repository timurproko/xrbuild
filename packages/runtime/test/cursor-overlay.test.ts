import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WebGLRenderList } from 'three/src/renderers/webgl/WebGLRenderLists.js';
import { MouseCursor } from '../src/interaction/core/cursor.ts';
import { Interactor } from '../src/interaction/core/interactor.ts';
import { PokeTarget } from '../src/interaction/core/targets.ts';
import { HandVisual } from '../src/hand-visual.ts';
import { PanelFrame } from '../src/stereo.ts';
import { Board } from '../src/ui/board.ts';

const eye = new THREE.Vector3(0, 0, 0.6);
const ray = new THREE.Ray(eye, new THREE.Vector3(0.1, 0, -1).normalize());

test('every drawn mouse style sorts after UI and hands and starts with fresh depth in each eye', () => {
  const scene = new THREE.Scene(), cursor = new MouseCursor(), hands = new HandVisual();
  const overlay = new THREE.Group(), pane = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ transparent: true }));
  overlay.renderOrder = Number.MAX_SAFE_INTEGER;
  overlay.add(pane);
  scene.add(cursor, hands, overlay);
  const interaction = new Interactor(), panel = new PanelFrame();
  interaction.add(new PokeTarget(overlay, { inside: () => true, top: 0.04, travel: 0.003 }));
  interaction.pointerMove(ray);
  interaction.update([], 1);
  for (const style of ['arrow', 'pointer', 'ring', 'ring-dot'] as const) {
    cursor.setStyle(style);
    cursor.update(interaction, panel, eye, 1, 1 / 60);
    const list = WebGLRenderList();
    const cameras = [new THREE.PerspectiveCamera(), new THREE.PerspectiveCamera()];
    scene.traverseVisible(object => {
      if (object instanceof THREE.Mesh) list.push(object, object.geometry, object.material, object.parent!.renderOrder, 0, null, cameras[0]);
    });
    list.sort();
    const draws = list.transparent.map(item => item.object);
    assert.equal(draws[0], pane);
    const last = draws.slice(style === 'ring-dot' ? -2 : -1);
    assert.equal(draws.at(-last.length - 1).parent, hands);
    const events: string[] = [];
    const renderer = { state: { buffers: { depth: { setMask: (enabled: boolean) => events.push(`mask:${enabled}`) } } }, clearDepth: () => events.push('clear') };
    for (const camera of cameras) {
      for (const mesh of last) {
        assert.equal(mesh.parent, cursor);
        assert.equal(mesh.material.depthTest, false);
        assert.equal(mesh.material.depthWrite, false);
        mesh.onBeforeRender(renderer, scene, camera);
      }
    }
    assert.deepEqual(events, ['mask:true', 'clear', 'mask:true', 'clear']);
  }
});

test('the hotspot follows the nearest visible raised panel or component along the ray without taking input', () => {
  const scene = new THREE.Scene(), panel = new PanelFrame(), interaction = new Interactor();
  const cursor = new MouseCursor({ style: 'arrow' });
  const board = new Board({ width: 0.2, height: 0.1, depth: 0.006 });
  board.position.z = 0.054;
  scene.add(cursor, board);
  interaction.pointerMove(ray);
  interaction.update([], 1);
  const check = (z: number, component?: number) => {
    cursor.update(interaction, panel, eye, 1, 1 / 60, () => component === undefined ? null : new THREE.Vector3((eye.z - component) * 0.1, 0, component));
    assert.ok(cursor.visible && cursor.position.distanceTo(new THREE.Vector3((eye.z - z) * 0.1, 0, z)) < 1e-7);
  };
  check(0.06, 0.02);
  check(0.08, 0.08);
  assert.equal(interaction.pointer!.target, null);
  board.visible = false;
  check(0);
  const target = new THREE.Group();
  interaction.add(new PokeTarget(target, { inside: () => true, top: 0.04, travel: 0.003 }));
  interaction.update([], 1);
  check(0.04, 0.01);
  board.visible = true;
  check(0.06);
  assert.ok(interaction.pointerDown(ray));
  check(0.04);
});
