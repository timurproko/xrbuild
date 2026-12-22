import * as THREE from 'three';
import React, { createContext, useEffect } from 'react';
import { advance, createRoot, extend, unmountComponentAtNode, useFrame, type RootStore, type RootState } from '@react-three/fiber';
import { createApp, rendererOptions, type AppFrame, type AppOptions, type AppRuntime } from '../index.ts';
import { createAppRenderer, resolveRendererKind, type AppRenderer, type RendererOption } from '../renderer-choice.ts';

// Fibre only constructs catalogue entries actually used as JSX elements.
extend(THREE as unknown as Parameters<typeof extend>[0]);
const attached = new WeakSet<AppRuntime>();
const noop = () => {};

/** Internal bridge context; never creates a second SDK runtime. */
export interface BridgeContext {
  app: AppRuntime;
  frame: AppFrame | null;
}
export const RuntimeContext = createContext<BridgeContext | null>(null);

/** New: SDK-owned renderer facade. Fiber may observe it, but cannot own output or XR. */
export function componentRenderer<R extends AppRenderer>(renderer: R): R {
  const blocked = new Set(['render', 'renderAsync', 'init', 'setSize', 'setPixelRatio', 'setAnimationLoop', 'dispose', 'forceContextLoss']);
  const xr = new Proxy(renderer.xr, {
    get(target, key) {
      if (['setAnimationLoop', 'setSession', 'addEventListener', 'removeEventListener'].includes(String(key))) return noop;
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
    set: () => true,
  });
  const shadowMap = { ...(renderer as Partial<THREE.WebGLRenderer>).shadowMap };
  return new Proxy(renderer, {
    get(target, key) {
      if (blocked.has(String(key))) return noop;
      if (key === 'xr') return xr;
      if (key === 'shadowMap') return shadowMap;
      if (key === 'renderLists') return { dispose: noop };
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
    // Fiber's colour/tone-mapping defaults must not restyle existing apps.
    set: () => true,
  });
}

class MountBoundary extends React.Component<{ children: React.ReactNode; fail(error: Error): void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { this.props.fail(error); }
  render() { return this.state.failed ? null : this.props.children; }
}
function Committed({ done, children }: { done(): void; children: React.ReactNode }) {
  // Also wait for frame subscriptions in non-DOM test/SSR environments, where
  // Fiber deliberately uses passive effects instead of layout effects.
  useEffect(done, [done]);
  return children;
}

function FrameOwner({ context, children }: { context: BridgeContext; children: React.ReactNode }) {
  // Positive priority disables Fiber's implicit gl.render. No drawing happens here.
  useFrame(noop, 1);
  return <RuntimeContext.Provider value={context}><group name="app-components">{children}</group></RuntimeContext.Provider>;
}

// Fiber assumes an orthographic frustum is expressed in canvas pixels. SDK
// cameras instead express it in scene units; mirror metadata, never its resize policy.
function sdkViewport(app: AppRuntime, fallback: RootState['viewport']['getCurrentViewport']): RootState['viewport']['getCurrentViewport'] {
  return (camera = app.camera, target = new THREE.Vector3(), size = { ...app.runtime.viewSize(), top: 0, left: 0 }) => {
    if (camera !== app.camera) return fallback(camera, target, size);
    const point = (target as THREE.Vector3).isVector3 ? target as THREE.Vector3 : new THREE.Vector3().fromArray(target as [number, number, number]);
    const distance = camera.getWorldPosition(new THREE.Vector3()).distanceTo(point);
    const managed = app.camera, matrix = managed.projectionMatrix.elements;
    const width = app.projection === 'orthographic' ? (managed.right - managed.left) / managed.zoom : 2 * distance / Math.abs(matrix[0]);
    const height = app.projection === 'orthographic' ? (managed.top - managed.bottom) / managed.zoom : 2 * distance / Math.abs(matrix[5]);
    return { width, height, factor: size.width / width, distance, aspect: size.width / size.height,
      top: size.top, left: size.left };
  };
}

/** New: options for an opt-in component mount. A supplied app is borrowed and must be stopped. */
export interface MountAppOptions extends Omit<AppOptions, 'autoStart' | 'setup' | 'frame'> {
  app?: AppRuntime;
  /**
   * `'webgpu'` draws with three.js WebGPURenderer (three/webgpu), on WebGPU where the browser has it and on three's own WebGL 2
   * backend otherwise. `mount.app` is then available once `mount.ready` has resolved, because the renderer starts asynchronously.
   * Ignored when `app` is supplied (that app already has its renderer). Default: WebGLRenderer.
   */
  renderer?: RendererOption;
  /** Defaults true. When false, the caller starts the SDK runtime after ready. */
  autoStart?: boolean;
}

/** New: one component tree and one SDK runtime, with explicit asynchronous teardown. */
export interface AppMount {
  /** For a `renderer: 'webgpu'` mount this throws until `ready` has resolved. */
  readonly app: AppRuntime;
  readonly ready: Promise<void>;
  update(children: React.ReactNode): void;
  dispose(): Promise<void>;
}

/** New: mount React content THROUGH the SDK, never through a Canvas runtime. */
export function mountApp(container: HTMLElement, children: React.ReactNode, options: MountAppOptions = {}): AppMount {
  const owned = !options.app;
  // A WebGPURenderer starts asynchronously (its module loads on demand and init() awaits the GPU), so its app exists after `ready`.
  const deferred = owned && resolveRendererKind(options.renderer) === 'webgpu';
  let renderer!: AppRenderer, app!: AppRuntime, camera!: AppRuntime['camera'] & { manual?: boolean };
  let previousManual: boolean | undefined;
  const context: BridgeContext = { app: undefined as unknown as AppRuntime, frame: null };
  let root!: ReturnType<typeof createRoot>;
  const attach = (made: AppRenderer) => {
    renderer = made;
    app = options.app ?? createApp(made, { ...options, autoStart: false });
    if (app.isDisposed || app.isRunning || attached.has(app)) throw new Error('Component mounting requires an unattached, stopped SDK runtime');
    attached.add(app);
    if (owned) container.appendChild(renderer.domElement);
    camera = app.camera as typeof app.camera & { manual?: boolean };
    previousManual = camera.manual;
    camera.manual = true;
    context.app = app;
    root = createRoot(renderer.domElement);
  };
  if (!deferred) attach(options.app?.renderer ?? new THREE.WebGLRenderer(rendererOptions(options.runtime?.rendering)));
  let store: RootStore | undefined;
  let retired = false;
  let disposal: Promise<void> | undefined;
  let offFrame = noop;
  let elapsed = 0;
  let tree = children;
  let retire!: () => void;
  const retirement = new Promise<void>((resolve) => { retire = resolve; });
  let committed!: () => void, failed!: (error: Error) => void;
  const commit = new Promise<void>((resolve, reject) => { committed = resolve; failed = reject; });
  const renderTree = () => { store = root.render(<MountBoundary fail={(error) => { failed(error); void dispose(); }}><Committed done={committed}><FrameOwner context={context}>{tree}</FrameOwner></Committed></MountBoundary>); };
  const size = () => ({ ...app.runtime.viewSize(), top: 0, left: 0 });
  const ready = (async () => {
    if (deferred) {
      const made = await createAppRenderer({ renderer: options.renderer, rendering: options.runtime?.rendering });
      // Disposed while the renderer started: nothing is attached, so its GPU resources are released here.
      if (retired) { made.dispose(); return; }
      try { attach(made); } catch (error) { made.dispose(); throw error; }
    }
    // No frame is drawn before a WebGPURenderer has finished init().
    if (!app.runtime.isRendererReady) await app.ready;
    if (retired) return;
    await root.configure({
      gl: componentRenderer(renderer), scene: app.scene, camera,
      frameloop: 'never', dpr: renderer.getPixelRatio(), size: size(),
      legacy: !THREE.ColorManagement.enabled,
      // No Fiber event manager is installed: SDK bindMouse is authoritative.
    });
    if (retired) return;
    app.runtime.view.syncHeadCamera(camera);
    // Obtain the public store before rendering app content, so its first render
    // already sees SDK scene-unit viewport metadata (not Fiber's pixel frustum).
    store = root.render(null);
    const getViewport = sdkViewport(app, store.getState().viewport.getCurrentViewport);
    const syncViewport = () => {
      const state = store!.getState(), view = size(), viewport = getViewport(camera, undefined, view);
      if (state.size.width !== view.width || state.size.height !== view.height
        || Object.entries(viewport).some(([key, value]) => state.viewport[key as keyof typeof viewport] !== value)) {
        state.set({ size: view, viewport: { ...state.viewport, ...viewport, getCurrentViewport: getViewport } });
      } else if (state.viewport.getCurrentViewport !== getViewport) {
        state.set({ viewport: { ...state.viewport, getCurrentViewport: getViewport } });
      }
    };
    syncViewport();
    renderTree();
    await Promise.race([commit, retirement]);
    if (retired) return;
    offFrame = app.onComponentFrame((frame) => {
      if (retired || !store) return;
      context.frame = frame;
      syncViewport();
      const state = store.getState();
      // In 'never' mode Fiber uses elapsed seconds, not RAF milliseconds. Seed the
      // clock explicitly so first/restart deltas stay SDK-derived (including zero).
      state.clock.elapsedTime = elapsed;
      elapsed += frame.deltaSeconds;
      advance(elapsed, false, state, frame.xrFrame ?? undefined);
    });
    if (options.autoStart !== false) app.start();
  })();

  const dispose = (): Promise<void> => {
    if (disposal) return disposal;
    retired = true;
    retire();
    app?.stop();
    offFrame();
    disposal = (async () => {
      await ready.catch(noop);
      if (!app) return; // The renderer never started: nothing was attached.
      // Component effects must clean up while their SDK still exists. Fiber's
      // supplied-renderer finalizer sees only the guarded facade.
      // Fiber's generic scene finalizer enumerates and disposes scene properties.
      // Caller-owned background/environment textures are not component resources.
      const hidden: [string, boolean][] = [];
      for (const [key, value] of Object.entries(app.scene)) {
        if (['background', 'environment', 'overrideMaterial'].includes(key) || (value && typeof value.dispose === 'function')) {
          const descriptor = Object.getOwnPropertyDescriptor(app.scene, key)!;
          if (descriptor.configurable && descriptor.enumerable) {
            hidden.push([key, true]); Object.defineProperty(app.scene, key, { enumerable: false });
          }
        }
      }
      try {
        await new Promise<void>((resolve) => unmountComponentAtNode(renderer.domElement, () => resolve()));
      } finally {
        for (const [key, enumerable] of hidden) Object.defineProperty(app.scene, key, { enumerable });
      }
      if (previousManual === undefined) delete camera.manual; else camera.manual = previousManual;
      // Fiber's scene bookkeeping belongs to this root, not to a later mount.
      delete (app.scene as THREE.Scene & { __r3f?: unknown }).__r3f;
      attached.delete(app);
      if (owned) {
        try { await app.runtime.exitXR(); }
        finally {
          app.dispose();
          renderer.dispose();
          (renderer as Partial<THREE.WebGLRenderer>).forceContextLoss?.();
          renderer.domElement.remove();
        }
      }
    })();
    return disposal;
  };
  // Failed configuration is rolled back too; keep the rejection visible to callers.
  void ready.catch(() => { void dispose(); });
  return { get app() { if (!app) throw new Error('The WebGPU renderer is still starting: await mount.ready first'); return app; }, ready, update(next) {
    if (retired) throw new Error('The component mount is disposed');
    tree = next;
    if (store) renderTree();
  }, dispose };
}
