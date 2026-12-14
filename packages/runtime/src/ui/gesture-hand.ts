// GestureHand: a small animated 3D hand that shows a gesture (press, wipe, grab, rotate, pinch), for the GuideBar's
// icon slot or anywhere an app explains an input. The look is holographic: a see-through body, a bright accent Fresnel
// rim and a fade toward the forearm, in a dark round lens so it reads on light or dark glass. It is real geometry, so
// both eyes of a 3D display see it with parallax.
//
// The hand is the APP's asset: a skinned glTF with one named clip per gesture, in the app's assets/ folder
//   setGestureHandModel(assetUrl('models/hand.glb'));
// The kit ships no hand model. Until the model has loaded, or when there is none or it fails, the bar keeps its line
// icon. Loading is lazy (GLTFLoader and the meshopt decoder are imported on first use) and cached per URL; each hand
// takes a skeleton clone, one draw call per eye, no lights and no textures.
import * as THREE from 'three';

export type GestureName = 'press' | 'wipe' | 'grab' | 'rotate' | 'pinch';
export const GESTURE_NAMES: readonly GestureName[] = Object.freeze(['press', 'wipe', 'grab', 'rotate', 'pinch']);
export type GestureLoop = 'repeat' | 'pingpong';

/** Clip names tried for each gesture, first match wins (case ignored); an app's own names go first via `clips`. */
export const GESTURE_CLIPS: Readonly<Record<GestureName, readonly string[]>> = Object.freeze({
  press: ['press', 'click', 'tap'], wipe: ['wipe', 'sweep', 'touch', 'slider'], grab: ['grab', 'fist'], rotate: ['rotate', 'turn', 'twist'], pinch: ['pinch'],
});
/** Seamless clips repeat; one-way clips play back and forth. */
export const GESTURE_LOOPS: Readonly<Record<GestureName, GestureLoop>> = Object.freeze({ press: 'repeat', wipe: 'pingpong', grab: 'repeat', rotate: 'pingpong', pinch: 'pingpong' });

export interface GestureHandModel { scene: THREE.Object3D; animations: THREE.AnimationClip[] }
export type GestureHandLoader = (url: string) => Promise<GestureHandModel>;

export interface GestureHandOptions {
  gesture: GestureName;
  /** the model's URL; default the kit's (`setGestureHandModel`) */
  model?: string | null;
  /** lens diameter, metres (default 0.032) */
  size?: number;
  /** the rim colour (default the kit accent); the body and rim tint derive from it */
  color?: THREE.ColorRepresentation;
  /** playback rate (default 1) */
  speed?: number;
  /** false holds a representative pose (default: true unless the system asks for reduced motion) */
  playing?: boolean;
  /** draw the dark lens behind the hand (default true) */
  lens?: boolean;
  /** clip names per gesture, tried before GESTURE_CLIPS */
  clips?: Partial<Record<GestureName, string>>;
  /** loop mode per gesture (default GESTURE_LOOPS) */
  loops?: Partial<Record<GestureName, GestureLoop>>;
  /** model rotation per gesture (Euler XYZ radians), for a three-quarter or side view */
  views?: Partial<Record<GestureName, [number, number, number]>>;
}

/** How a model is used: its clip names, loop modes and per-gesture views (they belong to the model, so the app sets them). */
export type GestureHandRig = Pick<GestureHandOptions, 'clips' | 'loops' | 'views'>;
let defaultModel: string | null = null;
let defaultQuiet = false;
let defaultRig: GestureHandRig = {};
/**
 * The kit's hand model for every GestureHand (and GuideBar `gesture`) without its own; null: line icons only.
 * `optional`: a missing model is reported quietly (an info line, not a warning). `clips`, `loops`, `views`: the rig's.
 */
export function setGestureHandModel(url: string | null, options: { optional?: boolean } & GestureHandRig = {}): void {
  defaultModel = url; defaultQuiet = !!options.optional;
  defaultRig = { clips: options.clips, loops: options.loops, views: options.views };
}
export const gestureHandModel = () => defaultModel;

async function gltfModel(url: string): Promise<GestureHandModel> {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/libs/meshopt_decoder.module.js')]);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  return { scene: gltf.scene, animations: gltf.animations };
}
let loader: GestureHandLoader = gltfModel;
/** Test seam: replace how models load (null restores the glTF loader); clears the cache. */
export function setGestureHandLoader(next: GestureHandLoader | null): void { loader = next ?? gltfModel; cache.clear(); }
const cache = new Map<string, Promise<GestureHandModel>>();
const warned = new Set<string>();
function loadModel(url: string, quiet: boolean): Promise<GestureHandModel> {
  let pending = cache.get(url);
  if (!pending) {
    pending = loader(url);
    cache.set(url, pending);
    pending.catch((error: unknown) => {
      if (warned.has(url)) return;
      warned.add(url);
      const message = `GestureHand: ${url} did not load (${error instanceof Error ? error.message : String(error)}); the line icon stays.`;
      if (quiet) console.info(message); else console.warn(message);
    });
  }
  return pending;
}
/** Releases the cached models' geometry (hands still showing keep theirs until they are disposed). */
export function disposeGestureHandModels(): void {
  for (const pending of cache.values()) pending.then((model) => model.scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose()), () => {});
  cache.clear();
}

/** Seconds into a clip of `duration` at `elapsed`, with a short hold at each end so a gesture reads as one. */
export function loopTime(elapsed: number, duration: number, mode: GestureLoop, hold = 0.35): number {
  if (duration <= 0) return 0;
  if (mode === 'repeat') { const t = elapsed % (duration + hold); return Math.min(t, duration); }
  const t = elapsed % (2 * (duration + hold));
  if (t < hold) return 0;
  if (t < hold + duration) return t - hold;
  if (t < 2 * hold + duration) return duration;
  return duration - (t - 2 * hold - duration);
}

const vertex = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
uniform vec3 uWrist;
uniform vec3 uForearm;
uniform mat4 uWorldToLens;
varying vec3 vNormal;
varying vec3 vView;
varying float vAlong;
varying vec2 vLens;
void main() {
  #include <skinbase_vertex>
  #include <beginnormal_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  vNormal = normalize(transformedNormal);
  vView = -mvPosition.xyz;
  vAlong = dot(position - uWrist, uForearm);
  vLens = (uWorldToLens * modelMatrix * vec4(transformed, 1.0)).xy;
}`;
const fragment = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uRim;
uniform float uOpacity;
uniform float uFade;
uniform float uLens;
varying vec3 vNormal;
varying vec3 vView;
varying float vAlong;
varying vec2 vLens;
void main() {
  if (uLens > 0.0 && length(vLens) > uLens) discard;
  float f = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.6);
  vec3 c = mix(uColor, uRim, smoothstep(0.55, 1.0, f)) * (0.12 + 1.6 * f);
  float fade = 1.0 - smoothstep(0.0, uFade, vAlong);
  gl_FragColor = vec4(c * fade * uOpacity, 1.0);
}`;

/** The holographic hand material: additive, two-sided, no depth writes; one per hand. */
export function holographicMaterial(color: THREE.ColorRepresentation): THREE.ShaderMaterial {
  const accent = new THREE.Color(color);
  return new THREE.ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment,
    uniforms: {
      uColor: { value: accent.clone() }, uRim: { value: accent.clone().lerp(new THREE.Color('#ffffff'), 0.55) },
      uOpacity: { value: 1 }, uFade: { value: 1 }, uLens: { value: 0 },
      uWrist: { value: new THREE.Vector3() }, uForearm: { value: new THREE.Vector3(0, -1, 0) }, uWorldToLens: { value: new THREE.Matrix4() },
    },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

const stripUndefined = <T extends object>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const LENS_INK = '#0c1426';

interface Rigged { root: THREE.Object3D; mixer: THREE.AnimationMixer; clips: THREE.AnimationClip[]; meshes: THREE.SkinnedMesh[]; wrist: THREE.Bone | null; wristRest: THREE.Vector3 }

export class GestureHand extends THREE.Group {
  /** true once the model has loaded and the hand shows; the bar keeps its icon until then */
  ready = false;
  /** true when there is no model or it failed: the caller shows its line icon */
  failed = false;
  gesture: GestureName;
  readonly size: number;
  private readonly options: GestureHandOptions;
  private readonly material: THREE.ShaderMaterial;
  private readonly lensGroup = new THREE.Group();
  private readonly lens: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial> | null = null;
  private readonly edge: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null = null;
  private readonly holder = new THREE.Group();
  private rig: Rigged | null = null;
  private current: { action: THREE.AnimationAction; clip: THREE.AnimationClip; started: number } | null = null;
  private previous: { action: THREE.AnimationAction; clip: THREE.AnimationClip; started: number; fade: number } | null = null;
  private elapsed = 0;
  private opacityValue = 1;
  private disposed = false;

  constructor(options: GestureHandOptions) {
    super();
    this.name = 'GestureHand';
    // The kit's rig settings apply to the kit's model; a hand's own options win.
    this.options = options.model === undefined ? { ...defaultRig, ...stripUndefined(options), gesture: options.gesture } : options;
    this.gesture = options.gesture;
    this.size = options.size ?? 0.032;
    this.material = holographicMaterial(options.color ?? '#5b8cff');
    this.material.uniforms.uLens.value = this.size / 2;
    if (options.lens !== false) {
      const r = this.size / 2;
      this.lens = new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshBasicMaterial({ color: LENS_INK, transparent: true, opacity: 0.9, depthWrite: false }));
      this.edge = new THREE.Mesh(new THREE.RingGeometry(r - 0.0005, r, 64), new THREE.MeshBasicMaterial({ color: options.color ?? '#5b8cff', transparent: true, opacity: 0.55, depthWrite: false }));
      this.edge.position.z = 0.0001;
      for (const mesh of [this.lens, this.edge]) { mesh.userData.keepLook = true; mesh.renderOrder = 2; this.lensGroup.add(mesh); }
    }
    this.holder.position.z = 0.003;  // just in front of the lens: reads as depth in stereo
    this.add(this.lensGroup, this.holder);
    this.lensGroup.visible = false;
    const url = options.model === undefined ? defaultModel : options.model;
    if (!url) { this.failed = true; return; }
    loadModel(url, options.model === undefined ? defaultQuiet : false).then((model) => { if (!this.disposed) this.build(model); }, () => { this.failed = true; });
  }

  /** Switches to another gesture, crossfading 0.25 s. */
  setGesture(gesture: GestureName): void {
    if (gesture === this.gesture && this.current) return;
    this.gesture = gesture;
    if (this.rig) this.start();
  }

  /** The hand and lens opacity (the bar's fade). */
  set opacity(value: number) {
    this.opacityValue = value;
    this.material.uniforms.uOpacity.value = value;
    if (this.lens) this.lens.material.opacity = 0.9 * value;
    if (this.edge) this.edge.material.opacity = 0.55 * value;
  }
  get opacity() { return this.opacityValue; }

  setColor(color: THREE.ColorRepresentation): void {
    const accent = new THREE.Color(color);
    this.material.uniforms.uColor.value.copy(accent);
    this.material.uniforms.uRim.value.copy(accent).lerp(new THREE.Color('#ffffff'), 0.55);
    this.edge?.material.color.copy(accent);
  }

  /** Advances the animation; call once per frame (not per eye). */
  update(dt: number): void {
    if (!this.rig || !this.current || this.opacityValue <= 0.001) return;
    const playing = this.options.playing ?? !reducedMotion();
    if (playing) this.elapsed += dt * (this.options.speed ?? 1);
    const mode = (g: GestureName) => this.options.loops?.[g] ?? GESTURE_LOOPS[g];
    const timeOf = (entry: { clip: THREE.AnimationClip; started: number }, g: GestureName) => playing ? loopTime(this.elapsed - entry.started, entry.clip.duration, mode(g)) : entry.clip.duration * 0.5;
    this.current.action.time = timeOf(this.current, this.gesture);
    if (this.previous) {
      this.previous.fade = Math.max(0, this.previous.fade - dt / 0.25);
      this.previous.action.setEffectiveWeight(this.previous.fade);
      this.current.action.setEffectiveWeight(1 - this.previous.fade);
      if (this.previous.fade <= 0) { this.previous.action.stop(); this.previous = null; }
    }
    this.rig.mixer.update(0);
    // Keep the hand in its lens: the wrist travels 30% of the authored distance, the fingers keep their full motion.
    if (this.rig.wrist) this.rig.wrist.position.lerpVectors(this.rig.wristRest, this.rig.wrist.position, 0.3);
    this.updateMatrixWorld(true);
    this.material.uniforms.uWorldToLens.value.copy(this.lensGroup.matrixWorld).invert();
  }

  private build(model: GestureHandModel): void {
    void import('three/examples/jsm/utils/SkeletonUtils.js').then(({ clone }) => {
      if (this.disposed) return;
      const root = clone(model.scene);
      const meshes: THREE.SkinnedMesh[] = [];
      root.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh;
        if (!mesh.isMesh) return;
        mesh.material = this.material;
        mesh.frustumCulled = false;
        mesh.renderOrder = 3;
        mesh.userData.keepLook = true;
        if (mesh.isSkinnedMesh) meshes.push(mesh);
      });
      const skinned = meshes[0];
      const wrist = skinned?.skeleton.bones.find((b) => !(b.parent as THREE.Bone | null)?.isBone) ?? null;
      // The fade runs from the wrist toward the forearm, in the mesh's bind space (fixed to the mesh as it moves).
      if (skinned) {
        skinned.geometry.computeBoundingSphere();
        const center = skinned.geometry.boundingSphere!.center, radius = skinned.geometry.boundingSphere!.radius;
        const bind = wrist ? new THREE.Vector3().setFromMatrixPosition(skinned.skeleton.boneInverses[skinned.skeleton.bones.indexOf(wrist)].clone().invert()).applyMatrix4(skinned.bindMatrixInverse) : center.clone();
        const forearm = bind.clone().sub(center);
        if (forearm.lengthSq() < 1e-12) forearm.set(0, -1, 0);
        this.material.uniforms.uWrist.value.copy(bind);
        this.material.uniforms.uForearm.value.copy(forearm.normalize());
        this.material.uniforms.uFade.value = Math.max(1e-4, radius * 0.45);
      }
      this.holder.add(root);
      this.rig = { root, mixer: new THREE.AnimationMixer(root), clips: model.animations, meshes, wrist, wristRest: wrist ? wrist.position.clone() : new THREE.Vector3() };
      this.start();
      this.frame();
      this.lensGroup.visible = true;
      this.ready = true;
    });
  }

  /** Fits the hand to 80% of the lens and turns it to the gesture's view. */
  private frame(): void {
    if (!this.rig) return;
    const { root } = this.rig;
    const view = this.options.views?.[this.gesture];
    root.rotation.set(...(view ?? [0, 0, 0]));
    root.position.set(0, 0, 0); root.scale.setScalar(1);
    root.updateMatrixWorld(true);
    // Measured on the posed, skinned vertices in the holder's space (not the bind pose).
    this.holder.updateMatrixWorld(true);
    const toHolder = this.holder.matrixWorld.clone().invert();
    const box = new THREE.Box3().setFromObject(root, true).applyMatrix4(toHolder);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const scale = sphere.radius > 0 ? (this.size * 0.4) / sphere.radius : 1;
    root.scale.setScalar(scale);
    root.position.copy(sphere.center).multiplyScalar(-scale);
  }

  private clipFor(gesture: GestureName): THREE.AnimationClip | null {
    const clips = this.rig?.clips ?? [];
    const names = [this.options.clips?.[gesture], ...GESTURE_CLIPS[gesture]].filter((n): n is string => !!n).map((n) => n.toLowerCase());
    for (const name of names) { const clip = clips.find((c) => c.name.toLowerCase() === name); if (clip) return clip; }
    return null;
  }

  private start(): void {
    const rig = this.rig!;
    const clip = this.clipFor(this.gesture);
    if (this.current && this.current.clip === clip) return;
    if (this.current) { this.previous?.action.stop(); this.previous = { ...this.current, fade: 1 }; }
    if (!clip) { this.current = null; return; }
    const action = rig.mixer.clipAction(clip);
    action.reset(); action.paused = true; action.play();
    this.current = { action, clip, started: this.elapsed };
    // The gesture's middle pose sets the wrist's rest (the damping centre) and the fit, so each gesture sits in the lens.
    this.previous?.action.setEffectiveWeight(0);
    action.setEffectiveWeight(1); action.time = clip.duration * 0.5;
    rig.mixer.update(0);
    if (rig.wrist) rig.wristRest.copy(rig.wrist.position);
    this.frame();
    if (this.previous) { this.previous.action.setEffectiveWeight(1); action.setEffectiveWeight(0); }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.rig?.mixer.stopAllAction();
    if (this.rig) this.rig.mixer.uncacheRoot(this.rig.root);
    this.material.dispose();
    for (const mesh of [this.lens, this.edge]) { mesh?.geometry.dispose(); mesh?.material.dispose(); }
    this.removeFromParent();
  }
}
