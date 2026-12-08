import './dom-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ArrowRight } from 'lucide';
import { Button } from '../src/button.ts';
import { Dial } from '../src/dial.ts';
import { Segmented } from '../src/segmented.ts';
import { Slider } from '../src/slider.ts';
import { Switch } from '../src/switch.ts';
import { setMuted } from '../src/sound.ts';
import { uiKitThemeChoices } from '../src/theme-choices.ts';

setMuted(true);

/**
 * The back face of a control at rest: the rearmost face of its solid parts. Flat parts (labels, icons, cursors) and
 * thin drop shadows (under half a millimetre) are not bodies a control rests on.
 */
function backFace(control: THREE.Object3D): number {
  control.updateMatrixWorld(true);
  let back = Infinity;
  control.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    const box = new THREE.Box3().setFromObject(mesh, true);
    if (box.isEmpty() || box.max.z - box.min.z < 0.0005) return;
    back = Math.min(back, box.min.z);
  });
  return back;
}

// Every control kind of the UI Kit grid: the pill Button (also the Dialog's Open button), the round Button, the Switch
// (also Interactable), Segmented, Slider, the stepped Slider (Stepper) and Dial.
const kinds = (): [string, THREE.Object3D & { update(dt: number): void; setTheme(theme: string): void; dispose?(): void }][] => [
  ['Button (pill)', new Button({ title: 'Pill', shape: 'pill', text: 'Press' })],
  ['Button (round)', new Button({ title: 'Round', shape: 'round', text: '', icon: ArrowRight })],
  ['Switch', new Switch('Switch')],
  ['Segmented', new Segmented('Segmented', ['Full', 'X', 'Y', 'Z'], 0, { latchSelected: false })],
  ['Slider', new Slider({ title: 'Slider', value: 0.5, length: 0.13 })],
  ['Stepper', new Slider({ title: 'Stepper', steps: 5, value: 0.25, length: 0.13 })],
  ['Dial', new Dial('Dial')],
] as any;

for (const { value: theme, label } of uiKitThemeChoices) {
  test(`${label}: every control kind rests on the same base plane (z = 0)`, () => {
    const backs = kinds().map(([name, control]) => {
      control.setTheme(theme);
      control.update(1 / 60);
      return [name, Math.round(backFace(control) * 1e5) / 1e5 + 0] as const;
    });
    assert.deepEqual(backs, backs.map(([name]) => [name, 0] as const), `the rest-pose back face of each kind, in metres (${JSON.stringify(backs)})`);
  });
}

test('a Button presses in from the base plane by its whole travel, face first, as the other controls do', () => {
  const button = new Button({ title: 'Pill', shape: 'pill', text: 'Press' }) as any;
  button.update(1 / 60);
  const cap = button.cap as THREE.Group;
  assert.equal(cap.position.z, 0, 'at rest the cap stands on the base plane');
  const face = new THREE.Box3().setFromObject(cap, true).max.z;
  assert.ok(Math.abs(face - 0.0203) < 0.0002, `its face (and the icon or text on it) is 2 cm out (${face})`);
});
