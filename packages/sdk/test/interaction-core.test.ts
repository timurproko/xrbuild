import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { Hand } from '../src/hands.ts';
import { FIRST_CONTROLLER_ID, Interactor, MOUSE_ID } from '../src/interaction/core/interactor.ts';
import { GrabTarget, PinchTarget, PokeTarget, VolumeTarget, type TargetEvent } from '../src/interaction/core/targets.ts';
import type { SceneHand } from '../src/scene-hands.ts';
import { palmQuaternion } from '../src/interaction/grab.ts';

type V = [number, number, number];
const v3 = (p: V) => new THREE.Vector3(...p);

interface FakeHandOptions {
  tip?: V;
  pinch?: V;
  pinching?: boolean;
  grabbing?: boolean;
  coasting?: boolean;
  /** 21 keypoints (world); default: all at the tip */
  points?: THREE.Vector3[];
}

/** A scene hand in world coordinates, as Xrb would hand it to the interactor. */
function hand(id: number, o: FakeHandOptions = {}): SceneHand {
  const tip = v3(o.tip ?? [0, 0, 0.1]);
  const pinch = v3(o.pinch ?? o.tip ?? [0, 0, 0.1]);
  const points = o.points ?? Array.from({ length: 21 }, () => tip.clone());
  const h: Hand = {
    id, handedness: 'right', keypoints: points.map((p) => [p.x, p.y, p.z] as V), rawKeypoints: [],
    pinching: !!o.pinching, pinchStrength: o.pinching ? 1 : 0, grabbing: !!o.grabbing,
    tip: [tip.x, tip.y, tip.z], pinchPoint: [pinch.x, pinch.y, pinch.z], coasting: !!o.coasting, lastSeen: 0,
  };
  return { hand: h, points, tip, pinchPoint: pinch, palm: { position: tip.clone(), quaternion: palmQuaternion(points.length === 21 ? points : Array(21).fill(tip), 'right') } };
}

const square = (half: number) => (x: number, y: number) => Math.abs(x) < half && Math.abs(y) < half;
const record = (t: { on(fn: (e: TargetEvent) => void): unknown }) => {
  const events: TargetEvent[] = [];
  t.on((e) => events.push(e));
  return events;
};
const types = (events: TargetEvent[]) => events.map((e) => e.type);

test('physical sizes: a 5 cm pinch target engages at 4 cm and not at 6 cm in any scene scale', () => {
  for (const [unitsPerMetre, objectScale] of [[1, 1], [3, 1], [1, 2], [0.5, 4]]) {
    const ix = new Interactor();
    const obj = new THREE.Object3D();
    obj.scale.setScalar(objectScale);
    obj.position.set(0.3 * unitsPerMetre, 0, 0);
    obj.updateMatrixWorld();
    const t = ix.add(new PinchTarget(obj, { radius: 0.05 }));
    const events = record(t);
    const at = (metres: number): V => [(0.3 + metres) * unitsPerMetre, 0, 0];
    ix.update([hand(1, { pinch: at(0.06), pinching: false })], unitsPerMetre);
    ix.update([hand(1, { pinch: at(0.06), pinching: true })], unitsPerMetre);
    assert.equal(events.length, 0, `${unitsPerMetre}/${objectScale}: 6 cm does not engage`);
    ix.update([hand(1, { pinch: at(0.06), pinching: false })], unitsPerMetre);
    ix.update([hand(1, { pinch: at(0.04), pinching: true })], unitsPerMetre);
    assert.equal(types(events).join(), 'start', `${unitsPerMetre}/${objectScale}: 4 cm engages`);
    assert.ok(Math.abs(events[0].local.x - 0.04) < 1e-9, 'event position in local metres');
  }
});

test('one target per hand: overlapping pinch targets, the nearest to the pinch point wins', () => {
  const ix = new Interactor();
  const a = ix.add(new PinchTarget(new THREE.Object3D(), { radius: 0.05 }));
  const bObj = new THREE.Object3D();
  bObj.position.x = 0.04;
  const b = ix.add(new PinchTarget(bObj, { radius: 0.05 }));
  const ea = record(a), eb = record(b);
  ix.update([hand(1, { pinch: [0.03, 0, 0] })], 1);
  ix.update([hand(1, { pinch: [0.03, 0, 0], pinching: true })], 1);
  assert.equal(ea.length, 0);
  assert.equal(types(eb).join(), 'start');
  assert.ok(b.state.held && !a.state.held);
});

test('capture: a pressed 3 cm button keeps its finger through a 1.5 cm sideways drift and releases on retract', () => {
  const ix = new Interactor();
  const t = ix.add(new PokeTarget(new THREE.Object3D(), { inside: square(0.015), top: 0.02, travel: 0.009 }));
  const events = record(t);
  const press = (x: number, z: number) => ix.update([hand(1, { tip: [x, 0, z] })], 1);
  press(0, 0.06);  // approach from the front: arms
  press(0, 0.025);
  press(0, 0.013);  // depth 7 mm > 60 % of 9 mm
  assert.equal(types(events).join(), 'start');
  press(0.03, 0.013);  // drifts 1.5 cm outside the outline, still pushed in
  press(0.03, 0.012);
  assert.equal(types(events).join(), 'start,move,move', 'drift keeps the press');
  assert.ok(t.state.held);
  press(0.03, 0.019);  // retracts past the release depth (30 % of travel)
  assert.equal(events.at(-1)!.type, 'end');
  assert.equal(events.at(-1)!.reason, 'release');
  assert.equal(t.state.held, false);
});

test('capture: a 100 ms tracking dropout (coasting hand) does not end a drag', () => {
  const ix = new Interactor();
  const t = ix.add(new PinchTarget(new THREE.Object3D(), { radius: 0.05 }));
  const events = record(t);
  ix.update([hand(1, { pinch: [0.01, 0, 0] })], 1);
  ix.update([hand(1, { pinch: [0.01, 0, 0], pinching: true })], 1);
  ix.update([hand(1, { pinch: [0.02, 0, 0], pinching: true })], 1);
  for (let i = 0; i < 6; i++) ix.update([hand(1, { pinch: [0.02, 0, 0], pinching: true, coasting: true })], 1);  // 6 frames ~ 100 ms
  ix.update([hand(1, { pinch: [0.03, 0, 0], pinching: true })], 1);
  assert.equal(types(events).filter((x) => x === 'start').length, 1, 'one grab');
  assert.equal(types(events).filter((x) => x === 'end').length, 0, 'no release');
  assert.ok(Math.abs(events.at(-1)!.local.x - 0.03) < 1e-9, 'the drag continues where the hand is');
  ix.update([], 1);  // hand really gone
  assert.equal(events.at(-1)!.type, 'end');
  assert.equal(events.at(-1)!.reason, 'lost');
});

test('hysteresis: a fingertip jittering at the press depth gives one press and no flicker', () => {
  const ix = new Interactor();
  const t = ix.add(new PokeTarget(new THREE.Object3D(), { inside: square(0.015), top: 0.02, travel: 0.01 }));
  const events = record(t);
  ix.update([hand(1, { tip: [0, 0, 0.05] })], 1);
  for (let i = 0; i < 60; i++) {
    const noise = (i % 2 ? 1 : -1) * 0.0007;  // ±0.7 mm around the 60 % press depth
    ix.update([hand(1, { tip: [0, 0, 0.02 - 0.006 + noise] })], 1);
  }
  assert.equal(types(events).filter((x) => x === 'start').length, 1);
  assert.equal(types(events).filter((x) => x === 'end').length, 0);
});

test('a poke must arrive from the front: reaching through from behind does not press', () => {
  const ix = new Interactor();
  const t = ix.add(new PokeTarget(new THREE.Object3D(), { inside: square(0.015), top: 0.02, travel: 0.01 }));
  const events = record(t);
  ix.update([hand(1, { tip: [0.05, 0, 0.0] })], 1);   // beside it, behind the surface
  ix.update([hand(1, { tip: [0, 0, 0.0] })], 1);      // slides in from the side, deep
  ix.update([hand(1, { tip: [0, 0, 0.012] })], 1);
  assert.equal(events.length, 0);
});

test('hover: proximity rises from 0 at the hover distance to 1 at the surface, before any press', () => {
  const ix = new Interactor();
  const t = ix.add(new PokeTarget(new THREE.Object3D(), { inside: square(0.02), top: 0.01, travel: 0.008 }));
  const events = record(t);
  let last = -1;
  for (let gap = 0.049; gap >= 0; gap -= 0.007) {
    ix.update([hand(1, { tip: [0.004, 0, 0.01 + gap] })], 1);
    assert.ok(t.state.hovering);
    assert.ok(t.state.proximity > last, `proximity rises (${t.state.proximity} after ${last})`);
    last = t.state.proximity;
  }
  assert.ok(Math.abs(t.state.proximity - 1) < 1e-9);
  assert.ok(Math.abs(t.state.cursor.x - 0.004) < 1e-9, 'cursor at the fingertip');
  assert.equal(events.length, 0);
  ix.update([hand(1, { tip: [0.004, 0, 0.1] })], 1);
  assert.equal(t.state.hovering, false);
  assert.equal(t.state.proximity, 0);
});

test('mouse parity: a mouse drag and a pinch drag give the same events on a pinch target', () => {
  const run = (drive: (ix: Interactor) => void) => {
    const ix = new Interactor();
    const t = ix.add(new PinchTarget(new THREE.Object3D(), { radius: 0.05 }));
    const events = record(t);
    drive(ix);
    return events.map((e) => `${e.type}@${e.local.x.toFixed(3)}`);
  };
  const down = new THREE.Vector3(0, 0, -1);
  const mouse = run((ix) => {
    ix.update([], 1);
    ix.pointerDown(new THREE.Ray(new THREE.Vector3(0.01, 0, 1), down));
    ix.pointerMove(new THREE.Ray(new THREE.Vector3(0.03, 0, 1), down));
    ix.pointerUp();
  });
  const pinch = run((ix) => {
    ix.update([hand(1, { pinch: [0.01, 0, 0] })], 1);
    ix.update([hand(1, { pinch: [0.01, 0, 0], pinching: true })], 1);
    ix.update([hand(1, { pinch: [0.03, 0, 0], pinching: true })], 1);
    ix.update([hand(1, { pinch: [0.03, 0, 0], pinching: false })], 1);
  });
  assert.deepEqual(mouse, ['start@0.010', 'move@0.030', 'end@0.030']);
  assert.deepEqual(pinch, mouse);
});

test('mouse: the nearest target along the ray is taken; a poke target is pressed with full travel', () => {
  const ix = new Interactor();
  const near = ix.add(new PokeTarget(new THREE.Object3D(), { inside: square(0.02), top: 0.02, travel: 0.008 }));
  const farObj = new THREE.Object3D();
  farObj.position.z = -0.1;
  const far = ix.add(new PokeTarget(farObj, { inside: square(0.05), top: 0.02, travel: 0.008 }));
  const en = record(near), ef = record(far);
  ix.update([], 1);
  assert.ok(ix.pointerDown(new THREE.Ray(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1))));
  assert.equal(types(en).join(), 'start');
  assert.equal(en[0].source, 'mouse');
  assert.equal(en[0].handId, MOUSE_ID);
  assert.equal(en[0].depth, 0.008);
  assert.equal(ef.length, 0);
  ix.pointerUp();
  assert.equal(types(en).join(), 'start,end');
});

test('volume: enough keypoints inside engage it, fewer than the release count let go', () => {
  const ix = new Interactor();
  const t = ix.add(new VolumeTarget(new THREE.Object3D(), { radius: 0.05 }));
  const events = record(t);
  const cluster = (n: number) => Array.from({ length: 21 }, (_, i) => (i < n ? new THREE.Vector3(0.01, 0.01 * (i % 3), 0.01) : new THREE.Vector3(0.5, 0, 0)));
  ix.update([hand(1, { points: cluster(5), tip: [0.5, 0, 0] })], 1);
  assert.equal(events.length, 0);
  assert.ok(t.state.hovering && t.state.proximity < 1, 'partial hover');
  ix.update([hand(1, { points: cluster(7), tip: [0.5, 0, 0] })], 1);
  assert.equal(types(events).join(), 'start');
  assert.equal(events[0].points.length, 7);
  ix.update([hand(1, { points: cluster(5), tip: [0.5, 0, 0] })], 1);
  assert.equal(types(events).join(), 'start,move', '5 inside: still held (release at 4)');
  ix.update([hand(1, { points: cluster(3), tip: [0.5, 0, 0] })], 1);
  assert.equal(events.at(-1)!.type, 'end');
});

test('disabling a target drops its capture; a hand already pinching cannot take a target', () => {
  const ix = new Interactor();
  const t = ix.add(new PinchTarget(new THREE.Object3D(), { radius: 0.05 }));
  const events = record(t);
  ix.update([hand(1, { pinch: [0.5, 0, 0], pinching: true })], 1);  // pinch started far away
  ix.update([hand(1, { pinch: [0.01, 0, 0], pinching: true })], 1);  // moved in while closed
  assert.equal(events.length, 0, 'no engage without a pinch edge');
  ix.update([hand(1, { pinch: [0.01, 0, 0], pinching: false })], 1);
  ix.update([hand(1, { pinch: [0.01, 0, 0], pinching: true })], 1);
  assert.equal(types(events).join(), 'start');
  t.enabled = false;
  ix.update([hand(1, { pinch: [0.02, 0, 0], pinching: true })], 1);
  assert.equal(events.at(-1)!.type, 'end');
  assert.equal(events.at(-1)!.reason, 'disabled');
  assert.equal(t.state.held, false);
});

test('holdLift: a drag poke stays held when the finger lifts slightly and lets go once it clearly lifts', () => {
  const ix = new Interactor();
  const t = ix.add(new PokeTarget(new THREE.Object3D(), { inside: square(0.015), top: 0.02, travel: 0.009 }));
  t.tuning = { holdLift: 0.015 };
  const events = record(t);
  const at = (x: number, z: number) => ix.update([hand(1, { tip: [x, 0, z] })], 1);
  at(0, 0.06); at(0, 0.025); at(0, 0.013);
  assert.equal(types(events).join(), 'start');
  at(0.04, 0.03);  // 4 cm aside and 1 cm in front of the surface: a plain button would have released
  assert.equal(types(events).join(), 'start,move');
  at(0.04, 0.036);  // 1.6 cm in front: lifted
  assert.equal(events.at(-1)!.type, 'end');
  assert.equal(events.at(-1)!.reason, 'release');
});

// ---- ray pointers ----------------------------------------------------------------------------

const DOWN = new THREE.Vector3(0, 0, -1);
const rayAt = (x: number, y = 0) => new THREE.Ray(new THREE.Vector3(x, y, 1), DOWN);
const LEFT = FIRST_CONTROLLER_ID, RIGHT = FIRST_CONTROLLER_ID - 1;
const placed = (x: number) => { const o = new THREE.Object3D(); o.position.x = x; o.updateMatrixWorld(); return o; };
const trace = (events: TargetEvent[]) => events.map((e) => `${e.type}:${e.source}:${e.handId}@${e.local.x.toFixed(3)}${e.reason ? `:${e.reason}` : ''}`);

test('mouse trace: hover, press, drag and release give the recorded events and state', () => {
  const ix = new Interactor();
  const t = ix.add(new PinchTarget(new THREE.Object3D(), { radius: 0.05 }));
  const events = record(t);
  ix.update([], 1);
  ix.pointerMove(rayAt(0.01));
  ix.update([], 1);
  assert.equal(t.state.mouseOver, true);
  assert.equal(t.state.rayOver, false, 'the mouse is not a controller ray');
  assert.ok(ix.pointerDown(rayAt(0.01)));
  ix.pointerMove(rayAt(0.03));
  ix.update([], 1);
  assert.equal(t.state.holder, MOUSE_ID);
  ix.pointerUp();
  assert.deepEqual(trace(events), ['start:mouse:-1@0.010', 'move:mouse:-1@0.030', 'end:mouse:-1@0.030:release']);
  assert.ok(events.every((e) => e.ray instanceof THREE.Ray));
  assert.deepEqual(ix.rayPointers().map((p) => p.id), [MOUSE_ID]);
});

test('ray pointers: two controllers hold two targets with their own ids and events', () => {
  const ix = new Interactor();
  const a = ix.add(new PokeTarget(placed(-0.1), { inside: square(0.02), top: 0.02, travel: 0.008 }));
  const b = ix.add(new PinchTarget(placed(0.1), { radius: 0.05 }));
  const ea = record(a), eb = record(b);
  ix.update([], 1);
  ix.rayMove(LEFT, rayAt(-0.1)); ix.rayMove(RIGHT, rayAt(0.1));
  ix.update([], 1);
  assert.ok(a.state.rayOver && b.state.rayOver && !a.state.mouseOver);
  assert.ok(ix.rayDown(LEFT, rayAt(-0.1)));
  assert.ok(ix.rayDown(RIGHT, rayAt(0.1)));
  ix.rayMove(RIGHT, rayAt(0.12));
  ix.update([], 1);
  assert.equal(a.state.holder, LEFT);
  assert.equal(b.state.holder, RIGHT);
  assert.equal(ix.rayPointer(RIGHT)!.target, b);
  ix.rayUp(LEFT); ix.rayUp(RIGHT);
  assert.deepEqual(trace(ea), [`start:controller:${LEFT}@0.000`, `end:controller:${LEFT}@0.000:release`]);
  assert.deepEqual(trace(eb), [`start:controller:${RIGHT}@0.000`, `move:controller:${RIGHT}@0.020`, `end:controller:${RIGHT}@0.020:release`]);
});

test('ray pointers: a held target is exclusive across controllers, the mouse and hands', () => {
  const ix = new Interactor();
  const t = ix.add(new PinchTarget(new THREE.Object3D(), { radius: 0.05 }));
  const events = record(t);
  ix.update([], 1);
  assert.ok(ix.rayDown(LEFT, rayAt(0)));
  assert.equal(ix.rayDown(RIGHT, rayAt(0)), false);
  assert.equal(ix.pointerDown(rayAt(0)), false);
  ix.update([hand(1, { pinch: [0, 0, 0] })], 1);
  ix.update([hand(1, { pinch: [0, 0, 0], pinching: true })], 1);
  assert.equal(t.state.holder, LEFT);
  assert.deepEqual(types(events), ['start']);
});

test('ray pointers: a hand and a controller hold different targets independently', () => {
  const ix = new Interactor();
  const a = ix.add(new PinchTarget(placed(-0.1), { radius: 0.05 }));
  const b = ix.add(new PinchTarget(placed(0.1), { radius: 0.05 }));
  ix.update([hand(1, { pinch: [-0.1, 0, 0] })], 1);
  ix.update([hand(1, { pinch: [-0.1, 0, 0], pinching: true })], 1);
  assert.ok(ix.rayDown(LEFT, rayAt(0.1)));
  ix.update([hand(1, { pinch: [-0.09, 0, 0], pinching: true })], 1);
  assert.equal(a.state.holder, 1);
  assert.equal(b.state.holder, LEFT);
  ix.rayUp(LEFT);
  ix.update([hand(1, { pinch: [-0.09, 0, 0], pinching: true })], 1);
  assert.equal(a.state.holder, 1, 'the hand keeps its hold');
  assert.equal(b.state.held, false);
});

test('ray pointers: a kind filter takes only grab and volume targets', () => {
  const ix = new Interactor();
  const poke = ix.add(new PokeTarget(new THREE.Object3D(), { inside: square(0.02), top: 0.02, travel: 0.008 }));
  const grabObj = placed(0.1);
  const grab = ix.add(new GrabTarget(grabObj, { radius: 0.05 }));
  ix.update([], 1);
  assert.equal(ix.rayDown(LEFT, rayAt(0), { kinds: ['grab', 'volume'] }), false, 'a button is not grabbed');
  assert.equal(poke.state.held, false);
  ix.rayUp(LEFT);
  assert.ok(ix.rayDown(LEFT, rayAt(0.1), { kinds: ['grab', 'volume'] }));
  ix.update([], 1);
  assert.equal(grab.state.holder, LEFT);
});

test('ray pointers: a modal ends holds outside it and keeps the pointer inside', () => {
  const ix = new Interactor();
  const dialog = new THREE.Object3D();
  const inside = new THREE.Object3D(); inside.position.x = 0.1; dialog.add(inside); dialog.updateMatrixWorld();
  const outside = ix.add(new PinchTarget(new THREE.Object3D(), { radius: 0.05 }));
  const inner = ix.add(new PinchTarget(inside, { radius: 0.05 }));
  const events = record(outside);
  ix.update([], 1);
  assert.ok(ix.rayDown(LEFT, rayAt(0)));
  ix.setModal(dialog);
  assert.equal(events.at(-1)!.reason, 'disabled');
  ix.rayUp(LEFT);
  assert.equal(ix.rayDown(LEFT, rayAt(0)), false, 'nothing outside the modal');
  ix.rayUp(LEFT);
  assert.ok(ix.rayDown(LEFT, rayAt(0.1)));
  assert.equal(inner.state.held || ix.captured(LEFT) === inner, true);
});

test('ray pointers: a leaving controller ends its hold as lost; removal and disabling end it too', () => {
  const ix = new Interactor();
  const t = ix.add(new PinchTarget(new THREE.Object3D(), { radius: 0.05 }));
  const events = record(t);
  ix.update([], 1);
  ix.rayDown(LEFT, rayAt(0));
  ix.rayLeave(LEFT);
  assert.equal(events.at(-1)!.reason, 'lost');
  assert.equal(ix.rayPointer(LEFT), null);
  ix.update([], 1);
  assert.equal(t.state.rayOver, false);
  ix.rayDown(RIGHT, rayAt(0));
  t.enabled = false;
  ix.update([], 1);
  assert.equal(events.at(-1)!.reason, 'disabled');
  t.enabled = true;
  ix.rayUp(RIGHT);
  ix.rayDown(RIGHT, rayAt(0));
  ix.remove(t);
  assert.equal(events.at(-1)!.reason, 'removed');
});

test('ray pointers: step reaches the held or hovered target that has a step handler', () => {
  const ix = new Interactor();
  const t = ix.add(new PinchTarget(new THREE.Object3D(), { radius: 0.05 }));
  const steps: number[] = [];
  ix.update([], 1);
  ix.rayMove(LEFT, rayAt(0));
  ix.update([], 1);
  assert.equal(ix.rayStep(LEFT, 1), false, 'no handler');
  t.step = (d) => steps.push(d);
  assert.ok(ix.rayStep(LEFT, 1));
  ix.rayDown(LEFT, rayAt(0));
  assert.ok(ix.rayStep(LEFT, -1));
  ix.rayMove(RIGHT, rayAt(0.5));
  ix.update([], 1);
  assert.equal(ix.rayStep(RIGHT, 1), false, 'nothing under the ray');
  assert.deepEqual(steps, [1, -1]);
});
test('hand rays: directDistance measures to the nearest target a hand could take by touch, modal and limit included', () => {
  const ix = new Interactor();
  const panel = new THREE.Object3D();
  const button = new THREE.Object3D(); button.position.set(0, 0, 0); panel.add(button);
  const knob = new THREE.Object3D(); knob.position.set(0.5, 0, 0); panel.add(knob);
  const ball = new THREE.Object3D(); ball.position.set(-0.5, 0, 0); panel.add(ball);
  panel.updateMatrixWorld(true);
  const poke = ix.add(new PokeTarget(button, { inside: square(0.02), top: 0.01, travel: 0.005 }));
  ix.add(new PinchTarget(knob, { radius: 0.05 }));
  ix.add(new VolumeTarget(ball, { radius: 0.04 }));
  ix.update([], 1);
  const near = (tip: V, limit?: number) => ix.directDistance(hand(1, { tip }), limit);
  assert.ok(Math.abs(near([0, 0, 0.09]) - 0.08) < 1e-9, 'in front of a poke surface: the gap to its top');
  assert.equal(near([0, 0, 0.007]), 0, 'pressed in, within travel: touching');
  assert.ok(Math.abs(near([0.05, 0, 0.01]) - 0.03) < 0.006, 'beside the outline: sampled sideways distance');
  assert.ok(Math.abs(near([0.5, 0, 0.12]) - 0.07) < 1e-9, 'a pinch target: distance to its engage sphere');
  assert.ok(Math.abs(near([-0.5, 0, 0.1]) - 0.06) < 1e-9, 'a volume: distance to its sphere');
  assert.equal(near([0, 0, 0.3], 0.14), Infinity, 'nothing within the limit');
  poke.enabled = false;
  assert.ok(near([0, 0, 0.09]) > 0.3, 'a disabled target does not count');
  poke.enabled = true;
  ix.setModal(knob);
  assert.ok(Math.abs(near([0, 0, 0.09]) - (Math.hypot(0.5, 0.09) - 0.05)) < 1e-9, 'outside an open modal nothing counts but its own targets');
});

test('hand rays: a paused hand takes and hovers nothing by touch, and a pinch held across the pause never fires late', () => {
  const ix = new Interactor();
  const obj = new THREE.Object3D(); obj.updateMatrixWorld();
  const t = ix.add(new PinchTarget(obj, { radius: 0.05 }));
  const events = record(t);
  ix.pauseDirect(1, true);
  ix.update([hand(1, { pinch: [0.02, 0, 0], pinching: false })], 1);
  assert.equal(ix.handHovers(1), false, 'no hover while paused');
  ix.update([hand(1, { pinch: [0.02, 0, 0], pinching: true })], 1);
  assert.equal(events.length, 0, 'no take while paused');
  ix.pauseDirect(1, false);
  ix.update([hand(1, { pinch: [0.02, 0, 0], pinching: true })], 1);
  assert.equal(events.length, 0, 'the pinch that closed while paused is not an edge');
  assert.equal(ix.handHovers(1), false, 'a closed pinch does not hover a pinch target');
  ix.update([hand(1, { pinch: [0.02, 0, 0], pinching: false })], 1);
  assert.equal(ix.handHovers(1), true, 'hover returns after the pause');
  ix.update([hand(1, { pinch: [0.02, 0, 0], pinching: true })], 1);
  assert.equal(types(events).join(), 'start', 'a new pinch takes it');
});

test('hand rays: a hand-ray pointer reports its source and lights rayOver like a controller', () => {
  const ix = new Interactor();
  const obj = new THREE.Object3D(); obj.updateMatrixWorld();
  const t = ix.add(new PokeTarget(obj, { inside: square(0.02), top: 0, travel: 0.005 }));
  const events = record(t);
  const ray = new THREE.Ray(new THREE.Vector3(0, 0, 0.3), new THREE.Vector3(0, 0, -1));
  ix.rayMove(FIRST_CONTROLLER_ID, ray, 'hand-ray');
  ix.update([], 1);
  assert.equal(t.state.rayOver, true);
  assert.equal(t.state.mouseOver, false);
  assert.equal(ix.rayDown(FIRST_CONTROLLER_ID, ray, { kinds: ['poke', 'pinch'] }, 'hand-ray'), true);
  ix.rayUp(FIRST_CONTROLLER_ID);
  assert.deepEqual(events.map((e) => `${e.type}:${e.source}`), ['start:hand-ray', 'end:hand-ray']);
  ix.rayLeave(FIRST_CONTROLLER_ID);
  assert.equal(t.state.rayOver, false);
});
