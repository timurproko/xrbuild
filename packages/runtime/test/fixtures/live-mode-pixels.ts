import * as THREE from 'three';
import { createApp, rendererOptions } from '../../src/index.ts';
import { DEFAULT_POINTER_LOOK } from '../../src/pointer-look.ts';
import { PixelLayer, PixelSession } from './pixel-session.ts';

export async function connectedMode(options: { noAr?: boolean; nonAlpha?: boolean; rejectAr?: boolean; optOut?: boolean; mode?: 'mr' | 'vr' } = {}) {
  const session = new PixelSession();
  Object.assign(session, { environmentBlendMode: options.nonAlpha ? 'opaque' : 'alpha-blend' });
  let requests = 0;
  Object.defineProperty(globalThis, 'XRWebGLBinding', { value: undefined, configurable: true });
  Object.defineProperty(globalThis, 'XRWebGLLayer', { value: PixelLayer, configurable: true });
  Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async (mode: string) => !(options.noAr && mode === 'immersive-ar'), requestSession: async (mode: string) => { requests++; if (options.rejectAr && mode === 'immersive-ar') throw new Error('AR session refused'); return session; } }, configurable: true });
  Object.assign(globalThis, { __APP_HAND_POLICY__: 'webxr', __APP_XR_INPUTS__: { hands: false, controllers: false, live: true, mode: options.mode ?? 'vr' } });
  const originalFetch = globalThis.fetch;
  const reports: string[] = [], receipts: { stage: string; status: number }[] = [], probes: string[] = [];
  let holdNext = false, release: (() => void) | undefined, held: string | undefined, claimed = false;
  globalThis.fetch = async (target, init) => {
    const frame = new URL(String(target), location.href).pathname === '/api/headset/frame';
    const body = frame ? String(init?.body) : '';
    if (frame) {
      reports.push(body);
      if (holdNext && JSON.parse(body).stage.startsWith('mode:')) {
        holdNext = false; held = body;
        await new Promise<void>(resolve => { release = resolve; });
      }
    }
    const response = await originalFetch(target, init);
    if (new URL(String(target), location.href).pathname === '/api/headset-pointer' && response.ok) {
      const pointer = await response.clone().json();
      if (pointer.modeProbe?.requestId) probes.push(pointer.modeProbe.requestId);
    }
    if (frame) {
      const stage = JSON.parse(body).stage;
      if (stage === 'loaded' && response.ok) claimed = true;
      if (!['loaded', 'lease', 'left'].includes(stage)) receipts.push({ stage, status: response.status });
    }
    return response;
  };
  const renderer = new THREE.WebGLRenderer(rendererOptions());
  document.body.append(renderer.domElement);
  Object.defineProperty(renderer.getContext(), 'makeXRCompatible', { value: async () => {} });
  const app = createApp(renderer, { handVisual: false, runtime: { mouse: false, xr: { button: false, passthroughBackground: !options.optOut } } });
  app.scene.background = new THREE.Color('#326497');
  for (let n = 0; n < 200; n++) {
    const state = await fetch('/api/run/state').then(response => response.json());
    if (app.runtime.xrMode && claimed && state.headset?.pageLoaded) break;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  try { await app.runtime.enterXR(); } catch (error) { if (!options.rejectAr) throw error; }
  let drawing = true;
  const timer = setInterval(() => { if (drawing) session.frame(); }, 40);
  return { pause: () => { drawing = false; }, resume: () => { drawing = true; }, reports: () => reports, receipts: () => receipts, sawProbe: (id: string) => probes.includes(id), holdNext: () => { held = undefined; holdNext = true; }, held: () => held, release: () => { release?.(); release = undefined; }, requests: () => requests, close: async () => { release?.(); clearInterval(timer); await app.runtime.exitXR(); app.dispose(); renderer.dispose(); globalThis.fetch = originalFetch; } };
}

export default async function liveModePixels() {
  const session = new PixelSession();
  Object.assign(session, { environmentBlendMode: 'alpha-blend' });
  let requests = 0;
  Object.defineProperty(globalThis, 'XRWebGLBinding', { value: undefined, configurable: true });
  Object.defineProperty(globalThis, 'XRWebGLLayer', { value: PixelLayer, configurable: true });
  Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => true, requestSession: async () => { requests++; return session; } }, configurable: true });
  Object.assign(globalThis, { __APP_HAND_POLICY__: 'webxr', __APP_XR_INPUTS__: { hands: false, controllers: false, live: true, mode: 'vr' } });
  const originalFetch = globalThis.fetch;
  const reports: string[] = [];
  const waiters = new Map<string, () => void>();
  const waitFor = (stage: string) => reports.includes(stage) ? Promise.resolve() : new Promise<void>(resolve => waiters.set(stage, resolve));
  globalThis.fetch = async (target, options) => {
    const url = new URL(String(target));
    if (url.pathname === '/api/headset/frame') { const stage = JSON.parse(String(options?.body)).stage; reports.push(stage); waiters.get(stage)?.(); return new Response(null, { status: 204 }); }
    if (url.pathname === '/api/headset-pointer') return Response.json({ hands: false, controllers: false, controllerModels: 'off', handRay: false, pointer: DEFAULT_POINTER_LOOK });
    return originalFetch(target, options);
  };
  const renderer = new THREE.WebGLRenderer(rendererOptions());
  document.body.append(renderer.domElement);
  const gl = renderer.getContext();
  Object.defineProperty(gl, 'makeXRCompatible', { value: async () => {} });
  const errors: string[] = [];
  renderer.debug.onShaderError = (g, p, v, f) => errors.push([g.getProgramInfoLog(p), g.getShaderInfoLog(v), g.getShaderInfoLog(f)].join('\n'));
  const app = createApp(renderer, { handVisual: false, runtime: { mouse: false, xr: { button: false } } });
  app.scene.background = new THREE.Color('#326497');
  const originalBackground = app.scene.background;
  const read = () => {
    const data = new Uint8Array(4);
    const previous = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, session.renderState.baseLayer!.framebuffer);
    const sample = (x: number) => { gl.readPixels(x, 64, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, data); return Array.from(data); };
    const eyes = [sample(32), sample(160)];
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previous);
    return eyes;
  };
  const choice = (mode: 'mr' | 'vr', requestId: string) => app.runtime.applyHeadsetPointer({ hands: false, controllers: false, controllerModels: 'off', handRay: false, pointer: DEFAULT_POINTER_LOOK, mode: { mode, requestId } });
  try {
    await waitFor('loaded');
    await Promise.resolve();
    const selected = app.runtime.xrMode;
    await app.runtime.enterXR();
    session.frame();
    const first = read();
    const firstRestored = app.scene.background === originalBackground;
    choice('mr', '44444444-4444-4444-8444-444444444444');
    app.runtime.applyHeadsetPointer({ hands: false, controllers: false, controllerModels: 'off', handRay: false, pointer: DEFAULT_POINTER_LOOK, modeProbe: { requestId: '33333333-3333-4333-8333-333333333333' } });
    session.frame();
    const reconciled = read();
    await waitFor('mode:vr:33333333-3333-4333-8333-333333333333');
    choice('mr', '11111111-1111-4111-8111-111111111111');
    for (let turn = 0; turn < 20; turn++) await Promise.resolve();
    const confirmedBeforeDraw = reports.includes('mode:mr:11111111-1111-4111-8111-111111111111');
    session.frame();
    const mr = read();
    choice('vr', '22222222-2222-4222-8222-222222222222');
    session.frame();
    const vr = read();
    const texture = new THREE.DataTexture(new Uint8Array([220, 80, 20, 128]), 1, 1, THREE.RGBAFormat);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    app.scene.background = texture;
    session.frame();
    const textured = read();
    const restored = app.scene.background === texture;
    app.scene.background = null;
    renderer.setClearColor('#162b40');
    session.frame();
    const fallback = read();
    texture.dispose();
    await waitFor('mode:vr:22222222-2222-4222-8222-222222222222');
    return { selected, requests, first, reconciled, mr, vr, textured, fallback, firstRestored, restored, confirmedBeforeDraw, reports, errors, glError: gl.getError() };
  } finally {
    await app.runtime.exitXR(); app.dispose(); renderer.dispose(); globalThis.fetch = originalFetch;
    Reflect.deleteProperty(globalThis, '__APP_HAND_POLICY__'); Reflect.deleteProperty(globalThis, '__APP_XR_INPUTS__');
  }
}

export async function liveLayerOverlap() {
  class ScaledLayer extends PixelLayer {
    framebufferWidth: number;
    framebufferHeight: number;
    constructor(session: unknown, gl: WebGL2RenderingContext, init: { framebufferScaleFactor?: number } = {}) {
      super(session, gl);
      const scale = init.framebufferScaleFactor ?? 1;
      this.framebufferWidth = Math.round(256 * scale);
      this.framebufferHeight = Math.round(128 * scale);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
      for (const [format, attachment] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
        const buffer = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
        gl.renderbufferStorage(gl.RENDERBUFFER, format, this.framebufferWidth, this.framebufferHeight);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, buffer);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    getViewport(view: { eye: string }) { return { x: view.eye === 'left' ? 0 : this.framebufferWidth / 2, y: 0, width: this.framebufferWidth / 2, height: this.framebufferHeight }; }
  }
  class HeldSession extends PixelSession {
    hold = false;
    waiting = false;
    release: (() => void) | undefined;
    async requestReferenceSpace() {
      if (this.hold) { this.hold = false; this.waiting = true; await new Promise<void>(resolve => { this.release = resolve; }); this.waiting = false; }
      return this.space;
    }
  }
  const session = new HeldSession();
  Object.assign(session, { environmentBlendMode: 'alpha-blend' });
  let requests = 0;
  Object.defineProperty(globalThis, 'XRWebGLBinding', { value: undefined, configurable: true });
  Object.defineProperty(globalThis, 'XRWebGLLayer', { value: ScaledLayer, configurable: true });
  Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => true, requestSession: async () => { requests++; return session; } }, configurable: true });
  Object.assign(globalThis, { __APP_HAND_POLICY__: 'webxr', __APP_XR_INPUTS__: { hands: false, controllers: false, live: true, mode: 'vr' } });
  const originalFetch = globalThis.fetch, reports: string[] = [];
  globalThis.fetch = async (target, options) => {
    const url = new URL(String(target));
    if (url.pathname === '/api/headset/frame') { reports.push(JSON.parse(String(options?.body)).stage); return new Response(null, { status: 204 }); }
    if (url.pathname === '/api/headset-pointer') return Response.json({ hands: false, controllers: false, controllerModels: 'off', handRay: false, pointer: DEFAULT_POINTER_LOOK });
    return originalFetch(target, options);
  };
  const renderer = new THREE.WebGLRenderer(rendererOptions()), gl = renderer.getContext();
  Object.defineProperty(gl, 'makeXRCompatible', { value: async () => {} });
  const app = createApp(renderer, { handVisual: false, runtime: { mouse: false, xr: { button: false } } });
  app.scene.background = new THREE.Color('#326497');
  const tick = () => new Promise(resolve => setTimeout(resolve, 0));
  const choose = (mode: 'mr' | 'vr', requestId: string) => app.runtime.applyHeadsetPointer({ hands: false, controllers: false, controllerModels: 'off', handRay: false, pointer: DEFAULT_POINTER_LOOK, mode: { mode, requestId } });
  const pixels = () => {
    const layer = session.renderState.baseLayer as ScaledLayer, data = new Uint8Array(4), previous = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, layer.framebuffer);
    const sample = (x: number) => { gl.readPixels(x, Math.floor(layer.framebufferHeight / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, data); return Array.from(data); };
    const result = [sample(Math.floor(layer.framebufferWidth / 4)), sample(Math.floor(layer.framebufferWidth * 3 / 4))];
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previous); return result;
  };
  try {
    for (let i = 0; i < 100 && (!app.runtime.xrMode || !reports.includes('loaded')); i++) await tick();
    if (!app.runtime.xrMode || !reports.includes('loaded')) throw new Error('managed headset did not become ready');
    await app.runtime.enterXR(); session.frame();
    const initial = pixels(), results = [];
    for (const [mode, scale, id, order] of [['mr', 1.5, '11111111-1111-4111-8111-111111111111', 'layer-first'], ['vr', 1, '22222222-2222-4222-8222-222222222222', 'output-first']] as const) {
      session.hold = true;
      let beforeRelease: { eyes: number[][]; confirmed: boolean; width: number | undefined } | undefined;
      if (order === 'output-first') {
        choose(mode, id); session.frame(); await tick();
        beforeRelease = { eyes: pixels(), confirmed: reports.includes(`mode:${mode}:${id}`), width: session.renderState.baseLayer?.framebufferWidth };
      }
      app.runtime.setRendering({ renderScale: scale });
      for (let i = 0; i < 100 && !session.waiting; i++) await tick();
      if (!session.waiting) throw new Error('layer bind did not become pending');
      if (order === 'layer-first') { choose(mode, id); session.frame(); await tick(); }
      beforeRelease ??= { eyes: pixels(), confirmed: reports.includes(`mode:${mode}:${id}`), width: session.renderState.baseLayer?.framebufferWidth };
      session.release?.();
      for (let i = 0; i < 100; i++) {
        await tick(); session.frame();
        if (app.runtime.xrReadback()?.framebufferScale === scale && reports.includes(`mode:${mode}:${id}`)) break;
      }
      session.frame(); await tick();
      const readback = app.runtime.xrReadback();
      results.push({ order, beforeRelease, scale: readback?.framebufferScale, width: readback?.width, eyes: pixels(), confirmed: reports.includes(`mode:${mode}:${id}`), sameSession: renderer.xr.getSession() === (session as unknown) });
    }
    return { requests, initial, results, glError: gl.getError() };
  } finally {
    session.release?.(); await app.runtime.exitXR(); app.dispose(); renderer.dispose(); globalThis.fetch = originalFetch;
    Reflect.deleteProperty(globalThis, '__APP_HAND_POLICY__'); Reflect.deleteProperty(globalThis, '__APP_XR_INPUTS__');
  }
}
