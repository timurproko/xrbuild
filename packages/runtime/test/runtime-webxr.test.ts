// Runtime's headset session on a stubbed renderer and WebXR system: backend choice, enter / end, rendering.
import './dom-shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Runtime, type RuntimeView } from '../src/index.ts';
import { wantsAutoEnter, XR_JOINTS, type XrMode } from '../src/webxr.ts';
import { HAND_RAY } from '../src/xr-hand-rays.ts';
import { DEFAULT_POINTER_LOOK } from '../src/pointer-look.ts';
import { Button } from '../src/ui/button.ts';
import { Slider } from '../src/ui/slider.ts';
import { advanceFrame, installFrameClock } from './frame-clock.ts';

installFrameClock();

const g = globalThis as Record<string, unknown>;
g.innerWidth ??= 1280;
g.innerHeight ??= 720;

type FakeLayer = { fixedFoveation: number | null; textureWidth: number; textureHeight: number }
  | { fixedFoveation?: number | null; framebufferWidth: number; framebufferHeight: number };

class FakeSession extends EventTarget {
  inputSources: unknown[] = [];
  trackedSources: unknown[] = [];
  renderState: { layers?: FakeLayer[]; baseLayer?: FakeLayer } = {};
  constructor(readonly layer: FakeLayer = { fixedFoveation: 1, textureWidth: 3360, textureHeight: 1760 }) { super(); }
  activateLayer() {
    this.renderState = 'textureWidth' in this.layer ? { layers: [this.layer] } : { baseLayer: this.layer };
  }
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
  let foveation = 1;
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
      /** every call with whether a session was already bound: the scale only counts when it comes first */
      scaleCalls: [] as { value: number; afterSession: boolean }[],
      setFramebufferScaleFactor(value: number) { this.scaleCalls.push({ value, afterSession: !!session }); },
      getBaseLayer: () => session?.layer ?? null,
      setFoveation(value: number) {
        foveation = value;
        if (typeof session?.layer.fixedFoveation === 'number') session.layer.fixedFoveation = value;
      },
      getFoveation: () => foveation,
      async setSession(s: FakeSession) {
        session = s;
        s.addEventListener('end', () => (session = null));
      },
      getSession: () => session,
      getReferenceSpace: () => (session ? space : null),
      setReferenceSpace() {},
      dispatchEvent() {},
      getFrame: () => session && {
        session,
        getViewerPose: () => ({ ...pose(0, 1.6, 0), views: [{ eye: 'left', ...pose(-0.03, 1.6, 0) }, { eye: 'right', ...pose(0.03, 1.6, 0) }] }),
        getJointPose: (joint: unknown) => poses.get(joint) ?? null,
        getPose: (space: unknown) => poses.get(space) ?? null,
      },
    },
    setPixelRatio() {},
    setSize() {},
    getContextAttributes: () => ({ antialias: false }),
    getRenderTarget: () => null,
    setRenderTarget() {},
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

// Temporary Debug Test MR must not hide the PC window behind a native VR fallback.
test('a headset Debug Test requires passthrough without changing normal MR fallback', async t => {
  const savedQuery = document.querySelector, savedInputs = g.__APP_XR_INPUTS__;
  t.after(() => { document.querySelector = savedQuery; g.__APP_XR_INPUTS__ = savedInputs; setXr(null); });
  for (const [marked, mode, supported, expected] of [
    [true, 'mr', ['immersive-vr'], null],
    [true, 'mr', ['immersive-vr', 'immersive-ar'], 'immersive-ar'],
    [false, 'mr', ['immersive-vr'], 'immersive-vr'],
    [true, undefined, ['immersive-vr'], 'immersive-vr'],
  ] as const) {
    g.__APP_XR_INPUTS__ = mode ? { mode, hands: false, controllers: true } : undefined;
    document.querySelector = ((selector: string) => marked && selector === 'meta[name=app-xr-test-mr]' ? {} : null) as typeof document.querySelector;
    const requests = setXr([...supported]);
    const xr = currentXr!, request = xr.requestSession.bind(xr);
    t.mock.method(xr, 'requestSession', async (kind: XrMode, init: unknown) => Object.assign(await request(kind, init), { environmentBlendMode: 'alpha-blend' }));
    const runtime = new Runtime(fakeRenderer() as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false } });
    try {
      await tick();
      await runtime.enterXR();
      assert.deepEqual(requests.map(request => request.mode), expected ? [expected] : []);
    } finally { runtime.dispose(); }
  }
});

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
  assert.deepEqual(requests, [{ mode: 'immersive-ar', init: { optionalFeatures: ['hand-tracking', 'tracked-sources'] } }]);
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

test('a configured desktop AO pass is bypassed in immersive WebXR and resumes after exit', async () => {
  setXr(['immersive-ar']);
  const renderer = fakeRenderer();
  const runtime = new Runtime(renderer as unknown as THREE.WebGLRenderer, { pointer: false, rendering: { ambientOcclusion: 'half', passes: false }, xr: { button: false } });
  let desktop = 0;
  runtime.view.passes = { render() { desktop++; }, dispose() {} };
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, .01, 4);
  camera.position.z = .6;
  try {
    runtime.render(scene, camera);
    assert.equal(desktop, 1);
    await tick(); await runtime.enterXR();
    runtime.render(scene, camera);
    assert.equal(desktop, 1, 'immersive frame bypassed the desktop pass');
    assert.ok(renderer.rendered.length > 0);
    assert.equal(runtime.rendering.ambientOcclusion, 'half');
    await runtime.exitXR();
    runtime.render(scene, camera);
    assert.equal(desktop, 2);
  } finally { runtime.dispose(); }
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

// Headset Run acknowledges a current draw, not the native launch or the WebXR session by itself.
test('managed entry reports only after a tracked immersive frame draws', async () => {
  const renderer = fakeRenderer(), requests = setXr(['immersive-vr']);
  const documentBefore = globalThis.document, fetchBefore = globalThis.fetch;
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const win = Object.assign(new EventTarget(), { innerWidth: 1280, innerHeight: 720 });
  Object.assign(win, { top: win });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: win });
  const button = Object.assign(new EventTarget(), { style: { display: '' }, dataset: {}, textContent: '', remove() {} });
  const doc = Object.assign(new EventTarget(), documentBefore, { createElement: (tag: string) => tag === 'button' ? button : documentBefore.createElement(tag),
    body: { ...documentBefore.body, append() {}, appendChild() {} } });
  const stages: string[] = [], grant = Promise.withResolvers<void>();
  const token = '30ef5ae7-6aa6-4d7d-8830-c87d26b59458';
  Object.defineProperty(globalThis, 'location', { configurable: true, value: new URL(`http://127.0.0.1:5182/?app-immersive-run=${token}&app-headset-entry=manual&app-preview-panel=http://127.0.0.1:5181&app-xr=enter`) });
  globalThis.document = doc as unknown as Document;
  globalThis.fetch = async (target, options) => {
    assert.equal(String(target), 'http://127.0.0.1:5181/api/headset/frame');
    assert.equal(options?.credentials, 'omit');
    const body = JSON.parse(String(options?.body));
    assert.equal(body.token, token);
    assert.match(body.document, /^[a-f0-9-]{36}$/);
    if (body.stage === 'loaded') await grant.promise;
    if (body.stage !== 'lease') stages.push(body.stage);
    return new Response(null, { status: 204 });
  };
  const runtime = new Runtime(renderer as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false, autoEnter: true } });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  try {
    await tick();
    assert.equal(button.textContent, 'Enter');
    assert.equal(button.style.display, 'none');
    button.dispatchEvent(new Event('click'));
    currentXr!.dispatchEvent(new Event('sessiongranted'));
    assert.equal(requests.length, 0, 'neither load nor a click before the lease can enter');
    grant.resolve();
    await tick();
    assert.equal(button.style.display, '');
    runtime.render(scene, camera);
    assert.deepEqual(stages, ['loaded']);
    button.dispatchEvent(new Event('click'));
    assert.equal(requests.length, 1, 'Enter spends the browser gesture synchronously, without a network round trip');
    await tick();
    assert.deepEqual(stages, ['loaded', 'session']);
    const frame = renderer.xr.getFrame;
    renderer.xr.getFrame = () => null;
    runtime.render(scene, camera);
    await tick();
    assert.deepEqual(stages, ['loaded', 'session']);
    renderer.xr.getFrame = frame;
    runtime.render(scene, camera);
    runtime.render(scene, camera);
    await tick();
    assert.deepEqual(stages, ['loaded', 'session', 'inputs:0:0:0', 'frame']);
  } finally {
    grant.resolve();
    await runtime.exitXR(); runtime.dispose();
    await tick();
    Reflect.deleteProperty(globalThis, 'location');
    if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow); else Reflect.deleteProperty(globalThis, 'window');
    globalThis.fetch = fetchBefore; globalThis.document = documentBefore;
  }
});

test('XR Build Dev owns a localhost lease before requesting one automatic immersive session', async () => {
  const renderer = fakeRenderer(), requests = setXr(['immersive-ar']);
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const priorLocation = Object.getOwnPropertyDescriptor(globalThis, 'location');
  const fetchBefore = globalThis.fetch;
  const win = Object.assign(new EventTarget(), { innerWidth: 1280, innerHeight: 720 });
  Object.assign(win, { top: win });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: win });
  Object.defineProperty(globalThis, 'location', { configurable: true, value: new URL('http://localhost:8444/dev/?app-immersive-run=30ef5ae7-6aa6-4d7d-8830-c87d26b59458&app-headset-entry=runtime&app-preview-panel=http://127.0.0.1:5181&app-xr=enter') });
  const stages: string[] = [], grant = Promise.withResolvers<void>();
  globalThis.fetch = async (target, options) => {
    assert.equal(String(target), 'http://localhost:8444/api/headset/frame');
    assert.equal(options?.credentials, 'same-origin');
    const { stage } = JSON.parse(String(options?.body));
    if (stage === 'loaded') await grant.promise;
    if (stage !== 'lease') stages.push(stage);
    return new Response(null, { status: 204 });
  };
  const runtime = new Runtime(renderer as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false } });
  try {
    await tick();
    assert.equal(requests.length, 0, 'a page seen but not admitted cannot spend the immersive launch');
    grant.resolve();
    for (let i = 0; i < 5 && !runtime.presenting; i++) await tick();
    assert.equal(requests.length, 1);
    assert.equal(runtime.presenting, true);
    runtime.render(new THREE.Scene(), new THREE.PerspectiveCamera());
    await tick();
    assert.deepEqual(stages, ['loaded', 'xr-requested', 'session', 'inputs:0:0:0', 'frame']);
    currentXr!.dispatchEvent(new Event('sessiongranted'));
    await tick();
    assert.equal(requests.length, 1);
  } finally {
    grant.resolve();
    await runtime.exitXR(); runtime.dispose();
    await tick();
    if (priorLocation) Object.defineProperty(globalThis, 'location', priorLocation); else Reflect.deleteProperty(globalThis, 'location');
    if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow); else Reflect.deleteProperty(globalThis, 'window');
    globalThis.fetch = fetchBefore;
  }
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

async function controllerSession(options: ConstructorParameters<typeof Runtime>[1] = {}) {
  setXr(['immersive-vr']);
  const poses = new Map<unknown, FakePose>();
  const renderer = fakeRenderer(poses);
  const runtime = new Runtime(renderer as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false }, ...options });
  await tick();
  await runtime.enterXR();
  const session = renderer.xr.getSession()!;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const controls: { update(dt: number): void }[] = [];
  const frame = () => { advanceFrame(); runtime.render(scene, camera); for (const c of controls) c.update(1 / 60); };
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
  /**
   * A tracked hand whose pinch (thumb and index tips together, the other joints 6 cm back) sits at a panel point.
   * `moveTo` moves it (keeping its pinch); `aim` gives it a target ray straight at a panel point from 25 cm in front.
   */
  const hand = (x: number, y: number, z: number, handedness: 'left' | 'right' = 'left') => {
    const joints = new Map<string, object>();
    const source = { handedness, targetRayMode: 'tracked-pointer', targetRaySpace: {}, hand: { get: (name: string) => { if (!joints.has(name)) joints.set(name, {}); return joints.get(name); } } };
    session.inputSources.push(source);
    let at = [x, y, z], closed = false;
    const set = (pinching: boolean) => {
      closed = pinching;
      const [hx, hy, hz] = at;
      for (const name of XR_JOINTS) {
        const tip = name === 'index-finger-tip' || name === 'thumb-tip';
        const open = name === 'thumb-tip' && !pinching ? 0.05 : 0;
        poses.set(source.hand.get(name), tip ? refOf(hx + open, hy, hz) : refOf(hx - 0.02, hy - 0.03, hz + 0.06));
      }
    };
    const moveTo = (nx: number, ny: number, nz: number) => { at = [nx, ny, nz]; set(closed); };
    const aim = (ax: number, ay = 0) => { poses.set(source.targetRaySpace, refOf(ax, ay, 0.25)); };
    return { source, set, moveTo, aim };
  };
  const remove = (source: object) => { session.inputSources.splice(session.inputSources.indexOf(source), 1); };
  return { runtime, renderer, scene, session, frame, place, controller, hand, remove, poses };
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

test('a release and a new press between two frames give two clicks, for trigger and squeeze', async () => {
  const s = await controllerSession();
  s.runtime.setControllerMapping({ version: 1, name: 'Both press', bindings: { left: {}, right: { trigger: 'press', squeeze: 'press' } } });
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  let clicks = 0, releases = 0;
  button.on('click', () => clicks++);
  button.on('release', () => releases++);
  const c = s.controller();
  const send = (...types: string[]) => { for (const type of types) s.session.dispatchEvent(Object.assign(new Event(type), { inputSource: c.source })); };
  c.aim(0.005); s.frame();
  for (const [button, start, end] of [['trigger', 'selectstart', 'selectend'], ['squeeze', 'squeezestart', 'squeezeend']]) {
    clicks = releases = 0;
    send(start); s.frame();
    assert.deepEqual([clicks, releases], [1, 0], `${button}: the first press`);
    send(end, start); s.frame();
    assert.deepEqual([clicks, releases], [2, 1], `${button}: released and pressed again within one frame`);
    send(end); s.frame();
    assert.deepEqual([clicks, releases], [2, 2], `${button}: the second press is released`);
  }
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

test('a headset draws tracked hands only after the separate controller overlay', async () => {
  const s = await controllerSession();
  const hands = s.runtime.handsObject, light = new THREE.DirectionalLight();
  s.scene.add(hands, light);
  s.controller().aim(0);
  s.hand(-0.1, 0, 0.02).set(false);
  const passes: string[] = [];
  s.renderer.render = scene => {
    if (scene === s.scene) {
      assert.equal(hands.visible, false, 'no early hand in the scene pass');
      passes.push('app');
    } else if (scene.children.includes(s.runtime.controllersObject)) passes.push('controller');
    else {
      assert.ok(scene.children.includes(hands) && hands.visible);
      assert.ok(scene.children.includes(light));
      passes.push('hands');
    }
  };
  s.frame();
  assert.deepEqual(passes, ['app', 'controller', 'hands']);
  assert.ok(hands.visible && hands.parent === s.scene && light.parent === s.scene);
  await s.runtime.exitXR();
});

test('a visible mouse cursor waits for the controller pass even with scene-occluded hands', async () => {
  const s = await controllerSession({ cursor: 'arrow' });
  const { cursorObject: cursor, handsObject: hands } = s.runtime;
  s.scene.add(cursor, hands);
  s.runtime.interaction.pointerMove(new THREE.Ray(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)));
  s.controller().aim(0);
  s.hand(-0.1, 0, 0.02).set(false);
  for (const overScene of [true, false]) {
    hands.overScene = overScene;
    const passes: string[] = [];
    s.renderer.render = scene => {
      if (scene === s.scene) {
        assert.equal(cursor.visible, false);
        assert.equal(hands.visible, !overScene);
        passes.push('app');
      } else if (scene.children.includes(s.runtime.controllersObject)) passes.push('controller');
      else {
        assert.equal(scene.children.includes(hands), overScene);
        assert.ok(scene.children.includes(cursor) && cursor.visible);
        passes.push('cursor');
      }
    };
    s.frame();
    assert.deepEqual(passes, ['app', 'controller', 'cursor']);
    assert.ok(cursor.visible && cursor.parent === s.scene);
  }
  await s.runtime.exitXR();
});

test('a headset page asks for hand tracking, and tracked sources with both inputs, from its declared inputs', async t => {
  t.after(() => { delete g.__APP_HAND_POLICY__; delete g.__APP_XR_INPUTS__; });
  for (const [policy, declared, features, inputs] of [
    ['webxr', { hands: true, controllers: true }, ['hand-tracking', 'tracked-sources'], { hands: true, controllers: true, handRay: false, controllerModels: 'simple', controllerRay: true }],
    ['webxr', { hands: true, controllers: false }, ['hand-tracking'], { hands: true, controllers: false, handRay: false, controllerModels: 'simple', controllerRay: true }],
    ['webxr', { hands: true, controllers: true, handRay: true }, ['hand-tracking', 'tracked-sources'], { hands: true, controllers: true, handRay: true, controllerModels: 'simple', controllerRay: true }],
    // The hand ray never runs without hands.
    ['off', { hands: false, controllers: true, handRay: true }, [], { hands: false, controllers: true, handRay: false, controllerModels: 'simple', controllerRay: true }],
    ['webxr', { hands: false, controllers: true, handRay: true }, [], { hands: false, controllers: true, handRay: false, controllerModels: 'simple', controllerRay: true }],
    // A page without a declaration (not a headset build) keeps the hand policy's rule, and has no hand ray.
    ['off', undefined, [], { hands: false, controllers: true, handRay: false, controllerModels: 'simple', controllerRay: true }],
    ['webxr', undefined, ['hand-tracking', 'tracked-sources'], { hands: true, controllers: true, handRay: false, controllerModels: 'simple', controllerRay: true }],
    // Controller models are drawn only as declared; an unknown value draws the simple ray.
    ['webxr', { hands: true, controllers: true, controllerModels: 'realistic' }, ['hand-tracking', 'tracked-sources'], { hands: true, controllers: true, handRay: false, controllerModels: 'realistic', controllerRay: true }],
    ['webxr', { hands: true, controllers: true, controllerModels: 'off' }, ['hand-tracking', 'tracked-sources'], { hands: true, controllers: true, handRay: false, controllerModels: 'off', controllerRay: false }],
    ['webxr', { hands: true, controllers: true, controllerModels: 'cdn' }, ['hand-tracking', 'tracked-sources'], { hands: true, controllers: true, handRay: false, controllerModels: 'simple', controllerRay: true }],
  ] as const) {
    g.__APP_HAND_POLICY__ = policy;
    if (declared) g.__APP_XR_INPUTS__ = declared; else delete g.__APP_XR_INPUTS__;
    const requests = setXr(['immersive-ar']);
    const runtime = new Runtime(fakeRenderer() as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false } });
    await tick();
    assert.deepEqual(runtime.xrInputs, { ...inputs, live: false, pointer: DEFAULT_POINTER_LOOK });
    await runtime.enterXR();
    assert.deepEqual(requests, [{ mode: 'immersive-ar', init: { optionalFeatures: features } }], `${policy} ${JSON.stringify(declared)}`);
    await runtime.exitXR();
  }
});

// Source: part live-input of the controller pointer plan: Input changes while a Run plays, with no new session.
test('a Run page asks for hand tracking and tracked sources even with Hands off, and Hands and Controllers turned on mid-session work at once', async (t) => {
  t.after(() => { delete g.__APP_HAND_POLICY__; delete g.__APP_XR_INPUTS__; });
  g.__APP_HAND_POLICY__ = 'webxr';
  g.__APP_XR_INPUTS__ = { hands: false, controllers: false, handRay: false, controllerModels: 'simple', live: true };
  const s = await controllerSession({ hands: { smoothing: false, prediction: false } });
  const requests = currentXr!.requests;
  assert.deepEqual(requests, [{ mode: 'immersive-vr', init: { optionalFeatures: ['hand-tracking', 'tracked-sources'] } }], 'one session, hand tracking and tracked sources optional');
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  let clicks = 0;
  button.on('click', () => clicks++);
  const pointer = { controllerModels: 'simple' as const, handRay: false, pointer: DEFAULT_POINTER_LOOK };
  const c = s.controller();
  c.aim(0.005);
  s.frame();
  c.press(0, true); s.frame(); c.press(0, false); s.frame();
  assert.equal(s.runtime.controllers.length, 0, 'Controllers off: the controller is not an input');
  assert.equal(clicks, 0);
  const h = s.hand(0.005, 0, 0.003);
  h.set(false); s.frame(); s.frame();
  assert.equal(s.runtime.currentHands.length, 0, 'Hands off: a tracked hand is not an input');
  s.runtime.applyHeadsetPointer({ ...pointer, hands: true, controllers: true });
  s.frame();
  s.frame();
  assert.equal(s.runtime.currentHands.length, 1, 'Hands on: the hand is an input in the same session');
  c.press(0, true); s.frame(); c.press(0, false); s.frame();
  assert.equal(s.runtime.controllers.length, 1, 'Controllers on: the controller is an input');
  assert.equal(clicks, 1, 'the controller trigger clicks');
  s.runtime.applyHeadsetPointer({ ...pointer, hands: false, controllers: false });
  // The hand input keeps a hand that stops arriving for a short hold before it is gone.
  for (let i = 0; i < 60; i++) s.frame();
  assert.equal(s.runtime.currentHands.length, 0, 'Hands off again releases the hand');
  assert.equal(s.runtime.controllers.length, 0, 'Controllers off again releases the controller');
  assert.equal(requests.length, 1, 'no new session was asked for');
  await s.runtime.exitXR();
});

// Source: part live-input review findings: a tap made while Controllers is off never fires, and Hands off releases a hold at once.
test('a tap made while Controllers is off does not click after it turns on, and Hands off releases a held slider within a frame', async (t) => {
  t.after(() => { delete g.__APP_HAND_POLICY__; delete g.__APP_XR_INPUTS__; });
  g.__APP_HAND_POLICY__ = 'webxr';
  g.__APP_XR_INPUTS__ = { hands: true, controllers: true, handRay: false, controllerModels: 'simple', live: true };
  const s = await controllerSession({ hands: { smoothing: false, prediction: false } });
  const pointer = { controllerModels: 'simple' as const, handRay: false, pointer: DEFAULT_POINTER_LOOK };
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  let clicks = 0;
  button.on('click', () => clicks++);
  const c = s.controller();
  c.aim(0.005); s.frame(); s.frame();
  s.runtime.applyHeadsetPointer({ ...pointer, hands: true, controllers: false });
  // A whole tap between two frames, wholly while Controllers is off, with the ray already over the button.
  for (const type of ['selectstart', 'selectend']) s.session.dispatchEvent(Object.assign(new Event(type), { inputSource: c.source }));
  s.runtime.applyHeadsetPointer({ ...pointer, hands: true, controllers: true });
  s.frame(); s.frame();
  assert.equal(clicks, 0, 'the tap made while off is gone');
  c.press(0, true); s.frame(); c.press(0, false); s.frame();
  assert.equal(clicks, 1, 'a press made while on still clicks');

  const slider = s.place(new Slider({ title: 's', value: 0.5, length: 0.15 }), 0.2);
  const h = s.hand(0.2, 0, 0.003);
  h.set(true); s.frame(); s.frame();
  const ends: string[] = [];
  for (const part of ['pinch', 'touch'] as const) (slider as unknown as Record<string, { on(fn: (e: { type: string; reason?: string }) => void): void }>)[part].on((e) => { if (e.type === 'end') ends.push(e.reason!); });
  assert.ok(s.runtime.currentHands.length === 1);
  const holders = () => ['pinch', 'touch'].map((part) => (slider as unknown as Record<string, HoldState>)[part]!.state.holder);
  assert.ok(holders().some((h) => h !== null), 'the hand holds the slider before it is switched off');
  s.runtime.applyHeadsetPointer({ ...pointer, hands: false, controllers: true });
  s.frame();
  assert.equal(s.runtime.currentHands.length, 0, 'the hand is gone on the next frame, not after the dropout grace');
  assert.deepEqual(holders(), [null, null], 'what the hand held is released on that frame');
  assert.ok(ends.length > 0, 'the hold ended');
  await s.runtime.exitXR();
});

// Source: part live-input review findings: nothing queued or held before Controllers went off acts when it turns back on.
test('a tap queued before Controllers goes off, or a button held across it, does not press after it turns back on', async (t) => {
  t.after(() => { delete g.__APP_HAND_POLICY__; delete g.__APP_XR_INPUTS__; });
  g.__APP_HAND_POLICY__ = 'webxr';
  g.__APP_XR_INPUTS__ = { hands: false, controllers: true, handRay: false, controllerModels: 'simple', live: true };
  const s = await controllerSession();
  const pointer = { controllerModels: 'simple' as const, handRay: false, pointer: DEFAULT_POINTER_LOOK };
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  let clicks = 0;
  button.on('click', () => clicks++);
  const c = s.controller();
  c.aim(0.005); s.frame(); s.frame();
  // A whole tap made while on, before the frame that would read it, then Controllers goes off and back on.
  for (const type of ['selectstart', 'selectend']) s.session.dispatchEvent(Object.assign(new Event(type), { inputSource: c.source }));
  s.runtime.applyHeadsetPointer({ ...pointer, controllers: false });
  s.frame();
  s.runtime.applyHeadsetPointer({ ...pointer, controllers: true });
  s.frame(); s.frame();
  assert.equal(clicks, 0, 'the queued tap is gone');
  // The trigger goes down while off and is still down when Controllers turns on: not a new press.
  s.runtime.applyHeadsetPointer({ ...pointer, controllers: false });
  c.press(0, true); s.frame();
  s.runtime.applyHeadsetPointer({ ...pointer, controllers: true });
  s.frame(); s.frame();
  c.press(0, false); s.frame(); s.frame();
  assert.equal(clicks, 0, 'a button already down at turn-on is not a press');
  c.press(0, true); s.frame(); c.press(0, false); s.frame();
  assert.equal(clicks, 1, 'a new press clicks');
  await s.runtime.exitXR();
});

// Source: part live-input review finding: a thumbstick held across Controllers off is not a new direction on turn-on.
test('a thumbstick held across Controllers off reads as centred until it returns, then reads again', async (t) => {
  t.after(() => { delete g.__APP_HAND_POLICY__; delete g.__APP_XR_INPUTS__; });
  g.__APP_HAND_POLICY__ = 'webxr';
  g.__APP_XR_INPUTS__ = { hands: false, controllers: true, handRay: false, controllerModels: 'simple', live: true };
  const s = await controllerSession();
  const pointer = { controllerModels: 'simple' as const, handRay: false, pointer: DEFAULT_POINTER_LOOK };
  const c = s.controller();
  const stick = () => (s.runtime as unknown as { xrControllerStates: { axes: { x: number; y: number } }[] }).xrControllerStates[0]!.axes;
  const gamepad = c.source.gamepad as { axes: number[] };
  c.aim(0.005); gamepad.axes[2] = 1; s.frame();
  assert.equal(stick().x, 1, 'a held direction reads while Controllers is on');
  s.runtime.applyHeadsetPointer({ ...pointer, controllers: false }); s.frame();
  s.runtime.applyHeadsetPointer({ ...pointer, controllers: true }); s.frame(); s.frame();
  assert.deepEqual(stick(), { x: 0, y: 0 }, 'the direction held through the switch is not read');
  gamepad.axes[2] = 0; s.frame();
  gamepad.axes[2] = -1; s.frame();
  assert.equal(stick().x, -1, 'a new deflection after it centred reads');
  await s.runtime.exitXR();
});

// Source: part live-input review finding: a controller first seen while a Run has Controllers off holds nothing that presses on turn-on.
test('a controller that appears holding its trigger while Controllers is off does not click when Controllers turns on', async (t) => {
  t.after(() => { delete g.__APP_HAND_POLICY__; delete g.__APP_XR_INPUTS__; });
  g.__APP_HAND_POLICY__ = 'webxr';
  g.__APP_XR_INPUTS__ = { hands: false, controllers: false, handRay: false, controllerModels: 'simple', live: true };
  const s = await controllerSession();
  const pointer = { controllerModels: 'simple' as const, handRay: false, pointer: DEFAULT_POINTER_LOOK };
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  let clicks = 0;
  button.on('click', () => clicks++);
  const c = s.controller();
  c.aim(0.005); c.press(0, true); c.press(4, true); s.frame();
  s.session.dispatchEvent(Object.assign(new Event('selectstart'), { inputSource: c.source }));
  s.runtime.applyHeadsetPointer({ ...pointer, controllers: true });
  s.frame(); s.frame();
  c.press(0, false); s.frame(); s.session.dispatchEvent(Object.assign(new Event('selectend'), { inputSource: c.source })); s.frame();
  assert.equal(clicks, 0, 'what the new controller already held is not a press');
  c.press(0, true); s.frame(); c.press(0, false); s.frame();
  assert.equal(clicks, 1, 'a new press clicks');
  await s.runtime.exitXR();
});

// Source: part live-input review finding: the page's poll reaches the Runtime, not only the setter.
test('a Run page applies Input the panel serves, through its own poll, with no new session', async (t) => {
  const savedFetch = g.fetch, savedLocation = g.location;
  t.after(() => { g.fetch = savedFetch; g.location = savedLocation; delete g.__APP_HAND_POLICY__; delete g.__APP_XR_INPUTS__; });
  g.__APP_HAND_POLICY__ = 'webxr';
  g.__APP_XR_INPUTS__ = { hands: false, controllers: false, handRay: false, controllerModels: 'simple', live: true };
  g.location = { href: 'https://app.local/index.html?app-panel=http%3A%2F%2F127.0.0.1%3A5173&app-project=launcher&app-preview-token=tok-1&app-preview-session=ses-1&app-preview-route=%2Fpreview%2Frun-1' };
  const body = JSON.stringify({ hands: true, controllers: true, controllerModels: 'simple', handRay: false, pointer: DEFAULT_POINTER_LOOK });
  const off = JSON.stringify({ hands: false, controllers: false, controllerModels: 'simple', handRay: false, pointer: DEFAULT_POINTER_LOOK });
  const urls: string[] = [];
  let entered = false;
  // The panel serves Input off until the session is entered, then on, for this run's own project only.
  g.fetch = async (input: unknown) => { const url = new URL(String(input)); urls.push(url.pathname + url.search); return new Response(url.pathname === '/api/headset-pointer' && ['project=launcher', 'token=tok-1', 'session=ses-1', 'route=/preview/run-1'].every((pair) => url.searchParams.get(pair.split('=')[0]!) === pair.split('=')[1]) ? (entered ? body : off) : null, { status: url.pathname === '/api/headset-pointer' ? 200 : 404 }); };
  const s = await controllerSession({ hands: { smoothing: false, prediction: false } });
  t.after(() => s.runtime.dispose());
  assert.equal(s.runtime.xrInputs.hands, false, 'Input is still off after the session is entered');
  entered = true;
  for (let i = 0; i < 300 && !s.runtime.xrInputs.hands; i++) await wait(10);
  const polled = urls.filter((u) => u.startsWith('/api/headset-pointer'));
  assert.ok(polled.length > 1, 'the poll reads with the run\'s preview token, session and route, and keeps reading after entry');
  assert.equal(s.runtime.xrInputs.hands, true);
  assert.equal(s.runtime.xrInputs.controllers, true);
  assert.equal(currentXr!.requests.length, 1, 'one session');
  await s.runtime.exitXR();
});

test('a page that is not a Run ignores Input from the live channel and asks for nothing it was not built with', async (t) => {
  t.after(() => { delete g.__APP_HAND_POLICY__; delete g.__APP_XR_INPUTS__; });
  g.__APP_HAND_POLICY__ = 'webxr';
  g.__APP_XR_INPUTS__ = { hands: false, controllers: true, handRay: false, controllerModels: 'simple' };
  const s = await controllerSession();
  assert.deepEqual(currentXr!.requests, [{ mode: 'immersive-vr', init: { optionalFeatures: [] } }]);
  s.runtime.applyHeadsetPointer({ controllerModels: 'simple', handRay: false, pointer: DEFAULT_POINTER_LOOK, hands: true, controllers: false });
  assert.equal(s.runtime.xrInputs.hands, false);
  assert.equal(s.runtime.xrInputs.controllers, true);
  await s.runtime.exitXR();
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

// ---- far pointing with tracked hands -----------------------------------------------------------

const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
type HoldState = { state: { holder: number | null; hovering: boolean; rayOver: boolean } };
const handRayPointers = (s: Awaited<ReturnType<typeof controllerSession>>) => s.runtime.interaction.rayPointers().filter((p) => p.source === 'hand-ray');

/** A headset session with the hand ray on, and a hand 30 cm in front of the panel whose ray is on. */
async function handRaySession(t: { after(fn: () => void): void }, handRay = true) {
  g.__APP_XR_INPUTS__ = { hands: true, controllers: true, handRay };
  t.after(() => { delete g.__APP_XR_INPUTS__; });
  // Unfiltered hands: a moved hand is where it was put on the next frame, whatever the frame timing.
  const s = await controllerSession({ hands: { smoothing: false, prediction: false } });
  const settle = (n = 6) => { for (let i = 0; i < n; i++) s.frame(); };
  /** A hand far from the panel, its ray on (after the resume delay). */
  const pointing = async (aimX: number, aimY = 0) => {
    const h = s.hand(aimX, aimY, 0.3);
    h.aim(aimX, aimY);
    h.set(false); settle();
    await wait(HAND_RAY.resumeS * 1000 + 20);
    settle(2);
    return h;
  };
  return { ...s, settle, pointing };
}

test('the hand ray is off by default: a far pinch does nothing and nothing is drawn', async (t) => {
  const s = await handRaySession(t, false);
  assert.equal(s.runtime.xrInputs.handRay, false);
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  let clicks = 0;
  button.on('click', () => clicks++);
  const h = await s.pointing(0.005);
  h.set(true); s.settle(3);
  h.set(false); s.settle(3);
  assert.equal(clicks, 0);
  assert.equal(handRayPointers(s).length, 0, 'no hand ray pointer');
  assert.equal(s.runtime.controllersObject.children.length, 0, 'no ray or cursor is drawn');
  await s.runtime.exitXR();
});

test('a hand ray hovers a far Button, draws a ray ending on it, and a pinch clicks it with source hand-ray', async (t) => {
  const s = await handRaySession(t);
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  const got: string[] = [];
  button.on('click', (d) => got.push(`click:${d.source}`));
  const h = await s.pointing(0.005);
  assert.equal(handRayPointers(s).length, 1);
  assert.ok(handRayPointers(s)[0].target, 'the ray hovers the button');
  assert.ok(s.runtime.controllersObject.showing, 'the ray is drawn');
  const [beam, cursor] = s.runtime.controllersObject.children;
  assert.ok(cursor.visible, 'the hit cursor sits on the button');
  const hit = handRayPointers(s)[0].hit!;
  const ray = handRayPointers(s)[0].ray;
  assert.ok(Math.abs(beam.scale.y - hit.distanceTo(ray.origin)) < 1e-6, 'the beam ends at the hit');
  h.set(true); s.settle(3);
  h.set(false); s.settle(3);
  assert.deepEqual(got, ['click:hand-ray']);
  await s.runtime.exitXR();
});

test('a hand ray drags a far Slider while pinched and stops when the pinch opens', async (t) => {
  const s = await handRaySession(t);
  const slider = s.place(new Slider({ title: 's', value: 0.5, length: 0.15 }), 0);
  const modes: string[] = [];
  slider.on('change', (d) => modes.push(String(d.source)));
  const h = await s.pointing(0);
  h.set(true); s.settle(3);
  h.aim(0.03); s.settle(2);
  assert.ok(Math.abs(slider.value - 0.7) < 1e-3, `dragged to ${slider.value}`);
  assert.ok(modes.length > 0 && modes.every((m) => m === 'hand-ray'), `change modes ${modes}`);
  h.set(false); s.settle(3);
  h.aim(-0.05); s.settle(2);
  assert.ok(Math.abs(slider.value - 0.7) < 1e-3, 'released: no further change');
  await s.runtime.exitXR();
});

test('a hand near a control switches its ray off, and touch works with no hand-ray event', async (t) => {
  const s = await handRaySession(t);
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  const got: string[] = [];
  button.on('click', (d) => got.push(`click:${d.source}`));
  const h = await s.pointing(0.005);
  assert.equal(handRayPointers(s).length, 1);
  h.moveTo(0.005, 0, 0.08); s.settle();
  assert.equal(handRayPointers(s).length, 0, 'within 0.10 m: the ray is off');
  assert.equal(s.runtime.controllersObject.showing, false, 'its ray and cursor are hidden');
  // A pinch near the control presses nothing through the ray.
  h.set(true); s.settle(3);
  h.set(false); s.settle(3);
  assert.deepEqual(got, [], 'no click through the ray');
  // Touch: the fingertip pokes through the button and back.
  h.moveTo(0.005, 0, 0.03); s.settle();
  h.moveTo(0.005, 0, -0.004); s.settle();
  h.moveTo(0.005, 0, 0.04); s.settle();
  assert.deepEqual(got, ['click:hand'], 'the button clicks by touch');
  assert.equal(handRayPointers(s).length, 0);
  await s.runtime.exitXR();
});

test('the ray stays off at 0.12 m and comes back beyond 0.13 m after 0.15 s', async (t) => {
  const s = await handRaySession(t);
  s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  const h = await s.pointing(0.005);
  h.moveTo(0.005, 0, 0.08); s.settle();
  assert.equal(handRayPointers(s).length, 0);
  h.moveTo(0.005, 0, 0.12); s.settle();
  await wait(HAND_RAY.resumeS * 1000 + 20); s.settle(2);
  assert.equal(handRayPointers(s).length, 0, 'between 0.10 and 0.13 m it stays off');
  h.moveTo(0.005, 0, 0.2); s.settle();
  assert.equal(handRayPointers(s).length, 0, 'not back at once');
  await wait(HAND_RAY.resumeS * 1000 + 20); s.settle(2);
  assert.equal(handRayPointers(s).length, 1, 'back after the delay');
  await s.runtime.exitXR();
});

test('a pinch begun near a control and carried away does not press through the ray', async (t) => {
  const s = await handRaySession(t);
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  const far = s.place(new Button({ title: 'f', shape: 'pill', text: 'Far' }), 0.15);
  let clicks = 0;
  button.on('click', () => clicks++);
  far.on('click', () => clicks++);
  const h = await s.pointing(0.155);
  h.moveTo(0.005, 0, 0.08); s.settle();
  h.set(true); s.settle(3);
  h.moveTo(0.005, 0, 0.3); s.settle();
  await wait(HAND_RAY.resumeS * 1000 + 20); s.settle(2);
  assert.equal(handRayPointers(s).length, 1, 'the ray is back');
  assert.equal((far as unknown as { poke: HoldState }).poke.state.holder, null, 'the held pinch took nothing');
  h.set(false); s.settle(3);
  assert.equal(clicks, 0);
  h.set(true); s.settle(3);
  h.set(false); s.settle(3);
  assert.equal(clicks, 1, 'a new pinch clicks the far button');
  await s.runtime.exitXR();
});

test('a hand ray drag continues when the hand comes near another control, which it does not take', async (t) => {
  const s = await handRaySession(t);
  const slider = s.place(new Slider({ title: 's', value: 0.5, length: 0.15 }), 0);
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), -0.2);
  let clicks = 0;
  button.on('click', () => clicks++);
  const h = await s.pointing(0);
  h.set(true); s.settle(3);
  const holder = (slider as unknown as { pinch: HoldState; touch: HoldState });
  const held = () => holder.pinch.state.holder ?? holder.touch.state.holder;
  const pointer = held();
  assert.ok(pointer !== null && pointer < -1, `the hand's ray holds the slider (${pointer})`);
  h.moveTo(-0.2, 0, 0.004); s.settle();
  assert.equal(held(), pointer, 'the ray keeps its hold near another control');
  assert.equal(handRayPointers(s).length, 1, 'the ray stays on while it holds');
  h.aim(0.03); s.settle(2);
  assert.ok(Math.abs(slider.value - 0.7) < 1e-3, `still dragging: ${slider.value}`);
  h.moveTo(-0.2, 0, -0.004); s.settle();
  assert.equal(clicks, 0, 'the hand takes nothing by touch while its ray holds');
  h.set(false); s.settle(3);
  assert.equal(held(), null, 'released when the pinch opens');
  await s.runtime.exitXR();
});

test('a lost hand ends its ray hold as lost, and a hand ray and a controller hold different targets', async (t) => {
  const s = await handRaySession(t);
  const left = s.place(new Slider({ title: 'l', value: 0.5, length: 0.1 }), -0.12);
  const right = s.place(new Slider({ title: 'r', value: 0.5, length: 0.1 }), 0.12);
  const h = await s.pointing(-0.12);
  h.set(true); s.settle(3);
  const c = s.controller();
  c.aim(0.12); s.frame();
  c.press(0, true); s.frame();
  c.aim(0.14); s.frame();
  h.aim(-0.1); s.settle(2);
  assert.ok(Math.abs(right.value - 0.7) < 1e-3, `the controller drags the right slider: ${right.value}`);
  assert.ok(Math.abs(left.value - 0.7) < 1e-3, `the hand's ray drags the left slider: ${left.value}`);
  const ends: string[] = [];
  for (const target of ['pinch', 'touch'] as const) (left as unknown as Record<string, { on(fn: (e: { type: string; reason?: string; source: string }) => void): void }>)[target].on((e) => { if (e.type === 'end') ends.push(`${e.source}:${e.reason}`); });
  s.remove(h.source); s.settle(2);
  assert.deepEqual(ends, ['hand-ray:lost']);
  assert.equal(handRayPointers(s).length, 0);
  assert.equal(s.runtime.controllersObject.children.length, 2, 'only the controller ray is still drawn');
  await s.runtime.exitXR();
});

// ---- controller models ------------------------------------------------------------------------

/** A headset page stamped with `controllerModels`, its model files faked in memory (made-up profile, one trigger). */
async function modelSession(t: { after(fn: () => void): void }, controllerModels: 'realistic' | 'simple' | 'off', ticks: { hands: boolean; controllers: boolean; handRay?: boolean } = { hands: true, controllers: true },
  options: ConstructorParameters<typeof Runtime>[1] = {}) {
  g.__APP_XR_INPUTS__ = { ...ticks, controllerModels };
  t.after(() => { delete g.__APP_XR_INPUTS__; });
  const s = await controllerSession(options);
  const fetched: string[] = [];
  const models = s.runtime.controllerModelsObject;
  if (models) {
    const profile = { profileId: 'maker-pad', layouts: Object.fromEntries(['left', 'right'].map((hand) => [hand, { components: { trigger: { gamepadIndices: { button: 0 },
      visualResponses: { pressed: { componentProperty: 'button', states: ['default', 'touched', 'pressed'], valueNodeProperty: 'transform', valueNodeName: 'trigger_value', minNodeName: 'trigger_min', maxNodeName: 'trigger_max' } } } } }])) };
    const files: Record<string, unknown> = { 'xr-controllers/manifest.json': { version: 1, profiles: [{ id: 'maker-pad', path: 'p', fallbacks: [], hands: ['left', 'right'] }] }, 'xr-controllers/p/profile.json': profile };
    Object.assign((models as unknown as { options: object }).options, {
      base: 'https://app.local/',
      fetchJson: async (url: string) => { fetched.push(url); const f = files[url.replace('https://app.local/', '')]; if (!f) throw new Error('HTTP 404'); return f; },
      loadModel: async () => {
        const root = new THREE.Group();
        for (const [name, y] of [['trigger_value', 0], ['trigger_min', 0], ['trigger_max', -0.01], ['body', 0]] as const) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), new THREE.MeshBasicMaterial()); m.name = name; m.position.y = y; root.add(m);
        }
        return root;
      },
    });
  }
  const settle = async () => { for (let i = 0; i < 4; i++) await tick(); s.frame(); };
  const modelController = (handedness: 'left' | 'right' = 'right') => { const c = s.controller(handedness); c.source.profiles = ['maker-pad-2', 'maker-pad']; return c; };
  return { ...s, models, fetched, settle, modelController };
}

// Source: part live-input review finding: Realistic must work after Controllers is turned on from off, in the same session.
test('realistic: a Run started with Controllers off loads and shows the model once Controllers is turned on', async (t) => {
  g.__APP_HAND_POLICY__ = 'webxr';
  t.after(() => { delete g.__APP_HAND_POLICY__; });
  const s = await modelSession(t, 'realistic', { hands: false, controllers: false, live: true } as { hands: boolean; controllers: boolean });
  assert.ok(s.models, 'a live Run keeps a models group even with Controllers off');
  const c = s.modelController();
  c.aim(0.005);
  s.frame(); await s.settle();
  assert.equal(s.models!.showing, false, 'no model while Controllers is off');
  assert.deepEqual(s.fetched, [], 'and nothing is requested');
  s.runtime.applyHeadsetPointer({ controllerModels: 'realistic', handRay: false, pointer: DEFAULT_POINTER_LOOK, controllers: true });
  s.frame(); await s.settle(); s.frame(); await s.settle();
  assert.ok(s.models!.showing, 'the model shows in the same session');
  assert.ok(s.fetched.length > 0, 'its files are requested then');
  await s.runtime.exitXR();
});

test('realistic: the model shows at the grip in the controller pass, moves its trigger and hides while a hand is tracked', async (t) => {
  const s = await modelSession(t, 'realistic');
  assert.ok(s.models, 'a realistic headset page has a models group');
  assert.equal(s.models!.parent, (s.runtime as unknown as { controllerOverlay: THREE.Scene }).controllerOverlay);
  s.frame();
  assert.deepEqual(s.fetched, [], 'nothing requested before a controller appears');
  const c = s.modelController();
  c.aim(0.005);
  s.frame(); await s.settle();
  assert.ok(s.models!.showing, 'the model is shown');
  assert.deepEqual(s.fetched, ['https://app.local/xr-controllers/manifest.json', 'https://app.local/xr-controllers/p/profile.json']);
  const root = (s.models!.children.at(-1) as THREE.Group).children[0];
  const grip = s.runtime.toScene(s.runtime.controllers[0].grip!.position);
  assert.ok(new THREE.Vector3().setFromMatrixPosition(root.matrix).distanceTo(grip) < 1e-6, 'at the grip pose');
  c.source.gamepad.buttons[0] = { pressed: true, value: 1 } as never;
  s.frame();
  assert.ok(Math.abs(root.getObjectByName('trigger_value')!.position.y - -0.01) < 1e-9, 'the trigger node moves to its maximum');
  const other = s.hand(0.3, 0.1, 0.1, 'left');
  other.set(false); s.frame(); s.frame();
  assert.ok(s.models!.showing, 'a hand on the other side leaves the model drawn');
  s.remove(other.source);
  // Put down: the controller is only tracked and its side's hand is the input.
  s.remove(c.source); s.session.trackedSources.push(c.source);
  const h = s.hand(0.3, 0.1, 0.1, 'right');
  h.set(false);
  for (let i = 0; i < 30 && s.models!.showing; i++) s.frame();
  assert.equal(s.models!.showing, false, 'a tracked hand of its own side hides the model');
  s.remove(h.source);
  for (let i = 0; i < 30 && !s.models!.showing; i++) { await new Promise((res) => setTimeout(res, 50)); s.frame(); }
  assert.ok(s.models!.showing, 'shown again without hands');
  await s.runtime.exitXR();
  assert.equal((s.models!.children.at(-1) as THREE.Group).children.length, 0, 'the session end removes the models');
});

// Quest report: turning Controller models Off during a Controllers-only Run must leave a round hit dot. Since the Pointer tab
// gave Dot its own Mode (choose-pointer-inputs), that dot shows while Dot's Mode has Controllers, and Dot at None draws none.
test('a live Controllers-only Run replaces the Realistic model and beam with a round hit dot', { timeout: 5000 }, async t => {
  const inputs = { hands: false, controllers: true, live: true };
  const s = await modelSession(t, 'realistic', inputs);
  t.after(async () => { await s.runtime.exitXR(); s.runtime.dispose(); });
  const button = s.place(new Button({ title: 'Apply', shape: 'pill', text: 'Apply' }), 0);
  let clicks = 0;
  button.on('click', () => clicks++);
  const pointer = { ...DEFAULT_POINTER_LOOK, rayDot: false };
  s.runtime.applyHeadsetPointer({ controllerModels: 'realistic', handRay: false, pointer });

  const holder = s.models?.children.at(-1);
  assert.ok(holder);
  const loaded = new Promise<THREE.Object3D>(resolve => {
    const added = ({ child }: { child: THREE.Object3D }) => { holder.removeEventListener('childadded', added); resolve(child); };
    holder.addEventListener('childadded', added);
  });
  const controller = s.modelController();
  controller.aim(0);
  s.frame();
  const model = await loaded;

  const drawn = new Set<THREE.Object3D>();
  s.renderer.render = scene => scene.traverseVisible(object => drawn.add(object));
  s.frame();
  const [beam, dot] = s.runtime.controllersObject.children;
  assert.ok(drawn.has(model) && drawn.has(beam), 'Realistic submits the model and beam to the renderer');
  assert.equal(drawn.has(dot), false, 'the beam has no dot with Ray Dot disabled');

  drawn.clear();
  s.runtime.applyHeadsetPointer({ controllerModels: 'off', handRay: false, pointer });
  s.frame();
  assert.ok(!drawn.has(model) && !drawn.has(beam), 'Off submits neither the model nor the beam');
  assert.equal(drawn.has(dot), false, 'Off with Dot at None submits no dot');
  drawn.clear();
  s.runtime.applyHeadsetPointer({ controllerModels: 'off', handRay: false, pointer: { ...pointer, rayDot: true } });
  s.frame();
  assert.ok(!drawn.has(model) && !drawn.has(beam), 'Off with a dot still submits neither the model nor the beam');
  assert.ok(dot instanceof THREE.Mesh && dot.geometry instanceof THREE.CircleGeometry && drawn.has(dot), 'Off with Dot on Controllers submits the round dot over the button');
  controller.press(0, true); s.frame();
  controller.press(0, false); s.frame();
  assert.equal(clicks, 1, 'Off changes appearance without disabling input');
  assert.equal(s.renderer.xr.getSession(), s.session, 'the session did not restart');
});

test('a ray passes through another controller\'s model to its Button', async (t) => {
  const s = await modelSession(t, 'realistic');
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  let clicks = 0;
  button.on('click', () => clicks++);
  const pointing = s.modelController('right');
  pointing.aim(0.005);
  const blocking = s.modelController('left');
  blocking.aim(0.4);
  s.frame(); await s.settle();
  // The other controller's model now sits on the pointing ray, between its origin and the Button.
  s.poses.set(blocking.source.gripSpace, refOf(0.005, 0, 0.12));
  s.frame();
  const blocker = (s.models!.children.at(-1) as THREE.Group).children.find((m) => m.visible && new THREE.Vector3().setFromMatrixPosition(m.matrix).distanceTo(s.runtime.toScene([0.005, 0, 0.12])) < 1e-6);
  assert.ok(blocker, 'a model sits on the ray');
  s.models!.updateMatrixWorld(true);
  const target = s.runtime.interaction.rayPointers().find((p) => p.target)?.target;
  assert.ok(s.models!.showing);
  assert.ok(target, 'the Button is the hit target');
  pointing.press(0, true); s.frame();
  pointing.press(0, false); s.frame();
  assert.equal(clicks, 1);
  await s.runtime.exitXR();
});

test('off: no model and no beam, the hit cursor shows and the trigger still clicks; simple draws no model', async (t) => {
  const s = await modelSession(t, 'off');
  assert.equal(s.models?.showing ?? false, false, 'no model is drawn');
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  let clicks = 0;
  button.on('click', () => clicks++);
  const c = s.controller();
  c.aim(0.005); s.frame();
  const [beam, cursor] = s.runtime.controllersObject.children;
  assert.equal(beam.visible, false, 'no beam');
  assert.ok(cursor.visible, 'the hit cursor shows');
  assert.ok(s.runtime.controllersObject.showing, 'the cursor is drawn in the controller pass');
  c.press(0, true); s.frame();
  c.press(0, false); s.frame();
  assert.equal(clicks, 1);
  await s.runtime.exitXR();
  const simple = await modelSession(t, 'simple');
  assert.equal(simple.models?.showing ?? false, false, 'simple draws no model');
  const d = simple.controller(); d.aim(0.005); simple.frame();
  assert.ok(simple.runtime.controllersObject.children[0].visible, 'simple keeps the beam');
  await simple.runtime.exitXR();
});

// XR2-929: report the active layer, not Three.js's cached request; XR2-773: set Render scale before layer creation.
test('headset Foveation applies before activation and reports only drawn projection-layer values', async t => {
  setXr(['immersive-vr']);
  const locationBefore = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'location', { configurable: true, value: new URL('http://127.0.0.1:5182/?app-panel=http%3A%2F%2F127.0.0.1%3A5181&app-project=ui-kit&app-hand-profile-run=current') });
  t.after(() => { if (locationBefore) Object.defineProperty(globalThis, 'location', locationBefore); else Reflect.deleteProperty(globalThis, 'location'); });
  const reports: Array<{ readback: NonNullable<ReturnType<Runtime['xrReadback']>>; supported: boolean }> = [];
  t.mock.method(globalThis, 'fetch', async (url: URL, init?: RequestInit) => {
    if (new URL(url).pathname !== '/api/app-rendering') return new Response(null, { status: 404 });
    if (init?.method !== 'POST') return Response.json({});
    const { foveation } = JSON.parse(String(init.body));
    if (foveation) reports.push(foveation);
    return new Response(null, { status: 204 });
  });
  const renderer = fakeRenderer();
  const runtime = new Runtime(renderer as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false }, rendering: { renderScale: 1.5, foveation: 0 } });
  t.after(() => runtime.dispose());
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const draw = () => runtime.render(scene, camera);
  const settleReports = () => new Promise<void>(resolve => setImmediate(resolve));
  await settleReports();
  await runtime.enterXR();
  const session = renderer.xr.getSession()!;
  assert.deepEqual(renderer.xr.scaleCalls, [{ value: 1.5, afterSession: false }]);
  assert.equal(session.layer.fixedFoveation, 0, 'startup applies before the layer appears in renderState');
  draw(); await settleReports();
  assert.deepEqual(reports, [], 'a pending layer is not reported as unsupported');
  session.activateLayer();
  assert.equal(runtime.xrReadback(), null, 'activation alone is not a draw');
  draw(); await settleReports();
  assert.deepEqual(reports.at(-1), { supported: true, readback: {
    contextAntialias: false, layer: 'projection', width: 3360, height: 1760, foveation: 0, foveationSupported: true,
    framebufferScale: 1.5, multisampledRenderToTexture: false, chosen: { antialias: 'auto', renderScale: 1.5, foveation: 0 },
  } });

  runtime.setRendering({ foveation: 1 }); await settleReports();
  assert.equal(session.layer.fixedFoveation, 1);
  assert.equal(reports.at(-1)?.readback.chosen.foveation, 0, 'a live choice is not reported before drawing');
  session.layer.fixedFoveation = 0.75;
  draw(); await settleReports();
  assert.equal(reports.at(-1)?.readback.chosen.foveation, 1);
  assert.equal(reports.at(-1)?.readback.foveation, 0.75, 'use the browser value even when it differs from the choice');
  runtime.setRendering({ foveation: 0 });
  draw(); await settleReports();
  assert.equal(reports.at(-1)?.readback.foveation, 0);
  await runtime.exitXR();
  assert.equal(runtime.xrReadback(), null);

  runtime.setRendering({ foveation: 1 });
  await runtime.enterXR();
  const fresh = renderer.xr.getSession()!;
  assert.equal(runtime.xrReadback(), null, 'a fresh session does not reuse the previous frame');
  fresh.activateLayer(); draw(); await settleReports();
  assert.equal(reports.at(-1)?.readback.foveation, 1);
});

// XR2-929: an active layer can have no fixed foveation, even if the API exposes a nullable property.
test('base layers report their own foveation when supported and no value otherwise', async t => {
  setXr(['immersive-vr']);
  const renderer = fakeRenderer();
  const runtime = new Runtime(renderer as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false }, rendering: { foveation: 0 } });
  t.after(() => runtime.dispose());
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  await new Promise<void>(resolve => setImmediate(resolve));
  for (const [layer, expected] of [
    [{ framebufferWidth: 3200, framebufferHeight: 1600, fixedFoveation: 1 }, 0],
    [{ framebufferWidth: 3200, framebufferHeight: 1600, fixedFoveation: null }, null],
    [{ framebufferWidth: 3200, framebufferHeight: 1600 }, null],
  ] as const) {
    const session = new FakeSession({ ...layer });
    currentXr!.requestSession = async () => session;
    await runtime.enterXR();
    session.activateLayer();
    runtime.render(scene, camera);
    const r = runtime.xrReadback()!;
    assert.deepEqual([r.layer, r.width, r.height, r.foveationSupported, r.foveation], ['base', 3200, 1600, expected !== null, expected]);
    assert.equal(session.layer.fixedFoveation, expected ?? ('fixedFoveation' in layer ? null : undefined));
    await runtime.exitXR();
  }
});

// Headset Mode (VR or MR): the panel stamps `mode` into the page's declared inputs; a page without it keeps its own xr.mode.
test('a managed page asks for the session its saved Mode names and draws for the one the browser accepts', async t => {
  t.after(() => { delete g.__APP_HAND_POLICY__; delete g.__APP_XR_INPUTS__; });
  g.__APP_HAND_POLICY__ = 'webxr';
  const room = new THREE.Color('#123456');
  for (const [mode, supported, accepted, background, alpha] of [
    ['vr', ['immersive-ar', 'immersive-vr'], 'immersive-vr', true, 1],
    ['mr', ['immersive-ar', 'immersive-vr'], 'immersive-ar', false, 0],
    ['mr', ['immersive-vr'], 'immersive-vr', true, 1],
  ] as const) {
    g.__APP_XR_INPUTS__ = { hands: true, controllers: true, mode };
    const requests = setXr([...supported]), renderer = fakeRenderer();
    const runtime = new Runtime(renderer as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false } });
    await tick();
    await runtime.enterXR();
    assert.deepEqual(requests.map(r => r.mode), [accepted], `${mode} with ${supported.join(' + ')}`);
    const scene = new THREE.Scene();
    scene.background = room;
    runtime.render(scene, new THREE.PerspectiveCamera());
    const drawn = renderer.rendered.at(-1)!;
    assert.equal(drawn.background === room, background, `${mode}: the app background is drawn only when VR was accepted`);
    assert.equal(drawn.clearAlpha, alpha);
    assert.equal(scene.background, room, 'the background is back after the frame');
    assert.equal(renderer.getClearAlpha(), 1);
    await runtime.exitXR(); runtime.dispose();
  }
});

test('a page without a stamped Mode keeps the app\'s own xr.mode, and a stamped Mode wins over it', async t => {
  t.after(() => { delete g.__APP_HAND_POLICY__; delete g.__APP_XR_INPUTS__; });
  delete g.__APP_XR_INPUTS__;
  setXr(['immersive-ar', 'immersive-vr']);
  const own = new Runtime(fakeRenderer() as unknown as THREE.WebGLRenderer, { pointer: false, xr: { mode: 'immersive-vr', button: false } });
  await tick();
  assert.equal(own.xrMode, 'immersive-vr');
  assert.equal(own.xrInputs.mode, undefined);
  g.__APP_HAND_POLICY__ = 'webxr'; g.__APP_XR_INPUTS__ = { hands: true, controllers: true, mode: 'mr' };
  const managed = new Runtime(fakeRenderer() as unknown as THREE.WebGLRenderer, { pointer: false, xr: { mode: 'immersive-vr', button: false } });
  await tick();
  assert.equal(managed.xrMode, 'immersive-ar');
  own.dispose(); managed.dispose();
});

test('a refused MR session is not retried as VR', async t => {
  t.after(() => { delete g.__APP_HAND_POLICY__; delete g.__APP_XR_INPUTS__; });
  g.__APP_HAND_POLICY__ = 'webxr'; g.__APP_XR_INPUTS__ = { hands: true, controllers: true, mode: 'mr' };
  const requests = setXr(['immersive-ar', 'immersive-vr']);
  currentXr!.requestSession = async (mode: XrMode, init: unknown) => { requests.push({ mode, init }); throw new Error('NotAllowedError'); };
  const runtime = new Runtime(fakeRenderer() as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false } });
  await tick();
  const doc = globalThis.document as unknown as { dispatchEvent?: (event: CustomEvent) => boolean };
  doc.dispatchEvent = event => { event.detail.notice = { remove() {} }; return true; };
  t.after(() => { delete doc.dispatchEvent; });
  await assert.rejects(() => runtime.enterXR(), /NotAllowedError/);
  assert.deepEqual(requests.map(r => r.mode), ['immersive-ar'], 'one request: a refusal is shown, never answered with another session');
  assert.equal(runtime.presenting, false);
  runtime.dispose();
});

test('a managed headset page tells the panel when MR fell back to VR and when MR is active', async t => {
  t.after(() => { delete g.__APP_HAND_POLICY__; delete g.__APP_XR_INPUTS__; });
  g.__APP_HAND_POLICY__ = 'webxr';
  const documentBefore = globalThis.document, fetchBefore = globalThis.fetch;
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window'), priorLocation = Object.getOwnPropertyDescriptor(globalThis, 'location');
  const win = Object.assign(new EventTarget(), { innerWidth: 1280, innerHeight: 720 });
  Object.assign(win, { top: win });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: win });
  const button = Object.assign(new EventTarget(), { style: { display: '' }, dataset: {}, textContent: '', remove() {} });
  globalThis.document = Object.assign(new EventTarget(), documentBefore, { createElement: (tag: string) => tag === 'button' ? button : documentBefore.createElement(tag),
    body: { ...documentBefore.body, append() {}, appendChild() {} } }) as unknown as Document;
  const token = '30ef5ae7-6aa6-4d7d-8830-c87d26b59458';
  Object.defineProperty(globalThis, 'location', { configurable: true, value: new URL(`http://127.0.0.1:5182/?app-immersive-run=${token}&app-headset-entry=manual&app-preview-panel=http://127.0.0.1:5181`) });
  const stages: string[] = [];
  globalThis.fetch = async (_target, options) => {
    const { stage } = JSON.parse(String(options?.body));
    if (stage !== 'lease') stages.push(stage);
    return new Response(null, { status: 204 });
  };
  try {
    for (const [supported, expected] of [[['immersive-vr'], 'mr-fallback'], [['immersive-ar', 'immersive-vr'], 'mr-active']] as const) {
      stages.length = 0;
      g.__APP_XR_INPUTS__ = { hands: true, controllers: true, mode: 'mr' };
      setXr([...supported]);
      const runtime = new Runtime(fakeRenderer() as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false } });
      for (let i = 0; i < 6; i++) await tick();
      assert.deepEqual(stages, ['loaded', expected]);
      runtime.dispose();
      await tick();
    }
    stages.length = 0;
    g.__APP_XR_INPUTS__ = { hands: true, controllers: true, mode: 'vr' };
    setXr(['immersive-ar', 'immersive-vr']);
    const vr = new Runtime(fakeRenderer() as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false } });
    for (let i = 0; i < 6; i++) await tick();
    assert.deepEqual(stages, ['loaded'], 'a chosen VR is not a fallback and reports nothing');
    vr.dispose();
  } finally {
    await tick();
    Reflect.deleteProperty(globalThis, 'location');
    if (priorLocation) Object.defineProperty(globalThis, 'location', priorLocation);
    if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow); else Reflect.deleteProperty(globalThis, 'window');
    globalThis.fetch = fetchBefore; globalThis.document = documentBefore;
  }
});

// ---- hands and controllers ticked together ----------------------------------------------------
// XR2-763 part c-hands-and-controllers: "The two ticks in Display > Input decide what works".

const holderOf = (slider: object) => (slider as unknown as { pinch: { state: { holder: number | null } } }).pinch.state.holder;
const shownModels = (models: THREE.Group) => (models.children.at(-1) as THREE.Group).children.filter(m => m.visible).length;

for (const [hands, controllers] of [[true, false], [false, true], [true, true]] as const) {
  for (const controllerModels of ['realistic', 'simple', 'off'] as const) {
    const name = `${hands && controllers ? 'both' : hands ? 'hands only' : 'controllers only'} with ${controllerModels}: only the ticked inputs work, are drawn and are asked for`;
    test(name, async t => {
      const s = await modelSession(t, controllerModels, { hands, controllers });
      const left = s.place(new Slider({ title: 'l', value: 0.5, length: 0.1 }), -0.12);
      const right = s.place(new Slider({ title: 'r', value: 0.5, length: 0.1 }), 0.12);
      const h = s.hand(-0.12, 0, 0.02);
      h.set(false); s.frame(); s.frame();
      h.set(true); s.frame(); s.frame();
      const c = s.modelController('right');
      c.aim(0.12); s.frame();
      c.press(0, true); s.frame();
      c.aim(0.14); s.frame();
      await s.settle();
      assert.equal(holderOf(left) !== null, hands, 'a hand touches the left slider only with Hands ticked');
      assert.equal(Math.abs(right.value - 0.7) < 1e-3, controllers, 'the controller drags the right slider only with Controllers ticked');
      assert.equal(s.runtime.currentHands.length, hands ? 1 : 0);
      assert.equal(s.runtime.controllers.length, controllers ? 1 : 0);
      assert.equal(s.runtime.controllersObject.showing, controllers, 'the controller ray is drawn only with Controllers ticked');
      const requested = (currentXr!.requests.at(-1)!.init as { optionalFeatures: string[] }).optionalFeatures;
      assert.deepEqual(requested, hands && controllers ? ['hand-tracking', 'tracked-sources'] : hands ? ['hand-tracking'] : []);
      const models = controllerModels === 'realistic' && controllers;
      assert.equal(!!s.models?.showing, models, 'a model is drawn only for Realistic with Controllers ticked');
      assert.deepEqual(s.fetched.length > 0, models, 'no model file is requested for Simple ray, Off or without Controllers');
      await s.runtime.exitXR();
    });
  }
}

test('a hand without joints is not a controller: no ray, no click, no model, and a real controller still works', async t => {
  const s = await modelSession(t, 'realistic');
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  let clicks = 0;
  button.on('click', () => clicks++);
  const ghost = { handedness: 'left', targetRayMode: 'tracked-pointer', targetRaySpace: {}, gripSpace: {}, profiles: ['generic-hand-select', 'generic-hand'], hand: null,
    gamepad: { mapping: 'xr-standard', buttons: [{ pressed: true }, { pressed: false }], axes: [0, 0, 0, 0] } };
  s.session.inputSources.push(ghost);
  s.poses.set(ghost.targetRaySpace, refOf(0.005, 0, 0.25)); s.poses.set(ghost.gripSpace, refOf(0.005, 0, 0.3));
  s.session.dispatchEvent(Object.assign(new Event('selectstart'), { inputSource: ghost }));
  s.frame(); await s.settle();
  s.session.dispatchEvent(Object.assign(new Event('selectend'), { inputSource: ghost }));
  s.frame();
  assert.equal(s.runtime.controllers.length, 0);
  assert.equal(s.runtime.currentHands.length, 0);
  assert.equal(s.runtime.interaction.rayPointers().length, 0);
  assert.equal(s.models!.showing, false);
  assert.deepEqual(s.fetched, [], 'nothing is loaded for it');
  assert.equal(clicks, 0);
  const real = s.modelController('right');
  real.aim(0.005); s.frame();
  real.press(0, true); s.frame();
  real.press(0, false); s.frame();
  assert.equal(clicks, 1);
  await s.runtime.exitXR();
});

test('a hand drawn next to a controller on the other side leaves that controller drawn; its own side hides it', async t => {
  const s = await modelSession(t, 'realistic');
  const left = s.modelController('left'), right = s.modelController('right');
  left.aim(-0.1); right.aim(0.1);
  s.frame(); await s.settle(); await s.settle();
  assert.equal(shownModels(s.models!), 2, 'both controllers are drawn');
  // The left controller is put down: only tracked, and the left hand is that side's input.
  s.remove(left.source); s.session.trackedSources.push(left.source);
  const h = s.hand(-0.3, 0.1, 0.1, 'left');
  h.set(false);
  for (let i = 0; i < 30 && shownModels(s.models!) > 1; i++) s.frame();
  assert.equal(shownModels(s.models!), 1, 'the left hand hides only the left controller');
  s.remove(h.source);
  for (let i = 0; i < 40 && shownModels(s.models!) < 2; i++) { await wait(50); s.frame(); }
  assert.equal(shownModels(s.models!), 2, 'drawn again once the hand is gone');
  await s.runtime.exitXR();
});

// Source: Quest report (UI Kit in MR, Realistic, Hand ray on): a held controller showed no model, the hand skeleton was drawn
// over it and two rays left that hand. Meta's browser keeps the hand around a held controller in trackedSources.
test('a held controller hides its own hand, hand ray and touch and shows its model; the other hand stays; put down, the hand returns', async t => {
  const s = await modelSession(t, 'realistic', { hands: true, controllers: true, handRay: true }, { hands: { smoothing: false, prediction: false } });
  const button = s.place(new Button({ title: 'b', shape: 'pill', text: 'Go' }), 0);
  const got: string[] = [];
  button.on('click', (d) => got.push(`click:${d.source}`));
  const sides = () => s.runtime.currentHands.map(h => h.handedness).sort();
  const settle = (n = 6) => { for (let i = 0; i < n; i++) s.frame(); };
  // Both controllers lie on the table: each hand is its side's input and each controller is only tracked.
  const leftPad = s.modelController('left'), pad = s.modelController('right');
  for (const c of [leftPad, pad]) { s.remove(c.source); s.session.trackedSources.push(c.source); }
  leftPad.aim(-0.2); pad.aim(0.005);
  const left = s.hand(-0.2, 0.1, 0.3, 'left'), right = s.hand(0.005, 0, 0.3, 'right');
  left.aim(-0.2, 0.1); right.aim(0.005);
  left.set(false); right.set(false);
  s.frame(); await s.settle(); await s.settle();
  await wait(HAND_RAY.resumeS * 1000 + 20); settle(2);
  assert.deepEqual(sides(), ['left', 'right'], 'controllers lying down hide no hand');
  assert.equal(handRayPointers(s).length, 2, 'both hands point');
  assert.equal(shownModels(s.models!), 0, 'a controller lying down is not drawn under its own hand');
  // Picked up in the right hand: the controller is the right input and the hand around it is only tracked.
  s.remove(right.source); s.session.trackedSources.splice(s.session.trackedSources.indexOf(pad.source), 1, right.source); s.session.inputSources.push(pad.source);
  s.frame();
  assert.deepEqual(sides(), ['left'], 'the holding hand is not drawn from the first frame');
  assert.equal(handRayPointers(s).length, 1, 'only the free hand points');
  assert.equal(shownModels(s.models!), 1, 'the held controller is drawn');
  // One press: the hand around the controller pinches with its ray on the Button while the trigger clicks it.
  right.set(true); pad.press(0, true); settle(3);
  right.set(false); pad.press(0, false); settle(3);
  assert.deepEqual(got, ['click:controller'], 'one press is one click');
  // The holding hand's fingertip pokes through the Button: no touch.
  right.moveTo(0.005, 0, 0.03); settle();
  right.moveTo(0.005, 0, -0.004); settle();
  right.moveTo(0.005, 0, 0.04); settle();
  assert.deepEqual(got, ['click:controller'], 'the holding hand touches nothing');
  // Put down: the controller is only tracked again and the hand is the input; it comes back and hides the controller.
  right.moveTo(0.005, 0, 0.3);
  s.remove(pad.source); s.session.trackedSources.splice(s.session.trackedSources.indexOf(right.source), 1, pad.source); s.session.inputSources.push(right.source);
  for (let i = 0; i < 30 && sides().length < 2; i++) s.frame();
  assert.deepEqual(sides(), ['left', 'right'], 'the hand comes back');
  assert.equal(shownModels(s.models!), 0, 'and the controller it put down is not drawn under it');
  await s.runtime.exitXR();
});

test('with Hands only, a controller held in the hand leaves that hand drawn', async t => {
  const s = await modelSession(t, 'realistic', { hands: true, controllers: false });
  const pad = s.controller('right'); pad.aim(0.005);
  const right = s.hand(0.005, 0, 0.3, 'right');
  s.remove(right.source); s.session.trackedSources.push(right.source);
  right.set(false); s.frame(); s.frame();
  assert.deepEqual(s.runtime.currentHands.map(h => h.handedness), ['right']);
  await s.runtime.exitXR();
});

test('a controller put down is only a position, and picked up it works again; its hold ends as lost without a settings change', async t => {
  const s = await modelSession(t, 'realistic');
  const slider = s.place(new Slider({ title: 's', value: 0.5, length: 0.15 }), 0);
  const c = s.modelController('right');
  c.aim(0); s.frame(); await s.settle();
  c.press(0, true); s.frame();
  const ends: string[] = [];
  for (const target of ['pinch', 'touch'] as const) (slider as unknown as Record<string, { on(fn: (e: { type: string; reason?: string }) => void): void }>)[target].on(e => { if (e.type === 'end') ends.push(e.reason!); });
  const inputsBefore = JSON.stringify(s.runtime.xrInputs);
  const id = s.runtime.controllers[0].id;
  s.remove(c.source); s.session.trackedSources.push(c.source);
  s.frame();
  assert.deepEqual(ends, ['lost']);
  assert.deepEqual(s.runtime.controllers.map(x => [x.id, x.active, x.ray]), [[id, false, null]]);
  assert.equal(s.runtime.interaction.rayPointers().filter(p => p.source === 'controller').length, 0);
  assert.equal(s.runtime.controllersObject.showing, false, 'its ray is gone');
  assert.ok(s.models!.showing, 'its model stays at its position');
  c.press(0, true); c.aim(0.05); s.frame(); s.frame();
  assert.equal(slider.value, 0.5, 'a tracked but inactive controller never clicks or points');
  assert.equal(s.runtime.interaction.rayPointers().filter(p => p.source === 'controller').length, 0);
  s.session.trackedSources.splice(0); s.session.inputSources.push(c.source);
  c.press(0, false); c.aim(0); s.frame();
  c.press(0, true); s.frame();
  c.aim(-0.03); s.frame();
  assert.ok(Math.abs(slider.value - 0.3) < 1e-3, `picked up: it drags again (${slider.value})`);
  assert.equal(JSON.stringify(s.runtime.xrInputs), inputsBefore, 'the settings are unchanged');
  await s.runtime.exitXR();
});

test('a hand that loses its joints ends its hold as lost and does not turn into a controller', async t => {
  const s = await modelSession(t, 'simple');
  const slider = s.place(new Slider({ title: 's', value: 0.5, length: 0.15 }), 0);
  const h = s.hand(0, 0, 0.02, 'right');
  h.set(false); s.frame(); s.frame();
  h.set(true); s.frame(); s.frame();
  assert.ok(holderOf(slider) !== null, 'the hand holds the slider');
  const ends: string[] = [];
  for (const target of ['pinch', 'touch'] as const) (slider as unknown as Record<string, { on(fn: (e: { type: string; reason?: string }) => void): void }>)[target].on(e => { if (e.type === 'end') ends.push(e.reason!); });
  for (const name of XR_JOINTS) s.poses.delete(h.source.hand.get(name) as object);
  (h.source as { profiles?: string[] }).profiles = ['generic-hand'];
  for (let i = 0; i < 40 && !ends.length; i++) { await wait(50); s.frame(); }
  assert.deepEqual(ends, ['lost']);
  assert.equal(s.runtime.currentHands.length, 0);
  assert.equal(s.runtime.controllers.length, 0, 'the hand is not read as a controller');
  await s.runtime.exitXR();
});

test('a managed session tells the panel how many hands, active controllers and only-tracked controllers it has, when that changes', async t => {
  const s = await modelSession(t, 'simple');
  const reports: string[] = [];
  (s.runtime as unknown as { immersiveRun: object }).immersiveRun = { usable: () => true, report: (stage: string) => reports.push(stage), frame() {}, exited() {}, dispose() {} };
  s.frame(); s.frame();
  assert.deepEqual(reports, ['inputs:0:0:0'], 'sent once, not each frame');
  const c = s.controller('right'); c.aim(0); s.frame(); s.frame();
  const idle = s.controller('left'); s.remove(idle.source); s.session.trackedSources.push(idle.source);
  s.frame();
  const h = s.hand(-0.3, 0.1, 0.1, 'left'); h.set(false); s.frame(); s.frame();
  assert.deepEqual(reports, ['inputs:0:0:0', 'inputs:0:1:0', 'inputs:0:1:1', 'inputs:1:1:1']);
  await s.runtime.exitXR();
});

test('Browser video layout follows stereo and is unavailable in an immersive session', async () => {
  setXr(['immersive-ar']);
  const renderer = fakeRenderer(), canvas = Object.assign(renderer.domElement, { dataset: {} as Record<string, string> });
  const runtime = new Runtime(renderer as unknown as THREE.WebGLRenderer, { pointer: false, xr: { button: false } });
  try {
    assert.equal(canvas.dataset.previewVideoLayout, 'mono');
    runtime.setStereo(true); assert.equal(canvas.dataset.previewVideoLayout, 'stereo');
    await tick();
    const layer = (runtime as unknown as { xrLayer: { start(session: unknown): Promise<unknown> } }).xrLayer;
    const start = layer.start.bind(layer); let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    layer.start = async session => { await gate; return start(session); };
    const entering = runtime.enterXR(); await tick();
    assert.equal(canvas.dataset.previewVideoLayout, 'unavailable', 'the transition is unavailable before the XR renderer binds');
    release(); await entering; assert.equal(canvas.dataset.previewVideoLayout, 'unavailable');
    await runtime.exitXR(); assert.equal(canvas.dataset.previewVideoLayout, 'stereo');
    runtime.setStereo(false); assert.equal(canvas.dataset.previewVideoLayout, 'mono');
  } finally { runtime.dispose(); }
  assert.equal(canvas.dataset.previewVideoLayout, undefined);
});
