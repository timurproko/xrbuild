import React from 'react';
import * as THREE from 'three';
import { mountApp } from '@app/runtime/react';
import { Label } from '@app/runtime/ui';
import { VoiceAssistant, VoiceAssistantProvider, VoiceRegistry, VoiceSpeechProvider, type SpeechController, type SpeechSnapshot } from '../src/index.ts';
import { TestScene } from '../src/test-app/scene.tsx';

// The test app mounted as main.tsx mounts it, without a commands model: the test measures where its parts land on screen.
// Speech is a stand-in that shows the snapshot the test sets, since the lines it draws are what the test measures.
const QUIET: SpeechSnapshot = { state: 'listening', mic: 'open', micFallback: false, models: { state: 'ready' }, language: 'en', languageSource: 'detected', partial: '', final: '', result: null, timing: null };
let snapshot = QUIET;
const listeners = new Set<(event: { type: 'state'; snapshot: SpeechSnapshot }) => void>();
const speech = { level: 0, get snapshot() { return snapshot; }, subscribe(listener: (event: { type: 'state'; snapshot: SpeechSnapshot }) => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }, async press() {}, async release() {} } as unknown as SpeechController;
const assistant = new VoiceAssistant({ registry: new VoiceRegistry(), model: { async infer() { return { output: '', ms: 1 }; } }, fixedPhrases: false });
const mount = mountApp(document.body, <VoiceAssistantProvider assistant={assistant}><VoiceSpeechProvider controller={speech}><TestScene theme="accent" /></VoiceSpeechProvider></VoiceAssistantProvider>, {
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
  /** Sets what the voice pill shows: a long question with three answers and Cancel, or the pill at rest. */
  speak: (busy: boolean) => {
    (assistant as unknown as { pending: unknown }).pending = busy ? { kind: 'clarify' } : null;
    snapshot = busy
      ? { ...QUIET, state: 'listening', partial: '', final: 'please make the ribbon silk and the glow seventy five percent and then turn the gift to the left side of the table', result: { kind: 'clarify', text: 'Which one did you mean, the first ribbon or the second ribbon or the third ribbon of the gift?', candidates: [{ id: 'a', label: 'Ribbon silk' }, { id: 'b', label: 'Ribbon satin' }, { id: 'c', label: 'Ribbon paper twist' }] } }
      : QUIET;
    for (const listener of listeners) listener({ type: 'state', snapshot });
  },
  /** Walks to a step the way a person does, through the controls' own handlers: a gift, Continue, and the words the fields need. */
  go: async (target: string) => {
    const act = (id: string, action: object) => assistant.registry.control(id)?.perform(action as never);
    const wait = async (scene: string) => { for (let waited = 0; assistant.registry.scene !== scene && waited < 5000; waited += 20) await new Promise(resolve => setTimeout(resolve, 20)); };
    const steps: Array<[string, string, Array<[string, object]>]> = [
      ['gift', 'customize', [['gift', { type: 'choose', option: 'bear' }], ['continue', { type: 'activate' }]]],
      ['customize', 'card', [['continue', { type: 'activate' }]]],
      ['card', 'delivery', [['to', { type: 'fill', text: 'Anna' }], ['from', { type: 'fill', text: 'Ben' }], ['message', { type: 'fill', text: 'Happy birthday!' }], ['continue', { type: 'activate' }]]],
      ['delivery', 'review', [['recipient-name', { type: 'fill', text: 'Anna Smith' }], ['street-address', { type: 'fill', text: '12 Oak Street' }], ['city', { type: 'fill', text: 'Warsaw' }], ['postal-code', { type: 'fill', text: '00-001' }], ['country', { type: 'fill', text: 'Poland' }], ['continue', { type: 'activate' }]]],
      ['review', 'review-dialog', [['confirm-order', { type: 'activate' }]]],
      ['review-dialog', 'done', [['order-place-order', { type: 'activate' }]]],
    ];
    for (const [from, to, actions] of steps) {
      if (assistant.registry.scene === target) break;
      if (assistant.registry.scene !== from) continue;
      for (const [id, action] of actions) { act(id, action); await new Promise(resolve => setTimeout(resolve, 60)); }
      await wait(to);
      if (to === target) break;
    }
    // The completion draws its words and Start again after 3.6 seconds.
    if (target === 'done') await new Promise(resolve => setTimeout(resolve, 4500));
    else await new Promise(resolve => setTimeout(resolve, 600));
  },
} });
await mount.ready;
