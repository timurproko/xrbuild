import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MouseCursor } from '../src/interaction/core/cursor.ts';
import { Interactor } from '../src/interaction/core/interactor.ts';
import { PokeTarget } from '../src/interaction/core/targets.ts';
import { PanelFrame } from '../src/stereo.ts';
import { CURSOR_SCALE, CURSOR_STYLES, isCursorScale, isStoredCursorScale, nativeCursorStyle, resolveCursorScale, resolveCursorStyle, resolveEffectiveStyle } from '../src/cursor-style.ts';
import { ARROW_HOVER_OFFSET, ARROW_TEXTURE_SIZE } from '../src/interaction/core/cursor.ts';

test('cursor parser defaults unknown styles to auto', () => {
  for (const value of [null, undefined, 'bad', {}, 1]) assert.equal(resolveCursorStyle(value), 'auto');
  for (const style of CURSOR_STYLES) assert.equal(resolveCursorStyle(style), style);
});

test('auto and system resolve per display and view; the other styles never change', () => {
  const table = [
    { name: 'desktop', stereo: false, pointerSpansPanel: false, auto: 'system', system: 'system' },
    { name: 'side-by-side display without the capability', stereo: true, pointerSpansPanel: false, auto: 'system', system: 'system' },
    { name: 'panel in 3D', stereo: true, pointerSpansPanel: true, auto: 'arrow', system: 'pointer' },
    { name: 'panel in 2D', stereo: false, pointerSpansPanel: true, auto: 'system', system: 'system' },
  ] as const;
  for (const row of table) {
    assert.equal(resolveEffectiveStyle('auto', row), row.auto, row.name);
    // System on a panel in 3D is drawn in the scene, as the operating system's pointer is not part of the 3D picture.
    assert.equal(resolveEffectiveStyle('system', row), row.system, `${row.name}: system`);
    for (const style of ['ring', 'ring-dot', 'arrow'] as const) assert.equal(resolveEffectiveStyle(style, row), style, `${row.name}: ${style}`);
  }
});

test('the host shows the operating system pointer only for system; a drawn system pointer hides it', () => {
  assert.equal(nativeCursorStyle('system'), 'system');
  assert.equal(nativeCursorStyle('pointer'), 'arrow', 'the host hides the real pointer, as for the arrow');
  for (const style of ['ring', 'ring-dot', 'arrow'] as const) assert.equal(nativeCursorStyle(style), style);
});

test('cursor scale: 1 to 5 in steps of 0.1, default 1; launch text is read as a number; below 1 reads as 1', () => {
  assert.deepEqual({ ...CURSOR_SCALE }, { min: 1, max: 5, step: 0.1, default: 1 });
  for (const value of [1, 1.5, 2.3, 3, 4.2, 5]) { assert.equal(isCursorScale(value), true, String(value)); assert.equal(resolveCursorScale(value), value); }
  for (const value of [0.5, 0.9, 5.1, 1.05, 0, -1, NaN, Infinity, '1.5', null, undefined, {}]) assert.equal(isCursorScale(value), false, String(value));
  assert.equal(resolveCursorScale('1.5'), 1.5, 'launch parameter text');
  assert.equal(resolveCursorScale(1.1 + 0.2), 1.3, 'float noise is rounded to the step');
  for (const value of [0.5, 0.7, '0.5']) assert.equal(resolveCursorScale(value), 1, `a value stored before the minimum was 1 (${value}) reads as 1`);
  for (const value of [0.5, 0.9]) assert.equal(isStoredCursorScale(value), true, `${value} is still a valid stored value`);
  for (const value of ['', 'big', '9', 0, -1, 5.5, null, undefined]) assert.equal(resolveCursorScale(value), 1, String(value));
});

for (const style of ['system', 'auto', 'ring', 'ring-dot'] as const) test(`${style} cursor respects hover, disabled targets and idle hiding`, () => {
  const cursor = new MouseCursor({ style }), interaction = new Interactor(), panel = new PanelFrame();
  const target = interaction.add(new PokeTarget(new THREE.Group(), { inside: (x, y) => Math.abs(x) < 0.04 && Math.abs(y) < 0.04, top: 0.01, travel: 0.003 }));
  const move = (x: number, time: number) => {
    interaction.pointerMove(new THREE.Ray(new THREE.Vector3(x, 0, 0.6), new THREE.Vector3(0, 0, -1)));
    interaction.update([], 1);
    cursor.update(interaction, panel, new THREE.Vector3(0, 0, 0.6), time, 1 / 60);
  };
  move(0.1, 10);
  const shown = style !== 'system' && style !== 'auto';  // auto alone (no stereo panel) is the system pointer
  assert.equal(cursor.visible, shown);
  if (shown) {
    assert.equal(cursor.children[1].visible, false);
    panel.scale = 2; move(0.2, 15);
    assert.ok(Math.abs(cursor.scale.x - 0.012) < 1e-9, '6 mm radius follows physical panel scale');
    panel.scale = 1;
  }
  move(0, 20);
  if (shown) assert.equal(cursor.children[1].visible, style === 'ring-dot');
  target.enabled = false;
  move(0, 30);
  if (shown) assert.equal(cursor.children[1].visible, false);
  move(0, 4000);
  assert.equal(cursor.visible, false);
});

test('rendered mouse binding never writes a second system pointer and restores styles', () => {
  const interaction = new Interactor(), callbacks = new Map<string, Function>();
  const canvas = { style: { cursor: 'crosshair' }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    addEventListener: (name: string, fn: Function) => callbacks.set(name, fn), removeEventListener: (name: string) => callbacks.delete(name),
  } as unknown as HTMLElement;
  for (const systemCursor of [false, true]) {
    const dispose = interaction.bindMouse(canvas, () => new THREE.Ray(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)), { systemCursor });
    callbacks.get('pointermove')!({ clientX: 50, clientY: 50 });
    assert.equal(canvas.style.cursor, systemCursor ? 'auto' : 'none');
    dispose();
    assert.equal(canvas.style.cursor, 'crosshair');
    assert.equal(callbacks.size, 0);
  }
});

test('arrow lies on the glass, sits on the face of a target, pulses on click and hides after 2 s', () => {
  const cursor = new MouseCursor({ style: 'arrow' }), interaction = new Interactor(), panel = new PanelFrame();
  const eye = new THREE.Vector3(0, 0, 0.6);
  interaction.add(new PokeTarget(new THREE.Group(), { inside: (x, y) => Math.abs(x) < 0.04 && Math.abs(y) < 0.04, top: 0.01, travel: 0.003 }));
  const ray = (x: number) => new THREE.Ray(new THREE.Vector3(x, 0.02, 0.6), new THREE.Vector3(0, 0, -1));
  const frame = (time: number) => { interaction.update([], 1); cursor.update(interaction, panel, eye, time, 1 / 60); };
  const move = (x: number, time: number) => { interaction.pointerMove(ray(x)); frame(time); };
  const base = 0.0116;  // the whole arrow texture on the panel, as the reference cursor's sprite
  assert.equal(cursor.style, 'arrow');
  assert.deepEqual(cursor.children.map(c => c.visible), [false, false, true, false], 'only the arrow quad is shown');

  move(0.1, 10);  // over nothing: tip on the glass under the pointer, parallel to the panel
  assert.equal(cursor.visible, true);
  assert.ok(cursor.position.distanceTo(new THREE.Vector3(0.1, 0.02, 0)) < 1e-9);
  assert.ok(cursor.quaternion.equals(panel.quaternion));
  assert.ok(Math.abs(cursor.scale.x - base) < 1e-9, '12 mm arrow');
  panel.scale = 2; move(0.11, 12);
  assert.ok(Math.abs(cursor.scale.x - 2 * base) < 1e-9, 'constant size on the panel');
  panel.scale = 1;

  move(0.01, 20);  // over the target: the tip on its face (top 0.01), no bias toward the viewer
  const hit = interaction.pointer!.hit!;
  assert.ok(hit, 'hover hit is exposed');
  assert.equal(ARROW_HOVER_OFFSET, 0);
  assert.ok(Math.abs(hit.z - 0.01) < 1e-9, 'the hit is the rest surface (top), not top + travel');
  assert.ok(cursor.position.distanceTo(hit) < 1e-9, 'the tip is on the face');

  interaction.pointerDown(ray(0.01));
  frame(100);
  assert.ok(Math.abs(cursor.scale.x - 0.8 * base) < 1e-9, 'pulse starts at 0.8');
  frame(200);
  assert.ok(Math.abs(cursor.scale.x - 0.95 * base) < 1e-9, 'ease-out half way');
  frame(300);
  assert.ok(Math.abs(cursor.scale.x - base) < 1e-9, 'pulse ends at full size after 0.2 s');
  interaction.pointerUp();
  frame(2000);
  assert.equal(cursor.visible, true, 'still shown 1.9 s after the click');
  frame(2200);
  assert.equal(cursor.visible, false, 'hidden after 2 s idle');
  move(0.2, 2500);
  assert.equal(cursor.visible, true, 'moving shows it again');
});

test('the shown style changes at run time', () => {
  const cursor = new MouseCursor({ style: 'auto' }), interaction = new Interactor(), panel = new PanelFrame();
  const eye = new THREE.Vector3(0, 0, 0.6);
  interaction.pointerMove(new THREE.Ray(new THREE.Vector3(0, 0, 0.6), new THREE.Vector3(0, 0, -1)));
  assert.equal(cursor.style, 'system');
  cursor.update(interaction, panel, eye, 0, 1 / 60);
  assert.equal(cursor.visible, false);
  cursor.setStyle('arrow');
  cursor.update(interaction, panel, eye, 10, 1 / 60);
  assert.equal(cursor.visible, true);
  assert.deepEqual(cursor.children.map(c => c.visible), [false, false, true, false]);
  cursor.setStyle('pointer');
  cursor.update(interaction, panel, eye, 15, 1 / 60);
  assert.deepEqual(cursor.children.map(c => c.visible), [false, false, false, true], 'the drawn system pointer');
  cursor.setStyle('ring');
  cursor.update(interaction, panel, eye, 20, 1 / 60);
  assert.deepEqual(cursor.children.map(c => c.visible), [true, false, false, false]);
  cursor.setStyle('system');
  cursor.update(interaction, panel, eye, 30, 1 / 60);
  assert.equal(cursor.visible, false);
});

test('a cursor is constructed under partial or broken DOM shims, falling back to an untextured arrow', () => {
  const g = globalThis as typeof globalThis & Record<string, any>;
  const saved = new Map(['document', 'Path2D'].map(key => [key, g[key]]));
  const calls: string[] = [];
  const recording = new Proxy({}, { get: (_t, name) => (typeof name === 'string' && !['canvas'].includes(name) ? (...args: unknown[]) => { calls.push(name); return args; } : undefined), set: () => true });
  const contexts: Record<string, unknown> = {
    'empty context object': {},
    'no context': null,
    'throwing context': { beginPath() { throw new Error('shim'); }, moveTo() {}, lineTo() {}, closePath() {}, clearRect() {}, save() {}, restore() {}, stroke() {}, fill() {} },
    'recording context': recording,
  };
  try {
    g.Path2D = class { constructor(_d?: string) {} };  // an empty Path2D, as test DOM shims provide
    for (const [name, context] of Object.entries(contexts)) {
      calls.length = 0;
      g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => context }) };
      const cursor = new MouseCursor({ style: 'arrow' });
      const material = (cursor.children[2] as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>).material;
      if (name === 'recording context') {
        assert.ok(material.map, 'a usable context draws the texture');
        // The arrow fills its white and black bodies, the system pointer its white body.
        assert.ok(calls.includes('moveTo') && calls.includes('lineTo') && calls.filter(c => c === 'fill').length === 3, name);
      } else {
        assert.equal(material.map, null, `${name}: untextured fallback`);
        assert.equal(material.color.getHexString(), '000000', `${name}: plain black arrow`);
        const pointer = (cursor.children[3] as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>).material;
        assert.equal(pointer.map, null, `${name}: untextured pointer`);
        assert.equal(pointer.color.getHexString(), 'ffffff', `${name}: plain white pointer`);
      }
    }
    g.document = { createElement: () => { throw new Error('no canvas'); } };
    assert.doesNotThrow(() => new MouseCursor({ style: 'arrow' }));
    g.document = {};
    assert.doesNotThrow(() => new MouseCursor({ style: 'arrow' }));
  } finally {
    for (const [key, value] of saved) { if (value === undefined) delete g[key]; else g[key] = value; }
  }
});

test('the drawn system pointer lies on the glass, its tip on the pointer, and behaves as the arrow', () => {
  const cursor = new MouseCursor({ style: 'arrow' }), interaction = new Interactor(), panel = new PanelFrame();
  cursor.setStyle('pointer');
  const eye = new THREE.Vector3(0, 0, 0.6);
  interaction.add(new PokeTarget(new THREE.Group(), { inside: (x, y) => Math.abs(x) < 0.04 && Math.abs(y) < 0.04, top: 0.01, travel: 0.003 }));
  const ray = (x: number) => new THREE.Ray(new THREE.Vector3(x, 0.02, 0.6), new THREE.Vector3(0, 0, -1));
  const frame = (time: number) => { interaction.update([], 1); cursor.update(interaction, panel, eye, time, 1 / 60); };
  const move = (x: number, time: number) => { interaction.pointerMove(ray(x)); frame(time); };
  move(0.1, 10);
  assert.equal(cursor.visible, true);
  assert.ok(cursor.position.distanceTo(new THREE.Vector3(0.1, 0.02, 0)) < 1e-9, 'tip on the glass under the pointer');
  assert.ok(cursor.quaternion.equals(panel.quaternion), 'parallel to the panel');
  assert.ok(Math.abs(cursor.scale.x - 0.0116) < 1e-9, 'the arrow\'s size');
  move(0.01, 20);
  const hit = interaction.pointer!.hit!;
  assert.ok(cursor.position.distanceTo(hit) < 1e-9 && Math.abs(hit.z - 0.01) < 1e-9, 'the tip on the face of the target');
  interaction.pointerDown(ray(0.01)); frame(100);
  assert.ok(Math.abs(cursor.scale.x - 0.8 * 0.0116) < 1e-9, 'pulses on click');
  interaction.pointerUp(); frame(2200);
  assert.equal(cursor.visible, false, 'hidden after 2 s idle');
});

test('the cursor scale sizes every drawn cursor and changes at run time', () => {
  const sizes = (scale?: number) => {
    const out: Record<string, number> = {};
    for (const style of ['ring', 'ring-dot', 'arrow', 'pointer'] as const) {
      const cursor = new MouseCursor({ style: 'ring', ...(scale === undefined ? {} : { scale }) }), interaction = new Interactor(), panel = new PanelFrame();
      cursor.setStyle(style);
      interaction.pointerMove(new THREE.Ray(new THREE.Vector3(0.1, 0, 0.6), new THREE.Vector3(0, 0, -1)));
      interaction.update([], 1);
      for (let i = 0; i < 120; i++) cursor.update(interaction, panel, new THREE.Vector3(0, 0, 0.6), 10 + i, 1 / 60);
      out[style] = cursor.scale.x;
    }
    return out;
  };
  const base = sizes(), double = sizes(2), most = sizes(5), below = sizes(0.5), invalid = sizes(7);
  for (const style of Object.keys(base)) {
    assert.ok(Math.abs(double[style] - 2 * base[style]) < 1e-9, `${style}: twice as large at 2`);
    assert.ok(Math.abs(most[style] - 5 * base[style]) < 1e-9, `${style}: five times as large at 5`);
    assert.ok(Math.abs(below[style] - base[style]) < 1e-9, `${style}: below 1 reads as 1`);
    assert.ok(Math.abs(invalid[style] - base[style]) < 1e-9, `${style}: an invalid scale is the default`);
  }
  assert.ok(Math.abs(base.ring - 0.006) < 1e-9 && Math.abs(base.arrow - 0.0116) < 1e-9 && Math.abs(base.pointer - 0.0116) < 1e-9, 'scale 1 keeps the sizes');
  const cursor = new MouseCursor({ style: 'arrow', scale: 1.5 });
  assert.equal(cursor.cursorScale, 1.5);
  cursor.setScale(2.5); assert.equal(cursor.cursorScale, 2.5);
  cursor.setScale(99); assert.equal(cursor.cursorScale, 1);
});
