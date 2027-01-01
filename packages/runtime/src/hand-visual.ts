// Hand rendering: translucent blue joint spheres (15 mm) and bone cylinders (15 mm thick),
// alpha 0.33; plus a white 30 mm sphere at the pinch centre while pinching or grabbing.
import * as THREE from 'three';
import { HAND_APPEARANCE_DEFAULTS, type HandAppearance } from './hand-profile.ts';
import type { Hand } from './hands.ts';
import { clearOverlayDepth, outsideCrop, type PanelFrame } from './stereo.ts';
import { HANDS_RENDER_ORDER, HandMeshVisual } from './hand-mesh-visual.ts';
import type { MeshDrawSurface } from './hand-mesh-protocol.ts';

const BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];
const MAX_HANDS = 2;

export interface HandVisualStyle {
  /** joint sphere diameter, metres */
  jointDiameterM: number;
  /** bone cylinder diameter, metres */
  boneDiameterM: number;
  jointColor: THREE.ColorRepresentation;
  boneColor: THREE.ColorRepresentation;
  opacity: number;
  /** 0 matte .. 1 glossy; bones use roughness 1 - shininess, joints stay softer */
  shininess: number;
  /** pinch-centre sphere diameter, metres (0 = off) */
  pinchDiameterM: number;
}

/** The default look. */
export const DEFAULT_HAND_STYLE: HandVisualStyle = {
  jointDiameterM: 0.015,
  boneDiameterM: 0.015,
  jointColor: new THREE.Color(0, 0.541, 1),
  boneColor: new THREE.Color(0, 0.482, 1),
  opacity: 0.333,
  shininess: 0.9,
  pinchDiameterM: 0.03,
};

/** Joint and bone roughness for a shininess: .9 gives the original .5 and .1; joints stay softer than bones. */
/**
 * A small studio reflection (bright top, soft key light, dark floor) owned by the hand material: without something to
 * reflect, roughness only moves a tiny highlight. Shared by every hand; three.js prefilters it per renderer.
 */
let studio: THREE.DataTexture | null = null;
export function handStudioEnvironment(): THREE.DataTexture {
  if (studio) return studio;
  const width = 64, height = 32, data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const v = y / (height - 1), key = x > width * .55 && x < width * .8 && v > .6 && v < .85;
    const level = key ? 1 : v > .8 ? .9 : v > .55 ? .3 : v > .45 ? .55 : .04;
    const i = (y * width + x) * 4; data[i] = data[i + 1] = data[i + 2] = Math.round(255 * level); data[i + 3] = 255;
  }
  studio = new THREE.DataTexture(data, width, height);
  studio.mapping = THREE.EquirectangularReflectionMapping; studio.colorSpace = THREE.SRGBColorSpace;
  studio.magFilter = studio.minFilter = THREE.LinearFilter; studio.needsUpdate = true;
  return studio;
}

/**
 * three filters a reflection map with three shaders the first time a material draws with it, and that first draw waits
 * for the driver to finish compiling them (most of a first hand frame's 0.2 s with a GPU). Running the filter once over
 * a view of the renderer whose draws only compile starts all three in parallel (KHR_parallel_shader_compile). The
 * returned generator's materials keep those programs until the real filtering has taken them.
 */
async function compileReflectionFilters(renderer: THREE.WebGLRenderer, texture: THREE.Texture): Promise<THREE.PMREMGenerator> {
  const compiled = new Map<THREE.Material, Promise<unknown>>();
  // Render targets stay real: a program's cache key depends on the colour space of the target it draws into.
  const compileOnly = Object.create(renderer) as THREE.WebGLRenderer;
  compileOnly.render = (object, camera) => {
    const material = (object as THREE.Mesh).material as THREE.Material;
    if (!compiled.has(material)) compiled.set(material, renderer.compileAsync(object, camera));
  };
  const generator = new THREE.PMREMGenerator(compileOnly);
  generator.fromEquirectangular(texture).dispose();
  await Promise.all(compiled.values());
  // With a GPU, a program reported compiled can still hold its first use for 0.1 to 0.2 s. Waiting for the window showing
  // the canvas to present two frames, then for the GPU to finish its queued work, made that rare in measurements (2 of 13
  // openings); either wait alone left it in a quarter to a half of them.
  const view = renderer.domElement.ownerDocument?.defaultView ?? globalThis;
  for (let frame = 0; frame < 2; frame++) await new Promise(resolve => view.requestAnimationFrame(resolve));
  await gpuFinished(renderer.getContext());
  return generator;
}

/** Resolves once the GPU has finished the work queued so far. Checking a fence never blocks the page, unlike any read. */
async function gpuFinished(gl: WebGLRenderingContext | WebGL2RenderingContext): Promise<void> {
  if (!('fenceSync' in gl)) return;
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) return;
  gl.flush();
  try { while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) await new Promise(resolve => setTimeout(resolve, 10)); }
  finally { gl.deleteSync(fence); }
}

/**
 * Compiles the shaders and reflection map of every HandVisual in `scene` ahead of time, so the first frame that draws a
 * hand does not wait for them. With a GPU they compile in the background; with software rendering the browser still
 * finishes them within one of the page's next frames. Resolves once they are ready; a hand drawn before then compiles
 * what is left the usual, blocking way. Resolves false, compiling nothing, where the renderer is software: the driver
 * compiles on the page's own thread there, so this would only move the first hand's 1.4 to 1.6 s block (measured on one
 * core) to the session start, while its extra frame waits and a parallel compile starve the rest of a loaded machine; the
 * hosted Windows runners, which have no GPU, then timed out page commands during that block.
 */
export async function compileHandVisuals(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<boolean> {
  const visuals: HandVisual[] = [];
  scene.traverse(object => { if (object instanceof HandVisual) visuals.push(object); });
  if (!visuals.length || isSoftwareRenderer(renderer)) return false;
  const filters = await compileReflectionFilters(renderer, handStudioEnvironment());
  // The first compile filters the reflection map with the programs just linked, so they are released only after it.
  const compiled = visuals.map(visual => renderer.compileAsync(visual, camera, scene));
  filters.dispose();
  await Promise.all(compiled);
  return true;
}

/** True where WebGL runs on the CPU (SwiftShader, WARP's Basic Render Driver, llvmpipe), which a hardware-less browser reports. */
export function isSoftwareRenderer(renderer: THREE.WebGLRenderer): boolean {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  return !!info && /swiftshader|basic render driver|llvmpipe|softpipe|software/i.test(String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)));
}

/** Whether a draw of `root` reaches `object`: it and every object on the way are visible. */
function reaches(root: THREE.Object3D, object: THREE.Object3D): boolean {
  let found = false;
  root.traverseVisible(child => { found ||= child === object; });
  return found;
}

/**
 * Compiles one HandVisual's shaders and reflection map before the first frame that draws a hand, in the renderer state
 * that frame draws it in. A program's cache key holds the colour space and tone mapping of the target it draws into, the
 * clipping planes and the scene's lights and fog, and a page may draw hands into the canvas, an anti-aliasing pass's float
 * target or Upscale's full-output overlay draw. A compile outside the draw that would show the hands can therefore build a
 * program their first frame does not use.
 */
export class HandVisualPrecompile {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly visual: HandVisual;
  private filters: THREE.PMREMGenerator | null = null;
  private settled: Promise<void> | null = null;
  private settle = () => {};
  private closed = false;

  constructor(renderer: THREE.WebGLRenderer, visual: HandVisual) {
    this.renderer = renderer;
    this.visual = visual;
  }

  /** Settles once the visual's shaders and reflection map are compiled; null until `start`. */
  get compiled(): Promise<void> | null { return this.settled; }

  /** Compiles the reflection map's filters in the background; the next frame without a hand compiles the rest. */
  start(): void {
    if (this.settled || this.closed) return;
    this.settled = new Promise(resolve => { this.settle = resolve; });
    compileReflectionFilters(this.renderer, handStudioEnvironment()).then(filters => {
      if (this.closed) { filters.dispose(); this.settle(); } else this.filters = filters;
    }, error => { console.warn('[hands] could not compile the hand visual ahead of the first hand', error); this.settle(); });
  }

  /**
   * Call before a frame's draws; call what it returns after them. Once the filters are compiled, a frame without a hand
   * lets the visual take part in its draws without being drawn: the first draw that would show it draws without it, then
   * compiles it in that draw's state.
   */
  beginFrame(): (() => void) | null {
    const filters = this.filters;
    if (!filters) return null;
    this.filters = null;
    // A hand drawn this frame filters the map with the filters' programs and compiles the rest the usual, blocking way.
    if (this.visual.visible) return () => { filters.dispose(); this.settle(); };
    const { renderer, visual } = this, render = renderer.render;
    let depth = 0, compiled: Promise<unknown> | null = null;
    renderer.render = (root, camera) => {
      const scene = root as THREE.Scene;
      // A nested draw, such as the filtering inside the compile, is not where the visual draws.
      const own = !depth && !compiled && !scene.overrideMaterial && reaches(scene, visual);
      if (own) visual.visible = false;
      depth++;
      try { render.call(renderer, scene, camera); } finally { depth--; }
      if (!own) return;
      // A failed compile must not cost the frame: the first hand then compiles the usual way.
      try { compiled = renderer.compileAsync(visual, camera, scene); }
      catch (error) { compiled = Promise.resolve(); console.warn('[hands] could not compile the hand visual ahead of the first hand', error); }
    };
    visual.visible = true;
    return () => {
      renderer.render = render;
      visual.visible = false;
      // The compile has filtered the reflection map with the filters' programs, so nothing needs them any more.
      filters.dispose();
      void (compiled ?? Promise.resolve()).then(() => this.settle());
    };
  }

  dispose(): void {
    this.closed = true;
    this.filters?.dispose(); this.filters = null;
    this.settle();
  }
}

export function skeletonRoughness(shininess: number): [number, number] {
  const s = Math.min(1, Math.max(0, shininess));
  return [1 - s * 5 / 9, 1 - s];
}

export { HANDS_RENDER_ORDER, clearOverlayDepth as clearDepthForHands };

function handsDepthClear(): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ transparent: true, colorWrite: false, depthWrite: false, depthTest: false }));
  mesh.name = 'app-hands-depth-clear';
  mesh.frustumCulled = false;
  mesh.renderOrder = HANDS_RENDER_ORDER;
  mesh.raycast = () => {};
  mesh.onBeforeRender = clearOverlayDepth;
  return mesh;
}

export class HandVisual extends THREE.Group {
  readonly style: HandVisualStyle;
  private readonly joints: THREE.InstancedMesh;
  private readonly bones: THREE.InstancedMesh;
  private readonly pinchSpheres: THREE.Mesh[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly boneUp = new THREE.Vector3(0, 1, 0);
  private readonly baseStyle: HandVisualStyle;
  private showJoints = true;
  private showBones = true;
  private showIndicator = true;
  private meshVisual: HandMeshVisual | null = null;
  private readonly depthClear = handsDepthClear();
  /**
   * true (default): hands are drawn over the scene, never cut by app geometry. false: the scene's depth occludes them
   * (a hand behind a table is hidden by it). The hand's own parts keep their order either way.
   */
  get overScene(): boolean { return this.depthClear.visible; }
  set overScene(value: boolean) { this.depthClear.visible = value; }
  /** View-only display switches (a viewer's Display menu); the saved appearance still decides joints/bones/indicator. */
  private displaySkeleton = true;
  private displayMesh = true;
  private meshViewStyle: { color: string; brightness: number } | null = null;
  /** The preset's mesh colour and brightness (its appearance), once a profile has been applied. */
  private profileMeshStyle: { color: THREE.Color; brightness: number } | null = null;
  private meshStyle(): { color: string | THREE.Color; brightness: number } | null { return this.meshViewStyle ?? this.profileMeshStyle; }
  /** A viewer's live mesh color and brightness; null returns to the preset's (or, without a preset, the bone color). */
  setMeshStyle(style: { color: string; brightness: number } | null): void { this.meshViewStyle = style; this.meshVisual?.setViewStyle(this.meshStyle()); }
  /** Apply run-only rendering state without altering skeleton input, mesh generation or gestures. */
  applyDrawing(drawing?: { skeleton: boolean; mesh: boolean; meshStyle: { color: string; brightness: number } | null }): void {
    if (!drawing) return;
    this.setDisplay(drawing); this.setMeshStyle(drawing.meshStyle);
  }
  setDisplay({ skeleton, mesh }: { skeleton?: boolean; mesh?: boolean }): void {
    if (skeleton !== undefined) this.displaySkeleton = skeleton;
    if (mesh !== undefined) this.displayMesh = mesh;
    this.joints.visible = this.showJoints && this.displaySkeleton; this.bones.visible = this.showBones && this.displaySkeleton;
    if (!this.displaySkeleton) for (const pin of this.pinchSpheres) pin.visible = false;
    if (this.meshVisual) this.meshVisual.visible = this.displayMesh;
  }
  updateMeshes(surfaces: MeshDrawSurface[], panel: PanelFrame): void {
    if (!this.meshVisual && !surfaces.length) return;
    if (!this.meshVisual) {
      this.meshVisual = new HandMeshVisual();
      this.meshVisual.renderOrder = this.renderOrder; // A nested Group starts its own sort key.
      this.meshVisual.visible = this.displayMesh;
      this.meshVisual.setViewStyle(this.meshStyle());
      this.add(this.meshVisual);
    }
    this.meshVisual.update(surfaces, panel, this.style);
    // The mesh shows itself when it has surfaces; a viewer's Display choice still hides it.
    if (!this.displayMesh) this.meshVisual.visible = false;
  }
  disposeMeshes(): void { this.meshVisual?.dispose(); this.meshVisual = null; }

  constructor(style: Partial<HandVisualStyle> = {}) {
    super();
    this.userData.ambientOcclusion = false;
    this.name = 'app-hands';
    // Three sorts transparent draws by group first, then mesh. Reserve the last finite group
    // above all UI overlays; the existing mesh orders put the depth clear before every part.
    this.renderOrder = Number.MAX_VALUE;
    this.style = { ...DEFAULT_HAND_STYLE, ...style };
    this.baseStyle = { ...this.style, jointColor: new THREE.Color(this.style.jointColor), boneColor: new THREE.Color(this.style.boneColor) };
    const mat = (color: THREE.ColorRepresentation, roughness: number) =>
      outsideCrop(new THREE.MeshStandardMaterial({ color, transparent: true, opacity: this.style.opacity, roughness, metalness: 0, depthWrite: false,
        envMap: handStudioEnvironment(), envMapIntensity: this.style.shininess }));
    const [jointRoughness, boneRoughness] = skeletonRoughness(this.style.shininess);
    this.joints = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 16, 12), mat(this.style.jointColor, jointRoughness), MAX_HANDS * 21);
    this.bones = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, true), mat(this.style.boneColor, boneRoughness), MAX_HANDS * BONES.length);
    for (const mesh of [this.joints, this.bones]) {
      mesh.frustumCulled = false;
      mesh.renderOrder = HANDS_RENDER_ORDER + 20;
    }
    for (let i = 0; i < MAX_HANDS; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), outsideCrop(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 })));
      p.visible = false;
      p.renderOrder = HANDS_RENDER_ORDER + 21;
      this.pinchSpheres.push(p);
    }
    // The depth clear is last among the children; its render order, not its place, makes it run first.
    this.add(this.joints, this.bones, ...this.pinchSpheres, this.depthClear);
  }

  /** Drawing only: never changes input, gestures, panel mapping or interaction radii. */
  applyAppearance(overrides: Partial<HandAppearance> = {}): void {
    const a = { ...HAND_APPEARANCE_DEFAULTS, ...overrides };
    Object.assign(this.style, this.baseStyle);
    if (overrides.jointDiameterMm !== undefined) this.style.jointDiameterM = a.jointDiameterMm / 1000;
    if (overrides.boneDiameterMm !== undefined) this.style.boneDiameterM = a.boneDiameterMm / 1000;
    if (overrides.indicatorDiameterMm !== undefined) this.style.pinchDiameterM = a.indicatorDiameterMm / 1000;
    this.style.opacity = overrides.opacity ?? this.baseStyle.opacity;
    this.style.shininess = overrides.shininess ?? this.baseStyle.shininess;
    const [jointRoughness, boneRoughness] = skeletonRoughness(this.style.shininess);
    this.style.jointColor = overrides.jointColorLinear ? new THREE.Color(...a.jointColorLinear) : this.baseStyle.jointColor;
    this.style.boneColor = overrides.boneColorLinear ? new THREE.Color(...a.boneColorLinear) : this.baseStyle.boneColor;
    for (const [mesh, color, roughness] of [[this.joints, this.style.jointColor, jointRoughness], [this.bones, this.style.boneColor, boneRoughness]] as const) {
      const material = mesh.material as THREE.MeshStandardMaterial;
      // Shininess sharpens the reflection (roughness) and strengthens it, so matte hands reflect nothing.
      material.color.set(color); material.opacity = this.style.opacity; material.roughness = roughness; material.envMapIntensity = this.style.shininess;
    }
    this.showJoints = a.showJoints; this.showBones = a.showBones; this.showIndicator = a.showPinchGrabIndicator;
    this.joints.visible = this.showJoints && this.displaySkeleton; this.bones.visible = this.showBones && this.displaySkeleton;
    for (const pin of this.pinchSpheres) {
      const material = pin.material as THREE.MeshBasicMaterial;
      material.color.setRGB(...a.indicatorColorLinear); material.opacity = a.indicatorOpacity;
      if (!this.showIndicator) pin.visible = false;
    }
    // The mesh wears the preset's skin colour unless a viewer is tuning it live.
    this.profileMeshStyle = { color: new THREE.Color().setRGB(...a.meshColorLinear), brightness: a.meshBrightness };
    this.meshVisual?.setViewStyle(this.meshStyle());
  }

  update(hands: Hand[], panel: PanelFrame): void {
    const k = panel.scale;
    const jd = this.style.jointDiameterM * k, bd = this.style.boneDiameterM * k;
    const shown = hands.slice(0, MAX_HANDS);
    let j = 0, b = 0;
    shown.forEach((hand, h) => {
      const world = hand.keypoints.map((p) => panel.pointToWorld(p, new THREE.Vector3()));
      for (const w of world) this.joints.setMatrixAt(j++, this.m.compose(w, this.q.identity(), this.s.setScalar(jd)));
      for (const [a, c] of BONES) {
        const dir = world[c].clone().sub(world[a]);
        const len = dir.length();
        if (len < 1e-6) continue;
        this.q.setFromUnitVectors(this.boneUp, dir.divideScalar(len));
        const mid = world[a].clone().add(world[c]).multiplyScalar(0.5);
        this.bones.setMatrixAt(b++, this.m.compose(mid, this.q, this.s.set(bd, len, bd)));
      }
      const pin = this.pinchSpheres[h];
      pin.visible = this.displaySkeleton && this.showIndicator && this.style.pinchDiameterM > 0 && (hand.pinching || hand.grabbing);
      if (pin.visible) {
        pin.position.copy(world[4]).add(world[8]).multiplyScalar(0.5);
        pin.scale.setScalar(this.style.pinchDiameterM * k);
      }
    });
    for (let h = shown.length; h < MAX_HANDS; h++) this.pinchSpheres[h].visible = false;
    this.joints.count = j;
    this.bones.count = b;
    this.joints.instanceMatrix.needsUpdate = true;
    this.bones.instanceMatrix.needsUpdate = true;
    this.visible = shown.length > 0;
  }
}
