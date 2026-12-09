// Runtime's headset session on a stubbed renderer and WebXR system: backend choice, enter / end, rendering.
import './dom-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Runtime, type RuntimeView } from '../src/index.ts';
import { wantsAutoEnter, XR_JOINTS, type XrMode } from '../src/webxr.ts';
import { Button } from '../src/ui/button.ts';
import { Slider } from '../src/ui/slider.ts';

const g = globalThis as Record<string, unknown>;
g.innerWidth ??= 1280;
g.innerHeight ??= 720;

class FakeSession extends EventTarget {
  inputSources: unknown[] = [];
  async end() {
    this.dispatchEvent(new Event('end'));
  }
}

class FakeXr extends EventTarget {
  readonly requests: { mode: XrMode; init: unknown }[] = [];
  readonly supported: XrMode[];
  constructor(supported: XrMode[]) {
    super();
    this.supported = supported;
  }
  async isSessionSupported(mode: XrMode) {
    return this.supported.includes(mode);
  }
  async requestSession(mode: XrMode, init: unknown) {
    this.requests.push({ mode, init });
    return new FakeSession();
  }
}

let currentXr: FakeXr | null = null;
function setXr(supported: XrMode[] | null) {
  currentXr = supported && new FakeXr(supported);
  Object.defineProperty(globalThis.navigator, 'xr', { value: currentXr ?? undefined, configurable: true });
  return currentXr?.requests ?? [];
}

const pose = (x: number, y: number, z: number) => ({ transform: { position: { x, y, z }, orientation: { x: 0, y: 0, z: 0, w: 1 } } });

type FakePose = ReturnType<typeof pose>;
/** Optional per-frame poses: by space (controllers' target ray and grip spaces) and by joint (hand joints). */
function fakeRenderer(poses = new Map<unknown, FakePose>()) {
  let session: FakeSession | null = null;
  const space = new EventTarget();
  const rendered: { camera: THREE.Camera; background: unknown; clearAlpha: number; clippingPlanes: THREE.Plane[] }[] = [];
  let clearAlpha = 1;
  const r = {
    domElement: { style: {}, addEventListener() {}, removeEventListener() {} },
    rendered,
    clippingPlanes: [] as THREE.Plane[],
    loop: null as unknown,
    space,
    xr: {
      enabled: false,
      referenceSpaceType: '',
      get isPresenting() { return !!session; },
      setReferenceSpaceType(t: string) { this.referenceSpaceType = t; },
      async setSession(s: FakeSession) {
        session = s;
        s.addEventListener('end', () => (session = null));
      },
      getSession: () => session,
      getReferenceSpace: () => (session ? space : null),
      getFrame: () => session && {
        session,
        getViewerPose: () => ({ ...pose(0, 1.6, 0), views: [{ eye: 'left', ...pose(-0.03, 1.6, 0) }, { eye: 'right', ...pose(0.03, 1.6, 0) }] }),
        getJointPose: (joint: unknown) => poses.get(joint) ?? null,
        getPose: (space: unknown) => poses.get(space) ?? null,
      },
    },
    setPixelRatio() {},
    setSize() {},
    setScissorTest() {},
    setViewport() {},
    setScissor() {},
    setClearColor() {},
    getClearAlpha: () => clearAlpha,
    setClearAlpha(a: number) { clearAlpha = a; },
    setAnimationLoop(fn: unknown) { r.loop = fn; },
    render(scene: THREE.Scene, camera: THREE.Camera) { rendered.push({ camera, background: scene.background, clearAlpha, clippingPlanes: [...r.clippingPlanes] }); },
  };
  return r;
}

const tick = () => new Promise((res) => setTimeout(res, 0));

test('without WebXR the page keeps the desktop view and has no headset mode', async () => {
  setXr(null);
  const runtime = new Runtime(fakeRenderer() as unknown as THREE.WebGLRenderer, { pointer: false });
  await tick();
  assert.equal(runtime.xrMode, null);
  assert.equal(runtime.presenting, false);
  assert.equal(runtime.stereo, false);
  await runtime.enterXR();  // nothing to enter
  assert.equal(runtime.presenting, false);
});

test('a headset offering passthrough enters an immersive-ar session with optional hand tracking', async () => {
  const requests = setXr(['immersive-ar', 'immersive-vr']);
  const renderer = fakeRenderer();
  const runtime = new Runtime(renderer as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false } });
  await tick();
  assert.equal(runtime.xrMode, 'immersive-ar');
  const views: RuntimeView[] = [];
  runtime.onView((v) => views.push(v));
  await runtime.enterXR();
  assert.deepEqual(requests, [{ mode: 'immersive-ar', init: { optionalFeatures: ['hand-tracking'] } }]);
  assert.equal(renderer.xr.enabled, true);
  assert.equal(renderer.xr.referenceSpaceType, 'local');
  assert.equal(runtime.presenting, true);
  assert.deepEqual(views, [{ stereo: true, switchable: false }]);
  runtime.setStereo(false);  // ignored in a session
  assert.equal(runtime.stereo, true);
  await runtime.exitXR();
  assert.equal(renderer.xr.enabled, false);
  assert.deepEqual(views.at(-1), { stereo: false, switchable: false });
});

test('the app can ask for VR even when passthrough is offered', async () => {
  setXr(['immersive-ar', 'immersive-vr']);
  const runtime = new Runtime(fakeRenderer() as unknown as THREE.WebGLRenderer, { pointer: false, xr: { mode: 'immersive-vr', button: false } });
  await tick();
  assert.equal(runtime.xrMode, 'immersive-vr');
});

test('an orthographic mono camera still renders through a perspective XR camera in-session', async () => {
  setXr(['immersive-ar']);
  const renderer = fakeRenderer();
  const runtime = new Runtime(renderer as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false }, mapping: { mode: 'world', center: new THREE.Vector3(0, 0, 0), scale: 10 } });
  await tick();
  await runtime.enterXR();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#123456');
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  runtime.render(scene, camera);
  const drawn = renderer.rendered.at(-1)!;
  assert.notEqual(drawn.camera, camera);
  assert.equal((drawn.camera as THREE.PerspectiveCamera).isPerspectiveCamera, true);
  assert.equal(drawn.background, null);
  assert.equal(drawn.clearAlpha, 0);
  assert.equal(drawn.clippingPlanes.length, 4, 'immersive content is cropped to the virtual panel');
  assert.equal(renderer.clippingPlanes.length, 0, 'the app renderer clipping state is restored');
  assert.ok(scene.background instanceof THREE.Color, 'the background is restored after the frame');
  assert.equal(renderer.getClearAlpha(), 1);
  // near / far of the headset camera are in metres (scene units / scale)
  assert.ok(Math.abs((drawn.camera as THREE.PerspectiveCamera).near - 0.01) < 1e-12);
  // eyes come from the headset, in the virtual panel's frame (0.45 m away, 0.15 m above its centre)
  assert.ok(Math.abs(runtime.currentEyes.left[0] + 0.03) < 1e-9);
  assert.ok(Math.abs(runtime.currentEyes.left[2] - 0.45) < 1e-9);
  // the rig puts the head (0, 1.6, 0) at panel (0, 0.15, 0.45) -> scene x10
  const head = new THREE.Vector3(0, 1.6, 0).applyMatrix4(drawn.camera.parent!.matrixWorld);
  assert.ok(head.distanceTo(new THREE.Vector3(0, 1.5, 4.5)) < 1e-9);
  await runtime.exitXR();
});

test('recenter re-anchors the panel on the next frame, and a reference space reset does too', async () => {
  setXr(['immersive-vr']);
  const renderer = fakeRenderer();
  const runtime = new Runtime(renderer as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false } });
  await tick();
  await runtime.enterXR();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  runtime.render(scene, camera);
  const panel = (runtime as unknown as { xrPanel: { anchored: boolean } }).xrPanel;
  assert.equal(panel.anchored, true);
  runtime.recenter();
  assert.equal(panel.anchored, false);
  runtime.render(scene, camera);
  assert.equal(panel.anchored, true);
  renderer.space.dispatchEvent(new Event('reset'));
  assert.equal(panel.anchored, false);
  await runtime.exitXR();
});

test('an installed immersive app enters the session at once (autoEnter), without the Enter button', async () => {
  const requests = setXr(['immersive-ar']);
  const renderer = fakeRenderer();
  const runtime = new Runtime(renderer as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false, autoEnter: true } });
  for (let i = 0; i < 5 && !runtime.presenting; i++) await tick();
  assert.equal(requests.length, 1);
  assert.equal(runtime.presenting, true);
  await runtime.exitXR();
});

test('the start address ?app-xr=enter asks for auto-enter; other pages wait for Enter', () => {
  assert.equal(wantsAutoEnter('?app-xr=enter'), true);
  assert.equal(wantsAutoEnter('?a=1&app-xr=enter'), true);
  assert.equal(wantsAutoEnter(''), false);
  assert.equal(wantsAutoEnter('?app-xr=off'), false);
});

test('without autoEnter the session waits, and a granted session (sessiongranted) starts it', async () => {
  const requests = setXr(['immersive-vr']);
  const runtime = new Runtime(fakeRenderer() as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false } });
  await tick();
  assert.equal(requests.length, 0);
  currentXr!.dispatchEvent(new Event('sessiongranted'));
  for (let i = 0; i < 5 && !runtime.presenting; i++) await tick();
  assert.equal(requests.length, 1);
  await runtime.exitXR();
});

test('setAnimationLoop hands the loop to the renderer (the headset drives it in a session)', () => {
  setXr(null);
  const renderer = fakeRenderer();
  const runtime = new Runtime(renderer as unknown as THREE.WebGLRenderer, { pointer: false });
  const fn = () => {};
  runtime.setAnimationLoop(fn);
  assert.equal(renderer.loop, fn);
});

// ---- tracked controllers ----------------------------------------------------------------------

/** The panel anchors 0.45 m in front of a head at (0, 1.6, 0), 0.15 m down, facing it: a panel point in the reference space. */
const refOf = (x: number, y: number, z = 0) => pose(x, 1.45 + y, -0.45 + z);

interface FakeController {
  source: { handedness: 'left' | 'right'; targetRayMode: string; targetRaySpace: object; gripSpace: object; gamepad: { mapping: string; buttons: { pressed: boolean }[]; axes: number[] }; profiles: string[] };
  /** points the ray straight at a panel point from 25 cm in front of it */
  aim(x: number, y?: number): void;
  press(index: number, on: boolean): void;
}

async function controllerSession() {
  setXr(['immersive-vr']);
  const poses = new Map<unknown, FakePose>();
  const renderer = fakeRenderer(poses);
  const runtime = new Runtime(renderer as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false } });
  await tick();
  await runtime.enterXR();
  const session = renderer.xr.getSession()!;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const controls: { update(dt: number): void }[] = [];
  const frame = () => { runtime.render(scene, camera); for (const c of controls) c.update(1 / 60); };
  frame();  // anchors the virtual panel
  const panel = (runtime as unknown as { view: { panel: { toWorld: THREE.Matrix4 } } }).view.panel;
  /** Puts a control (metres, facing the viewer) at a panel point and attaches it to the runtime's interaction. */
  const place = <T extends THREE.Object3D & { attach(i: unknown): unknown; update(dt: number): void }>(control: T, x: number, y = 0): T => {
    const position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3();
    panel.toWorld.decompose(position, quaternion, scale);
    control.position.copy(runtime.toScene([x, y, 0]));
    control.quaternion.copy(quaternion);
    control.scale.copy(scale);
    scene.add(control);
    scene.updateMatrixWorld(true);
    control.attach(runtime.interaction);
    controls.push(control);
    return control;
  };
  const controller = (handedness: 'left' | 'right' = 'right'): FakeController => {
    const source = {
      handedness, targetRayMode: 'tracked-pointer', targetRaySpace: {}, gripSpace: {},
      gamepad: { mapping: 'xr-standard', buttons: Array.from({ length: 7 }, () => ({ pressed: false })), axes: [0, 0, 0, 0] },
      profiles: ['generic-trigger-squeeze-thumbstick'],
    };
    session.inputSources.push(source);
    return {
      source,
      aim(x, y = 0) { poses.set(source.targetRaySpace, refOf(x, y, 0.25)); poses.set(source.gripSpace, refOf(x, y - 0.05, 0.3)); },
      press(index, on) { source.gamepad.buttons[index].pressed = on; },
    };
  };
  /** A tracked hand whose pinch (thumb and index tips together, the other joints 6 cm back) sits at a panel point. */
  const hand = (x: number, y: number, z: number) => {
    const joints = new Map<string, object>();
    const source = { handedness: 'left', targetRayMode: 'tracked-pointer', targetRaySpace: {}, hand: { get: (name: string) => { if (!joints.has(name)) joints.set(name, {}); return joints.get(name); } } };
    session.inputSources.push(source);
    const set = (pinching: boolean) => {
      for (const name of XR_JOINTS) {
        const tip = name === 'index-finger-tip' || name === 'thumb-tip';
        const open = name === 'thumb-tip' && !pinching ? 0.05 : 0;
        poses.set(source.hand.get(name), tip ? refOf(x + open, y, z) : refOf(x - 0.02, y - 0.03, z + 0.06));
      }
    };
    return { source, set };
  };
  const remove = (source: object) => { session.inputSources.splice(session.inputSources.indexOf(source), 1); };
  return { runtime, renderer, session, frame, place, controller, hand, remove };
}

test('a controller ray clicks a Button with source controller', async () => {
  const s = await controllerSession();
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  const got: string[] = [];
  button.on('click', (d) => got.push(`click:${d.source}`));
  button.on('release', (d) => got.push(`release:${d.source}`));
  const c = s.controller();
  c.aim(0.005);
  s.frame();
  assert.equal(s.runtime.controllers.length, 1);
  assert.ok(s.runtime.interaction.rayPointers().some((p) => p.source === 'controller' && p.target), 'the ray hovers the button');
  c.press(0, true); s.frame();
  c.press(0, false); s.frame();
  assert.deepEqual(got, ['click:controller', 'release:controller']);
  await s.runtime.exitXR();
});

test('a Slider drags with the trigger held and stops when it is released', async () => {
  const s = await controllerSession();
  const slider = s.place(new Slider({ title: 's', value: 0.5, length: 0.15 }), 0);
  const c = s.controller();
  c.aim(0); s.frame();
  c.press(0, true); s.frame();
  c.aim(0.03); s.frame();
  assert.ok(Math.abs(slider.value - 0.7) < 1e-3, `dragged to ${slider.value}`);
  c.press(0, false); s.frame();
  c.aim(-0.05); s.frame();
  assert.ok(Math.abs(slider.value - 0.7) < 1e-3, 'released: no further change');
  await s.runtime.exitXR();
});

test('a short trigger tap between two frames still clicks', async () => {
  const s = await controllerSession();
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  let clicks = 0;
  button.on('click', () => clicks++);
  const c = s.controller();
  c.aim(0.005); s.frame();
  for (const type of ['selectstart', 'selectend']) s.session.dispatchEvent(Object.assign(new Event(type), { inputSource: c.source }));
  s.frame();
  assert.equal(clicks, 1);
  await s.runtime.exitXR();
});

test('a hand and a controller each hold a different Slider', async () => {
  const s = await controllerSession();
  const left = s.place(new Slider({ title: 'l', value: 0.5, length: 0.1 }), -0.12);
  const right = s.place(new Slider({ title: 'r', value: 0.5, length: 0.1 }), 0.12);
  const h = s.hand(-0.12, 0, 0.02);
  h.set(false); s.frame(); s.frame();
  h.set(true); s.frame(); s.frame();
  const c = s.controller();
  c.aim(0.12); s.frame();
  c.press(0, true); s.frame();
  const handId = (left as unknown as { pinch: { state: { holder: number | null } } }).pinch.state.holder;
  assert.ok(handId !== null && handId >= 0, `the hand holds the left slider (holder ${handId})`);
  c.aim(0.14); s.frame();
  assert.ok(Math.abs(right.value - 0.7) < 1e-3, `the controller drags the right one: ${right.value}`);
  assert.equal((left as unknown as { pinch: { state: { holder: number | null } } }).pinch.state.holder, handId, 'the hand keeps its hold');
  await s.runtime.exitXR();
});

test('switching between controllers and hands ends the controller hold and works again without a new session', async () => {
  const s = await controllerSession();
  const slider = s.place(new Slider({ title: 's', value: 0.5, length: 0.15 }), 0);
  const c = s.controller();
  c.aim(0); s.frame();
  c.press(0, true); s.frame();
  const ends: string[] = [];
  (slider as unknown as { pinch: { on(fn: (e: { type: string; reason?: string }) => void): void } }).pinch.on((e) => { if (e.type === 'end') ends.push(e.reason!); });
  (slider as unknown as { touch: { on(fn: (e: { type: string; reason?: string }) => void): void } }).touch.on((e) => { if (e.type === 'end') ends.push(e.reason!); });
  s.remove(c.source);
  const h = s.hand(0.3, 0.3, 0.2);
  h.set(false); s.frame();
  assert.deepEqual(ends, ['lost']);
  assert.equal(s.runtime.controllers.length, 0);
  assert.equal(s.runtime.interaction.rayPointers().filter((p) => p.source === 'controller').length, 0);
  s.remove(h.source);
  const again = s.controller();
  again.aim(0); s.frame();
  again.press(0, true); s.frame();
  again.aim(-0.03); s.frame();
  assert.ok(Math.abs(slider.value - 0.3) < 1e-3, `a new controller drags it: ${slider.value}`);
  await s.runtime.exitXR();
});

test('replacing the mapping changes what the buttons do, and app actions reach the app', async () => {
  const s = await controllerSession();
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  let clicks = 0;
  button.on('click', () => clicks++);
  const actions: string[] = [];
  s.runtime.onControllerAction((e) => actions.push(e.kind === 'button' ? `${e.action}:${e.phase}:${e.hand}` : `${e.action}=${e.value.toFixed(2)}`));
  s.runtime.setControllerMapping({ version: 1, name: 'Mine', bindings: { left: {}, right: { squeeze: 'press', 'button-a': 'fire', 'thumbstick-x': 'turn' } } });
  assert.equal(s.runtime.controllerMapping.name, 'Mine');
  const c = s.controller();
  c.aim(0.005); s.frame();
  c.press(0, true); s.frame(); c.press(0, false); s.frame();
  assert.equal(clicks, 0, 'the trigger is unbound');
  c.press(1, true); s.frame(); c.press(1, false); s.frame();
  assert.equal(clicks, 1, 'the grip presses');
  c.press(4, true); s.frame(); c.press(4, false); s.frame();
  c.source.gamepad.axes[2] = 0.5; s.frame();
  c.source.gamepad.axes[2] = 0; s.frame();
  assert.deepEqual(actions, ['fire:pressed:right', 'fire:released:right', 'turn=0.50', 'turn=0.00']);
  assert.throws(() => s.runtime.setControllerMapping('{"version":1,"name":"x","bindings":{"right":{"trigger":"move-panel"}}}'), /bindings\.right\.trigger/);
  assert.equal(s.runtime.controllerMapping.name, 'Mine');
  await s.runtime.exitXR();
});

test('move-panel moves the virtual panel nearer and farther; recenter keeps that distance', async () => {
  const s = await controllerSession();
  s.runtime.setControllerMapping({ version: 1, name: 'Panel', bindings: { left: {}, right: { 'thumbstick-y': 'move-panel', 'button-b': 'recenter-panel' } } });
  const xrPanel = (s.runtime as unknown as { xrPanel: { distance: number; anchored: boolean; pose: THREE.Matrix4 } }).xrPanel;
  const c = s.controller();
  c.aim(0);
  s.frame();
  const zOf = () => new THREE.Vector3().setFromMatrixPosition(xrPanel.pose).z;
  c.source.gamepad.axes[3] = -1;  // stick up: farther
  await new Promise((res) => setTimeout(res, 20)); s.frame();
  const farther = xrPanel.distance;
  assert.ok(farther > 0.45, `moved farther: ${farther}`);
  assert.ok(Math.abs(zOf() + farther) < 1e-6, 'the panel sits that far in front of the head');
  c.source.gamepad.axes[3] = 0;
  c.press(5, true); s.frame(); c.press(5, false);
  assert.equal(xrPanel.anchored, false, 'recentred');
  s.frame();
  assert.ok(Math.abs(zOf() + farther) < 1e-6, 'recentre keeps the distance');
  c.source.gamepad.axes[3] = 1;  // stick down: nearer
  await new Promise((res) => setTimeout(res, 20)); s.frame();
  assert.ok(xrPanel.distance < farther, 'moved nearer');
  await s.runtime.exitXR();
});

test('ending the session drops controllers and their holds', async () => {
  const s = await controllerSession();
  s.place(new Slider({ title: 's', value: 0.5, length: 0.15 }), 0);
  const c = s.controller();
  c.aim(0); s.frame();
  c.press(0, true); s.frame();
  await s.runtime.exitXR();
  assert.equal(s.runtime.controllers.length, 0);
  assert.equal(s.runtime.interaction.rayPointers().length, 0);
});
test('a page stamped without controllers neither reads nor draws them', async (t) => {
  g.__APP_XR_INPUTS__ = { hands: true, controllers: false };
  t.after(() => { delete g.__APP_XR_INPUTS__; });
  const s = await controllerSession();
  assert.deepEqual(s.runtime.xrInputs.controllers, false);
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  let clicks = 0;
  button.on('click', () => clicks++);
  s.frame();
  const passes = s.renderer.rendered.length;
  const c = s.controller();
  c.aim(0.005); s.frame();
  c.press(0, true); s.frame();
  c.press(0, false); s.frame();
  for (const type of ['selectstart', 'selectend']) s.session.dispatchEvent(Object.assign(new Event(type), { inputSource: c.source }));
  s.frame();
  assert.equal(s.runtime.controllers.length, 0, 'no controller is read');
  assert.equal(s.runtime.interaction.rayPointers().length, 0, 'no ray pointer');
  assert.equal(clicks, 0, 'the trigger does nothing');
  assert.equal(s.runtime.controllersObject.children.length, 0, 'no ray or cursor is drawn');
  assert.equal(s.renderer.rendered.length - passes, 4, 'one pass a frame: no ray pass');
  await s.runtime.exitXR();
});
test('each tracked controller shows a ray in an uncropped second pass, gone with the controller', async () => {
  const s = await controllerSession();
  s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  s.frame();
  const passes = s.renderer.rendered.length;
  s.frame();
  assert.equal(s.renderer.rendered.length - passes, 1, 'no controller: one pass');
  const c = s.controller();
  c.aim(0.005);
  s.frame();
  const overlay = s.renderer.rendered.at(-1)!;
  assert.equal(s.renderer.rendered.length - passes, 3, 'a second pass for the controller ray');
  assert.equal(overlay.clippingPlanes.length, 0, 'the ray is not cropped to the panel');
  assert.ok(s.runtime.controllersObject.showing);
  const cursor = s.runtime.controllersObject.children[1];
  assert.ok(cursor.visible, 'the hit cursor sits on the button');
  s.remove(c.source);
  s.frame();
  assert.equal(s.runtime.controllersObject.children.length, 0);
  await s.runtime.exitXR();
});

test('a headset page asks for hand tracking from its declared inputs, and leaves it out when hands are turned off', async t => {
  t.after(() => { delete g.__APP_HAND_POLICY__; delete g.__APP_XR_INPUTS__; });
  for (const [policy, declared, features, inputs] of [
    ['webxr', { hands: true, controllers: true }, ['hand-tracking'], { hands: true, controllers: true }],
    ['webxr', { hands: true, controllers: false }, ['hand-tracking'], { hands: true, controllers: false }],
    ['off', { hands: false, controllers: true }, [], { hands: false, controllers: true }],
    // A page without a declaration (not a headset build) keeps the hand policy's rule.
    ['off', undefined, [], { hands: false, controllers: true }],
  ] as const) {
    g.__APP_HAND_POLICY__ = policy;
    if (declared) g.__APP_XR_INPUTS__ = declared; else delete g.__APP_XR_INPUTS__;
    const requests = setXr(['immersive-ar']);
    const runtime = new Runtime(fakeRenderer() as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false } });
    await tick();
    assert.deepEqual(runtime.xrInputs, inputs);
    await runtime.enterXR();
    assert.deepEqual(requests, [{ mode: 'immersive-ar', init: { optionalFeatures: features } }], `${policy} ${JSON.stringify(declared)}`);
    await runtime.exitXR();
  }
});

test('a baked controller mapping applies before the first frame and names its schema', async (t) => {
  g.__APP_CONTROLLER_MAPPING__ = { version: 1, name: 'Trigger only', bindings: { left: { trigger: 'press' }, right: { trigger: 'press' } } };
  g.__APP_CONTROLLER_SCHEMA__ = { id: 'trigger-only', name: 'Trigger only', revision: '0123456789abcdef' };
  t.after(() => { delete g.__APP_CONTROLLER_MAPPING__; delete g.__APP_CONTROLLER_SCHEMA__; });
  const s = await controllerSession();
  assert.equal(s.runtime.controllerMapping.name, 'Trigger only');
  assert.deepEqual(s.runtime.controllerSchema, { id: 'trigger-only', name: 'Trigger only', revision: '0123456789abcdef' });
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  let clicks = 0;
  button.on('click', () => clicks++);
  const c = s.controller();
  c.aim(0.005); s.frame();
  c.press(1, true); s.frame(); c.press(1, false); s.frame();
  assert.equal(clicks, 0, 'the grip does nothing');
  c.press(0, true); s.frame(); c.press(0, false); s.frame();
  assert.equal(clicks, 1, 'the trigger presses');
  s.runtime.setControllerMapping({ version: 1, name: 'Mine', bindings: { left: {}, right: { squeeze: 'press' } } });
  s.frame();
  assert.equal(s.runtime.controllerMapping.name, 'Mine', 'the app still replaces it');
  await s.runtime.exitXR();
});

test('an invalid baked controller mapping is ignored with one warning', async (t) => {
  g.__APP_CONTROLLER_MAPPING__ = { version: 1, name: 'Bad', bindings: { left: { 'button-a': 'press' }, right: {} } };
  g.__APP_CONTROLLER_SCHEMA__ = { id: 'c-x', name: 'Bad', revision: 'r' };
  const warnings: string[] = [];
  const warn = console.warn;
  console.warn = (...args: unknown[]) => { warnings.push(args.join(' ')); };
  t.after(() => { console.warn = warn; delete g.__APP_CONTROLLER_MAPPING__; delete g.__APP_CONTROLLER_SCHEMA__; });
  const runtime = new Runtime(fakeRenderer() as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false } });
  const mine = warnings.filter((w) => w.includes('baked controller mapping'));
  assert.equal(mine.length, 1);
  assert.match(mine[0]!, /bindings\.left\.button-a/);
  assert.equal(runtime.controllerMapping.name, 'Default');
  assert.equal(runtime.controllerSchema, null);
});
