import './dom-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ArrowRight } from 'lucide';
import { Interactor, MouseCursor, PanelFrame } from '@xr-build/sdk';
import { Button } from '../src/button.ts';
import { Dial } from '../src/dial.ts';
import { Segmented } from '../src/segmented.ts';
import { Slider } from '../src/slider.ts';
import { Switch } from '../src/switch.ts';
import { setMuted } from '../src/sound.ts';

setMuted(true);

// The scene cursor's depth over each control kind: its tip (Arrow, drawn System) or centre (Ring) sits on the
// front-most surface under the mouse, with no bias toward the viewer; over empty space it sits on the glass (z = 0).
// Expected depths are the faces at rest, measured from the geometry (labels on a face count as its surface).
const eye = new THREE.Vector3(0, 0, 0.6);
const down = (x: number, y: number) => new THREE.Ray(new THREE.Vector3(x, y, 0.6), new THREE.Vector3(0, 0, -1));
type Kind = { name: string; make(): THREE.Object3D & { attach(i: Interactor): unknown; update(dt: number): void }; at: [number, number] };
const kinds: Kind[] = [
  { name: 'Button (pill) cap face', make: () => new Button({ title: 'p', shape: 'pill', text: 'Press' }), at: [0.025, 0.008] },
  { name: 'Button (round) cap face', make: () => new Button({ title: 'r', shape: 'round', text: '', icon: ArrowRight }), at: [0.012, 0.012] },
  { name: 'Switch thumb', make: () => new Switch('s'), at: [-0.017, 0] },
  { name: 'Switch track', make: () => new Switch('s'), at: [0.017, 0.012] },
  { name: 'Dial knob', make: () => new Dial('d'), at: [0.008, -0.008] },
  { name: 'Slider handle', make: () => new Slider({ title: 'l', value: 0.5, length: 0.13 }), at: [0, 0.008] },
  { name: 'Segmented key', make: () => new Segmented('g', ['A', 'B']), at: [-0.0185, 0.011] },
  { name: 'Segmented tray (between keys)', make: () => new Segmented('g', ['A', 'B']), at: [0, 0.011] },
];

/** A cursor showing `style`; `pointer` is the drawn System pointer (what System shows where the OS pointer is not seen). */
function drawn(style: 'arrow' | 'pointer' | 'ring'): MouseCursor {
  const cursor = new MouseCursor({ style: style === 'pointer' ? 'arrow' : style, hideAfterMs: 0 });
  if (style === 'pointer') cursor.setStyle('pointer');
  return cursor;
}

/** The front-most point of the control's drawn meshes straight under (x, y). */
function faceUnder(control: THREE.Object3D, x: number, y: number): number {
  const caster = new THREE.Raycaster(); caster.ray.copy(down(x, y));
  const hits = caster.intersectObject(control, true).filter(h => {
    for (let o: THREE.Object3D | null = h.object; o; o = o.parent) if (!o.visible) return false;
    const m = (h.object as THREE.Mesh).material as THREE.Material; return !(m.transparent && m.opacity <= 0.001);
  });
  return hits[0]!.point.z;
}

for (const style of ['arrow', 'pointer', 'ring'] as const) for (const kind of kinds) test(`${style}: over the ${kind.name} the cursor sits on that surface`, () => {
  const scene = new THREE.Scene(), control = kind.make(), ix = new Interactor(), panel = new PanelFrame(), cursor = drawn(style);
  scene.add(control, cursor); control.updateMatrixWorld(true); control.attach(ix); control.update(1 / 60); scene.updateMatrixWorld(true);
  const [x, y] = kind.at, expected = faceUnder(control, x, y);
  ix.pointerMove(down(x, y)); ix.update([], 1); cursor.update(ix, panel, eye, 10, 1 / 60);
  assert.equal(cursor.visible, true);
  assert.ok(expected > 0.0005, `${kind.name} is in front of the glass (${expected})`);
  assert.ok(Math.abs(cursor.position.z - expected) < 1e-6, `${style} at z ${cursor.position.z}, the surface at ${expected}`);
  assert.ok(Math.abs(cursor.position.x - x) < 1e-9 && Math.abs(cursor.position.y - y) < 1e-9, 'straight under the mouse');
  // Empty space beside it: the glass.
  ix.pointerMove(down(0.3, 0.3)); ix.update([], 1); cursor.update(ix, panel, eye, 20, 1 / 60);
  assert.ok(Math.abs(cursor.position.z) < 1e-9, 'over empty space, on the glass');
});

test('the cursor scale never moves the tip: Arrow and System scale about their tip, Ring about its centre', () => {
  for (const style of ['arrow', 'pointer', 'ring'] as const) {
    const control = new Button({ title: 'p', shape: 'pill', text: 'Press' }), ix = new Interactor(), panel = new PanelFrame(), scene = new THREE.Scene();
    const cursor = drawn(style); scene.add(control, cursor); control.attach(ix); control.update(1 / 60); scene.updateMatrixWorld(true);
    const tips: number[][] = [];
    for (const scale of [1, 3, 5]) {
      cursor.setScale(scale); ix.pointerMove(down(0.025, 0.008)); ix.update([], 1); cursor.update(ix, panel, eye, 10 * scale, 1 / 60); cursor.updateMatrixWorld(true);
      // The hotspot is the cursor's local origin (the drawing is moved so its tip is there).
      tips.push(cursor.localToWorld(new THREE.Vector3()).toArray());
    }
    for (const tip of tips) assert.ok(new THREE.Vector3(...tip).distanceTo(new THREE.Vector3(...tips[0]!)) < 1e-9, `${style}: the tip stays put at every scale`);
    assert.ok(Math.abs(tips[0]![2]! - faceUnder(control, 0.025, 0.008)) < 1e-6 && Math.abs(tips[0]![2]! - 0.017) < 1e-6, `${style}: on the pill's 17 mm face (${tips[0]![2]})`);
  }
});
