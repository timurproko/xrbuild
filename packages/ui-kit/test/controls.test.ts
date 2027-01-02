import './dom-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Interactor, palmQuaternion, type Hand, type SceneHand } from '@xr-build/sdk';
import { Button } from '../src/button.ts';
import { Dial } from '../src/dial.ts';
import { Dialog } from '../src/dialog.ts';
import { ArrowRight } from 'lucide';
import { Segmented } from '../src/segmented.ts';
import { Slider } from '../src/slider.ts';
import { Label } from '../src/label.ts';
import { Board, GlassCard, Keyboard, OptionTiles, StepBar, Stepper, Swatches, TextField, accentThemeFor, focusedTextField, keepTextFocus } from '../src/index.ts';
import { setMuted } from '../src/sound.ts';
import { Switch } from '../src/switch.ts';
import { Trackball } from '../src/trackball.ts';
import { COLORS } from '../src/theme.ts';

setMuted(true);

type V = [number, number, number];
const v3 = (p: V) => new THREE.Vector3(...p);

interface FakeHandOptions { tip?: V; pinch?: V; pinching?: boolean; coasting?: boolean; points?: THREE.Vector3[] }

/** A scene hand in world coordinates (the board maps one unit to one metre, as the UI Kit app does). */
function hand(id: number, o: FakeHandOptions = {}): SceneHand {
  const tip = v3(o.tip ?? [0, 0, 0.2]);
  const pinch = v3(o.pinch ?? o.tip ?? [0, 0, 0.2]);
  const points = o.points ?? Array.from({ length: 21 }, () => tip.clone());
  const h: Hand = {
    id, handedness: 'right', keypoints: points.map((p) => [p.x, p.y, p.z] as V), rawKeypoints: [],
    pinching: !!o.pinching, pinchStrength: o.pinching ? 1 : 0, grabbing: false,
    tip: [tip.x, tip.y, tip.z], pinchPoint: [pinch.x, pinch.y, pinch.z], coasting: !!o.coasting, lastSeen: 0,
  };
  return { hand: h, points, tip, pinchPoint: pinch, palm: { position: tip.clone(), quaternion: palmQuaternion(points, 'right') } };
}

const events = (c: { on(type: string, fn: (d: Record<string, unknown>) => void): unknown }, types: string[]) => {
  const out: { type: string; detail: Record<string, unknown> }[] = [];
  for (const t of types) c.on(t, (detail) => out.push({ type: t, detail }));
  return out;
};
const DOWN = new THREE.Vector3(0, 0, -1);
const rayAt = (x: number, y: number) => new THREE.Ray(new THREE.Vector3(x, y, 1), DOWN);

function board<T extends { attach(i: Interactor): T; update(dt: number): void; position: THREE.Vector3 }>(control: T, at: V = [0, 0, 0]) {
  // A 60 fps clock: one frame = 1/60 s, so time-based rules (the pinch release grace) are deterministic.
  let clock = 0;
  const ix = new Interactor({ now: () => clock });
  const scene = new THREE.Scene();
  control.position.set(...at);
  scene.add(control as unknown as THREE.Object3D);
  scene.updateMatrixWorld(true);
  control.attach(ix);
  const frame = (hands: SceneHand[] = []) => { clock += 1000 / 60; ix.update(hands, 1); control.update(1 / 60); };
  return { ix, frame };
}

test('a glass card blocks the surface behind it and emits the chosen action index and text', () => {
  const card = new GlassCard({ title: 'Benefits', text: 'Flexible dosing. '.repeat(12), actions: ['Back', 'Continue'] });
  const { ix } = board(card);
  const got = events(card, ['action']);
  const primary = card.actions[1].getWorldPosition(new THREE.Vector3());
  assert.ok(ix.pointerDown(rayAt(primary.x, primary.y))); ix.pointerUp();
  assert.deepEqual(got.map((e) => [e.detail.index, e.detail.text]), [[1, 'Continue']]);
  assert.ok(ix.pointerDown(rayAt(-card.width / 2 + 0.03, card.height / 2 - 0.02)), 'its surface takes the mouse');
  ix.pointerUp();
  assert.equal(got.length, 1, 'but only actions act');
  card.dispose();
});

test('label tracking spaces letters and uppercase draws capitals, keeping the given text', () => {
  const plain = new Label('clear', { size: 0.01 }), tracked = new Label('clear', { size: 0.01, tracking: 0.14, uppercase: true });
  const width = (l: Label) => new THREE.Box3().setFromObject(l).getSize(new THREE.Vector3()).x;
  assert.ok(width(tracked) > width(plain));
  assert.equal(tracked.value, 'clear');
  plain.dispose(); tracked.dispose();
});

test('control and dialog retain Group.attach without treating scene objects as interactors', () => {
  for (const control of [new Button({ title: 'Attach', text: '' }), new Dialog({ title: 'Attach', text: '' })]) {
    const scene = new THREE.Scene(), child = new THREE.Group();
    child.position.set(1, 2, 3); control.position.set(0.2, 0.3, 0.4); scene.add(child, control); scene.updateMatrixWorld(true);
    const before = child.getWorldPosition(new THREE.Vector3());
    assert.equal(control.attach(child), control); scene.updateMatrixWorld(true);
    assert.equal(child.parent, control); assert.ok(child.getWorldPosition(new THREE.Vector3()).distanceTo(before) < 1e-9);
    const interactor = new Interactor(); assert.equal(control.attach(interactor), control); control.detach();
  }
});

test('button: the cap follows the fingertip in, clicks at the press depth, keeps the press through a 1.5 cm drift, releases on retract', () => {
  const b = new Button({ title: 'b', shape: 'round', text: '', icon: ArrowRight });
  const { frame } = board(b, [0.1, 0.05, 0]);
  const got = events(b, ['click', 'release']);
  const cap = (b as unknown as { cap: THREE.Group }).cap;
  const top = 0.017;  // REST + CAP_DEPTH: the face, 17 mm out (as deep as the dial)
  const face = () => cap.position.z + 0.017 * cap.scale.z;
  frame([hand(1, { tip: [0.1, 0.05, 0.08] })]);
  frame([hand(1, { tip: [0.1, 0.05, top - 0.002] })]);
  assert.ok(Math.abs(face() - (top - 0.002)) < 1e-9, 'the face follows the finger in 2 mm, before the click (60 % of 4.5 mm)');
  assert.equal(cap.position.z, 0, 'the back stays on the base plane');
  assert.equal(got.length, 0);
  frame([hand(1, { tip: [0.1, 0.05, top - 0.004] })]);
  assert.deepEqual(got.map((e) => e.type), ['click']);
  assert.equal(got[0].detail.source, 'hand');
  frame([hand(1, { tip: [0.1 + 0.04, 0.05, top - 0.004] })]);  // 1.5 cm outside the 2.5 cm radius
  frame([hand(1, { tip: [0.1 + 0.04, 0.05, top - 0.003] })]);
  assert.equal(got.length, 1, 'drift keeps the press');
  assert.equal(b.clicks, 1);
  frame([hand(1, { tip: [0.1 + 0.04, 0.05, top - 0.0005] })]);
  assert.deepEqual(got.map((e) => e.type), ['click', 'release']);
});

test('button: a 1 cm off-centre poke outside the visible edge still registers', () => {
  const b = new Button({ title: 'b', shape: 'pill', text: 'Press' });
  const { frame } = board(b);
  const got = events(b, ['click']);
  frame([hand(1, { tip: [0.035 + 0.008, 0, 0.08] })]);  // 8 mm outside the pill's half width
  frame([hand(1, { tip: [0.035 + 0.008, 0, 0.01 - 0.004] })]);
  assert.equal(got.length, 1);
});

test('button: the mouse clicks and releases it with source mouse', () => {
  const b = new Button({ title: 'b', shape: 'pill', text: 'Press' });
  const { ix, frame } = board(b);
  const got = events(b, ['click', 'release']);
  frame();
  assert.ok(ix.pointerDown(rayAt(0.01, 0)));
  frame();
  assert.equal(got[0].detail.source, 'mouse');
  ix.pointerUp();
  assert.deepEqual(got.map((e) => e.type), ['click', 'release']);
});

test('switch: a poke flips it each time, with the source', () => {
  const sw = new Switch('s');
  const { frame } = board(sw);
  const got = events(sw, ['change']);
  const poke = () => {
    frame([hand(1, { tip: [0.01, 0, 0.08] })]);
    frame([hand(1, { tip: [0.01, 0, 0.016 - 0.005] })]);
    frame([hand(1, { tip: [0.01, 0, 0.08] })]);
  };
  poke();
  poke();
  assert.deepEqual(got.map((e) => e.detail.on), [true, false]);
  assert.equal(got[0].detail.source, 'hand');
  assert.equal(sw.toggles, 2);
});

test('segmented: the segment under the fingertip is selected; between two, the nearer one', () => {
  const seg = new Segmented('m', ['A', 'B', 'C', 'D']);
  const { frame } = board(seg);
  const got = events(seg, ['change']);
  const xs = [-0.0555, -0.0185, 0.0185, 0.0555];  // segment centres (34 mm wide, 3 mm gaps)
  const pokeAt = (x: number) => {
    frame([hand(1, { tip: [x, 0, 0.08] })]);
    frame([hand(1, { tip: [x, 0, 0.013 - 0.005] })]);
    frame([hand(1, { tip: [x, 0, 0.08] })]);
  };
  pokeAt(xs[2]);
  assert.equal(seg.index, 2);
  pokeAt(xs[0] + 0.019);  // 0.5 mm past the midpoint toward B (segments are 37 mm apart)
  assert.equal(seg.index, 1);
  assert.deepEqual(got.map((e) => e.detail.index), [2, 1]);
});

for (const source of ['hand', 'mouse'] as const) test(`segmented: ${source} reselects any axis back to Full exactly once`, () => {
  const seg = new Segmented('axis', ['Full', 'X', 'Y', 'Z'], 0, { reselectIndex: 0 });
  const { ix, frame } = board(seg), got = events(seg, ['change']);
  const activate = (index: number) => {
    const x = [-0.0555, -0.0185, 0.0185, 0.0555][index];
    if (source === 'mouse') { ix.pointerDown(rayAt(x, 0)); frame(); ix.pointerUp(); frame(); }
    else {
      frame([hand(1, { tip: [x, 0, 0.08] })]);
      frame([hand(1, { tip: [x, 0, 0.008] })]);
      frame([hand(1, { tip: [x, 0, 0.08] })]);
    }
  };
  for (const axis of [1, 2, 3]) { activate(axis); assert.equal(seg.index, axis); activate(axis); assert.equal(seg.index, 0); }
  assert.deepEqual(got.map(e => e.detail.index), [1, 0, 2, 0, 3, 0]);
  assert.ok(got.every(e => e.detail.source === source));
  activate(0); assert.equal(got.length, 6);
  activate(1); activate(2); assert.equal(seg.index, 2);
  seg.select(2); assert.equal(seg.index, 2, 'programmatic assignment does not toggle');
  const count = got.length;
  seg.setEnabled(false); activate(2); activate(3);
  assert.equal(got.length, count); assert.equal(seg.index, 2);
});

for (const source of ['hand', 'mouse'] as const) test(`segmented: momentary ${source} caps spring back without changing selected axis`, () => {
  const seg = new Segmented('axis', ['Full', 'X', 'Y', 'Z'], 0, { latchSelected: false });
  const { ix, frame } = board(seg), got = events(seg, ['change']);
  const caps = (seg as any).segments.map((s: any) => s.cap) as THREE.Group[];
  const release = () => { ix.pointerUp(); for (let i = 0; i < 120; i++) frame(); };
  const press = (index: number) => {
    const x = [-0.0555, -0.0185, 0.0185, 0.0555][index];
    if (source === 'mouse') { ix.pointerDown(rayAt(x, 0)); frame(); }
    else { frame([hand(1, { tip: [x, 0, 0.08] })]); frame([hand(1, { tip: [x, 0, 0.008] })]); }
  };
  for (const axis of [1, 2, 3]) {
    press(axis); assert.equal(seg.index, axis); assert.ok(caps[axis].position.z < 0.005);
    release(); assert.ok(Math.abs(caps[axis].position.z - 0.006) < 1e-6, 'selected cap rests at full height');
    press(axis); release(); assert.equal(seg.index, axis, 'same axis never toggles to Full');
  }
  press(0); release(); assert.equal(seg.index, 0);
  assert.deepEqual(got.map(e => e.detail.index), [1, 2, 3, 0]);
  assert.ok(got.every(e => e.detail.source === source));
  seg.setEnabled(false); press(2); release(); assert.equal(seg.index, 0);
});

test('segmented: radio compatibility and fallback validation', () => {
  const seg = new Segmented('radio', ['A', 'B'], 1), got = events(seg, ['change']);
  seg.select(1, 'mouse'); seg.select(1, 'hand');
  assert.equal(got.length, 0);
  assert.throws(() => new Segmented('bad', ['A'], 0, { reselectIndex: 2 }), RangeError);
});

test('slider: pinch-drag gives grab (pinch), change values, release (pinch)', () => {
  const s = new Slider({ title: 's', value: 0.5, length: 0.13 });
  const { frame } = board(s);
  const got = events(s, ['grab', 'change', 'release']);
  const z = 0.004 + 0.007;
  frame([hand(1, { pinch: [0.01, 0.0, z] })]);
  frame([hand(1, { pinch: [0.01, 0.0, z], pinching: true })]);
  frame([hand(1, { pinch: [0.04, 0.0, z], pinching: true })]);
  for (let i = 0; i < 12; i++) frame([hand(1, { pinch: [0.04, 0.0, z], pinching: false })]);  // open past the release grace
  assert.deepEqual(got.map((e) => e.type), ['grab', 'change', 'release']);
  assert.equal(got[0].detail.mode, 'pinch');
  assert.equal(got[2].detail.mode, 'pinch');
  assert.ok(Math.abs((got[1].detail.value as number) - (0.5 + 0.03 / 0.13)) < 1e-9, 'dragged by the pinch offset');
});

test('slider: touch-drag pushes the handle and slides; lifting lets go', () => {
  const s = new Slider({ title: 's', value: 0.5, length: 0.13 });
  const { frame } = board(s);
  const got = events(s, ['grab', 'change', 'release']);
  const top = 0.018;
  frame([hand(1, { tip: [0, 0, 0.08] })]);
  frame([hand(1, { tip: [0, 0, top - 0.005] })]);
  frame([hand(1, { tip: [0.02, 0, top - 0.005] })]);
  frame([hand(1, { tip: [0.02, 0, top + 0.02] })]);
  assert.deepEqual(got.map((e) => e.type), ['grab', 'change', 'release']);
  assert.equal(got[0].detail.mode, 'touch');
  assert.ok(Math.abs((got[1].detail.value as number) - (0.5 + 0.02 / 0.13)) < 1e-9);
});

test('slider: the mouse jumps the handle to the track and drags it; a stepped slider snaps', () => {
  const s = new Slider({ title: 's', value: 0.5, length: 0.13 });
  const { ix, frame } = board(s);
  const got = events(s, ['grab', 'change', 'release']);
  frame();
  assert.ok(ix.pointerDown(rayAt(0.04, 0)));
  ix.pointerMove(rayAt(0.065, 0));
  ix.pointerUp();
  assert.deepEqual(got.map((e) => e.type), ['grab', 'change', 'change', 'release']);
  assert.equal(got[0].detail.mode, 'mouse');
  assert.equal(got[3].detail.mode, 'mouse');
  assert.equal(got[2].detail.value, 1);

  const st = new Slider({ title: 't', steps: 5, value: 0.25, length: 0.13 });
  const b2 = board(st);
  const got2 = events(st, ['change']);
  b2.frame();
  b2.ix.pointerDown(rayAt(0.05, 0));
  b2.ix.pointerUp();
  assert.equal(got2[0].detail.step, 4);
  assert.equal(st.value, 1);
});

/** A pinching hand whose knuckle line (index to pinky knuckle) is rolled by `roll` radians about the panel normal. */
function screwHand(id: number, roll: number, pinch: V, pinching: boolean): SceneHand {
  const tip = v3(pinch), points = Array.from({ length: 21 }, () => tip.clone());
  const half = 0.04, c = Math.cos(roll), s = Math.sin(roll);
  points[5] = new THREE.Vector3(pinch[0] - c * half, pinch[1] + 0.05 - s * half, pinch[2] + 0.04);  // index knuckle
  points[17] = new THREE.Vector3(pinch[0] + c * half, pinch[1] + 0.05 + s * half, pinch[2] + 0.04);  // pinky knuckle
  return hand(id, { pinch, pinching, points });
}

test('dial: a pinch turns it like a screwdriver, geared so 45 degrees of hand roll covers the range', () => {
  const d = new Dial('d');
  const { frame } = board(d);
  const got = events(d, ['grab', 'change', 'release']);
  const at: V = [0.005, 0, 0.017];
  frame([screwHand(1, 0, at, false)]);
  frame([screwHand(1, 0, at, true)]);
  frame([screwHand(1, 0, [0.02, 0.01, 0.017], true)]);  // the pinch moves without rolling: no turn
  assert.equal(d.value, 0);
  const deg = THREE.MathUtils.degToRad;
  frame([screwHand(1, -deg(18), [0.02, 0.01, 0.017], true)]);  // a clockwise 18 degree twist = 18/45 of the range
  assert.ok(Math.abs(d.value - 18 / 45) < 1e-9, `value ${d.value}`);
  frame([screwHand(1, -deg(60), [0.02, 0.01, 0.017], true)]);  // past 45 degrees: stops at the top
  for (let i = 0; i < 12; i++) frame([screwHand(1, -deg(60), [0.02, 0.01, 0.017], false)]);  // open past the 0.15 s grace
  assert.deepEqual(got.map((e) => e.type), ['grab', 'change', 'change', 'release']);
  assert.equal(d.value, 1);
  assert.equal(got[0].detail.mode, 'pinch');
});

test('dial: a fingertip press shows the touch ring and an arc around the centre turns it until the finger lifts', () => {
  const d = new Dial('d');
  const { frame } = board(d);
  const got = events(d, ['grab', 'change', 'release']);
  const top = 0.017, r = 0.016;
  const tip = (a: number, z: number) => hand(1, { tip: [Math.cos(a) * r, Math.sin(a) * r, z] });
  frame([tip(0, 0.07)]);
  frame([tip(0, top - 0.004)]);
  const ring = d.children.find((o) => (o as THREE.Mesh).geometry instanceof THREE.RingGeometry) as THREE.Mesh | undefined;
  assert.ok(ring?.visible, 'the touch ring shows on the pressed knob');
  assert.ok(Math.hypot(ring!.position.x, ring!.position.y) < 1e-9, 'at the knob centre while taken');
  frame([tip(-Math.PI / 8, top + 0.006)]);  // slightly lifted: still turning
  frame([tip(-Math.PI / 4, top - 0.002)]);
  assert.ok(Math.abs(d.value - 45 / 270) < 1e-9, `value ${d.value}`);
  frame([tip(-Math.PI / 4, top + 0.03)]);
  assert.deepEqual(got.map((e) => e.type), ['grab', 'change', 'change', 'release']);
  assert.equal(got[0].detail.mode, 'touch');
});

test('dial: the mouse turns it with a straight drag (up or right = up), not an arc', () => {
  const d = new Dial('d');
  const { ix, frame } = board(d);
  frame();
  assert.ok(ix.pointerDown(rayAt(0, 0)));
  ix.pointerMove(rayAt(0, 0.03));  // 3 cm up
  assert.ok(Math.abs(d.value - 0.3) < 1e-6, `up: ${d.value}`);
  ix.pointerMove(rayAt(-0.01, 0.03));  // 1 cm left
  assert.ok(Math.abs(d.value - 0.2) < 1e-6, `left: ${d.value}`);
  ix.pointerUp();
});

test('dial: the last value bulb follows the value immediately instead of the eased knob', () => {
  const d = new Dial('d');
  const { ix, frame } = board(d);
  frame();
  assert.ok(ix.pointerDown(rayAt(0, 0)));
  ix.pointerMove(rayAt(0.1, 0));
  frame();
  const ticks = (d as unknown as { ticks: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] }).ticks;
  assert.equal(d.value, 1);
  assert.equal(ticks.at(-1)!.material.color.getHex(), new THREE.Color(COLORS.accent).getHex());
  ix.pointerUp();
});

test('trackball: a hand inside the sphere grabs and turns it, leaving releases it', () => {
  const tb = new Trackball('t', 0.056);
  const { frame } = board(tb);
  const got = events(tb, ['grab', 'release', 'rotate']);
  const cluster = (c: THREE.Vector3) => Array.from({ length: 21 }, (_, i) => (i < 8 ? c.clone().add(new THREE.Vector3((i % 2) * 0.01, ((i >> 1) % 2) * 0.01, 0)) : new THREE.Vector3(0.5, 0.5, 0.5)));
  for (let i = 0; i <= 30; i++) {
    const a = THREE.MathUtils.degToRad(3 * i);
    frame([hand(1, { points: cluster(new THREE.Vector3(Math.sin(a) * 0.03, 0, Math.cos(a) * 0.03)), tip: [0.5, 0.5, 0.5] })]);
  }
  assert.equal(got[0].type, 'grab');
  assert.ok(got.some((e) => e.type === 'rotate'), 'turned');
  for (let i = 0; i < 20; i++) frame([hand(1, { points: cluster(new THREE.Vector3(0.5, 0.5, 0.5)), tip: [0.5, 0.5, 0.5] })]);
  assert.ok(got.some((e) => e.type === 'release'));
});

test('dialog: opens lifted toward the viewer, its Close button closes it with the source, hidden once shut', () => {
  const d = new Dialog({ title: 'Glass', text: 'hello' });
  const { ix, frame } = board(d);
  const got = events(d, ['open', 'close']);
  assert.equal(d.visible, false);
  frame([hand(1, { tip: [0, -0.032, 0.09] })]);
  frame([hand(1, { tip: [0, -0.032, 0.07 + 0.0075 + 0.01 - 0.004] })]);  // where the Close cap will be, before it opens
  assert.equal(got.length, 0, 'a closed dialog takes no input');
  d.open('code');
  for (let i = 0; i < 60; i++) frame();  // let the opening animation settle
  assert.ok(d.visible);
  const sheet = (d as unknown as { sheet: THREE.Group }).sheet;
  assert.ok(sheet.position.z > 0.05, 'the sheet floats in front of the board');
  const capZ = 0.07 + 0.0075 + 0.01;  // lift + button offset + cap top at rest
  frame([hand(1, { tip: [0, -0.032, capZ + 0.05] })]);
  frame([hand(1, { tip: [0, -0.032, capZ - 0.004] })]);
  assert.deepEqual(got.map((e) => e.type), ['open', 'close']);
  assert.equal(got[1].detail.source, 'hand');
  frame([hand(1, { tip: [0, -0.032, capZ + 0.05] })]);
  for (let i = 0; i < 60; i++) frame();
  assert.equal(d.visible, false);
  d.open();
  frame();
  assert.ok(ix.pointerDown(rayAt(0, -0.032)), 'the mouse reaches the Close button');
  ix.pointerUp();
  assert.equal(got.at(-1)!.detail.source, 'mouse');
});

test('dialog: while open, the glass takes the mouse, so a button behind it does not light up or click', () => {
  const ix = new Interactor();
  const scene = new THREE.Scene();
  const behind = new Button({ title: 'b', shape: 'pill', text: 'P' });
  const d = new Dialog({ title: 'Glass', text: 'hi' });
  behind.position.set(0.05, 0.03, 0);
  scene.add(behind, d);
  scene.updateMatrixWorld(true);
  behind.attach(ix);
  d.attach(ix);
  const clicks = events(behind, ['click']);
  d.open();
  ix.update([], 1);
  assert.ok(ix.pointerDown(rayAt(0.05, 0.03)));
  ix.pointerUp();
  assert.equal(clicks.length, 0, 'the glass took it');
  d.close();
  ix.update([], 1);
  ix.pointerDown(rayAt(0.05, 0.03));
  ix.pointerUp();
  assert.equal(clicks.length, 1, 'closed: the button works again');
});

test('fade: a disabled control goes grey but stays opaque; enabled, its colours come back', () => {
  const b = new Button({ title: 'b', shape: 'pill', text: 'P' });
  const { frame } = board(b);
  const materials = () => { const out: THREE.MeshStandardMaterial[] = []; b.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && !o.userData.keepLook && m.type === 'MeshStandardMaterial') out.push(m as THREE.MeshStandardMaterial); }); return out; };
  const opaque = () => materials().every((m) => !m.transparent && m.opacity === 1);
  frame();
  const own = materials().map((m) => m.color.getHex());
  assert.ok(opaque());
  b.setEnabled(false);
  for (let i = 0; i < 120; i++) frame();
  assert.ok(opaque(), 'dimmed: still opaque (nothing see-through)');
  const greyed = materials().map((m) => m.color);
  assert.ok(greyed.every((c, i) => c.getHex() !== own[i]), 'every colour changed');
  // Greyed: every colour moved toward the kit's disabled grey tint.
  const tint = new THREE.Color('#5a606b');
  const dist = (c: THREE.Color) => Math.hypot(c.r - tint.r, c.g - tint.g, c.b - tint.b);
  assert.ok(greyed.every((c, i) => dist(c) < dist(new THREE.Color(own[i]))), 'toward grey');
  b.setEnabled(true);
  for (let i = 0; i < 120; i++) frame();
  assert.deepEqual(materials().map((m) => m.color.getHex()), own, 'own colours back');
  assert.ok(opaque());
});

test('disabling a slider mid-drag releases it, keeps the value and ignores further input', () => {
  const s = new Slider({ title: 's', value: 0.5, length: 0.13 });
  const { frame } = board(s);
  const got = events(s, ['release', 'change']);
  const z = 0.011;
  frame([hand(1, { pinch: [0.0, 0, z] })]);
  frame([hand(1, { pinch: [0.0, 0, z], pinching: true })]);
  frame([hand(1, { pinch: [0.02, 0, z], pinching: true })]);
  const value = s.value;
  s.setEnabled(false);
  frame([hand(1, { pinch: [0.04, 0, z], pinching: true })]);
  assert.ok(got.some((e) => e.type === 'release'));
  assert.equal(s.value, value);
  frame([hand(1, { pinch: [0.04, 0, z], pinching: false })]);
  frame([hand(1, { pinch: [0.04, 0, z], pinching: true })]);
  assert.equal(got.filter((e) => e.type === 'change').length, 1, 'no change while disabled');
});

test('a disabled trackball hides its axis guide and shows it again when enabled', () => {
  const ball = new Trackball('Trackball', 0.05); ball.axis = 'x';
  const guide = () => (ball as any).rings.x as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  for (let i = 0; i < 60; i++) ball.update(1 / 60);
  assert.equal(guide().visible, true, 'a locked axis shows its guide');
  ball.setEnabled(false); for (let i = 0; i < 60; i++) ball.update(1 / 60);
  assert.equal(guide().visible, false, 'no axis guide while input is off');
  ball.setEnabled(true); for (let i = 0; i < 60; i++) ball.update(1 / 60);
  assert.equal(guide().visible, true);
  ball.dispose();
});

test('slider: a touch drag sticks to an unsteady finger until it clearly lifts, with the touch ring on the handle', () => {
  const s = new Slider({ title: 's', value: 0.5, length: 0.13 });
  const { frame } = board(s);
  const got = events(s, ['grab', 'change', 'release']);
  const top = 0.018;
  frame([hand(1, { tip: [0, 0, 0.08] })]);
  frame([hand(1, { tip: [0, 0, top - 0.005] })]);
  // Drifts 2.5 cm below the handle and lifts 8 mm off the surface: still dragging.
  frame([hand(1, { tip: [0.03, -0.025, top + 0.008] })]);
  s.update(1 / 60);
  const ring = s.children.find((o) => o.userData.visualRole === 'touchCursor' || (o as THREE.Mesh).geometry instanceof THREE.RingGeometry) as THREE.Mesh | undefined;
  assert.ok(ring?.visible, 'the touch ring shows while the finger holds the handle');
  frame([hand(1, { tip: [0.04, -0.025, top + 0.008] })]);
  assert.deepEqual(got.map((e) => e.type), ['grab', 'change', 'change']);
  assert.ok(Math.abs((got.at(-1)!.detail.value as number) - (0.5 + 0.04 / 0.13)) < 1e-9, 'follows the finger off the handle');
  frame([hand(1, { tip: [0.04, -0.025, top + 0.02] })]);
  assert.equal(got.at(-1)!.type, 'release', 'a clear lift lets go');
});

test('switch: a finger press puts the touch ring at the knob centre and it rides with the knob', () => {
  const sw = new Switch('s');
  const { frame } = board(sw);
  const top = 0.016;
  frame([hand(1, { tip: [0.02, 0.005, 0.07] })]);
  frame([hand(1, { tip: [0.02, 0.005, top - 0.005] })]);
  assert.equal(sw.isOn, true);
  for (let i = 0; i < 60; i++) frame([hand(1, { tip: [0.02, 0.005, top - 0.005] })]);
  const ring = sw.children.find((o) => (o as THREE.Mesh).geometry instanceof THREE.RingGeometry) as THREE.Mesh;
  const knob = sw.children.find((o) => o !== ring && o.type === 'Group')!;
  assert.ok(ring.visible);
  assert.ok(Math.abs(ring.position.x - knob.position.x) < 1e-9 && ring.position.y === 0, 'centred on the knob, not under the fingertip');
});

test('dial: a pinch keeps turning it wherever the hand moves, until the fingers open', () => {
  const d = new Dial('d');
  const { frame } = board(d);
  const got = events(d, ['grab', 'change', 'release']);
  const deg = THREE.MathUtils.degToRad;
  frame([screwHand(1, 0, [0.005, 0, 0.017], false)]);
  frame([screwHand(1, 0, [0.005, 0, 0.017], true)]);
  // The pinching hand moves 30 cm away from the knob and keeps twisting.
  frame([screwHand(1, 0, [0.2, 0.15, 0.2], true)]);
  frame([screwHand(1, -deg(22.5), [0.2, 0.15, 0.2], true)]);
  assert.ok(Math.abs(d.value - 0.5) < 1e-9, `value ${d.value}`);
  for (let i = 0; i < 12; i++) frame([screwHand(1, -deg(22.5), [0.2, 0.15, 0.2], false)]);  // open past the grace
  frame([screwHand(1, -deg(25), [0.2, 0.15, 0.2], false)]);  // open fingers: no longer turns it
  assert.deepEqual(got.map((e) => e.type), ['grab', 'change', 'release']);
  assert.ok(Math.abs(d.value - 0.5) < 1e-9);
});

test('dial: a brief pinch drop (under 0.15 s) keeps the hold; a longer open lets go', () => {
  const d = new Dial('d');
  const { frame } = board(d);
  const got = events(d, ['grab', 'change', 'release']);
  const deg = THREE.MathUtils.degToRad;
  const at: V = [0.005, 0, 0.017];
  frame([screwHand(1, 0, at, false)]);
  frame([screwHand(1, 0, at, true)]);
  for (let i = 0; i < 5; i++) frame([screwHand(1, -deg(10), at, false)]);  // ~83 ms reading open: held, not turned
  assert.equal(d.value, 0, 'no turn while the pinch reads open');
  frame([screwHand(1, -deg(22.5), at, true)]);  // the pinch is back: the twist since the last tracked roll applies
  assert.ok(Math.abs(d.value - 0.5) < 1e-9, `value ${d.value}`);
  assert.deepEqual(got.map((e) => e.type), ['grab', 'change']);
  for (let i = 0; i < 10; i++) frame([screwHand(1, -deg(22.5), at, false)]);  // ~167 ms open: released
  assert.equal(got.at(-1)!.type, 'release');
});

test('dial: a pinch engages a few centimetres in front of the knob, before the fingers reach it', () => {
  const d = new Dial('d');
  const { frame } = board(d);
  const got = events(d, ['grab']);
  const at: V = [0, 0, 0.017 + 0.06];  // 6 cm in front of the knob face
  frame([screwHand(1, 0, at, false)]);
  frame([screwHand(1, 0, at, true)]);
  assert.deepEqual(got.map((e) => e.type), ['grab']);
});

test('slider: a pinch at the handle takes it even while the index tip hovers the handle surface', () => {
  const s = new Slider({ title: 's', value: 0.5, length: 0.13 });
  const { frame } = board(s);
  const got = events(s, ['grab', 'change', 'release']);
  // Index tip just above the handle face, pinch point a little in front: the fingertip is nearer the touch target.
  const tip: V = [0, 0, 0.0185], pinch: V = [0, 0, 0.03];
  frame([hand(1, { tip, pinch })]);
  frame([hand(1, { tip, pinch, pinching: true })]);
  frame([hand(1, { tip: [0.03, 0, 0.0185], pinch: [0.03, 0, 0.03], pinching: true })]);
  assert.deepEqual(got.map((e) => e.type), ['grab', 'change']);
  assert.equal(got[0].detail.mode, 'pinch');
});

test('slider: a pinch from a few centimetres in front drags the handle anywhere, with the ring on the handle', () => {
  const s = new Slider({ title: 's', value: 0.5, length: 0.13 });
  const { frame } = board(s);
  const got = events(s, ['grab', 'change', 'release']);
  const front = 0.018 + 0.06;
  frame([hand(1, { pinch: [0, 0, front] })]);
  frame([hand(1, { pinch: [0, 0, front], pinching: true })]);
  frame([hand(1, { pinch: [0.03, 0.2, 0.3], pinching: true })]);  // the hand wanders far off: x still drives the value
  const ring = s.children.find((o) => (o as THREE.Mesh).geometry instanceof THREE.RingGeometry) as THREE.Mesh;
  assert.ok(ring.visible, 'the ring shows on the pinched handle');
  assert.deepEqual(got.map((e) => e.type), ['grab', 'change']);
  assert.equal(got[0].detail.mode, 'pinch');
  assert.ok(Math.abs((got[1].detail.value as number) - (0.5 + 0.03 / 0.13)) < 1e-9);
});

test('dialog: modal; a finger already behind the raised sheet finds its button (touch ring) and a further push presses it', () => {
  const d = new Dialog({ title: 'Glass', text: 'hello' });
  const behind = new Button({ title: 'b', text: 'behind' });
  const ix = new Interactor({ now: () => 0 });
  const scene = new THREE.Scene();
  scene.add(d, behind);
  scene.updateMatrixWorld(true);
  d.attach(ix); behind.attach(ix);
  const frame = (hands: SceneHand[] = []) => { ix.update(hands, 1); d.update(1 / 60); behind.update(1 / 60); };
  const got = events(d, ['close']), clicks = events(behind, ['click']);
  d.open('code');
  for (let i = 0; i < 60; i++) frame();
  // The fingertip sits 3 cm behind the Close cap (between the sheet and the board), under the button.
  const capZ = 0.07 + 0.0075 + 0.01, x = 0, y = -0.032;
  frame([hand(1, { tip: [x, y, capZ - 0.03] })]);
  const ring = d.closeButton.children.find((o) => (o as THREE.Mesh).geometry instanceof THREE.RingGeometry) as THREE.Mesh;
  assert.ok(ring.visible, 'the touch ring shows on the button the finger is behind');
  assert.equal(got.length, 0, 'being behind it does not press');
  frame([hand(1, { tip: [x, y, capZ - 0.03 - 0.007] })]);  // a further 7 mm push
  assert.deepEqual(got.map((e) => e.type), ['close']);
  assert.equal(clicks.length, 0);
});

test('dialog: while open, controls outside it ignore fingers; after closing they react again', () => {
  const d = new Dialog({ title: 'Glass', text: 'hello' });
  const behind = new Button({ title: 'b', text: 'behind' });
  behind.position.set(0.3, 0, 0);  // well outside the sheet
  const ix = new Interactor({ now: () => 0 });
  const scene = new THREE.Scene();
  scene.add(d, behind);
  scene.updateMatrixWorld(true);
  d.attach(ix); behind.attach(ix);
  const frame = (hands: SceneHand[] = []) => { ix.update(hands, 1); d.update(1 / 60); behind.update(1 / 60); };
  const clicks = events(behind, ['click']);
  const press = () => { frame([hand(1, { tip: [0.3, 0, 0.06] })]); frame([hand(1, { tip: [0.3, 0, 0.004] })]); frame([hand(1, { tip: [0.3, 0, 0.06] })]); };
  d.open('code');
  press();
  assert.equal(clicks.length, 0, 'modal: a button outside the dialog does not click');
  d.close('code');
  press();
  assert.equal(clicks.length, 1, 'closed: it clicks again');
});

test('stepped slider: named steps set the count, read as the status and follow the chosen step', () => {
  const s = new Slider({ title: 'Hands', labels: ['Pose', 'Mesh', 'Both'], value: 0.5, length: 0.13 });
  assert.equal(s.steps, 3);
  assert.equal(s.step, 1);
  assert.equal((s.status as unknown as { text: string }).text, 'Mesh');
  const { ix, frame } = board(s);
  const got = events(s, ['change']);
  frame();
  ix.pointerDown(rayAt(0.065, 0));
  ix.pointerUp();
  assert.equal(got.at(-1)!.detail.step, 2);
  assert.equal((s.status as unknown as { text: string }).text, 'Both');
  assert.equal(new Slider({ title: 'plain', steps: 5, value: 0.25 }).labels, null, 'a stepped slider without names keeps Step n / N');
});

test('dialog: a loading sheet has no Close button, shows progress and updates its text', () => {
  const d = new Dialog({ title: 'Loading', text: 'Connecting', closable: false, progress: null });
  const { ix, frame } = board(d);
  const got = events(d, ['close']);
  d.open();
  for (let i = 0; i < 60; i++) frame();
  assert.equal(d.closeButton.visible, false);
  assert.equal(d.closeButton.enabled, false, 'nothing closes it but the app');
  ix.pointerDown(rayAt(0, -0.032)); ix.pointerUp();
  assert.equal(got.length, 0);
  const parts = d as unknown as { bar: { root: THREE.Group; fill: THREE.Mesh; width: number }; spinner: { root: THREE.Group; arc: THREE.Mesh } };
  const turn = parts.spinner.arc.rotation.z; frame();
  assert.equal(parts.spinner.root.visible, true, 'unknown progress shows the spinner');
  assert.equal(parts.bar.root.visible, false);
  assert.notEqual(parts.spinner.arc.rotation.z, turn, 'the spinner turns');
  d.setProgress(0); frame();
  assert.equal(parts.bar.root.visible, true, 'known progress shows the bar');
  assert.equal(parts.spinner.root.visible, false);
  assert.equal(parts.bar.fill.visible, false, 'the bar starts empty');
  d.setProgress(0.5); d.setText('Loading models  50%'); frame();
  const box = new THREE.Box3().setFromObject(parts.bar.fill), left = parts.bar.root.worldToLocal(box.min.clone()).x, right = parts.bar.root.worldToLocal(box.max.clone()).x;
  assert.ok(Math.abs(left + parts.bar.width / 2) < 0.0015, 'the fill starts at the left end');
  assert.ok(Math.abs(right - left - parts.bar.width / 2) < 0.0015, 'half the bar is filled');
  assert.equal((d as unknown as { body: { text: string } }).body.text, 'Loading models  50%');
  d.close();
  assert.equal(d.isOpen, false);
  assert.equal((new Dialog({ title: 'Plain', text: '' }) as unknown as { bar: unknown }).bar, null, 'a dialog made without progress has no bar');
});

test('stepped slider: a finger over the track puts the touch ring on the centre of the nearest step dot', () => {
  const s = new Slider({ title: 'Hands', labels: ['Pose', 'Mesh', 'Both'], value: 0.5, length: 0.13 });
  const { frame } = board(s);
  // Over the track near the left end, off-centre in x and y, hovering just in front of it.
  for (let i = 0; i < 5; i++) frame([hand(1, { tip: [-0.058, 0.003, 0.012] })]);
  const ring = s.children.find((o) => (o as THREE.Mesh).geometry instanceof THREE.RingGeometry) as THREE.Mesh;
  assert.ok(ring.visible, 'the ring shows over the track');
  assert.ok(Math.abs(ring.position.x - -0.065) < 1e-9 && ring.position.y === 0, 'centred on the first dot, not under the fingertip');
});

test('stepped slider: tapping a step on the track moves the thumb there without taking hold of it', () => {
  const s = new Slider({ title: 'Hands', labels: ['Pose', 'Mesh', 'Both'], value: 0.5, length: 0.13 });
  const { ix, frame } = board(s);
  const got = events(s, ['grab', 'change', 'release']);
  frame();
  ix.pointerDown(rayAt(0.06, 0));  // the right step's dot, off the thumb
  for (let i = 0; i < 30; i++) frame();
  assert.equal(s.step, 2, 'the thumb moves to the tapped step');
  assert.deepEqual(got.map((e) => e.type), ['change'], 'a tap is a choice, not a grab');
  assert.equal((s as unknown as { press: number }).press, 0, 'the thumb is not lifted into its active state');
  ix.pointerMove(rayAt(-0.06, 0));
  for (let i = 0; i < 5; i++) frame();
  assert.equal(s.step, 2, 'dragging from the track does not move it');
  ix.pointerUp();
});

test('stepped slider: after a finger taps a step, the thumb moves there without a touch ring on it', () => {
  const s = new Slider({ title: 'Hands', labels: ['Pose', 'Mesh', 'Both'], value: 0.5, length: 0.13 });
  const { frame } = board(s);
  const ring = s.children.find((o) => (o as THREE.Mesh).geometry instanceof THREE.RingGeometry) as THREE.Mesh;
  // Approach the left dot, then press onto the track and stay there.
  for (let i = 0; i < 5; i++) frame([hand(1, { tip: [-0.065, 0, 0.012] })]);
  for (let i = 0; i < 40; i++) frame([hand(1, { tip: [-0.065, 0, 0.001] })]);
  assert.equal(s.step, 0, 'the tap chose the left step');
  assert.equal(ring.visible, false, 'no ring on the thumb after a tap');
});

test('stepped slider: step names can sit below the track, between the thumb and the title', () => {
  const s = new Slider({ title: 'Hands', labels: ['Pose', 'Mesh', 'Both'], labelSide: 'bottom', value: 0, length: 0.13 });
  const names = s.children.filter((o) => o instanceof Label && o !== s.title && o !== s.status);
  assert.equal(names.length, 3);
  for (const name of names) {
    assert.ok(name.position.y < -0.016, 'below the thumb');
    assert.ok(name.position.y > s.title.position.y + 0.006, 'above the title line');
  }
  const top = new Slider({ title: 'Hands', labels: ['Pose', 'Mesh', 'Both'], value: 0, length: 0.13 });
  assert.ok(top.children.filter((o) => o instanceof Label && o !== top.title && o !== top.status).every((o) => o.position.y > 0), 'above the track by default');
});

// ---- controller rays --------------------------------------------------------------------------

const CTRL = -2;

test('controller: a ray clicks a Button with source controller and lights its hover like the mouse', () => {
  const b = new Button({ title: 'b', shape: 'pill', text: 'Press' });
  const { ix, frame } = board(b);
  const got = events(b, ['click', 'release']);
  frame();
  ix.rayMove(CTRL, rayAt(0.01, 0));
  frame();
  assert.ok(b.pointedAt && !b.mouseOver, 'the controller ray points at it, not the mouse');
  assert.ok(ix.rayDown(CTRL, rayAt(0.01, 0)));
  frame();
  ix.rayUp(CTRL);
  assert.deepEqual(got.map((e) => `${e.type}:${e.detail.source}`), ['click:controller', 'release:controller']);
});

test('controller: a ray toggles a Switch and selects a Segmented option with source controller', () => {
  const sw = new Switch('s');
  const a = board(sw);
  const gotSwitch = events(sw, ['change']);
  a.frame();
  a.ix.rayDown(CTRL, rayAt(0.01, 0)); a.frame(); a.ix.rayUp(CTRL);
  assert.deepEqual(gotSwitch.map((e) => `${e.detail.on}:${e.detail.source}`), ['true:controller']);

  const seg = new Segmented('m', ['A', 'B', 'C']);
  const b = board(seg);
  const gotSeg = events(seg, ['change']);
  b.frame();
  const x = seg.children.find((o) => o.position.x > 0.02)?.position.x ?? 0.04;
  b.ix.rayDown(CTRL, rayAt(x, 0)); b.frame(); b.ix.rayUp(CTRL);
  assert.equal(gotSeg.at(-1)?.detail.source, 'controller');
});

test('controller: a Slider drags with the ray held, in controller mode, and stops on release', () => {
  const s = new Slider({ title: 's', value: 0.5, length: 0.13 });
  const { ix, frame } = board(s);
  const got = events(s, ['grab', 'change', 'release']);
  frame();
  assert.ok(ix.rayDown(CTRL, rayAt(0, 0)));
  ix.rayMove(CTRL, rayAt(0.03, 0));
  frame();
  const held = s.value;
  ix.rayUp(CTRL);
  ix.rayMove(CTRL, rayAt(-0.05, 0));
  frame();
  assert.ok(Math.abs(held - (0.5 + 0.03 / 0.13)) < 1e-6, `dragged to ${held}`);
  assert.equal(s.value, held, 'no change after release');
  assert.deepEqual(got.map((e) => e.type), ['grab', 'change', 'release']);
  assert.equal(got[0].detail.mode, 'controller');
  assert.equal(got[1].detail.source, 'controller');
});

test('controller: step actions move a Slider, a stepped Slider, a Dial and a Segmented under the ray', () => {
  const s = new Slider({ title: 's', value: 0.5, length: 0.13 });
  const a = board(s);
  a.frame(); a.ix.rayMove(CTRL, rayAt(0, 0)); a.frame();
  assert.ok(a.ix.rayStep(CTRL, 1));
  assert.ok(Math.abs(s.value - 0.55) < 1e-9, `smooth: ${s.value}`);

  const st = new Slider({ title: 't', steps: 5, value: 0.25, length: 0.13 });
  const b = board(st);
  const got = events(st, ['change']);
  b.frame(); b.ix.rayMove(CTRL, rayAt(-0.0325, 0)); b.frame();
  b.ix.rayStep(CTRL, -1); b.ix.rayStep(CTRL, -1);
  assert.equal(st.step, 0);
  assert.deepEqual(got.map((e) => `${e.detail.step}:${e.detail.source}`), ['0:controller']);

  const d = new Dial('d');
  const c = board(d);
  c.frame(); c.ix.rayMove(CTRL, rayAt(0, 0)); c.frame();
  c.ix.rayStep(CTRL, 1); c.ix.rayStep(CTRL, 1);
  assert.ok(Math.abs(d.value - 0.1) < 1e-9, `dial: ${d.value}`);

  const seg = new Segmented('m', ['A', 'B', 'C']);
  const e = board(seg);
  e.frame(); e.ix.rayMove(CTRL, rayAt(0, 0)); e.frame();
  e.ix.rayStep(CTRL, 1); e.ix.rayStep(CTRL, 1); e.ix.rayStep(CTRL, 1);
  assert.equal(seg.index, 2, 'stops at the last option');
});
test('text field: a focused field takes the keyboard (type, Backspace, Shift+Enter, Tab or Enter for the next field, Esc leaves)', () => {
  const g = globalThis as unknown as { addEventListener: unknown; removeEventListener: unknown };
  const saved = [g.addEventListener, g.removeEventListener];
  const handlers = new Set<(event: unknown) => void>();
  g.addEventListener = (type: string, fn: (event: unknown) => void) => { if (type === 'keydown') handlers.add(fn); };
  g.removeEventListener = (type: string, fn: (event: unknown) => void) => { if (type === 'keydown') handlers.delete(fn); };
  try {
    const press = (key: string, shiftKey = false) => { for (const fn of [...handlers]) fn({ key, shiftKey, ctrlKey: false, metaKey: false, altKey: false, target: null, preventDefault() {} }); };
    const name = new TextField({ title: 'Name', required: true });
    const note = new TextField({ title: 'Note', lines: 3 });
    const seen = events(name, ['change', 'open', 'close', 'action']);
    const noteSeen = events(note, ['open', 'close', 'action']);
    press('a');
    assert.equal(name.value, '', 'an unfocused field takes no keys');
    name.focus();
    for (const key of 'Ann') press(key);
    press('x'); press('Backspace');
    assert.equal(name.value, 'Ann');
    // Enter moves to the next field; Esc leaves it.
    press('Enter');
    assert.equal(name.focused, false); assert.equal(note.focused, true);
    press('Enter', true); press('Z');
    assert.equal(note.value, '\nZ');
    press('Escape');
    assert.equal(note.focused, false);
    assert.equal(handlers.size, 0, 'a field that lost focus listens to no keys');
    assert.deepEqual(seen.map((e) => e.type), ['open', 'change', 'change', 'change', 'change', 'change', 'close', 'action']);
    assert.deepEqual(noteSeen.map((e) => e.type), ['open', 'close']);
    assert.equal(seen.at(-1)!.detail.type, 'next');
    // Hints: Required while empty, Type or speak while focused, the dictating hint while dictating, a red error before all.
    const hint = (field: TextField) => (field as unknown as { hint: Label }).hint.value;
    name.setValue('');
    assert.equal(hint(name), 'Required');
    name.focus(); assert.equal(hint(name), 'Type or speak');
    name.setDictating(true); assert.equal(hint(name), 'Dictating · say "Done" to finish');
    name.setError('City is needed'); assert.equal(hint(name), 'City is needed');
    name.setValue('x'); assert.equal(hint(name), 'Dictating · say "Done" to finish', 'typing takes the error away');
    name.dispose(); note.dispose();
    assert.equal(handlers.size, 0);
  } finally { [g.addEventListener, g.removeEventListener] = saved; }
});

// ---- on-screen keyboard ------------------------------------------------------------------------

function keyboardBoard(headset: boolean) {
  const field = new TextField({ title: 'Name' });
  const kb = new Keyboard({ presenting: () => headset, tilt: 0 });
  const { ix, frame } = board(kb);
  const run = (hands: SceneHand[] = []) => { frame(hands); field.update(1 / 60); };
  for (let i = 0; i < 40; i++) run();
  return { field, kb, ix, run };
}
const keyAt = (kb: Keyboard, id: string) => {
  const key = (kb as unknown as { keys: { id: string; cap: THREE.Object3D }[] }).keys.find(k => k.id === id)!;
  return key.cap.position;
};

test('keyboard: never shown on a desktop; shown in a headset only while a field has the focus, and hidden again when it is left', () => {
  const desktop = keyboardBoard(false);
  desktop.field.focus();
  for (let i = 0; i < 60; i++) desktop.run();
  assert.equal(desktop.kb.visible, false);
  desktop.field.blur(); desktop.field.dispose();
  const headset = keyboardBoard(true);
  assert.equal(headset.kb.visible, false, 'no field, no keyboard');
  headset.field.focus();
  for (let i = 0; i < 60; i++) headset.run();
  assert.equal(headset.kb.visible, true);
  headset.field.blur();
  for (let i = 0; i < 90; i++) headset.run();
  assert.equal(headset.kb.visible, false);
  headset.field.dispose();
});

test('keyboard: a hand poke and a controller ray each type a letter, and Done leaves the field', () => {
  const { field, kb, ix, run } = keyboardBoard(true);
  const got = events(field, ['change', 'close']);
  field.focus();
  for (let i = 0; i < 60; i++) run();
  const a = keyAt(kb, '10'), s = keyAt(kb, '11');
  const tip = (p: THREE.Vector3, z: number) => hand(1, { tip: [p.x, p.y, z] });
  run([tip(a, 0.08)]); run([tip(a, 0.006 - 0.005)]); run([tip(a, 0.08)]);
  assert.equal(field.value, 'a');
  ix.rayMove(CTRL, rayAt(s.x, s.y)); run();
  assert.ok(ix.rayDown(CTRL, rayAt(s.x, s.y))); run(); ix.rayUp(CTRL); run();
  assert.equal(field.value, 'as');
  assert.deepEqual(got.map(e => `${e.type}:${e.detail.source}`), ['change:hand', 'change:controller']);
  // Shift types one capital; 123 shows digits; Backspace deletes.
  kb.press('shift'); kb.press('11'); assert.equal(field.value, 'asS');
  kb.press('layer'); kb.press('00'); assert.equal(field.value, 'asS1');
  kb.press('back'); assert.equal(field.value, 'asS');
  const done = keyAt(kb, 'done');
  ix.rayMove(CTRL, rayAt(done.x, done.y)); run();
  assert.ok(ix.rayDown(CTRL, rayAt(done.x, done.y))); run(); ix.rayUp(CTRL); run();
  assert.equal(field.focused, false);
  assert.equal(got.at(-1)!.type, 'close');
  for (let i = 0; i < 90; i++) run();
  assert.equal(kb.visible, false);
  field.dispose();
});

// ---- leaving a text field by a press outside it ----------------------------------------------

/** A form as an app lays it out: a board behind the glass, two fields, a button, the headset keyboard in front, and a plate that keeps the field as the voice pill does. */
function form() {
  let clock = 0;
  const ix = new Interactor({ now: () => clock });
  const scene = new THREE.Scene();
  const panel = new Board({ width: 0.5, height: 0.3 });
  panel.position.z = -0.01;
  const name = new TextField({ title: 'Name' }), city = new TextField({ title: 'City' });
  const go = new Button({ title: 'Go', text: 'Go', shape: 'pill' });
  const kb = new Keyboard({ presenting: () => true, tilt: 0 });
  name.position.set(-0.1, 0.08, 0); city.position.set(-0.1, 0, 0); go.position.set(0.15, 0.08, 0); kb.position.set(0, -0.22, 0.03);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.03), new THREE.MeshBasicMaterial());
  plate.position.set(0.15, -0.1, 0.004);
  const unkeep = keepTextFocus(plate);
  scene.add(panel, name, city, go, kb, plate);
  scene.updateMatrixWorld(true);
  for (const control of [name, city, go, kb]) control.attach(ix);
  const frame = (hands: SceneHand[] = []) => { clock += 1000 / 60; ix.update(hands, 1); for (const control of [name, city, go, kb]) control.update(1 / 60); };
  const click = (x: number, y: number) => { ix.pointerMove(rayAt(x, y)); frame(); ix.pointerDown(rayAt(x, y)); frame(); ix.pointerUp(); frame(); };
  const closed = events(name, ['close']);
  const clicked = events(go, ['click']);
  return { ix, name, city, go, kb, frame, click, closed, clicked, dispose: () => { unkeep(); for (const control of [name, city, go, kb]) control.dispose(); } };
}

test('text field: a press on the empty panel or outside it, by the mouse, a controller or a hand\'s ray, leaves the field and keeps its text', () => {
  const f = form();
  const HAND_RAY = -3;
  f.click(-0.1, 0.08);
  assert.equal(f.name.focused, true, 'a click focuses the field');
  f.name.insert('Anna');
  for (let i = 0; i < 40; i++) f.frame();
  assert.equal(f.kb.visible, true, 'the headset keyboard is open');
  f.click(0.05, -0.1);
  assert.equal(f.name.focused, false, 'the empty panel is outside');
  assert.equal(focusedTextField(), null);
  assert.equal(f.name.value, 'Anna', 'the text stays');
  for (let i = 0; i < 90; i++) f.frame();
  assert.equal(f.kb.visible, false, 'the keyboard closes');
  f.name.focus('mouse');
  assert.equal(f.ix.rayDown(CTRL, rayAt(1.5, 1.5), {}, 'controller'), false);
  f.ix.rayUp(CTRL); f.frame();
  assert.equal(f.name.focused, false, 'the space around the panel is outside');
  f.name.focus('mouse');
  f.ix.rayDown(HAND_RAY, rayAt(0.05, -0.1), { kinds: ['poke', 'pinch'] }, 'hand-ray'); f.ix.rayUp(HAND_RAY); f.frame();
  assert.equal(f.name.focused, false);
  assert.deepEqual(f.closed.map(e => e.detail.source), ['mouse', 'controller', 'hand-ray']);
  for (let i = 0; i < 60; i++) f.frame();
  assert.equal(f.name.focused, false, 'nothing focuses it again by itself');
  f.dispose();
});

test('text field: a press on another control leaves the field and does that control\'s action; another field takes the focus', () => {
  const f = form();
  f.name.focus('mouse');
  f.click(0.15, 0.08);
  assert.equal(f.name.focused, false);
  assert.deepEqual(f.clicked.map(e => e.detail.source), ['mouse'], 'the same press clicks the button');
  f.name.focus('mouse');
  f.click(-0.1, 0);
  assert.deepEqual([f.name.focused, f.city.focused], [false, true], 'a press on another field moves to it');
  assert.equal(focusedTextField(), f.city);
  f.dispose();
});

test('text field: a press on the field itself, its clear button or the headset keyboard keeps it; a grab that takes nothing is no press', () => {
  const f = form();
  f.name.focus('mouse');
  f.name.insert('Anna');
  f.click(-0.1, 0.08);
  assert.equal(f.name.focused, true);
  f.click(-0.1 + 0.13 / 2 - 0.0105, 0.08);
  assert.deepEqual([f.name.focused, f.name.value], [true, ''], 'the clear button empties the field and keeps it');
  for (let i = 0; i < 40; i++) f.frame();
  const key = keyAt(f.kb, '10');
  f.click(key.x, key.y - 0.22);
  assert.deepEqual([f.name.focused, f.name.value], [true, 'a'], 'a key types and keeps the field');
  f.click(f.kb.width / 2 - 0.004, -0.22);
  assert.equal(f.name.focused, true, 'the keyboard\'s tray is not outside either');
  f.click(0.15, -0.1);
  assert.equal(f.name.focused, true, 'an object that keeps the field, such as the voice pill, is not outside');
  f.ix.rayDown(CTRL, rayAt(0.05, -0.1), { kinds: ['grab'] }, 'controller'); f.ix.rayUp(CTRL); f.frame();
  assert.equal(f.name.focused, true);
  assert.deepEqual(f.closed, []);
  f.dispose();
});

test('text field: a fingertip pushed through the glass on the empty panel leaves the field; a poke on the field, a key or an object that keeps it keeps it, a poke on a button presses it', () => {
  const f = form();
  const touch = (x: number, y: number, depths: number[]) => { for (const z of depths) f.frame([hand(1, { tip: [x, y, z] })]); };
  const poke = (x: number, y: number) => touch(x, y, [0.08, 0.05, 0.02, 0.001, -0.004, -0.004, 0.02, 0.08]);
  f.frame();
  poke(-0.1, 0.08);
  assert.equal(f.name.focused, true, 'a poke focuses the field');
  poke(-0.1, 0.08);
  assert.equal(f.name.focused, true, 'a poke on the field itself, through the glass, keeps it');
  for (let i = 0; i < 40; i++) f.frame();
  const key = keyAt(f.kb, '10');
  touch(key.x, key.y - 0.22, [0.08, 0.04, 0.0305, 0.08]);
  assert.deepEqual([f.name.focused, f.name.value], [true, 'a']);
  touch(0.15, -0.1, [0.08, 0.02, -0.002, 0.08]);
  assert.equal(f.name.focused, true, 'a finger through an object that keeps the field keeps it');
  touch(0.05, -0.1, [0.08, 0.02, 0.003]);
  assert.equal(f.name.focused, true, 'a finger in front of the glass presses nothing');
  touch(0.05, -0.1, [-0.002, 0.08]);
  assert.equal(f.name.focused, false, 'through the glass on the empty panel is a press outside');
  assert.equal(f.closed.at(-1)!.detail.source, 'hand');
  f.name.focus('hand');
  touch(0.15, 0.08, [0.08, 0.03, 0.012, 0.012, 0.08]);
  assert.equal(f.name.focused, false);
  assert.deepEqual(f.clicked.map(e => e.detail.source), ['hand'], 'the same poke clicks the button');
  f.dispose();
});

test('swatches and option tiles: one picked, announced by its value; a disabled control ignores input but code and voice may still pick', () => {
  const swatches = new Swatches('Color', [{ value: 'red', label: 'Red', color: '#d9443b' }, { value: 'gold', label: 'Gold', color: '#d8a93b' }, { value: 'blue', label: 'Blue', color: '#4a7dff' }], 0);
  const seen = events(swatches, ['change']);
  swatches.select(1, 'mouse'); swatches.select(1, 'mouse'); swatches.select(9, 'mouse');
  assert.deepEqual(seen.map((e) => e.detail), [{ index: 1, value: 'gold', source: 'mouse' }]);
  assert.equal(swatches.status.value, 'Selected: Gold');
  swatches.setEnabled(false);
  swatches.select(2, 'hand');
  assert.equal(swatches.index, 1, 'a disabled control ignores a hand');
  swatches.select(2, 'voice');
  assert.equal(swatches.index, 2);
  const tiles = new OptionTiles('Gift', [{ value: 'box', label: 'Box', caption: 'Wrapped', model: new THREE.Group() }, { value: 'ball', label: 'Ball', caption: 'Round', model: new THREE.Group() }]);
  const tileSeen = events(tiles, ['change']);
  assert.equal(tiles.index, -1);
  assert.equal(tiles.status.value, 'Nothing picked');
  tiles.select(1, 'hand');
  assert.deepEqual(tileSeen.map((e) => e.detail), [{ index: 1, value: 'ball', source: 'hand' }]);
  const model = tiles.items[1].model;
  const before = model.rotation.y;
  tiles.update(0.5);
  assert.notEqual(model.rotation.y, before, 'the picked tile\'s model turns');
  swatches.dispose(); tiles.dispose();
});

test('step bar: reached steps go back when pressed, the current and later ones do not; stepper stays in its range', () => {
  const bar = new StepBar(['Gift', 'Card', 'Delivery', 'Done']);
  const seen = events(bar, ['change']);
  bar.set(2, 2);
  assert.deepEqual([0, 1, 2, 3].map((i) => bar.canGo(i)), [true, true, false, false]);
  bar.go(3, 'mouse'); bar.go(2, 'mouse'); bar.go(0, 'mouse');
  assert.deepEqual(seen.map((e) => e.detail), [{ index: 0, source: 'mouse' }]);
  bar.set(1, 2);
  assert.equal(bar.canGo(2), true, 'a step reached earlier stays reachable after going back');
  bar.setEnabled(false);
  bar.go(0, 'hand');
  assert.equal(seen.length, 1);
  const locked = new StepBar(['Gift', 'Card', 'Done'], { lockAtEnd: true });
  locked.set(2, 2);
  assert.deepEqual([0, 1, 2].map((i) => locked.canGo(i)), [false, false, false], 'a finished flow cannot go back when the app locks the bar at its end');
  locked.set(1, 2);
  assert.equal(locked.canGo(0), true);
  locked.dispose();
  const stepper = new Stepper('Quantity', 2, 1, 3);
  const changes = events(stepper, ['change']);
  stepper.set(3, 'mouse'); stepper.set(4, 'mouse'); stepper.set(0, 'voice');
  assert.deepEqual(changes.map((e) => e.detail), [{ value: 3, source: 'mouse' }, { value: 1, source: 'voice' }]);
  assert.equal(stepper.status.value, 'Value: 1');
  bar.dispose(); stepper.dispose();
});

test('the voice highlight draws a ring around a control\'s body, never its title, and takes it away; a title can sit above with the value at the right', () => {
  const toggle = new Switch('Switch');
  assert.equal(toggle.highlightRing, null, 'no ring until one is asked for');
  toggle.setHighlighted(true);
  const ring = toggle.highlightRing!;
  assert.ok(toggle.highlighted && ring.on && ring.visible);
  assert.ok(Math.abs(ring.position.y) < 0.001, 'centred on the body, not stretched down to the title');
  toggle.setHighlighted(false);
  assert.ok(!toggle.highlighted && !ring.on);
  const field = new TextField({ title: 'Name', width: 0.13 });
  field.setHighlighted(true);
  assert.ok(Math.abs(field.highlightRing!.position.y) < 0.001, 'a field\'s ring is around its well, not its title or hint');
  toggle.setTitleLayout('above');
  assert.ok(toggle.title.position.y > 0 && toggle.status.position.y === toggle.title.position.y);
  assert.ok(toggle.title.position.x < 0 && toggle.status.position.x > 0, 'title at the left edge, value at the right');
  toggle.setTitleLayout('below');
  assert.ok(toggle.title.position.y < 0 && toggle.title.position.x === 0);
  toggle.dispose(); field.dispose();
});

test('text field: a focused Accent field keeps its dark blue well and shows a ring; an error ring keeps its own colour', () => {
  const field = new TextField({ title: 'Name', theme: accentThemeFor('#4a7dff') });
  const inner = field as unknown as { well: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> };
  const wellBefore = inner.well.material;
  field.focus();
  for (let i = 0; i < 40; i++) field.update(0.05);
  assert.equal(inner.well.material, wellBefore, 'focus does not swap the well for a black one');
  assert.ok(inner.ring.material.opacity > 0.5, 'the focus ring shows in Accent');
  field.blur();
  field.setError('Name is needed');
  for (let i = 0; i < 40; i++) field.update(0.05);
  assert.ok(inner.ring.material.opacity >= 0.8);
  assert.equal(inner.ring.material.color.getHexString(), 'ff6b6b', 'an error keeps its red');
  field.dispose();
});

test('title above: each control says only its value (Gold, 5 of 10, 2 gifts), and its longer status again below', () => {
  const status = (control: { status: Label }) => control.status.value;
  const swatches = new Swatches('Color', [{ value: 'red', label: 'Red', color: '#ff0000' }, { value: 'gold', label: 'Gold', color: '#d4a017' }], 1);
  const seg = new Segmented('Ribbon', ['None', 'Silk', 'Gold'], 1);
  const slider = new Slider({ title: 'Size', steps: 10, value: 4 / 9 });
  const stepper = new Stepper('Quantity', 2, 1, 5, { unit: ['gift', 'gifts'] });
  const all = [swatches, seg, slider, stepper] as const;
  assert.deepEqual([swatches, seg, slider, stepper].map(status), ['Selected: Gold', 'Selected: Silk', 'Step: 5 / 10', 'Value: 2']);
  for (const control of all) control.setTitleLayout('above');
  assert.deepEqual([swatches, seg, slider, stepper].map(status), ['Gold', 'Silk', '5 of 10', '2 gifts']);
  stepper.set(1);
  assert.equal(status(stepper), '1 gift');
  for (const control of all) control.setTitleLayout('below');
  assert.deepEqual([swatches, seg, slider, stepper].map(status), ['Selected: Gold', 'Selected: Silk', 'Step: 5 / 10', 'Value: 1']);
  for (const control of all) control.dispose();
});
