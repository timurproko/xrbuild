import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Interactor, FIRST_CONTROLLER_ID } from '../src/interaction/core/interactor.ts';
import { GrabTarget, PinchTarget, PokeTarget, type TargetEvent } from '../src/interaction/core/targets.ts';
import {
  CONTROLLER_INPUTS, CORE_CONTROLLER_ACTIONS, DEFAULT_CONTROLLER_MAPPING, controllerInputsFor, parseControllerMapping, type ControllerMapping,
} from '../src/controller-mapping.ts';
import { ControllerActions, MOVE_PANEL_SPEED, STEP_REPEAT, type ControllerActionEvent, type ControllerFrame } from '../src/controller-actions.ts';

const ID = FIRST_CONTROLLER_ID;
const DOWN = new THREE.Vector3(0, 0, -1);
const rayAt = (x: number) => new THREE.Ray(new THREE.Vector3(x, 0, 1), DOWN);
const square = (half: number) => (x: number, y: number) => Math.abs(x) < half && Math.abs(y) < half;
const placed = (x: number) => { const o = new THREE.Object3D(); o.position.x = x; o.updateMatrixWorld(); return o; };
const record = (t: { on(fn: (e: TargetEvent) => void): unknown }) => { const out: TargetEvent[] = []; t.on((e) => out.push(e)); return out; };

function frame(o: Partial<ControllerFrame> = {}): ControllerFrame {
  return { id: ID, hand: 'right', ray: rayAt(0), pressed: {}, axes: { x: 0, y: 0 }, ...o };
}

function rig() {
  const ix = new Interactor();
  const panel = { recentred: 0, moved: 0, recenterPanel() { this.recentred++; }, movePanel(d: number) { this.moved += d; } };
  const actions = new ControllerActions(ix, panel);
  const events: ControllerActionEvent[] = [];
  actions.onAction((e) => events.push(e));
  const step = (frames: ControllerFrame[], dt = 1 / 60) => { actions.update(frames, dt); ix.update([], 1); };
  return { ix, panel, actions, events, step };
}

test('mapping: inputs and core actions are listed with their kinds and hands', () => {
  assert.deepEqual(CORE_CONTROLLER_ACTIONS.map((a) => a.id), ['press', 'grab', 'step-up', 'step-down', 'recenter-panel', 'move-panel', 'none']);
  assert.deepEqual(CONTROLLER_INPUTS.filter((i) => i.kind === 'axis').map((i) => i.id), ['thumbstick-x', 'thumbstick-y']);
  assert.ok(controllerInputsFor('right').some((i) => i.id === 'button-a') && !controllerInputsFor('left').some((i) => i.id === 'button-a'));
  assert.ok(controllerInputsFor('left').some((i) => i.id === 'button-x'));
});

test('mapping: the default steps with the right stick and places the panel with the left one', () => {
  assert.deepEqual(DEFAULT_CONTROLLER_MAPPING.bindings.right, {
    trigger: 'press', squeeze: 'grab', 'thumbstick-up': 'step-up', 'thumbstick-right': 'step-up', 'thumbstick-down': 'step-down', 'thumbstick-left': 'step-down',
  });
  assert.deepEqual(DEFAULT_CONTROLLER_MAPPING.bindings.left, {
    trigger: 'press', squeeze: 'grab', 'thumbstick-y': 'move-panel', 'thumbstick-click': 'recenter-panel',
  });
  assert.ok(Object.isFrozen(DEFAULT_CONTROLLER_MAPPING.bindings.left), 'the shared default cannot be changed in place');
});

test('mapping: a mapping survives a JSON round trip and app action ids are accepted', () => {
  const m: ControllerMapping = { version: 1, name: 'Mine', bindings: { left: { 'button-x': 'app.jump' }, right: { 'thumbstick-x': 'turn', trigger: 'press' } } };
  assert.deepEqual(parseControllerMapping(JSON.stringify(m)), m);
  assert.deepEqual(parseControllerMapping(JSON.parse(JSON.stringify(DEFAULT_CONTROLLER_MAPPING))), DEFAULT_CONTROLLER_MAPPING);
});

test('mapping: invalid inputs, action ids, hands and kinds are refused with the path', () => {
  const bad = (bindings: object, path: RegExp) => assert.throws(() => parseControllerMapping({ version: 1, name: 'x', bindings }), path);
  bad({ right: { pedal: 'press' } }, /bindings\.right\.pedal: unknown input/);
  bad({ left: { 'button-a': 'press' } }, /bindings\.left\.button-a: the left controller has no button-a/);
  bad({ right: { trigger: '9lives' } }, /bindings\.right\.trigger: .*not a core action or a valid app action id/);
  bad({ right: { 'thumbstick-y': 'press' } }, /bindings\.right\.thumbstick-y: press is a button action and thumbstick-y is a axis input/);
  bad({ right: { trigger: 'move-panel' } }, /bindings\.right\.trigger: move-panel is a axis action/);
  bad({ middle: {} }, /bindings\.middle/);
  assert.throws(() => parseControllerMapping({ version: 2, name: 'x', bindings: {} }), /at version/);
  assert.throws(() => parseControllerMapping('{'), /at \(root\)/);
});

test('actions: trigger presses and releases the target under the ray; grip only grabs', () => {
  const { ix, step } = rig();
  const button = ix.add(new PokeTarget(new THREE.Object3D(), { inside: square(0.02), top: 0.02, travel: 0.008 }));
  const movable = ix.add(new GrabTarget(placed(0.2), { radius: 0.05 }));
  const eb = record(button), em = record(movable);
  step([frame()]);
  step([frame({ pressed: { squeeze: true } })]);
  step([frame()]);
  assert.equal(eb.length, 0, 'grip does not click a button');
  step([frame({ pressed: { trigger: true } })]);
  step([frame()]);
  assert.deepEqual(eb.filter((e) => e.type !== 'move').map((e) => `${e.type}:${e.source}`), ['start:controller', 'end:controller']);
  step([frame({ ray: rayAt(0.2) })]);
  step([frame({ ray: rayAt(0.2), pressed: { squeeze: true } })]);
  assert.equal(movable.state.holder, ID);
  step([frame({ ray: rayAt(0.2) })]);
  assert.deepEqual(em.filter((e) => e.type !== 'move').map((e) => e.type), ['start', 'end']);
});

test('actions: a second held input does not take or end the first one\'s hold', () => {
  const { ix, step } = rig();
  const t = ix.add(new PinchTarget(new THREE.Object3D(), { radius: 0.05 }));
  const events = record(t);
  step([frame({ pressed: { trigger: true } })]);
  step([frame({ pressed: { trigger: true, squeeze: true } })]);
  step([frame({ pressed: { trigger: true } })]);
  assert.equal(t.state.holder, ID, 'grip release leaves the trigger hold');
  step([frame()]);
  assert.deepEqual(events.filter((e) => e.type !== 'move').map((e) => e.type), ['start', 'end'], 'a held ray moves its target every frame, like a hand');
});

test('actions: a tap shorter than a frame gives one press and one release', () => {
  const { ix, step } = rig();
  const t = ix.add(new PokeTarget(new THREE.Object3D(), { inside: square(0.02), top: 0.02, travel: 0.008 }));
  const events = record(t);
  step([frame()]);
  step([frame({ taps: { trigger: 1 } })]);
  assert.deepEqual(events.map((e) => `${e.type}:${e.reason ?? ''}`), ['start:', 'end:release']);
});

test('actions: the thumbstick steps the target under the ray, with repeat while held', () => {
  const { ix, step } = rig();
  const t = ix.add(new PinchTarget(new THREE.Object3D(), { radius: 0.05 }));
  const steps: number[] = [];
  t.step = (d) => steps.push(d);
  step([frame()]);
  step([frame({ axes: { x: 0, y: 0.9 } })]);
  assert.deepEqual(steps, [1]);
  step([frame({ axes: { x: 0, y: 0.5 } })], STEP_REPEAT.DELAY - 0.01);  // still held (above the release threshold)
  assert.deepEqual(steps, [1]);
  step([frame({ axes: { x: 0, y: 0.5 } })], 0.02);
  assert.deepEqual(steps, [1, 1], 'repeats after the delay');
  step([frame({ axes: { x: 0, y: 0 } })]);
  step([frame({ axes: { x: -0.8, y: 0 } })]);
  assert.deepEqual(steps, [1, 1, -1], 'left steps down');
});

test('actions: one long frame steps at most once, then repeat goes on at the normal rate', () => {
  const { ix, step } = rig();
  const t = ix.add(new PinchTarget(new THREE.Object3D(), { radius: 0.05 }));
  const steps: number[] = [];
  t.step = (d) => steps.push(d);
  step([frame()]);
  step([frame({ axes: { x: 0, y: 0.9 } })]);
  assert.deepEqual(steps, [1]);
  step([frame({ axes: { x: 0, y: 0.9 } })], 5);
  assert.deepEqual(steps, [1, 1], 'a 5 s frame steps once, not dt / interval times');
  step([frame({ axes: { x: 0, y: 0.9 } })], 1 / 60);
  assert.deepEqual(steps, [1, 1], 'no burst on the frame after the hitch');
  step([frame({ axes: { x: 0, y: 0.9 } })], STEP_REPEAT.INTERVAL);
  assert.deepEqual(steps, [1, 1, 1], 'the next repeat comes one interval later');
});

test('actions: a diagonal thumbstick presses only its dominant direction', () => {
  const { ix, step } = rig();
  const t = ix.add(new PinchTarget(new THREE.Object3D(), { radius: 0.05 }));
  const steps: number[] = [];
  t.step = (d) => steps.push(d);
  step([frame()]);
  step([frame({ axes: { x: 0.7, y: 0.7 } })]);
  assert.deepEqual(steps, [1], 'up-right steps once, not twice');
  step([frame({ axes: { x: 0.7, y: 0.7 } })], STEP_REPEAT.DELAY + 0.01);
  assert.deepEqual(steps, [1, 1], 'and repeats at the single rate');
  step([frame()]);
  step([frame({ axes: { x: -0.7, y: 0.7 } })]);
  assert.deepEqual(steps, [1, 1, 1], 'up-left steps up instead of cancelling');
  step([frame()]);
  step([frame({ axes: { x: 0.9, y: -0.3 } })]);
  assert.deepEqual(steps, [1, 1, 1, 1], 'a mostly horizontal push uses x');
  step([frame({ axes: { x: 0.65, y: -0.75 } })]);
  assert.deepEqual(steps, [1, 1, 1, 1], 'the held axis stays dominant within the margin');
  step([frame({ axes: { x: 0.3, y: -0.9 } })]);
  assert.deepEqual(steps, [1, 1, 1, 1, -1], 'the other axis takes over past the margin');
});

test('actions: replacing the mapping changes behaviour from the next frame and releases a lost hold', () => {
  const { ix, actions, step } = rig();
  const t = ix.add(new PokeTarget(new THREE.Object3D(), { inside: square(0.02), top: 0.02, travel: 0.008 }));
  const events = record(t);
  step([frame({ pressed: { trigger: true } })]);
  assert.equal(t.state.holder, ID);
  actions.setMapping({ version: 1, name: 'Swap', bindings: { left: {}, right: { squeeze: 'press', trigger: 'none' } } });
  assert.equal(actions.mapping.name, 'Swap');
  step([frame({ pressed: { trigger: true } })]);
  assert.deepEqual(events.filter((e) => e.type !== 'move').map((e) => `${e.type}:${e.reason ?? ''}`), ['start:', 'end:release'], 'the trigger hold ends');
  step([frame()]);
  step([frame({ pressed: { trigger: true } })]);
  assert.equal(events.filter((e) => e.type === 'start').length, 1, 'trigger no longer presses');
  step([frame()]);
  step([frame({ pressed: { squeeze: true } })]);
  assert.equal(t.state.holder, ID, 'grip presses the button');
  assert.throws(() => actions.setMapping({ version: 1, name: 'bad', bindings: { left: {}, right: { trigger: 'x y' } } } as ControllerMapping));
  assert.equal(actions.mapping.name, 'Swap', 'an invalid mapping leaves the current one');
});

test('actions: app actions arrive as button and axis events instead of being dropped', () => {
  const { actions, events, step } = rig();
  actions.setMapping({ version: 1, name: 'App', bindings: { left: {}, right: { 'button-a': 'fire', 'thumbstick-x': 'turn' } } });
  step([frame()]);
  step([frame({ pressed: { 'button-a': true } })]);
  step([frame({ pressed: { 'button-a': true } })]);
  step([frame()]);
  step([frame({ axes: { x: 0.5, y: 0 } })]);
  step([frame({ axes: { x: 0.1, y: 0 } })]);  // inside the dead zone: back to zero
  step([frame()]);
  assert.deepEqual(events.map((e) => e.kind === 'button' ? `${e.action}:${e.phase}:${e.hand}` : `${e.action}=${e.value}`),
    ['fire:pressed:right', 'fire:released:right', 'turn=0.5', 'turn=0']);
});

test('actions: a leaving controller ends its hold as lost and releases its app actions', () => {
  const { ix, actions, events, step } = rig();
  actions.setMapping({ version: 1, name: 'App', bindings: { left: {}, right: { trigger: 'press', 'button-b': 'shield' } } });
  const t = ix.add(new PinchTarget(new THREE.Object3D(), { radius: 0.05 }));
  const te = record(t);
  step([frame({ pressed: { trigger: true, 'button-b': true } })]);
  step([]);
  assert.equal(te.at(-1)?.reason, 'lost');
  assert.deepEqual(events.map((e) => e.kind === 'button' && e.phase), ['pressed', 'released']);
  assert.equal(ix.rayPointer(ID), null);
});

test('actions: panel actions recenter and move the panel at a bounded speed', () => {
  const { actions, panel, step } = rig();
  actions.setMapping({ version: 1, name: 'Panel', bindings: { left: { 'thumbstick-y': 'move-panel', 'button-y': 'recenter-panel' }, right: {} } });
  step([frame({ hand: 'left', axes: { x: 0, y: 1 } })], 0.5);
  assert.ok(Math.abs(panel.moved - MOVE_PANEL_SPEED * 0.5) < 1e-9);
  step([frame({ hand: 'left', axes: { x: 0, y: -0.5 } })], 0.5);
  assert.ok(Math.abs(panel.moved - MOVE_PANEL_SPEED * 0.25) < 1e-9);
  step([frame({ hand: 'left', pressed: { 'button-y': true } })]);
  step([frame({ hand: 'left', pressed: { 'button-y': true } })]);
  assert.equal(panel.recentred, 1, 'once per press');
});
