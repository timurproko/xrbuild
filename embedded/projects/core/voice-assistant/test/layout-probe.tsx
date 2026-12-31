import React from 'react';
import * as THREE from 'three';
import { mountApp } from '@app/runtime/react';
import { Label } from '@app/runtime/ui';
import { VoiceAssistant, VoiceAssistantProvider, VoiceRegistry } from '../src/index.ts';
import { TestScene } from '../src/test-app/scene.tsx';

// The test app mounted as main.tsx mounts it, without a commands model: the test measures where its parts land on screen.
const assistant = new VoiceAssistant({ registry: new VoiceRegistry(), model: { async infer() { return { output: '', ms: 1 }; } }, fixedPhrases: false });
const mount = mountApp(document.body, <VoiceAssistantProvider assistant={assistant}><TestScene theme="accent" /></VoiceAssistantProvider>, {
  camera: { position: [0, 0, 0.6], near: 0.01, far: 5, perspectiveFov: 38, orthographicHeight: 0.336 },
  runtime: { mapping: { mode: 'world', center: new THREE.Vector3(), scale: 1 }, pointer: false },
});
let frames = 0;
mount.app.onComponentFrame(() => { frames++; });

interface Rect { name: string; left: number; top: number; right: number; bottom: number }
const shown = (object: THREE.Object3D) => { for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false; return true; };
const isControl = (object: THREE.Object3D) => object.userData.control === object;

/**
 * Every control and every label outside a control, as the window shows it: the box around its drawn meshes in CSS pixels
 * of the window. A mesh drawn fully transparent (a hover glow at rest) or with no vertices takes no room.
 */
function measure(): Rect[] {
  const { app } = mount;
  app.scene.updateMatrixWorld(true);
  const canvas = app.renderer.domElement.getBoundingClientRect();
  const parts: THREE.Object3D[] = [];
  app.scene.traverse(object => {
    if (!shown(object)) return;
    let owner = object.parent;
    while (owner && !isControl(owner)) owner = owner.parent;
    if (isControl(object) || (object instanceof Label && !owner)) parts.push(object);
  });
  const corner = new THREE.Vector3();
  return parts.map(part => {
    const rect = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    part.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh || !shown(mesh)) return;
      const materials = ([] as THREE.Material[]).concat(mesh.material);
      if (materials.every(material => material.transparent && material.opacity === 0)) return;
      mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox!;
      if (box.isEmpty()) return;
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        corner.set(x, y, z).applyMatrix4(mesh.matrixWorld).project(app.camera);
        const px = canvas.left + (corner.x + 1) / 2 * canvas.width, py = canvas.top + (1 - corner.y) / 2 * canvas.height;
        rect.left = Math.min(rect.left, px); rect.right = Math.max(rect.right, px);
        rect.top = Math.min(rect.top, py); rect.bottom = Math.max(rect.bottom, py);
      }
    });
    const name = isControl(part) ? (part as unknown as { title: Label }).title.text : (part as Label).text;
    return { name, ...rect };
  });
}

Object.assign(window, { layout: {
  frames: () => frames,
  scene: () => assistant.registry.scene,
  measure,
  /** Presses Next the way a typed or spoken command does: through the button's own click handler. */
  next: () => assistant.registry.control('next')?.perform({ type: 'activate' }),
} });
await mount.ready;
