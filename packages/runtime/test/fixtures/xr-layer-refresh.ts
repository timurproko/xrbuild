import * as THREE from 'three';
import { createApp, rendererOptions } from '../../src/index.ts';

const eye = 128;
const viewport = (side: string, width: number, height: number) => ({ x: side === 'left' ? 0 : width / 2, y: 0, width: width / 2, height });

/**
 * Stand-in WebXR session and layers over a real WebGL2 context: three.js draws, multisamples and resolves into real
 * framebuffers and textures, as it would into a headset browser's. Like WebXR, a new layer takes over at the next frame.
 */
class Session extends EventTarget {
  inputSources = [];
  visibilityState = 'visible';
  renderState: { depthNear: number; depthFar: number; baseLayer?: BaseLayer; layers?: ProjectionLayer[] } = { depthNear: .1, depthFar: 100 };
  private pendingState: object | null = null;
  readonly spaces: EventTarget[] = [];
  readonly posedSpaces = new Set<unknown>();
  ended = false;
  private callbacks = new Map<number, (time: number, frame: unknown) => void>();
  private next = 0;
  requestAnimationFrame(fn: (time: number, frame: unknown) => void) { this.callbacks.set(++this.next, fn); return this.next; }
  cancelAnimationFrame(id: number) { this.callbacks.delete(id); }
  requestReferenceSpace() { const space = new EventTarget(); this.spaces.push(space); return Promise.resolve(space); }
  updateRenderState(state: object) { this.pendingState = { ...this.pendingState, ...state }; }
  async end() { this.ended = true; this.dispatchEvent(new Event('end')); }
  frame() {
    if (this.pendingState) { Object.assign(this.renderState, this.pendingState); this.pendingState = null; }
    const projectionMatrix = new THREE.PerspectiveCamera(88, 1, this.renderState.depthNear, this.renderState.depthFar).projectionMatrix.toArray();
    const transform = (x: number) => ({ matrix: new THREE.Matrix4().makeTranslation(x, 1.65, 0).toArray(), position: { x, y: 1.65, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } });
    const getViewerPose = (space: unknown) => {
      this.posedSpaces.add(space);
      return { transform: transform(0), views: [
        { eye: 'left', transform: transform(-.032), projectionMatrix }, { eye: 'right', transform: transform(.032), projectionMatrix },
      ] };
    };
    const callbacks = [...this.callbacks.values()];
    this.callbacks.clear();
    for (const draw of callbacks) draw(performance.now(), { session: this, getViewerPose });
  }
}

const layerObjects = new WeakSet<object>();

/** XRWebGLLayer: the browser's framebuffer for both eyes, made at the scale and with the antialias it is asked for. */
class BaseLayer {
  framebufferWidth: number;
  framebufferHeight: number;
  antialias: boolean;
  ignoreDepthValues = true;
  fixedFoveation = 1;
  foveationAtFirstDraw: number | null = null;
  framebuffer: WebGLFramebuffer;
  constructor(_session: unknown, gl: WebGL2RenderingContext, init: { antialias?: boolean; framebufferScaleFactor?: number } = {}) {
    const scale = init.framebufferScaleFactor ?? 1;
    this.antialias = init.antialias ?? true;
    this.framebufferWidth = Math.round(2 * eye * scale);
    this.framebufferHeight = Math.round(eye * scale);
    this.framebuffer = gl.createFramebuffer()!;
    layerObjects.add(this.framebuffer);
    const previous = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    for (const [format, attachment] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
      const buffer = gl.createRenderbuffer()!;
      layerObjects.add(buffer);
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorage(gl.RENDERBUFFER, format, this.framebufferWidth, this.framebufferHeight);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, buffer);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, previous);
  }
  getViewport(view: { eye: string }) {
    this.foveationAtFirstDraw ??= this.fixedFoveation;
    return viewport(view.eye, this.framebufferWidth, this.framebufferHeight);
  }
}

/** XRProjectionLayer: the browser's colour and depth textures for both eyes side by side; three.js multisamples itself. */
class ProjectionLayer {
  textureWidth: number;
  textureHeight: number;
  // A projection layer made without a depth format ignores depth values, as a browser's does.
  ignoreDepthValues: boolean;
  fixedFoveation = 1;
  foveationAtFirstDraw: number | null = null;
  destroyed = false;
  colorTexture: WebGLTexture;
  depthStencilTexture: WebGLTexture;
  constructor(gl: WebGL2RenderingContext, init: { scaleFactor?: number; depthFormat?: number }) {
    const scale = init.scaleFactor ?? 1;
    this.ignoreDepthValues = init.depthFormat == null;
    this.textureWidth = Math.round(2 * eye * scale);
    this.textureHeight = Math.round(eye * scale);
    const texture = (format: number) => {
      const made = gl.createTexture()!;
      layerObjects.add(made);
      gl.bindTexture(gl.TEXTURE_2D, made);
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, this.textureWidth, this.textureHeight);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return made;
    };
    this.colorTexture = texture(gl.RGBA8);
    this.depthStencilTexture = texture(init.depthFormat ?? gl.DEPTH_COMPONENT24);
  }
  destroy() { this.destroyed = true; }
}

function bindingFor(gl: WebGL2RenderingContext) {
  return class Binding {
    createProjectionLayer(init: { scaleFactor?: number; depthFormat?: number }) { return new ProjectionLayer(gl, init); }
    getViewSubImage(layer: ProjectionLayer, view: { eye: string }) {
      layer.foveationAtFirstDraw ??= layer.fixedFoveation;
      return { colorTexture: layer.colorTexture, depthStencilTexture: layer.depthStencilTexture, viewport: viewport(view.eye, layer.textureWidth, layer.textureHeight) };
    }
  };
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0));

/** One run on one layer path: start at Auto and 100%, then change Render scale, then Anti-aliasing Off and On while it runs. */
async function run(path: 'projection' | 'base') {
  const session = new Session();
  let sessions = 0;
  Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => true, requestSession: async () => { sessions++; return session; } }, configurable: true });
  Object.defineProperty(globalThis, 'XRWebGLLayer', { value: BaseLayer, configurable: true });
  // three.js picks its layer path when the renderer is made.
  Object.defineProperty(globalThis, 'XRWebGLBinding', { value: undefined, configurable: true, writable: true });
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: rendererOptions().antialias, powerPreference: 'high-performance' })!;
  if (path === 'projection') Object.defineProperty(globalThis, 'XRWebGLBinding', { value: bindingFor(gl), configurable: true, writable: true });
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, ...rendererOptions() });
  Object.defineProperty(gl, 'makeXRCompatible', { value: async () => {} });
  // three.js's own renderbuffers (multisampling); the stand-in layers' buffers and textures belong to the browser.
  const made = new Set<WebGLRenderbuffer>();
  const deletedLayerTextures: unknown[] = [];
  const create = gl.createRenderbuffer.bind(gl), remove = gl.deleteRenderbuffer.bind(gl), removeTexture = gl.deleteTexture.bind(gl);
  gl.createRenderbuffer = () => { const buffer = create(); if (buffer) made.add(buffer); return buffer; };
  gl.deleteRenderbuffer = (buffer: WebGLRenderbuffer | null) => { if (buffer) made.delete(buffer); remove(buffer); };
  // A stand-in layer marks its buffers only after making them, so they are told apart when counted.
  const ownBuffers = () => [...made].filter(buffer => !layerObjects.has(buffer)).length;
  gl.deleteTexture = (texture: WebGLTexture | null) => { if (texture && layerObjects.has(texture)) deletedLayerTextures.push(texture); removeTexture(texture); };
  const errors: string[] = [];
  renderer.debug.onShaderError = (g, p, v, f) => errors.push([g.getProgramInfoLog(p), g.getShaderInfoLog(v), g.getShaderInfoLog(f)].join('\n'));
  const app = createApp(renderer, { projection: 'orthographic', handVisual: false, runtime: { mouse: false, rendering: { foveation: 0.3 }, xr: { mode: 'immersive-vr', button: false } } });
  app.scene.background = new THREE.Color('#3d424a');
  // Diagonal edges: multisampling leaves pixels between the box's colour and the background's.
  const box = new THREE.Mesh(new THREE.BoxGeometry(.8, .8, .2), new THREE.MeshBasicMaterial({ color: 0xff00ff, toneMapped: false }));
  box.position.set(-1.25, -.65, 0);
  box.rotation.z = Math.PI / 6;
  app.scene.add(box);
  const active = () => (path === 'projection' ? session.renderState.layers?.[0] : session.renderState.baseLayer) as ProjectionLayer & BaseLayer | undefined;
  const pixels = (layer: ProjectionLayer & BaseLayer) => {
    const width = layer.textureWidth ?? layer.framebufferWidth, height = layer.textureHeight ?? layer.framebufferHeight;
    const image = new Uint8Array(width * height * 4), previous = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    const read = path === 'projection' ? gl.createFramebuffer() : layer.framebuffer;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read);
    if (path === 'projection') gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, layer.colorTexture, 0);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previous);
    if (path === 'projection') gl.deleteFramebuffer(read);
    let box = 0, between = 0;
    for (let i = 0; i < image.length; i += 4) {
      const [r, g, b] = [image[i], image[i + 1], image[i + 2]];
      if (r > 250 && g < 5 && b > 250) box++;
      else if (Math.abs(r - 0x3d) > 3 || Math.abs(g - 0x42) > 3 || Math.abs(b - 0x4a) > 3) between++;
    }
    return { box, between };
  };
  const state = () => {
    const layer = active()!, readback = app.runtime.xrReadback();
    return { width: layer.textureWidth ?? layer.framebufferWidth, height: layer.textureHeight ?? layer.framebufferHeight, layerAntialias: path === 'base' ? layer.antialias : null,
      foveationAtFirstDraw: layer.foveationAtFirstDraw, foveation: layer.fixedFoveation, ownBuffers: ownBuffers(), ...pixels(layer),
      readback: readback && { scale: readback.framebufferScale, layerAntialias: readback.layerAntialias ?? null, width: readback.width, chosen: readback.chosen } };
  };
  // Frames until the session shows a layer of this size that has drawn and been reported.
  const drawUntil = async (width: number) => {
    for (let i = 0; i < 40; i++) {
      session.frame(); await settle();
      const layer = active(), readback = app.runtime.xrReadback();
      if (layer && (layer.textureWidth ?? layer.framebufferWidth) === width && readback?.width === width && layer.foveationAtFirstDraw !== null) { session.frame(); return; }
    }
    throw new Error(`no ${width} px wide layer drew on the ${path} path`);
  };
  try {
    for (let n = 0; n < 50 && !app.runtime.xrMode; n++) await new Promise(resolve => setTimeout(resolve, 10));
    if (app.runtime.xrMode !== 'immersive-vr') throw new Error('test session mode was not detected');
    await app.runtime.enterXR();
    const space = renderer.xr.getReferenceSpace();
    await drawUntil(2 * eye);
    const first = active()!;
    const startup = state();
    app.runtime.setRendering({ renderScale: 1.5 });
    await drawUntil(3 * eye);
    const scaled = state();
    app.runtime.setRendering({ antialias: 'off' });
    for (let i = 0; i < 40 && app.runtime.xrReadback()?.chosen.antialias !== 'off'; i++) { session.frame(); await settle(); }
    session.frame();
    const off = state();
    app.runtime.setRendering({ antialias: 'on' });
    for (let i = 0; i < 40 && app.runtime.xrReadback()?.chosen.antialias !== 'on'; i++) { session.frame(); await settle(); }
    session.frame();
    const on = state();
    const kept = { sessions, ended: session.ended, sameSession: renderer.xr.getSession() === (session as unknown), sameSpace: renderer.xr.getReferenceSpace() === space,
      posedSpaces: session.posedSpaces.size, firstDestroyed: path === 'projection' ? first.destroyed : null, deletedLayerTextures: deletedLayerTextures.length };
    await app.runtime.exitXR();
    return { startup, scaled, off, on, kept, targetAfterExit: renderer.getRenderTarget(), presentingAfterExit: renderer.xr.isPresenting, errors, glError: gl.getError() };
  } finally {
    app.dispose();
    box.geometry.dispose(); box.material.dispose();
    renderer.dispose();
  }
}

/**
 * How three.js draws into a projection layer for one Anti-aliasing and depth choice, measured by the blits it makes in the last
 * frame. The multisample extension is a stand-in over plain WebGL2 calls, so the path does not depend on the browser's.
 */
async function drawPath(options: { antialias: 'auto' | 'off' | 'on'; marker: boolean }) {
  const session = new Session();
  Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => true, requestSession: async () => session }, configurable: true });
  Object.defineProperty(globalThis, 'XRWebGLLayer', { value: BaseLayer, configurable: true });
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: rendererOptions().antialias, powerPreference: 'high-performance' })!;
  Object.defineProperty(globalThis, 'XRWebGLBinding', { value: bindingFor(gl), configurable: true, writable: true });
  const extension = {
    framebufferTexture2DMultisampleEXT: (target: number, attachment: number, textarget: number, texture: WebGLTexture | null, level: number) => gl.framebufferTexture2D(target, attachment, textarget, texture, level),
    renderbufferStorageMultisampleEXT: (target: number, samples: number, format: number, width: number, height: number) => gl.renderbufferStorageMultisample(target, samples, format, width, height),
  };
  const getExtension = gl.getExtension.bind(gl);
  gl.getExtension = ((name: string) => name === 'WEBGL_multisampled_render_to_texture' ? extension : getExtension(name)) as typeof gl.getExtension;
  let blits = 0;
  const blit = gl.blitFramebuffer.bind(gl);
  gl.blitFramebuffer = (...args: Parameters<typeof gl.blitFramebuffer>) => { blits++; blit(...args); };
  const marker = document.createElement('meta');
  if (options.marker) { marker.name = 'app-xr-no-depth'; document.head.append(marker); }
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, ...rendererOptions() });
  Object.defineProperty(gl, 'makeXRCompatible', { value: async () => {} });
  const app = createApp(renderer, { projection: 'orthographic', handVisual: false, runtime: { mouse: false, rendering: { antialias: options.antialias }, xr: { mode: 'immersive-vr', button: false } } });
  const last = () => { blits = 0; session.frame(); return blits; };
  const reading = () => {
    const r = app.runtime.xrReadback();
    return r && { ignoreDepthValues: r.ignoreDepthValues ?? null, multisampledRenderToTexture: r.multisampledRenderToTexture ?? null, drawPath: r.drawPath ?? null, width: r.width };
  };
  const settle = async (width: number) => {
    for (let i = 0; i < 40 && reading()?.width !== width; i++) { session.frame(); await new Promise(resolve => setTimeout(resolve, 0)); }
    session.frame();
  };
  try {
    for (let n = 0; n < 50 && !app.runtime.xrMode; n++) await new Promise(resolve => setTimeout(resolve, 10));
    await app.runtime.enterXR();
    await settle(2 * eye);
    const startup = { ...reading(), blits: last() };
    app.runtime.setRendering({ renderScale: 1.5 });
    await settle(3 * eye);
    const remade = { ...reading(), blits: last() };
    await app.runtime.exitXR();
    return { startup, remade };
  } finally {
    app.dispose();
    renderer.dispose();
    marker.remove();
  }
}

export default async function layerRefresh(which?: 'draw-paths') {
  if (which === 'draw-paths') return {
    keepsDepth: await drawPath({ antialias: 'auto', marker: false }),
    off: await drawPath({ antialias: 'off', marker: false }),
    withoutDepth: await drawPath({ antialias: 'on', marker: true }),
  };
  return { projection: await run('projection'), base: await run('base') };
}
