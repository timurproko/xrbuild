import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { HandInput, KP, type HandEvent } from '../src/hands.ts';
import { PanelFrame } from '../src/stereo.ts';
import { toSceneHand } from '../src/scene-hands.ts';
import { DEFAULT_DISPLAY } from '../src/host.ts';
import { classifySource, detectXrMode, eyesInPanel, HELD_CONTROLLER_RELEASE_MS, HeldControllers, sessionSources, xrSessionFeatures, rigMatrix, virtualDisplay, VirtualPanel, XrControllers, XrHands, XR_JOINTS, XR_PANEL_DISTANCE_LIMITS, type XrFrameLike, type XrInputSource, type XrMode, type XrSystemLike } from '../src/webxr.ts';
import { FIRST_CONTROLLER_ID } from '../src/interaction/core/interactor.ts';

const near = (a: number[], b: number[], eps = 1e-9) => a.every((x, i) => Math.abs(x - b[i]) < eps);

function xrSystem(supported: XrMode[], fail = false): XrSystemLike {
  return {
    isSessionSupported: async (mode) => {
      if (fail) throw new Error('no secure context');
      return supported.includes(mode);
    },
    requestSession: async () => { throw new Error('not in tests'); },
  };
}

test('detectXrMode prefers passthrough, falls back to VR, and is null without WebXR', async () => {
  assert.equal(await detectXrMode(null), null);
  assert.equal(await detectXrMode(xrSystem([])), null);
  assert.equal(await detectXrMode(xrSystem(['immersive-ar', 'immersive-vr'])), 'immersive-ar');
  assert.equal(await detectXrMode(xrSystem(['immersive-vr'])), 'immersive-vr');
  assert.equal(await detectXrMode(xrSystem(['immersive-ar', 'immersive-vr']), 'immersive-vr'), 'immersive-vr');
  assert.equal(await detectXrMode(xrSystem(['immersive-vr']), 'immersive-ar'), null);
  assert.equal(await detectXrMode(xrSystem(['immersive-vr'], true)), null);
});

test('XR_JOINTS maps the 25 headset joints onto the 21 keypoints', () => {
  assert.equal(XR_JOINTS.length, 21);
  assert.equal(XR_JOINTS[KP.WRIST], 'wrist');
  assert.equal(XR_JOINTS[1], 'thumb-metacarpal');
  assert.equal(XR_JOINTS[KP.THUMB_TIP], 'thumb-tip');
  assert.equal(XR_JOINTS[KP.INDEX_MCP], 'index-finger-phalanx-proximal');
  assert.equal(XR_JOINTS[KP.INDEX_TIP], 'index-finger-tip');
  assert.equal(XR_JOINTS[KP.MIDDLE_MCP], 'middle-finger-phalanx-proximal');
  assert.equal(XR_JOINTS[KP.RING_TIP], 'ring-finger-tip');
  assert.equal(XR_JOINTS[KP.PINKY_TIP], 'pinky-finger-tip');
  assert.ok(!XR_JOINTS.some((j) => j.endsWith('metacarpal') && !j.startsWith('thumb')));
});

test('the virtual panel hangs in front of the head, upright, facing it', () => {
  const panel = new VirtualPanel();
  panel.anchor(new THREE.Vector3(0, 1.6, 0), new THREE.Quaternion());
  // the head is 0.45 m in front of the panel centre and 0.15 m above it
  assert.ok(near(panel.pointToPanel({ x: 0, y: 1.6, z: 0 }), [0, 0.15, 0.45]));
  assert.ok(near(panel.pointToPanel({ x: 0, y: 1.45, z: -0.45 }), [0, 0, 0]));
  // looking down does not tilt the panel: only the heading counts
  const down = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.6);
  panel.anchor(new THREE.Vector3(0, 1.6, 0), down);
  assert.ok(near(panel.pointToPanel({ x: 0, y: 1.45, z: -0.45 }), [0, 0, 0]));
});

test('recenter places the panel in front of a new heading', () => {
  const panel = new VirtualPanel({ distanceM: 0.5, dropM: 0 });
  panel.anchor(new THREE.Vector3(0, 1.6, 0), new THREE.Quaternion());
  panel.reset();
  assert.equal(panel.anchored, false);
  // turned to face -X (a quarter turn to the left)
  panel.anchor(new THREE.Vector3(1, 1.6, 2), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2));
  assert.ok(near(panel.pointToPanel({ x: 0.5, y: 1.6, z: 2 }), [0, 0, 0]));
  // the head is on the panel's +Z side, and the user's right (-Z here) is the panel's +X
  assert.ok(near(panel.pointToPanel({ x: 1, y: 1.6, z: 2 }), [0, 0, 0.5]));
  assert.ok(near(panel.pointToPanel({ x: 0.5, y: 1.6, z: 1.9 }), [0.1, 0, 0]));
});

test('virtualDisplay keeps the nominal size unless the app sets one', () => {
  assert.equal(virtualDisplay(DEFAULT_DISPLAY).widthM, DEFAULT_DISPLAY.widthM);
  const d = virtualDisplay(DEFAULT_DISPLAY, { widthM: 0.8, heightM: 0.45 });
  assert.equal(d.widthM, 0.8);
  assert.equal(d.heightM, 0.45);
  assert.equal(d.tiltRad, 0);
});

// --- recorded-style joint frames ------------------------------------------------------------------

type Joints = Record<string, [number, number, number]>;

/** An open right hand in reference space, fingers up, palm facing -Z (towards the panel ahead). */
function openHand(origin: [number, number, number]): Joints {
  const [ox, oy, oz] = origin;
  const j: Joints = { wrist: [ox, oy, oz] };
  const thumb = ['metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip'];
  thumb.forEach((n, i) => (j[`thumb-${n}`] = [ox - 0.025 - i * 0.015, oy + 0.02 + i * 0.012, oz]));
  ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'].forEach((f, fi) => {
    const x = ox - 0.02 + fi * 0.014;
    j[`${f}-metacarpal`] = [x, oy + 0.03, oz];
    ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].forEach((n, i) => (j[`${f}-${n}`] = [x, oy + 0.08 + i * 0.025, oz]));
  });
  return j;
}

function pinched(h: Joints): Joints {
  const t = h['index-finger-tip'];
  return { ...h, 'thumb-tip': [t[0] - 0.01, t[1], t[2]] };
}

interface FakeSource extends XrInputSource {
  joints: Joints | null;
}

function source(handedness: 'left' | 'right', joints: Joints | null): FakeSource {
  const s: FakeSource = { handedness, joints, hand: { get: (name: string) => (s.joints && s.joints[name] ? { source: s, name } : undefined) } };
  return s;
}

function frame(sources: FakeSource[]): XrFrameLike {
  return {
    session: { inputSources: sources, end: async () => {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true },
    getViewerPose: () => null,
    getJointPose: (joint) => {
      const { source: s, name } = joint as { source: FakeSource; name: string };
      const p = s.joints![name];
      return { transform: { position: { x: p[0], y: p[1], z: p[2] }, orientation: { x: 0, y: 0, z: 0, w: 1 } } };
    },
  };
}

function anchored(): VirtualPanel {
  const panel = new VirtualPanel();
  panel.anchor(new THREE.Vector3(0, 1.6, 0), new THREE.Quaternion());
  return panel;
}

test('headset hands keep their id per input source and their handedness', () => {
  const panel = anchored(), hands = new XrHands();
  const left = source('left', openHand([-0.1, 1.3, -0.3])), right = source('right', openHand([0.1, 1.3, -0.3]));
  const a = hands.read(frame([left, right]), null, panel, 0);
  const b = hands.read(frame([right, left]), null, panel, 16);
  assert.deepEqual(a.hands.map((h) => [h.id, h.handedness]), [[1, 0], [2, 1]]);
  assert.deepEqual(b.hands.map((h) => [h.id, h.handedness]), [[2, 1], [1, 0]]);
  assert.deepEqual(a.capabilities, { pinch: false, grab: false, palm: false });
  // wrist at (-0.1, 1.3, -0.3) is 0.15 m in front of the panel at (0, 1.45, -0.45)
  assert.ok(near(a.hands[0].keypoints[KP.WRIST], [-0.1, -0.15, 0.15]));
});

test('a hand with a joint missing this frame is left out', () => {
  const j = openHand([0, 1.3, -0.3]);
  delete j['ring-finger-tip'];
  const msg = new XrHands().read(frame([source('right', j)]), null, anchored(), 0);
  assert.equal(msg.hands.length, 0);
});

test('a pinch on the headset gives exactly one pinchstart and one pinchend', () => {
  const panel = anchored(), xrHands = new XrHands();
  const input = new HandInput();
  const events: HandEvent['type'][] = [];
  input.on((e) => events.push(e.type));
  const hand = source('right', null);
  const open = openHand([0, 1.3, -0.3]);
  const frames = [...Array(5).fill(open), ...Array(6).fill(pinched(open)), ...Array(5).fill(open)];
  frames.forEach((j, i) => {
    hand.joints = j;
    const t = i * 11;
    input.push(xrHands.read(frame([hand]), null, panel, t), t);
    input.sample(t);
  });
  assert.deepEqual(events.filter((e) => e.startsWith('pinch')), ['pinchstart', 'pinchend']);
  assert.ok(!events.includes('grabstart'));
});

test('mapping holds: 7.6 scene units per metre, a hand 10 cm in front of the virtual panel', () => {
  const panel = anchored();
  const frameOfPanel = new PanelFrame();
  const centre = new THREE.Vector3(2, 0, -1);
  frameOfPanel.update({ mode: 'world', center: centre, scale: 7.6 }, new THREE.PerspectiveCamera());
  // reference space -> scene through the XR camera's rig
  const rig = rigMatrix(frameOfPanel.toWorld, panel);
  const tipRef = new THREE.Vector3(0, 1.45, -0.35);  // 10 cm in front of the panel centre
  assert.ok(near(tipRef.clone().applyMatrix4(rig).toArray(), [2, 0, -1 + 0.76], 1e-9));
  // and the hand input path lands on the same point
  const j = openHand([0, 1.3, -0.35]);
  j['index-finger-tip'] = [0, 1.45, -0.35];
  const input = new HandInput({ smoothing: false });
  input.push(new XrHands().read(frame([source('right', j)]), null, panel, 0), 0);
  const scene = toSceneHand(input.sample(0)[0], frameOfPanel);
  assert.ok(near(scene.tip.toArray(), [2, 0, -1 + 0.76], 1e-9));
});

test('eyes of a viewer pose are given in the panel frame', () => {
  const panel = anchored();
  const view = (eye: 'left' | 'right', x: number) => ({ eye, transform: { position: { x, y: 1.6, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } } });
  const pose = { transform: { position: { x: 0, y: 1.6, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } }, views: [view('left', -0.032), view('right', 0.032)] };
  const eyes = eyesInPanel(pose, panel);
  assert.ok(near(eyes.left, [-0.032, 0.15, 0.45]));
  assert.ok(near(eyes.right, [0.032, 0.15, 0.45]));
});

// ---- controllers -----------------------------------------------------------------------------

function controllerFrame(sources: XrInputSource[], poses: Map<unknown, { x: number; y: number; z: number; q?: [number, number, number, number] }>, session = new EventTarget()): XrFrameLike {
  const s = Object.assign(session, { inputSources: sources, end: async () => {} });
  return {
    session: s,
    getViewerPose: () => null,
    getPose: (space) => { const p = poses.get(space); if (!p) return null; const [x, y, z, w] = p.q ?? [0, 0, 0, 1]; return { transform: { position: p, orientation: { x, y, z, w } } }; },
  };
}
const pad = (pressed: number[] = [], axes = [0, 0, 0, 0]) => ({ mapping: 'xr-standard', buttons: Array.from({ length: 7 }, (_, i) => ({ pressed: pressed.includes(i) })), axes });

test('controllers: rays and grips in the panel frame, xr-standard buttons per hand, stable ids', () => {
  const panel = new VirtualPanel();
  panel.anchor(new THREE.Vector3(0, 1.6, 0), new THREE.Quaternion());
  const right = { handedness: 'right', targetRayMode: 'tracked-pointer', targetRaySpace: {}, gripSpace: {}, gamepad: pad([0, 4], [0, 0, 0.5, -0.8]) } as XrInputSource;
  const left = { handedness: 'left', targetRayMode: 'tracked-pointer', targetRaySpace: {}, gamepad: pad([1, 4, 5]) } as XrInputSource;
  const hand = { handedness: 'left', targetRayMode: 'tracked-pointer', targetRaySpace: {}, hand: { get: () => null } } as XrInputSource;
  const screen = { handedness: 'none', targetRayMode: 'transient-pointer', targetRaySpace: {} } as XrInputSource;
  const poses = new Map<unknown, { x: number; y: number; z: number }>([[right.targetRaySpace, { x: 0.1, y: 1.45, z: -0.2 }], [right.gripSpace, { x: 0.1, y: 1.4, z: -0.15 }], [left.targetRaySpace, { x: -0.1, y: 1.45, z: -0.2 }]]);
  const xr = new XrControllers();
  const frame = controllerFrame([right, left, hand, screen], poses);
  const [r, l, ...rest] = xr.read(frame, null, panel);
  assert.equal(rest.length, 0, 'hands and transient pointers are not controllers');
  assert.ok(r.id <= FIRST_CONTROLLER_ID && l.id <= FIRST_CONTROLLER_ID && r.id !== l.id);
  assert.ok(near(r.ray!.origin, [0.1, 0, 0.25]) && near(r.ray!.direction, [0, 0, -1]), 'ray toward the panel, in its frame');
  assert.ok(near(r.grip!.position, [0.1, -0.05, 0.3]));
  assert.equal(l.grip, null);
  assert.deepEqual(r.pressed, { trigger: true, squeeze: false, 'button-a': true });
  assert.deepEqual(l.pressed, { trigger: false, squeeze: true, 'button-x': true, 'button-y': true });
  assert.deepEqual(r.axes, { x: 0.5, y: 0.8 }, 'thumbstick up reads positive');
  assert.equal(xr.read(frame, null, panel)[0].id, r.id, 'the same source keeps its id');
});

test('controllers: select and squeeze events give presses, also a tap within one frame, without xr-standard', () => {
  const panel = new VirtualPanel();
  panel.anchor(new THREE.Vector3(0, 1.6, 0), new THREE.Quaternion());
  const source = { handedness: 'right', targetRayMode: 'tracked-pointer', targetRaySpace: {}, gamepad: { mapping: '', buttons: [{ pressed: true }], axes: [1, 1] } } as XrInputSource;
  const session = new EventTarget();
  const frame = controllerFrame([source], new Map([[source.targetRaySpace, { x: 0, y: 1.45, z: -0.2 }]]), session);
  const xr = new XrControllers();
  xr.attach(frame.session);
  const fire = (type: string) => frame.session.dispatchEvent(Object.assign(new Event(type), { inputSource: source }));
  let c = xr.read(frame, null, panel)[0];
  assert.deepEqual([c.pressed, c.axes], [{ trigger: false, squeeze: false }, { x: 0, y: 0 }], 'a non-standard gamepad is not read');
  fire('squeezestart');
  c = xr.read(frame, null, panel)[0];
  assert.equal(c.pressed.squeeze, true);
  fire('squeezeend'); fire('selectstart'); fire('selectend');
  c = xr.read(frame, null, panel)[0];
  assert.deepEqual([c.pressed.squeeze, c.pressed.trigger, c.taps], [false, false, { trigger: 1 }]);
  assert.deepEqual(xr.read(frame, null, panel)[0].taps, {}, 'a tap is reported once');
  xr.detach();
  fire('selectstart');
  assert.equal(xr.read(frame, null, panel)[0].pressed.trigger, false, 'detached: events ignored');
});

test('virtual panel: moveBy moves it along its facing direction within the distance limits', () => {
  const panel = new VirtualPanel();
  panel.anchor(new THREE.Vector3(0, 1.6, 0), new THREE.Quaternion());
  assert.ok(Math.abs(panel.moveBy(0.3) - 0.3) < 1e-12);
  assert.ok(Math.abs(new THREE.Vector3().setFromMatrixPosition(panel.pose).z + 0.75) < 1e-12);
  assert.ok(Math.abs(panel.moveBy(5) - (XR_PANEL_DISTANCE_LIMITS.maxM - 0.75)) < 1e-12, 'stops at the far limit');
  panel.moveBy(-5);
  assert.equal(panel.distance, XR_PANEL_DISTANCE_LIMITS.minM, 'stops at the near limit');
  assert.ok(near(panel.pointToPanel({ x: 0, y: 1.45, z: -XR_PANEL_DISTANCE_LIMITS.minM }), [0, 0, 0]), 'toPanel follows');
  panel.reset();
  panel.anchor(new THREE.Vector3(0, 1.6, 0), new THREE.Quaternion());
  assert.ok(Math.abs(new THREE.Vector3().setFromMatrixPosition(panel.pose).z + XR_PANEL_DISTANCE_LIMITS.minM) < 1e-12, 'a recenter keeps the distance');
});
// ---- hands, controllers and tracked sources ---------------------------------------------------

// Asked for (XR2-763 part c-hands-and-controllers): "A hand without joints can pass as a controller ... one shared rule".
test('one rule tells hands from controllers: joints first, hand-only profiles without joints are no controller, generic- controllers are', () => {
  const pointer = (over: Partial<XrInputSource>): XrInputSource => ({ handedness: 'left', targetRayMode: 'tracked-pointer', targetRaySpace: {}, ...over });
  const joints = { get: () => null };
  assert.equal(classifySource(pointer({ hand: joints })), 'hand');
  assert.equal(classifySource(pointer({ hand: joints, profiles: ['generic-hand'] })), 'hand', 'joints win over the profile');
  assert.equal(classifySource(pointer({ profiles: ['generic-hand'] })), 'unsupported-hand');
  assert.equal(classifySource(pointer({ profiles: ['generic-hand-select', 'generic-hand'] })), 'unsupported-hand');
  assert.equal(classifySource(pointer({ profiles: ['generic-trigger-squeeze-thumbstick'] })), 'controller', 'a generic- controller is a controller');
  assert.equal(classifySource(pointer({ profiles: ['oculus-touch-v3', 'generic-trigger-squeeze-thumbstick'] })), 'controller');
  assert.equal(classifySource(pointer({ profiles: ['generic-hand', 'oculus-touch-v3'] })), 'controller');
  assert.equal(classifySource(pointer({})), 'controller', 'no profile list: a tracked pointer');
  assert.equal(classifySource(pointer({ targetRayMode: 'transient-pointer' })), 'other');
  assert.equal(classifySource(pointer({ targetRaySpace: undefined })), 'other');
});

test('a hand without joints is neither drawn nor read as a controller, and its select events press nothing', () => {
  const panel = anchored();
  const ghost = { handedness: 'right', targetRayMode: 'tracked-pointer', targetRaySpace: {}, gripSpace: {}, profiles: ['generic-hand-select', 'generic-hand'], gamepad: pad([0]) } as XrInputSource;
  const real = { handedness: 'left', targetRayMode: 'tracked-pointer', targetRaySpace: {}, profiles: ['generic-trigger-squeeze-thumbstick'], gamepad: pad() } as XrInputSource;
  const poses = new Map<unknown, { x: number; y: number; z: number }>([[ghost.targetRaySpace, { x: 0, y: 1.45, z: -0.2 }], [real.targetRaySpace, { x: 0, y: 1.45, z: -0.2 }]]);
  const frame = controllerFrame([ghost, real], poses);
  const xr = new XrControllers();
  xr.attach(frame.session);
  frame.session.dispatchEvent(Object.assign(new Event('selectstart'), { inputSource: ghost }));
  const read = xr.read(frame, null, panel);
  assert.deepEqual(read.map(c => c.handedness), ['left'], 'only the real controller');
  assert.equal(read[0].pressed.trigger, false);
  assert.equal(new XrHands().read(frame, null, panel, 0).hands.length, 0, 'and no hand is drawn');
});

test('the session asks for tracked-sources only with both inputs ticked', () => {
  assert.deepEqual(xrSessionFeatures({ hands: true, controllers: true }), ['hand-tracking', 'tracked-sources']);
  assert.deepEqual(xrSessionFeatures({ hands: true, controllers: false }), ['hand-tracking']);
  assert.deepEqual(xrSessionFeatures({ hands: false, controllers: true }), []);
  assert.deepEqual(xrSessionFeatures({ hands: false, controllers: false }), []);
});

test('tracked sources are read apart from input sources, once each, the active one preferred', () => {
  const pointer = (handedness: 'left' | 'right') => ({ handedness, targetRayMode: 'tracked-pointer', targetRaySpace: {}, gripSpace: {}, profiles: ['oculus-touch-v3'], gamepad: pad([0]) }) as XrInputSource;
  const activeRight = pointer('right'), duplicateRight = pointer('right'), idleLeft = pointer('left');
  const session = Object.assign(new EventTarget(), { inputSources: [activeRight], trackedSources: [activeRight, duplicateRight, idleLeft], end: async () => {} });
  const entries = sessionSources(session);
  assert.deepEqual(entries.map(e => [e.source.handedness, e.active]), [['right', true], ['left', false]]);
  const panel = anchored();
  const poses = new Map<unknown, { x: number; y: number; z: number }>([[activeRight.targetRaySpace, { x: 0.1, y: 1.45, z: -0.2 }], [idleLeft.targetRaySpace, { x: -0.1, y: 1.45, z: -0.2 }], [idleLeft.gripSpace, { x: -0.1, y: 1.4, z: -0.2 }]]);
  const frame = { ...controllerFrame([], poses), session };
  const [right, left] = new XrControllers().read(frame, null, panel);
  assert.equal(right.active, true);
  assert.ok(right.ray && right.pressed.trigger);
  assert.deepEqual([left.active, left.ray, left.pressed, left.taps, left.axes, left.gamepad], [false, null, {}, {}, { x: 0, y: 0 }, null], 'a tracked controller is only a position');
  assert.ok(near(left.grip!.position, [-0.1, -0.05, 0.25]), 'its position is kept');
});

test('Hands off: the session reports a hand and the frame carries none', () => {
  const withHand = frame([source('right', openHand([0, 1.3, -0.3]))]);
  assert.equal(new XrHands().read(withHand, null, anchored(), 0, false).hands.length, 0);
  assert.equal(new XrHands().read(withHand, null, anchored(), 0).hands.length, 1);
});

// Source: Quest report: with Hands and Controllers on, a held controller showed the hand over it and two rays. Meta's browser
// makes a held controller its side's input source and keeps the hand around it in trackedSources.
test('a side is held from the frame its controller is an input source until it has not been one for the release time', () => {
  const pointer = (handedness: 'left' | 'right') => ({ handedness, targetRayMode: 'tracked-pointer', targetRaySpace: {}, gripSpace: {}, profiles: ['oculus-touch-v3'] }) as XrInputSource;
  const leftPad = pointer('left'), rightPad = pointer('right');
  const leftHand = source('left', openHand([-0.1, 1.3, -0.3])), rightHand = source('right', openHand([0.1, 1.3, -0.3]));
  const session = Object.assign(new EventTarget(), { inputSources: [] as XrInputSource[], trackedSources: [] as XrInputSource[], end: async () => {} });
  const put = (right: 'down' | 'held') => {
    session.inputSources = [leftHand, right === 'held' ? rightPad : rightHand];
    session.trackedSources = [leftPad, right === 'held' ? rightHand : rightPad];
  };
  const held = new HeldControllers();
  const sides = (t: number, enabled = true) => [...held.update(session, t, enabled)];
  put('down');
  assert.deepEqual(sides(0), [], 'controllers lying down hold no side');
  put('held');
  assert.deepEqual(sides(16), ['right'], 'held from the first frame, the left side stays free');
  // The headset flips back to the hand for a moment while it settles: the side stays held.
  put('down');
  assert.deepEqual(sides(116), ['right']);
  put('held');
  assert.deepEqual(sides(216), ['right']);
  // Put down: held until the controller has not been the input for the release time.
  put('down');
  assert.deepEqual(sides(216 + HELD_CONTROLLER_RELEASE_MS - 1), ['right']);
  assert.deepEqual(sides(216 + HELD_CONTROLLER_RELEASE_MS), []);
  // Hands or Controllers unticked: nothing is held, and a hold from before is forgotten.
  put('held');
  assert.deepEqual(sides(1000, false), []);
  put('down');
  assert.deepEqual(sides(1016), []);
});

test('the hand of a held side is not read, neither its joints nor its ray', () => {
  const panel = anchored();
  const left = source('left', openHand([-0.1, 1.3, -0.3])), right = source('right', openHand([0.1, 1.3, -0.3]));
  for (const s of [left, right]) Object.assign(s, { targetRayMode: 'tracked-pointer', targetRaySpace: { ray: s.handedness } });
  const f = { ...frame([left, right]), getPose: () => ({ transform: { position: { x: 0, y: 1.3, z: -0.3 }, orientation: { x: 0, y: 0, z: 0, w: 1 } } }) };
  const hands = new XrHands();
  assert.deepEqual(hands.read(f, null, panel, 0).hands.map(h => h.handedness), [0, 1], 'both hands while no controller is held');
  assert.deepEqual(hands.readRays(f, null, panel).map(r => r.handedness), ['left', 'right']);
  assert.deepEqual(hands.read(f, null, panel, 16, true, new Set(['right'])).hands.map(h => h.handedness), [0]);
  assert.deepEqual(hands.readRays(f, null, panel, new Set(['right'])).map(r => r.handedness), ['left']);
});
