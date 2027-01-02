// Off-axis stereo for a 3D display: the physical panel is a window into the scene.
// Each eye gets an asymmetric frustum through the panel's edges (Kooima's
// generalized perspective projection), and both eyes are drawn side by side
// into one canvas that the host hands to the display's runtime.
import * as THREE from 'three';
import { getHostInfo, type DisplayInfo } from './host.ts';
import { EYE_MARKER_COLORS } from './eye-marker-colors.ts';
import type { Vec3 } from './protocol.ts';
import type { EyePasses, EyeScenePass } from './render-passes.ts';
import type { SuspendedOverlays } from './app-ui-scope.ts';

/** Viewer position used before the tracker reports one, and for the head camera (panel frame, metres). */
export const NOMINAL_EYE: Vec3 = [0, 0, 0.6];
export const IPD_M = 0.063;

/**
 * Off-axis projection for an eye at (ex, ey, ez) in the panel frame looking at the
 * panel rectangle [-hw, hw] x [-hh, hh] in the plane z = 0. `near`/`far` are in any unit:
 * only the frustum ratios come from the panel geometry.
 */
export function offAxisProjection(target: THREE.Matrix4, eye: Vec3, hw: number, hh: number, near: number, far: number): THREE.Matrix4 {
  const [ex, ey, ez] = eye;
  const s = near / Math.max(ez, 1e-4);
  const l = (-hw - ex) * s, r = (hw - ex) * s;
  const b = (-hh - ey) * s, t = (hh - ey) * s;
  return target.set(
    (2 * near) / (r - l), 0, (r + l) / (r - l), 0,
    0, (2 * near) / (t - b), (t + b) / (t - b), 0,
    0, 0, -(far + near) / (far - near), (-2 * far * near) / (far - near),
    0, 0, -1, 0,
  );
}

/**
 * How panel metres map into the scene.
 *  - 'camera' (default): the panel hangs in front of the app's camera, so whatever the camera
 *    looks at stays in view as the app moves its camera (OrbitControls etc.). Content at
 *    `focusDistance` scene units from the camera appears on the glass; nearer content pops out.
 *  - 'world': the panel centre sits at `center`, oriented by `quaternion`, `scale` scene units per metre.
 */
export type PanelMapping =
  | { mode: 'camera'; focusDistance?: number }
  | { mode: 'world'; center: THREE.Vector3; scale: number; quaternion?: THREE.Quaternion };

export type AppCamera = THREE.PerspectiveCamera | THREE.OrthographicCamera;

export interface StereoOptions {
  mapping?: PanelMapping;
  /** render resolution multiplier per eye (1 = panel pixels); lower it to save GPU */
  resolutionScale?: number;
}

export class PanelFrame {
  /** panel metres -> world (includes scale) */
  readonly toWorld = new THREE.Matrix4();
  readonly toPanel = new THREE.Matrix4();
  /** world orientation of the panel axes */
  readonly quaternion = new THREE.Quaternion();
  /** scene units per panel metre */
  scale = 1;

  update(mapping: PanelMapping, head: THREE.Camera): void {
    if (mapping.mode === 'world') {
      this.scale = mapping.scale;
      this.quaternion.copy(mapping.quaternion ?? new THREE.Quaternion());
      this.toWorld.compose(mapping.center, this.quaternion, new THREE.Vector3(this.scale, this.scale, this.scale));
    } else {
      head.updateMatrixWorld();
      const pos = new THREE.Vector3(), scl = new THREE.Vector3();
      head.matrixWorld.decompose(pos, this.quaternion, scl);
      const focus = mapping.focusDistance ?? Math.max(pos.length(), 1e-3);
      // The nominal viewer sits exactly at the camera: panel centre is `focus` ahead, and
      // `focus` scene units correspond to the nominal viewing distance.
      this.scale = focus / NOMINAL_EYE[2];
      const local = new THREE.Matrix4().compose(
        new THREE.Vector3(-NOMINAL_EYE[0] * this.scale, -NOMINAL_EYE[1] * this.scale, -focus),
        new THREE.Quaternion(),
        new THREE.Vector3(this.scale, this.scale, this.scale),
      );
      this.toWorld.compose(pos, this.quaternion, new THREE.Vector3(1, 1, 1)).multiply(local);
    }
    this.toPanel.copy(this.toWorld).invert();
  }

  pointToWorld(p: Vec3, out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(p[0], p[1], p[2]).applyMatrix4(this.toWorld);
  }
}

/** A camera positioned at a physical eye, looking through the panel rectangle. */
export function placeEyeCamera(cam: THREE.PerspectiveCamera, eye: Vec3, panel: PanelFrame, display: DisplayInfo, near: number, far: number): void {
  cam.matrixAutoUpdate = false;
  const pos = panel.pointToWorld(eye);
  cam.matrixWorld.compose(pos, panel.quaternion, new THREE.Vector3(1, 1, 1));
  cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
  cam.position.copy(pos);
  cam.quaternion.copy(panel.quaternion);
  cam.near = near;
  cam.far = far;
  offAxisProjection(cam.projectionMatrix, eye, display.widthM / 2, display.heightM / 2, near, far);
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
}

/** Inward-facing planes for the finite immersive window. Three retains non-negative signed distances. */
export function panelCropPlanes(panel: PanelFrame, display: DisplayInfo): THREE.Plane[] {
  const hw = display.widthM / 2, hh = display.heightM / 2;
  return [
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), hw),
    new THREE.Plane(new THREE.Vector3(1, 0, 0), hw),
    new THREE.Plane(new THREE.Vector3(0, -1, 0), hh),
    new THREE.Plane(new THREE.Vector3(0, 1, 0), hh),
  ].map((plane) => plane.applyMatrix4(panel.toWorld));
}

const CLIPPING_CHUNKS = /#include <clipping_planes(?:_pars)?_(?:vertex|fragment)>/g;
function withoutClipping(shader: { vertexShader: string; fragmentShader: string }): void {
  shader.vertexShader = shader.vertexShader.replace(CLIPPING_CHUNKS, '');
  shader.fragmentShader = shader.fragmentShader.replace(CLIPPING_CHUNKS, '');
}
const outsideCropKey = () => 'app-outside-crop';

/**
 * Leaves a material out of the panel crop: it draws whole past the panel's edges while the app's content is cropped,
 * in the same pass and draw order. For the runtime's hands, rays, controller models and cursor.
 */
export function outsideCrop<T extends THREE.Material>(material: T): T {
  material.onBeforeCompile = withoutClipping;
  material.customProgramCacheKey = outsideCropKey;
  return material;
}

/** Clear only the current eye/target. WebGL masks even clears after a depthWrite: false draw. */
export function clearOverlayDepth(renderer: THREE.WebGLRenderer): void {
  renderer.state.buffers.depth.setMask(true);
  renderer.clearDepth();
}

export interface EyePair {
  left: Vec3;
  right: Vec3;
}

/** A raw SBS window addresses each eye half; a woven display's pointer already spans the physical panel. */
export function pointerEyePosition(u: number, stereo: boolean, spansPanel: boolean): { u: number; eye: 'left' | 'right' | null } {
  if (!stereo || spansPanel) return { u, eye: null };
  const eye = u >= 0.5 ? 'right' : 'left';
  return { u: Math.min(1, eye === 'right' ? (u - 0.5) * 2 : u * 2), eye };
}

export function nominalEyes(): EyePair {
  const [x, y, z] = NOMINAL_EYE;
  return { left: [x - IPD_M / 2, y, z], right: [x + IPD_M / 2, y, z] };
}

/**
 * Renders a scene for a 3D display. In stereo the canvas is 2 x eye width: left eye in
 * the left half, right eye in the right half. Without a host it renders one view
 * from the nominal eye, so the browser shows what the centre viewer would see.
 */
export class StereoRenderer {
  readonly panel = new PanelFrame();
  readonly leftCamera = new THREE.PerspectiveCamera();
  readonly rightCamera = new THREE.PerspectiveCamera();
  mapping: PanelMapping;
  resolutionScale: number;
  /** Called just before every render() call of render(): one per eye (the renderer debug topic's baseline). */
  onBeforePass: (() => void) | null = null;
  /** Called after every render() call of render(): one per eye (the renderer debug topic counts passes). */
  onPass: (() => void) | null = null;
  /** The app's anti-aliasing passes (render-passes.ts); null draws each eye directly. */
  passes: EyePasses | null = null;
  /** The scene size Upscale gives an eye of the given drawing size; null (Upscale Off) or a missing `scenePass` draws each eye directly. */
  upscaledSize: ((eye: { width: number; height: number }) => { width: number; height: number }) | null = null;
  scenePass: EyeScenePass | null = null;
  /** Hides what Upscale keeps out of the reduced scene (UI, hands, cursor, controls) and says which roots it hid. */
  hideOverlays: (() => SuspendedOverlays) | null = null;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly display: DisplayInfo;
  /** Share of the page's eye width that is drawn (Eye width Panel, where the display's window shows less); null draws all of it. */
  private widthShare: number | null = null;
  private readonly videoEyeMarker = (() => {
    const run = getHostInfo()?.handProfileRunId, launch = new URLSearchParams(globalThis.location?.search);
    // The test adds this to the owned launch URL, never to the app or package on disk.
    return !!run && launch.get('app-video-eye-marker') === run;
  })();
  private _stereo: boolean;
  private eyeW: number;
  private eyeH: number;

  constructor(renderer: THREE.WebGLRenderer, display: DisplayInfo, stereo: boolean, eyeSize: { width: number; height: number }, options: StereoOptions = {}) {
    this.renderer = renderer;
    this.display = display;
    this._stereo = stereo;
    this.eyeW = eyeSize.width;
    this.eyeH = eyeSize.height;
    this.mapping = options.mapping ?? { mode: 'camera' };
    this.resolutionScale = options.resolutionScale ?? 1;
  }

  /** true: two eyes side by side; false: one view from between the eyes */
  get stereo(): boolean {
    return this._stereo;
  }

  /** Switches between side by side and mono; call applyCanvasSize() afterwards (Runtime.setSize does). */
  setStereo(stereo: boolean): void {
    this._stereo = stereo;
  }

  /** Size of one eye's view in CSS pixels: what the app should use for its camera aspect and layout. */
  viewSize(): { width: number; height: number } {
    return { width: this.eyeW, height: this.eyeH };
  }

  setEyeSize(width: number, height: number): void {
    this.eyeW = width;
    this.eyeH = height;
  }

  /**
   * Draws each eye at `share` of the page's eye width (before the resolution scale), or at all of it for null. Call
   * applyCanvasSize() afterwards. The canvas keeps its CSS size, so layout and pointer mapping do not change.
   */
  setWidthShare(share: number | null): void {
    this.widthShare = share;
  }

  /** One eye's drawing size in device pixels: what its viewport, anti-aliasing and ambient occlusion passes and Upscale work from. */
  drawingSize(): { width: number; height: number } {
    return { width: Math.max(1, Math.round(this.drawW * this.resolutionScale)), height: Math.max(1, Math.round(this.eyeH * this.resolutionScale)) };
  }

  private get drawW(): number {
    return this.widthShare !== null && this.widthShare > 0 && this.widthShare < 1 ? Math.max(1, Math.round(this.eyeW * this.widthShare)) : this.eyeW;
  }

  /** Sizes the canvas: 2 x eye width in stereo, the eye size otherwise. */
  applyCanvasSize(): void {
    const eyes = this._stereo ? 2 : 1;
    const style = this.renderer.domElement?.style;
    this.renderer.setPixelRatio(this.resolutionScale);
    if (this.drawW === this.eyeW) {
      this.renderer.setSize(eyes * this.eyeW, this.eyeH, true);
      if (style) style.imageRendering = '';
      return;
    }
    // The buffer is narrower than the canvas's CSS box. Nearest sampling enlarges it exactly, so a host that squeezes the
    // page back down by the same factor receives the drawn pixels, not a blend of neighbours.
    this.renderer.setSize(eyes * this.drawW, this.eyeH, false);
    if (style) { style.width = `${eyes * this.eyeW}px`; style.height = `${this.eyeH}px`; style.imageRendering = 'pixelated'; }
  }

  /**
   * Makes the head camera's projection the nominal viewer's window frustum, so raycasting
   * and screen projections in app code match what is drawn.
   */
  syncHeadCamera(head: AppCamera): void {
    this.panel.update(this.mapping, head);
    if ((head as THREE.PerspectiveCamera).isPerspectiveCamera) {
      const eye = NOMINAL_EYE;
      offAxisProjection(head.projectionMatrix, eye, this.display.widthM / 2, this.display.heightM / 2, head.near, head.far);
      head.projectionMatrixInverse.copy(head.projectionMatrix).invert();
    }
  }

  /** One eye into the current viewport: through the anti-aliasing passes when the app chose some. */
  private draw(scene: THREE.Scene, camera: THREE.Camera, foreground?: (camera: THREE.Camera) => void): void {
    if (this.scenePass && this.hideOverlays && this.upscaledSize) this.drawUpscaled(this.scenePass, this.hideOverlays, this.upscaledSize, scene, camera);
    else if (this.passes) this.passes.render(scene, camera, this.drawW, this.eyeH);
    else this.renderer.render(scene, camera);
    foreground?.(camera); // Same eye and viewport, after the app's own draws and post-processing.
  }

  /** The scene at the reduced size, enlarged into the eye; then only the overlays, at full output, over it. */
  private drawUpscaled(pass: EyeScenePass, hide: () => SuspendedOverlays, sizeOf: NonNullable<StereoRenderer['upscaledSize']>, scene: THREE.Scene, camera: THREE.Camera): void {
    const size = sizeOf(this.drawingSize());
    const overlays = hide();
    try { pass.render(scene, camera, size.width, size.height); } finally { overlays.restore(); }
    if (!overlays.roots.size) return;
    // The scene's lights and environment stay in the draw; its background and everything else are already in the eye.
    const restoreVisibility = overlays.showOnly(scene);
    const r = this.renderer, background = scene.background, autoClear = r.autoClear;
    scene.background = null;
    r.autoClear = false;
    try { r.render(scene, camera); } finally {
      r.autoClear = autoClear;
      scene.background = background;
      restoreVisibility();
    }
  }

  /** Renders both eyes, or the configured orthographic camera directly in mono. */
  render(scene: THREE.Scene, head: AppCamera, eyes: EyePair, foreground?: (camera: THREE.Camera) => void): void {
    this.syncHeadCamera(head);
    const dw = this.drawW;
    const r = this.renderer;
    if (!this._stereo && (head as THREE.OrthographicCamera).isOrthographicCamera) {
      r.setScissorTest(false);
      r.setViewport(0, 0, dw, this.eyeH);
      this.onBeforePass?.();
      this.draw(scene, head, foreground);
      this.onPass?.();
      return;
    }
    if (!this._stereo) {
      const mid: Vec3 = [(eyes.left[0] + eyes.right[0]) / 2, (eyes.left[1] + eyes.right[1]) / 2, (eyes.left[2] + eyes.right[2]) / 2];
      placeEyeCamera(this.leftCamera, mid, this.panel, this.display, head.near, head.far);
      r.setScissorTest(false);
      r.setViewport(0, 0, dw, this.eyeH);
      this.onBeforePass?.();
      this.draw(scene, this.leftCamera, foreground);
      this.onPass?.();
      return;
    }
    placeEyeCamera(this.leftCamera, eyes.left, this.panel, this.display, head.near, head.far);
    placeEyeCamera(this.rightCamera, eyes.right, this.panel, this.display, head.near, head.far);
    r.setScissorTest(true);
    r.setViewport(0, 0, dw, this.eyeH);
    r.setScissor(0, 0, dw, this.eyeH);
    this.onBeforePass?.();
    this.draw(scene, this.leftCamera, foreground);
    this.onPass?.();
    r.setViewport(dw, 0, dw, this.eyeH);
    r.setScissor(dw, 0, dw, this.eyeH);
    this.onBeforePass?.();
    this.draw(scene, this.rightCamera, foreground);
    this.onPass?.();
    if (this.videoEyeMarker) this.drawVideoEyeMarkers(dw, this.eyeH);
    r.setScissorTest(false);
    r.setViewport(0, 0, dw * 2, this.eyeH);
  }

  private drawVideoEyeMarkers(width: number, height: number): void {
    const r = this.renderer, clear = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
    const w = Math.round(width / 8), h = Math.round(height / 8);
    r.setScissorTest(true);
    r.state.buffers.color.setMask(true);
    // Two swatches in opposite order, at the same place in each eye (readVideoEye in eye-halves.mjs).
    for (const [eye, x] of [[0, 0], [1, width]] as const) for (const slot of [0, 1]) {
      r.setScissor(x + (1 + slot) * w, height - 2 * h, w, h);
      r.setClearColor(eye === slot ? EYE_MARKER_COLORS.left : EYE_MARKER_COLORS.right, 1);
      r.clear(true, false, false);
    }
    r.setClearColor(clear, alpha);
    r.setScissor(width, 0, width, height);
  }
}
