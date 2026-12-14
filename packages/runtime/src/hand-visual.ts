// Hand rendering: translucent blue joint spheres (15 mm) and bone cylinders (15 mm thick),
// alpha 0.33; plus a white 30 mm sphere at the pinch centre while pinching or grabbing.
import * as THREE from 'three';
import { HAND_APPEARANCE_DEFAULTS, type HandAppearance } from './hand-profile.ts';
import type { Hand } from './hands.ts';
import type { PanelFrame } from './stereo.ts';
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

export function skeletonRoughness(shininess: number): [number, number] {
  const s = Math.min(1, Math.max(0, shininess));
  return [1 - s * 5 / 9, 1 - s];
}

export { HANDS_RENDER_ORDER };

/**
 * Draws nothing; clears the depth buffer as the hands' pass begins, so app geometry never cuts a hand. WebGL skips a depth
 * clear while depth writes are masked off, and three.js's clearDepth() leaves the mask as the previous material set it: an
 * app's last transparent object with depthWrite false would make the clear a no-op. So writes are enabled first.
 */
export function clearDepthForHands(renderer: THREE.WebGLRenderer): void {
  renderer.state.buffers.depth.setMask(true);
  renderer.clearDepth();
}
function handsDepthClear(): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ transparent: true, colorWrite: false, depthWrite: false, depthTest: false }));
  mesh.name = 'app-hands-depth-clear';
  mesh.frustumCulled = false;
  mesh.renderOrder = HANDS_RENDER_ORDER;
  mesh.raycast = () => {};
  mesh.onBeforeRender = (renderer) => clearDepthForHands(renderer);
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
    this.name = 'app-hands';
    // Three sorts transparent draws by group first, then mesh. Reserve the last finite group
    // above all UI overlays; the existing mesh orders put the depth clear before every part.
    this.renderOrder = Number.MAX_VALUE;
    this.style = { ...DEFAULT_HAND_STYLE, ...style };
    this.baseStyle = { ...this.style, jointColor: new THREE.Color(this.style.jointColor), boneColor: new THREE.Color(this.style.boneColor) };
    const mat = (color: THREE.ColorRepresentation, roughness: number) =>
      new THREE.MeshStandardMaterial({ color, transparent: true, opacity: this.style.opacity, roughness, metalness: 0, depthWrite: false,
        envMap: handStudioEnvironment(), envMapIntensity: this.style.shininess });
    const [jointRoughness, boneRoughness] = skeletonRoughness(this.style.shininess);
    this.joints = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 16, 12), mat(this.style.jointColor, jointRoughness), MAX_HANDS * 21);
    this.bones = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, true), mat(this.style.boneColor, boneRoughness), MAX_HANDS * BONES.length);
    for (const mesh of [this.joints, this.bones]) {
      mesh.frustumCulled = false;
      mesh.renderOrder = HANDS_RENDER_ORDER + 20;
    }
    for (let i = 0; i < MAX_HANDS; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 }));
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
