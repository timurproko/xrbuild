// Which three.js renderer an app draws with. WebGLRenderer stays the default; an app opts into WebGPURenderer
// (three/webgpu) with the `renderer: 'webgpu'` option of mountApp/createApp. WebGPURenderer uses the browser's WebGPU
// and falls back to its own WebGL 2 backend where WebGPU is missing, so a WebGPU app runs everywhere a WebGL one does.
import * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { getHostInfo } from './host.ts';
import { launchParameters } from './launch-parameters.ts';
import { pageRendering, type RenderingOption } from './page-rendering.ts';
import { detectXrMode, type XrSystemLike } from './webxr.ts';

export type AppRenderer = THREE.WebGLRenderer | WebGPURenderer;
export type RendererKind = 'webgl' | 'webgpu';
export type RendererBackend = 'webgpu' | 'webgl2';

/** The `renderer` option's value: what an app asks for in code. */
export type RendererOption = RendererKind;

export const isWebGPURenderer = (renderer: unknown): renderer is WebGPURenderer =>
  !!renderer && (renderer as { isWebGPURenderer?: boolean }).isWebGPURenderer === true;

/** True for a renderer that cannot run a draw before `await renderer.init()` has finished. */
export const needsInit = (renderer: AppRenderer): boolean => isWebGPURenderer(renderer) && !renderer.initialized;

/**
 * The renderer kind for this page. The development launch parameter `app-renderer=webgpu` forces WebGPU for an app that is
 * only partly ported (it never forces WebGL: an app that asked for WebGPU in code keeps it).
 */
export function resolveRendererKind(option: RendererOption | undefined, search = globalThis.location?.search ?? ''): RendererKind {
  if (option === 'webgpu') return 'webgpu';
  return launchParameters(new URLSearchParams(search)).get('app-renderer') === 'webgpu' ? 'webgpu' : 'webgl';
}

/** Builds the node that samples a texture across the viewport of the eye being drawn; the caller picks which backgrounds get one. */
export type EyeBackgroundFactory = (texture: THREE.Texture) => unknown;

/**
 * three r188 samples a plain 2D texture `scene.background` across the whole WebGPU canvas, so side by side each eye would show
 * half of the picture. This loads three's TSL module (with three/webgpu, so WebGL apps never download it) and returns the factory
 * of a `scene.backgroundNode` that samples the texture across the viewport of the eye being drawn instead.
 */
export async function loadEyeBackground(): Promise<EyeBackgroundFactory> {
  // @types/three 0.187 does not declare textureMatrix, which three r188 exports.
  const { texture, textureMatrix, vec3, viewportUV } = await import('three/tsl') as unknown as Record<string, (...args: any[]) => any> & { viewportUV: { flipY(): unknown } };
  const nodes = new WeakMap<THREE.Texture, unknown>();
  return map => {
    let node = nodes.get(map);
    if (!node) { node = texture(map, textureMatrix(map).mul(vec3(viewportUV.flipY(), 1)).xy); nodes.set(map, node); }
    return node as THREE.Texture;
  };
}

export interface CreateRendererOptions {
  renderer?: RendererOption;
  /** The app's own Anti-aliasing choice, as for `rendererOptions()`. */
  rendering?: RenderingOption;
  parameters?: THREE.WebGLRendererParameters;
}

/**
 * Whether the page asks for three's WebGL 2 backend: Backend is WebGL 2, or the page is a headset browser (no PC host and an
 * immersive session on offer). WebXR sessions only work on a WebGL context, so a headset always uses the WebGL 2 backend.
 */
export async function wantsWebGL2(options: Pick<CreateRendererOptions, 'rendering'>): Promise<boolean> {
  if (pageRendering(options.rendering).backend === 'webgl') return true;
  if (getHostInfo()) return false;
  return (await detectXrMode((globalThis.navigator as { xr?: XrSystemLike } | undefined)?.xr)) !== null;
}

/**
 * Creates the renderer an app asked for. A WebGPURenderer is returned before `init()` has finished: the runtime waits for it
 * (`AppRuntime.ready`), so no frame is drawn first. Loaded on demand, so apps on WebGLRenderer never download three/webgpu.
 */
export async function createAppRenderer(options: CreateRendererOptions = {}): Promise<AppRenderer> {
  const host = getHostInfo();
  const { antialias } = pageRendering(options.rendering);
  const base = { antialias: antialias === 'auto' ? !host?.stereo : false, powerPreference: 'high-performance' as const };
  if (resolveRendererKind(options.renderer) === 'webgl') return new THREE.WebGLRenderer({ ...base, ...options.parameters });
  const { WebGPURenderer } = await import('three/webgpu');
  const { alpha, canvas } = options.parameters ?? {};
  return new WebGPURenderer({ ...base, alpha, canvas: canvas as HTMLCanvasElement | undefined, forceWebGL: await wantsWebGL2(options) });
}

/** The one console line a WebGPU run prints, which the host copies into host.log. */
export interface RendererReport { renderer: RendererKind; backend: RendererBackend; adapter: string }

export const formatRendererReport = (report: RendererReport): string =>
  `[render] renderer ${report.renderer}, backend ${report.backend}, adapter ${report.adapter}`;

interface AdapterInfoLike { vendor?: string; architecture?: string; device?: string; description?: string }
interface BackendLike {
  isWebGPUBackend?: boolean; isWebGLBackend?: boolean;
  device?: { adapterInfo?: AdapterInfoLike };
  gl?: { getParameter(name: number): unknown; getExtension(name: string): { UNMASKED_RENDERER_WEBGL: number } | null; RENDERER: number };
}

/** The backend a renderer runs on; a WebGPURenderer knows it only once `init()` has finished. */
export function rendererBackend(renderer: AppRenderer): RendererBackend {
  return isWebGPURenderer(renderer) && (renderer as unknown as { backend?: BackendLike }).backend?.isWebGPUBackend ? 'webgpu' : 'webgl2';
}

/** The backend an initialized renderer runs on and the adapter's name as the browser reports it. */
export function describeRenderer(renderer: AppRenderer): RendererReport {
  if (!isWebGPURenderer(renderer)) return { renderer: 'webgl', backend: 'webgl2', adapter: webglAdapter(renderer.getContext?.() as BackendLike['gl']) };
  const backend = (renderer as unknown as { backend: BackendLike }).backend;
  if (rendererBackend(renderer) === 'webgpu') {
    const info = backend.device?.adapterInfo;
    const name = [info?.vendor, info?.device || info?.architecture, info?.description].filter(Boolean).join(' ');
    return { renderer: 'webgpu', backend: 'webgpu', adapter: name || 'unknown' };
  }
  return { renderer: 'webgpu', backend: 'webgl2', adapter: webglAdapter(backend.gl) };
}

function webglAdapter(gl: BackendLike['gl'] | undefined): string {
  if (!gl) return 'unknown';
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const name = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  return typeof name === 'string' && name ? name : 'unknown';
}
