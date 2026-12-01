import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { HandVisual } from '../src/hand-visual.ts';
import { HandInput } from '../src/hands.ts';
import { PanelFrame } from '../src/stereo.ts';
import { decodeMessage, type HandsMessage } from '../src/protocol.ts';
import { handsMessage } from './fixtures.ts';
const surface = { id: 1, topology: 'triangle', positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) };
for (const showJoints of [true, false]) for (const showBones of [true, false]) test(`mesh selection independent of joints=${showJoints}, bones=${showBones}`, () => {
  const visual = new HandVisual(), panel = new PanelFrame(), input = new HandInput({ prediction: false, smoothing: false });
  input.push(decodeMessage(handsMessage([{ id: 1, grabbing: true }], 0)) as HandsMessage, 0);
  const hands = input.sample(0), before = structuredClone(hands);
  visual.applyAppearance({ showJoints, showBones, boneColorLinear: [.1, .2, .3], opacity: .4, meshColorLinear: [.1, .2, .3] }); visual.update(hands, panel);
  try {
    for (const surfaces of [[surface], [], [surface]]) {
      visual.updateMeshes(surfaces, panel); visual.update(hands, panel);
      assert.equal(visual.children[0].visible, showJoints); assert.equal(visual.children[1].visible, showBones);
      const mesh = visual.getObjectByName('app-hand-mesh')!; assert.equal(mesh.visible, !!surfaces.length);
      assert.equal(visual.visible, true, 'hiding skeleton components must not hide the mesh parent');
      if (surfaces.length) { const material = (mesh.children[0] as any).material; assert.equal(material.opacity, 1); assert.equal(material.depthWrite, true); assert.equal(material.side, THREE.FrontSide); assert.ok(Math.abs(material.color.g - .2) < .01, 'the preset mesh colour');
        visual.applyAppearance({ showJoints, showBones, boneColorLinear: [.1, .2, .3], opacity: 0, meshColorLinear: [.1, .2, .3] }); visual.updateMeshes(surfaces, panel); assert.equal(material.opacity, 1); }
      assert.deepEqual(hands, before);
    }
  } finally { visual.disposeMeshes(); }
});

test('the hand mesh wears the preset mesh colour; a viewer tuning it live wins until it lets go', () => {
  const visual = new HandVisual(), panel = new PanelFrame();
  visual.applyAppearance({ meshColorLinear: [.5, .25, .125], meshBrightness: 2 });
  visual.updateMeshes([surface], panel);
  const material = ((visual.getObjectByName('app-hand-mesh')!).children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
  visual.updateMeshes([surface], panel);
  assert.ok(Math.abs(material.color.r - 1) < .02 && Math.abs(material.color.g - .5) < .02, `preset colour x brightness: ${material.color.toArray()}`);
  visual.setMeshStyle({ color: '#ffffff', brightness: 1 }); visual.updateMeshes([surface], panel);
  assert.ok(material.color.g > .99, 'live viewer colour');
  visual.setMeshStyle(null); visual.updateMeshes([surface], panel);
  assert.ok(Math.abs(material.color.g - .5) < .02, 'back to the preset colour');
});
