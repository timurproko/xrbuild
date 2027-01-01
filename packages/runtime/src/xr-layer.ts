import * as THREE from 'three';
import { getHostInfo } from './host.ts';
import type { RenderingSettings } from './rendering-settings.ts';

/** How three.js draws into the projection layer: into it, into it multisampled by the browser, or into its own buffer then copied in. */
export type DrawPath = 'direct' | 'direct-multisampled' | 'copy';

/** What a headset session's drawing layer is made with: pixels per pixel of each eye, and 4 samples per pixel or none. */
export interface XrLayerValues { scale: number; antialias: boolean }

type XrTarget = THREE.WebGLRenderTarget & { isXRRenderTarget?: boolean };
type SetTextures = (target: THREE.WebGLRenderTarget, color?: WebGLTexture, depth?: WebGLTexture) => void;
type TargetRenderer = THREE.WebGLRenderer & { setRenderTargetTextures: SetTextures };
type ConsoleFunction = (type: 'log' | 'warn' | 'error', message: string, ...params: unknown[]) => void;

// three.js says these while a layer is made for a session that is already presenting, though the new layer takes the
// new scale; the canvas size it cannot set is not drawn in a session.
const REMAKE_WARNINGS = new Set([
  'THREE.WebXRManager: Cannot change framebuffer scale while presenting.',
  'THREE.WebGLRenderer: Can\'t change size while VR device is presenting.',
]);

/** Whether the browser multisamples a context or headset layer for this Anti-aliasing (4 samples per pixel). */
export const multisamples = (antialias: RenderingSettings['antialias']) => antialias === 'on' || (antialias === 'auto' && !getHostInfo()?.stereo);

const same = (a: XrLayerValues | null, b: XrLayerValues) => !!a && a.scale === b.scale && a.antialias === b.antialias;

// three.js makes a projection layer, and multisamples through its own target, where the browser has the Layers API.
const projectionLayers = () => {
  const binding = (globalThis as { XRWebGLBinding?: { prototype: object } }).XRWebGLBinding;
  return !!binding && 'createProjectionLayer' in binding.prototype;
};

/** Replaces `owner[key]` until the returned call; a property the page cannot replace stays and the call does nothing. */
function shadow(owner: object, key: string, value: unknown): () => void {
  const own = Object.getOwnPropertyDescriptor(owner, key);
  try { Object.defineProperty(owner, key, { value, configurable: true, writable: true, enumerable: own?.enumerable ?? false }); }
  catch { return () => {}; }
  return () => { if (own) Object.defineProperty(owner, key, own); else delete (owner as Record<string, unknown>)[key]; };
}

/**
 * Makes three.js's drawing layer for a headset session, and makes it again in the open session when Render scale or
 * Anti-aliasing change. three.js reads both only while `setSession` makes the layer: the scale from
 * `setFramebufferScaleFactor`, the multisampling from the antialias the page's WebGL context was made with. WebXR lets
 * an open session take a new layer at its next frame, so a second `setSession` with the same session gives it one and
 * keeps the session, its inputs and their listeners. Around that call this keeps the reference space (its `reset`
 * listener and the panel's place), Foveation, the target three.js returns to when the session ends, and the app's
 * `sessionstart` listeners from a second start; it frees the old layer's target once the new one draws.
 */
export class XrLayerBinding {
  private built: XrLayerValues | null = null;
  private pending: Promise<void> | null = null;
  private initialTarget: THREE.WebGLRenderTarget | null = null;
  private current: XrTarget | null = null;
  private readonly seen = new WeakSet<object>();
  private nextSamples: number | null = null;
  private retiring: { target: XrTarget; layer: XRWebGLLayer | XRProjectionLayer; session: XRSession } | null = null;
  private setTextures: SetTextures | null = null;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly rendering: () => Pick<RenderingSettings, 'renderScale' | 'antialias'>;

  private readonly withoutDepth: () => boolean;

  /** `withoutDepth`: the test-only page marker that asks for a projection layer made with no depth format. */
  constructor(renderer: THREE.WebGLRenderer, rendering: () => Pick<RenderingSettings, 'renderScale' | 'antialias'>, withoutDepth: () => boolean = () => false) {
    this.renderer = renderer;
    this.rendering = rendering;
    this.withoutDepth = withoutDepth;
  }

  private wanted(): XrLayerValues {
    const { renderScale, antialias } = this.rendering();
    return { scale: renderScale, antialias: multisamples(antialias) };
  }

  /** true while the open session's layer is being made again */
  get busy(): boolean { return this.pending !== null; }

  /**
   * The readback's view of the session's layer: the Render scale it was made with, and whether it draws with
   * multisampling as the browser reports it, an XRWebGLLayer's own `antialias` or the samples of the target three.js
   * draws a projection layer through. Each is left out until known.
   */
  reading(layer: XRWebGLLayer | XRProjectionLayer): { framebufferScale?: number; layerAntialias?: boolean; ignoreDepthValues?: boolean; multisampledRenderToTexture: boolean; drawPath?: DrawPath } {
    const projection = 'textureWidth' in layer;
    const layerAntialias = projection ? this.current && this.current.samples > 0 : layer.antialias;
    const ignoreDepthValues = typeof layer.ignoreDepthValues === 'boolean' ? layer.ignoreDepthValues : undefined;
    const multisampledRenderToTexture = this.renderer.extensions?.has?.('WEBGL_multisampled_render_to_texture') === true;
    // three.js 0.188 draws into its own 4-sample buffer and blits into the layer when its target multisamples and the layer
    // keeps depth (resolveDepthBuffer) or the extension is missing; otherwise it draws into the layer itself.
    const drawPath: DrawPath | undefined = !projection ? 'direct' : !this.current ? undefined
      : this.current.samples === 0 ? 'direct' : ignoreDepthValues !== false && multisampledRenderToTexture ? 'direct-multisampled' : 'copy';
    return { ...(this.built ? { framebufferScale: this.built.scale } : {}), ...(typeof layerAntialias === 'boolean' ? { layerAntialias } : {}),
      ...(ignoreDepthValues === undefined ? {} : { ignoreDepthValues }), multisampledRenderToTexture, ...(drawPath ? { drawPath } : {}) };
  }

  /** Starts `session` with a layer made from the current values. */
  async start(session: XRSession): Promise<void> {
    this.built = null;
    this.initialTarget = this.renderer.getRenderTarget();
    const values = this.wanted();
    await this.bind(session, values);
    this.built = values;
    // A value chosen while the session started.
    if (!same(this.built, this.wanted())) void this.refresh();
  }

  /** Makes the open session's layer again until it has the current values; resolves then, or once the session ended. */
  refresh(): Promise<void> {
    this.pending ??= this.remake().finally(() => { this.pending = null; });
    return this.pending;
  }

  /** Resolves once no layer is being made again. */
  idle(): Promise<void> {
    return this.pending ?? Promise.resolve();
  }

  private async remake(): Promise<void> {
    const xr = this.renderer.xr;
    for (let values = this.wanted(); xr.isPresenting && this.built && !same(this.built, values); values = this.wanted()) {
      const session = xr.getSession();
      if (!session) return;
      const space = xr.getReferenceSpace(), layer = xr.getBaseLayer(), old = this.current;
      // The new layer starts at the Foveation the old one shows, not three.js's own last value.
      if (typeof layer?.fixedFoveation === 'number') xr.setFoveation(layer.fixedFoveation);
      // Set before the bind: the new target can draw before setSession resolves.
      this.retiring = old && layer && 'textureWidth' in layer ? { target: old, layer, session } : null;
      try { await this.bind(session, values); }
      catch (error) {
        if (this.retiring?.target === old) this.retiring = null;
        if (xr.getSession() === session) console.warn('[runtime] the headset layer could not be made again:', error);
        return;
      }
      if (space) xr.setReferenceSpace(space);
      this.built = values;
    }
  }

  private async bind(session: XRSession, values: XrLayerValues): Promise<void> {
    const { renderer } = this, xr = renderer.xr;
    this.watchTargets();
    const undo: (() => void)[] = [];
    const presenting = xr.isPresenting;
    if (presenting) {
      // The session already started: the app's sessionstart listeners must not run again.
      const dispatch = xr.dispatchEvent.bind(xr) as (event: { type: string }) => void;
      undo.push(this.quietWarnings(), shadow(xr, 'dispatchEvent', (event: { type: string }) => { if (event.type !== 'sessionstart') dispatch(event); }));
    }
    const override = values.antialias !== (renderer.getContextAttributes?.()?.antialias === true);
    this.nextSamples = override && projectionLayers() ? (values.antialias ? 4 : 0) : null;
    const Layer = (globalThis as { XRWebGLLayer?: typeof XRWebGLLayer }).XRWebGLLayer;
    // Without the Layers API three.js asks XRWebGLLayer itself for the context's antialias.
    if (override && !projectionLayers() && typeof Layer === 'function') {
      const antialias = values.antialias;
      undo.push(shadow(globalThis, 'XRWebGLLayer', class extends Layer {
        constructor(s: XRSession, gl: WebGLRenderingContext | WebGL2RenderingContext, init?: XRWebGLLayerInit) { super(s, gl, { ...init, antialias }); }
      }));
    }
    // A projection layer made with no depth format reports ignoreDepthValues true, so three.js keeps its own depth.
    if (this.withoutDepth() && projectionLayers()) {
      const binding = (globalThis as unknown as { XRWebGLBinding: { prototype: { createProjectionLayer(init: { depthFormat?: unknown }): unknown } } }).XRWebGLBinding.prototype;
      const make = binding.createProjectionLayer;
      undo.push(shadow(binding, 'createProjectionLayer', function (this: unknown, init: { depthFormat?: unknown }) {
        const { depthFormat: _depth, ...rest } = init;
        return make.call(this, rest);
      }));
    }
    try {
      xr.setFramebufferScaleFactor(values.scale);
      // three.js returns to the target it finds here when the session ends, so a second start must find the page's own.
      const drawing = renderer.getRenderTarget();
      if (presenting) renderer.setRenderTarget(this.initialTarget);
      const started = xr.setSession(session);
      if (presenting) renderer.setRenderTarget(drawing);
      await started;
    } finally {
      for (const restore of undo) restore();
    }
  }

  // three.js hands each frame's projection textures to its session target here; a target first seen here is new.
  private watchTargets(): void {
    if (this.setTextures) return;
    const renderer = this.renderer as TargetRenderer;
    const original = this.setTextures = renderer.setRenderTargetTextures;
    renderer.setRenderTargetTextures = (target: XrTarget, color?: WebGLTexture, depth?: WebGLTexture) => {
      if (target.isXRRenderTarget && !this.seen.has(target)) {
        this.seen.add(target);
        // Before three.js first sets the target up: its samples are read only then.
        if (this.nextSamples !== null) { target.samples = this.nextSamples; this.nextSamples = null; }
        this.current = target;
        this.retire(original);
      }
      original.call(renderer, target, color, depth);
    };
  }

  // The old target's multisampled buffers are three.js's; its textures are the old layer's, which the browser frees.
  private retire(setTextures: SetTextures): void {
    const old = this.retiring;
    this.retiring = null;
    if (!old || old.target === this.current) return;
    setTextures.call(this.renderer, old.target, undefined, undefined);
    old.target.dispose();
    if (!old.session.renderState.layers?.includes(old.layer as XRProjectionLayer)) (old.layer as Partial<XRCompositionLayer>).destroy?.();
  }

  private quietWarnings(): () => void {
    const previous = THREE.getConsoleFunction() as ConsoleFunction | null;
    THREE.setConsoleFunction((type, message, ...params) => {
      if (type === 'warn' && REMAKE_WARNINGS.has(message)) return;
      if (previous) previous(type, message, ...params);
      else console[type](message, ...params);
    });
    return () => THREE.setConsoleFunction(previous as ConsoleFunction);
  }
}
