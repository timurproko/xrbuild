// Intent (the task "Let an app draw with three.js WebGPURenderer"): an app opts in with `renderer: 'webgpu'`, every other app keeps
// WebGLRenderer; one console line names the renderer, backend and adapter; stereo eyes and over-scene layers work without a
// mid-draw depth clear. The renderers are recording stand-ins: a real WebGPURenderer needs a GPU (checked live in Chrome).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { addDrawLayer } from '../src/draw-layers.ts';
import { clearOverlayDepth, StereoRenderer } from '../src/stereo.ts';
import { HANDS_LAYER, CURSOR_LAYER } from '../src/index.ts';
import { describeRenderer, formatRendererReport, needsInit, rendererBackend, resolveRendererKind, wantsWebGL2, type AppRenderer } from '../src/renderer-choice.ts';
import { renderingChoiceErrors, renderingFromLaunch, renderingLaunchParameters, resolveRendering } from '../src/rendering-settings.ts';

const display = { widthM: 0.6, heightM: 0.34, tiltRad: 0, pixelsW: 1600, pixelsH: 900 };
const eyes: { left: [number, number, number]; right: [number, number, number] } = { left: [-0.03, 0, 0.6], right: [0.03, 0, 0.6] };

/** A renderer that records, for every render, which meshes were visible and whether it would clear the whole canvas. */
function recordingRenderer(webgpu: boolean) {
  const log: string[] = [];
  const renderer = {
    isWebGPURenderer: webgpu || undefined, autoClear: true, initialized: true,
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

test('Backend is Auto or WebGL 2, travels as app-backend, and a headset app always asks for the WebGL 2 backend', () => {
  assert.deepEqual(renderingChoiceErrors({ backend: 'webgl' }), []);
  assert.deepEqual(renderingChoiceErrors({ backend: 'webgpu' }).map(e => e.field), ['rendering.backend']);
  assert.deepEqual(renderingLaunchParameters({ backend: 'webgl' }), [['app-backend', 'webgl']]);
  assert.deepEqual(renderingFromLaunch(name => name === 'app-backend' ? 'webgl' : null), { backend: 'webgl' });
  assert.equal(resolveRendering({}).backend, 'auto');
  assert.equal(resolveRendering({ backend: 'webgl' }).backend, 'webgl');
  const page = globalThis as { location?: { search: string } };
  const previous = page.location;
  try {
    page.location = { search: '' };
    assert.equal(wantsWebGL2({}), false);
    assert.equal(wantsWebGL2({ xr: true }), true);
    page.location = { search: '?app-backend=webgl' };
    assert.equal(wantsWebGL2({}), true);
    page.location = { search: '?app-backend=auto' };
    assert.equal(wantsWebGL2({}), false);
  } finally { page.location = previous; }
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
