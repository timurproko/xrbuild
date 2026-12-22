// Intent (the task "Let an app draw with three.js WebGPURenderer"): an app opts in with `renderer: 'webgpu'`, every other app keeps
// WebGLRenderer; one console line names the renderer, backend and adapter; stereo eyes and over-scene layers work without a
// mid-draw depth clear. The renderers are recording stand-ins: a real WebGPURenderer needs a GPU (checked live in Chrome).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { addDrawLayer } from '../src/draw-layers.ts';
import { SceneCloseConfirmation } from '../src/debug-close-confirmation.ts';
import { clearOverlayDepth, StereoRenderer } from '../src/stereo.ts';
import { HANDS_LAYER, CURSOR_LAYER, Runtime } from '../src/index.ts';
import { describeRenderer, formatRendererReport, needsInit, rendererBackend, resolveRendererKind, wantsWebGL2, type AppRenderer } from '../src/renderer-choice.ts';
import { renderingChoiceErrors, renderingFromLaunch, renderingLaunchParameters, resolveRendering } from '../src/rendering-settings.ts';

const display = { widthM: 0.6, heightM: 0.34, tiltRad: 0, pixelsW: 1600, pixelsH: 900 };
const eyes: { left: [number, number, number]; right: [number, number, number] } = { left: [-0.03, 0, 0.6], right: [0.03, 0, 0.6] };

/** A renderer that records, for every render, which meshes were visible and whether it would clear the whole canvas. */
function recordingRenderer(webgpu: boolean, backend: 'webgpu' | 'webgl2' = 'webgpu') {
  const log: string[] = [];
  const renderer = {
    isWebGPURenderer: webgpu || undefined, autoClear: true, initialized: true,
    backend: webgpu ? (backend === 'webgpu' ? { isWebGPUBackend: true } : { isWebGLBackend: true }) : undefined,
    setPixelRatio() {}, setSize() {}, setScissorTest() {},
    setViewport(x: number) { log.push(`viewport:${x}`); }, setScissor() {},
    clearDepth() { log.push('clearDepth'); },
    state: { buffers: { depth: { setMask() {} } } },
    render(scene: THREE.Scene, _camera: THREE.Camera) {
      const shown: string[] = [];
      scene.traverseVisible(o => { if ((o as THREE.Mesh).isMesh) shown.push(o.name); });
      log.push(`render[${shown.join(',')}]${this.autoClear ? ' clear' : ''}`);
    },
  };
  return { renderer: renderer as unknown as AppRenderer, log };
}

function sceneWith(names: string[]) {
  const scene = new THREE.Scene();
  const meshes = names.map(name => { const m = new THREE.Mesh(); m.name = name; scene.add(m); return m; });
  return { scene, meshes };
}

test('an app opts into WebGPU in code, a development launch parameter forces it, everything else stays WebGL', () => {
  assert.equal(resolveRendererKind(undefined, ''), 'webgl');
  assert.equal(resolveRendererKind('webgl', ''), 'webgl');
  assert.equal(resolveRendererKind('webgpu', ''), 'webgpu');
  assert.equal(resolveRendererKind(undefined, '?app-renderer=webgpu'), 'webgpu');
  assert.equal(resolveRendererKind(undefined, '?xrb-renderer=webgpu'), 'webgpu', 'the historical launch namespace works too');
  assert.equal(resolveRendererKind('webgpu', '?app-renderer=webgl'), 'webgpu', 'the parameter never takes WebGPU away from an app that asked for it');
});

test('Backend is Auto or WebGL 2, travels as app-backend', () => {
  assert.deepEqual(renderingChoiceErrors({ backend: 'webgl' }), []);
  assert.deepEqual(renderingChoiceErrors({ backend: 'webgpu' }).map(e => e.field), ['rendering.backend']);
  assert.deepEqual(renderingLaunchParameters({ backend: 'webgl' }), [['app-backend', 'webgl']]);
  assert.deepEqual(renderingFromLaunch(name => name === 'app-backend' ? 'webgl' : null), { backend: 'webgl' });
  assert.equal(resolveRendering({}).backend, 'auto');
  assert.equal(resolveRendering({ backend: 'webgl' }).backend, 'webgl');
});

test('a headset browser asks for the WebGL 2 backend, a PC host or a browser without a session does not', async () => {
  const page = globalThis as { location?: { search: string }; __APP_HOST__?: unknown; navigator?: unknown };
  const saved = { location: page.location, host: page.__APP_HOST__, navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator') };
  const setNavigator = (value: unknown) => Object.defineProperty(globalThis, 'navigator', { value, configurable: true });
  const headset = { xr: { isSessionSupported: async (mode: string) => mode === 'immersive-vr' } };
  try {
    page.location = { search: '' };
    setNavigator({});
    assert.equal(await wantsWebGL2({}), false, 'no WebXR: Auto keeps WebGPU');
    setNavigator(headset);
    assert.equal(await wantsWebGL2({}), true, 'a headset browser offers an immersive session');
    page.__APP_HOST__ = { stereo: true };
    assert.equal(await wantsWebGL2({}), false, 'a PC host with a headset attached still draws on its own screen with WebGPU');
    delete page.__APP_HOST__;
    page.location = { search: '?app-backend=webgl' };
    setNavigator({});
    assert.equal(await wantsWebGL2({}), true, 'Backend WebGL 2');
    page.location = { search: '?app-backend=auto' };
    assert.equal(await wantsWebGL2({}), false);
  } finally {
    page.location = saved.location;
    if (saved.host) page.__APP_HOST__ = saved.host;
    if (saved.navigator) Object.defineProperty(globalThis, 'navigator', saved.navigator); else delete page.navigator;
  }
});

test('the render line names the renderer, the backend and the adapter for both WebGPU backends', () => {
  const webgpu = { isWebGPURenderer: true, backend: { isWebGPUBackend: true, device: { adapterInfo: { vendor: 'nvidia', architecture: 'ada', device: '', description: 'NVIDIA GeForce RTX 4070' } } } } as unknown as AppRenderer;
  assert.equal(formatRendererReport(describeRenderer(webgpu)), '[render] renderer webgpu, backend webgpu, adapter nvidia ada NVIDIA GeForce RTX 4070');
  const gl = { RENDERER: 7, getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 9 }), getParameter: (name: number) => name === 9 ? 'ANGLE (NVIDIA, Direct3D11)' : 'WebKit WebGL' };
  const fallback = { isWebGPURenderer: true, backend: { isWebGLBackend: true, gl } } as unknown as AppRenderer;
  assert.equal(formatRendererReport(describeRenderer(fallback)), '[render] renderer webgpu, backend webgl2, adapter ANGLE (NVIDIA, Direct3D11)');
  assert.equal(rendererBackend(fallback), 'webgl2');
  assert.equal(rendererBackend(webgpu), 'webgpu');
});

test('a WebGPURenderer waits for init(); a WebGLRenderer never does', () => {
  assert.equal(needsInit({ isWebGPURenderer: true, initialized: false } as unknown as AppRenderer), true);
  assert.equal(needsInit({ isWebGPURenderer: true, initialized: true } as unknown as AppRenderer), false);
  assert.equal(needsInit({ isWebGLRenderer: true } as unknown as AppRenderer), false);
});

test('a WebGPU eye draw does not clear in the middle of a draw, so the overlay depth clear does nothing there but works on WebGL', () => {
  const gpu = recordingRenderer(true), gl = recordingRenderer(false);
  const masks: string[] = [];
  (gl.renderer as unknown as { state: { buffers: { depth: { setMask(v: boolean): void } } } }).state.buffers.depth.setMask = v => masks.push(`mask:${v}`);
  clearOverlayDepth(gpu.renderer);
  clearOverlayDepth(gl.renderer);
  assert.deepEqual(gpu.log, []);
  assert.deepEqual(gl.log, ['clearDepth']);
  assert.deepEqual(masks, ['mask:true']);
});

test('on WebGPU the hands and the cursor draw as layers after the scene, depth cleared before each, in order', () => {
  const { renderer, log } = recordingRenderer(true);
  const { scene, meshes: [wall, hands, cursor] } = sceneWith(['wall', 'hands', 'cursor']);
  const view = new StereoRenderer(renderer, display, false, { width: 800, height: 450 });
  view.builtInLayers = () => [{ root: cursor, order: CURSOR_LAYER }, { root: hands, order: HANDS_LAYER }];
  view.render(scene, new THREE.PerspectiveCamera(), eyes);
  assert.deepEqual(log.filter(l => !l.startsWith('viewport')), ['render[wall] clear', 'clearDepth', 'render[hands]', 'clearDepth', 'render[cursor]']);
  assert.ok(wall.visible && hands.visible && cursor.visible, 'every object is visible again after the draw');
});

test('on WebGL the runtime keeps its own overlays inside the scene draw', () => {
  const { renderer, log } = recordingRenderer(false);
  const { scene, meshes: [, hands] } = sceneWith(['wall', 'hands']);
  const view = new StereoRenderer(renderer, display, false, { width: 800, height: 450 });
  view.builtInLayers = () => [{ root: hands, order: HANDS_LAYER }];
  view.render(scene, new THREE.PerspectiveCamera(), eyes);
  assert.deepEqual(log.filter(l => !l.startsWith('viewport')), ['render[wall,hands] clear']);
});

test('a layer an app registers draws over the scene on both renderers, and stops when removed', () => {
  for (const webgpu of [false, true]) {
    const { renderer, log } = recordingRenderer(webgpu);
    const { scene, meshes: [, label] } = sceneWith(['wall', 'label']);
    const remove = addDrawLayer(label, 5);
    const view = new StereoRenderer(renderer, display, false, { width: 800, height: 450 });
    view.render(scene, new THREE.PerspectiveCamera(), eyes);
    assert.deepEqual(log.filter(l => !l.startsWith('viewport')), ['render[wall] clear', 'clearDepth', 'render[label]'], webgpu ? 'WebGPU' : 'WebGL');
    remove();
    log.length = 0;
    view.render(scene, new THREE.PerspectiveCamera(), eyes);
    assert.deepEqual(log.filter(l => !l.startsWith('viewport')), ['render[wall,label] clear'], 'removed layer');
  }
});

test('side by side, the right eye of a WebGPU canvas must not clear the left eye, and each eye keeps its own viewport', () => {
  const { renderer, log } = recordingRenderer(true);
  const { scene } = sceneWith(['wall']);
  const view = new StereoRenderer(renderer, display, true, { width: 800, height: 450 });
  view.render(scene, new THREE.PerspectiveCamera(), eyes);
  assert.deepEqual(log, ['viewport:0', 'render[wall] clear', 'viewport:800', 'render[wall]', 'viewport:0']);
  assert.equal(renderer.autoClear, true, 'the app\'s autoClear is restored');
});

test('side by side on WebGL both eyes clear as before', () => {
  const { renderer, log } = recordingRenderer(false);
  const { scene } = sceneWith(['wall']);
  new StereoRenderer(renderer, display, true, { width: 800, height: 450 }).render(scene, new THREE.PerspectiveCamera(), eyes);
  assert.deepEqual(log, ['viewport:0', 'render[wall] clear', 'viewport:800', 'render[wall] clear', 'viewport:0']);
});

test('side by side on the WebGL 2 backend of a WebGPURenderer both eyes clear: its clears are scissored', () => {
  const { renderer, log } = recordingRenderer(true, 'webgl2');
  const { scene } = sceneWith(['wall']);
  new StereoRenderer(renderer, display, true, { width: 800, height: 450 }).render(scene, new THREE.PerspectiveCamera(), eyes);
  assert.deepEqual(log, ['viewport:0', 'render[wall] clear', 'viewport:800', 'render[wall] clear', 'viewport:0']);
});

test('on WebGL an app layer still draws under the hands and the cursor', () => {
  const { renderer, log } = recordingRenderer(false);
  const { scene, meshes: [, label, hands, cursor] } = sceneWith(['wall', 'label', 'hands', 'cursor']);
  const remove = addDrawLayer(label, 0);
  try {
    const view = new StereoRenderer(renderer, display, false, { width: 800, height: 450 });
    view.builtInLayers = () => [{ root: hands, order: HANDS_LAYER }, { root: cursor, order: CURSOR_LAYER }];
    view.render(scene, new THREE.PerspectiveCamera(), eyes);
    assert.deepEqual(log.filter(l => !l.startsWith('viewport')), ['render[wall] clear', 'clearDepth', 'render[label]', 'clearDepth', 'render[hands]', 'clearDepth', 'render[cursor]']);
  } finally { remove(); }
});

test('the close confirmation on WebGPU draws the dialog, then the hands and cursor after a depth clear', () => {
  const log: string[] = [];
  const scene = new THREE.Scene();
  const dialog = new THREE.Mesh(); dialog.name = 'dialog'; scene.add(dialog);
  const hands = new THREE.Mesh(); hands.name = 'hands';
  const renderer = {
    isWebGPURenderer: true, autoClear: true, clearDepth() { log.push('clearDepth'); },
    render(s: THREE.Scene) { const shown: string[] = []; s.traverseVisible(o => { if ((o as THREE.Mesh).isMesh) shown.push(o.name); }); log.push(`render[${shown.join(',')}]`); },
  } as unknown as AppRenderer;
  const self = { scene, fallbackLights: [], frost: { capture() { throw new Error('no frost capture on WebGPU'); } } };
  SceneCloseConfirmation.prototype.render.call(self as never, renderer, new THREE.PerspectiveCamera(), new THREE.Scene(), [hands]);
  assert.deepEqual(log, ['clearDepth', 'render[dialog]', 'clearDepth', 'render[hands]']);
  assert.deepEqual(scene.children, [dialog], 'the dialog scene is left as it was');
  assert.ok(dialog.visible);
});

test('a Runtime on a WebGPURenderer draws nothing until init() has finished, then draws and prints the render line', async t => {
  let finish!: () => void;
  const draws: string[] = [];
  const lines: string[] = [];
  t.mock.method(console, 'log', (line: string) => { lines.push(line); });
  const renderer = {
    isWebGPURenderer: true, initialized: false, autoClear: true,
    backend: { isWebGPUBackend: true, device: { adapterInfo: { vendor: 'nvidia', architecture: 'ada', description: 'GPU' } } },
    domElement: Object.assign(new EventTarget(), { style: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 }) }),
    xr: { isPresenting: false, enabled: false, getSession: () => null },
    init: () => new Promise<void>(resolve => { finish = () => { renderer.initialized = true; resolve(); }; }),
    setPixelRatio() {}, setSize() {}, setScissorTest() {}, setScissor() {}, setViewport() {}, clearDepth() {}, setClearColor() {}, clear() {},
    render() { draws.push('render'); },
  };
  const g = globalThis as Record<string, unknown>, size = { innerWidth: g.innerWidth, innerHeight: g.innerHeight };
  Object.assign(g, { innerWidth: 800, innerHeight: 450 });
  t.after(() => Object.assign(g, size));
  const runtime = new Runtime(renderer as unknown as AppRenderer, { pointer: false, rendering: { passes: false } });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  runtime.render(scene, camera);
  assert.deepEqual(draws, [], 'no draw before init() finished');
  assert.equal(runtime.isRendererReady, false);
  assert.equal(runtime.view.eyeBackground, null, 'the per-eye background is built with init(), for any WebGPURenderer handed to a Runtime');
  finish();
  await runtime.ready;
  assert.equal(typeof runtime.view.eyeBackground, 'function');
  runtime.render(scene, camera);
  assert.ok(draws.length > 0, 'the first frame draws once the renderer is ready');
  assert.deepEqual(lines, ['[render] renderer webgpu, backend webgpu, adapter nvidia ada GPU']);
});

test('an icon Runtime on a WebGPURenderer draws neither a frame nor its stage until init() has finished', async t => {
  let finish!: () => void;
  const draws: THREE.Scene[] = [];
  let cleared = 0;
  const renderer = {
    isWebGPURenderer: true, initialized: false, autoClear: true, backend: { isWebGPUBackend: true },
    domElement: Object.assign(new EventTarget(), { style: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 64, height: 64 }) }),
    xr: { isPresenting: false, enabled: false, getSession: () => null },
    init: () => new Promise<void>(resolve => { finish = () => { renderer.initialized = true; resolve(); }; }),
    setPixelRatio() {}, setSize() {}, setScissorTest() {}, setScissor() {}, setViewport() {}, clearDepth() {}, setClearColor() {}, clear() { cleared++; },
    render(scene: THREE.Scene) { draws.push(scene); },
  };
  t.mock.method(console, 'log', () => {});
  const g = globalThis as Record<string, unknown>, saved = { innerWidth: g.innerWidth, innerHeight: g.innerHeight, location: g.location, document: g.document };
  const page = () => ({ style: {} });
  Object.assign(g, { innerWidth: 64, innerHeight: 64, document: { documentElement: page(), body: page() }, location: { search: '?app-icon=64', hostname: 'example.test', pathname: '/' } });
  t.after(() => Object.assign(g, saved));
  const runtime = new Runtime(renderer as unknown as AppRenderer, { pointer: false, rendering: { passes: false }, icon: { create: () => new THREE.Mesh(new THREE.BoxGeometry()) } });
  const settle = () => new Promise(resolve => setImmediate(resolve));
  await settle();
  runtime.render(new THREE.Scene(), new THREE.PerspectiveCamera());
  assert.equal(cleared, 0, 'the canvas is not cleared before init() has finished');
  assert.deepEqual(draws, [], 'nothing is drawn before init() has finished, by a frame or by the icon stage');
  finish();
  await runtime.ready;
  await settle();
  assert.equal(draws.length, 1, 'the icon stage draws once, as soon as the renderer is ready');
  assert.ok(draws[0].children.some(child => (child as THREE.Light).isLight), 'it is the icon stage scene');
});

test('side by side on WebGPURenderer a plain 2D background is drawn per eye, and only in the scene draw, not in layers', () => {
  const seen: string[] = [];
  const { renderer } = recordingRenderer(true);
  const node = { isNode: true, name: 'eye-background' };
  {
    const { scene, meshes: [, label] } = sceneWith(['wall', 'label']);
    scene.background = new THREE.Texture();
    const drawn = renderer.render.bind(renderer);
    renderer.render = ((s: THREE.Scene, c: THREE.Camera) => { seen.push(`${(s as { backgroundNode?: { name: string } }).backgroundNode?.name ?? 'none'}`); drawn(s, c); }) as never;
    const remove = addDrawLayer(label, 0);
    try {
      const stereo = new StereoRenderer(renderer, display, true, { width: 800, height: 450 });
      stereo.eyeBackground = () => node as never;
      stereo.render(scene, new THREE.PerspectiveCamera(), eyes);
    } finally { remove(); }
    assert.deepEqual(seen, ['eye-background', 'none', 'eye-background', 'none'], 'each eye: scene draw with the node, layer draw without');
    assert.equal((scene as { backgroundNode?: unknown }).backgroundNode, undefined, 'the scene is left as it was');
    scene.background = new THREE.Color('#123');
    seen.length = 0;
    const colour = new StereoRenderer(renderer, display, true, { width: 800, height: 450 });
    colour.eyeBackground = () => node as never;
    colour.render(scene, new THREE.PerspectiveCamera(), eyes);
    assert.deepEqual(seen, ['none', 'none'], 'a colour background is already right');
  }
});
