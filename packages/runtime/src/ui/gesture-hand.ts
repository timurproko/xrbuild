// GestureHand: a small animated 3D hand that shows a gesture (press, wipe, grab, rotate, pinch), for the GuideBar's
// icon slot or anywhere an app explains an input. The look is holographic: a see-through body, a bright accent Fresnel
// rim and a fade toward the forearm, in a soft glass inset of its own (the bar's glass language: a faintly darker well
// with a light lower edge). It is real geometry, so both eyes of a 3D display see it with parallax. By default it is
// turned to the user's own view: their hand seen from behind, fingers up, palm toward the scene.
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
/** 'user': as the user sees their own hand from behind (the model turned half a turn about its vertical); 'model': as authored. */
export type GestureHandOrientation = 'user' | 'model';
/** The hand's backdrop: 'inset' a soft glass well (default), 'dark' the dark lens of earlier versions, 'none'. */
export type GestureHandLens = 'inset' | 'dark' | 'none';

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
  /** the backdrop behind the hand (default 'inset'); true is 'inset', false is 'none' */
  lens?: GestureHandLens | boolean;
  /** which way the hand faces (default 'user': the user's own hand seen from behind) */
  orientation?: GestureHandOrientation;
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

/** Eases 0..1 with zero speed and zero acceleration at both ends (smootherstep). */
const ease = (u: number) => { const x = Math.min(1, Math.max(0, u)); return x * x * x * (x * (6 * x - 15) + 10); };
/**
 * Seconds into a clip of `duration` at `elapsed`. The pose never jumps: each pass eases out of and into a short hold, so
 * the motion slows to rest at every turn. 'pingpong' plays forward and back; 'repeat' plays forward, then returns to the
 * start in a quicker eased move (instead of snapping back), so a clip whose ends differ still loops without a pop.
 */
export function loopTime(elapsed: number, duration: number, mode: GestureLoop, hold = 0.35): number {
  if (duration <= 0) return 0;
  const back = mode === 'repeat' ? Math.max(0.3, duration * 0.45) : duration;
  const cycle = duration + back + 2 * hold;
  const t = ((elapsed % cycle) + cycle) % cycle;
  if (t < hold) return 0;
  if (t < hold + duration) return duration * ease((t - hold) / duration);
  if (t < 2 * hold + duration) return duration;
  return duration * (1 - ease((t - 2 * hold - duration) / back));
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
uniform float uLight;
varying vec3 vNormal;
varying vec3 vView;
varying float vAlong;
varying vec2 vLens;
void main() {
  if (uLens > 0.0 && length(vLens) > uLens) discard;
  float f = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.6);
  float fade = 1.0 - smoothstep(0.0, uFade, vAlong);
  if (uLight > 0.5) {
    // On light glass: a tinted, see-through body drawn over the glass (normal blending), its silhouette in the deeper
    // accent, so the hand reads as a crisp coloured hologram instead of washing out to white.
    vec3 c = mix(uColor * 1.05, uColor * 0.62, smoothstep(0.2, 1.0, f));
    gl_FragColor = vec4(c, (0.34 + 0.6 * f) * fade * uOpacity);
    return;
  }
  vec3 c = mix(uColor, uRim, smoothstep(0.55, 1.0, f)) * (0.12 + 1.6 * f);
  gl_FragColor = vec4(c * fade * uOpacity, 1.0);
}`;

/** The holographic hand material: additive, two-sided, no depth writes; one per hand. */
export function holographicMaterial(color: THREE.ColorRepresentation): THREE.ShaderMaterial {
  const accent = new THREE.Color(color);
  return new THREE.ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment,
    uniforms: {
      uColor: { value: accent.clone() }, uRim: { value: accent.clone().lerp(new THREE.Color('#ffffff'), 0.55) },
      uOpacity: { value: 1 }, uFade: { value: 1 }, uLens: { value: 0 }, uLight: { value: 0 },
      uWrist: { value: new THREE.Vector3() }, uForearm: { value: new THREE.Vector3(0, -1, 0) }, uWorldToLens: { value: new THREE.Matrix4() },
    },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
}

const stripUndefined = <T extends object>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const LENS_INK = '#0c1426';
/** Wrist damping: the share of the authored wrist travel kept, and how quickly the damped wrist follows (1/s). */
const WRIST_KEEP = 0.25, WRIST_FOLLOW = 9;
/** Half a turn about the vertical: the authored hand faces the viewer palm first; the user sees theirs from behind. */
const USER_VIEW = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

interface Rigged { root: THREE.Object3D; mixer: THREE.AnimationMixer; clips: THREE.AnimationClip[]; meshes: THREE.SkinnedMesh[]; wrist: THREE.Bone | null; wristRest: THREE.Vector3; wristShown: THREE.Vector3 | null }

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
  private readonly lensStyle: GestureHandLens;
  private readonly lensOpacity: number;
  private readonly edgeOpacity: number;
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
    this.lensStyle = options.lens === false ? 'none' : options.lens === true || options.lens === undefined ? 'inset' : options.lens;
    const dark = this.lensStyle === 'dark';
    this.lensOpacity = dark ? 0.9 : 0.07;
    this.edgeOpacity = dark ? 0.55 : 0.5;
    if (this.lensStyle !== 'none') {
      const r = this.size / 2;
      // 'inset': a faint shade of the ink sunk into the glass, lit along its lower rim like a pressed well; 'dark': a lens.
      this.lens = new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshBasicMaterial({ color: dark ? LENS_INK : '#0a1220', transparent: true, opacity: this.lensOpacity, depthWrite: false }));
      const edge = dark ? new THREE.RingGeometry(r - 0.0005, r, 64) : new THREE.RingGeometry(r - 0.0004, r, 64, 1, Math.PI * 1.08, Math.PI * 0.84);
      this.edge = new THREE.Mesh(edge, new THREE.MeshBasicMaterial({ color: dark ? options.color ?? '#5b8cff' : '#ffffff', transparent: true, opacity: this.edgeOpacity, depthWrite: false }));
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
    if (this.lens) this.lens.material.opacity = this.lensOpacity * value;
    if (this.edge) this.edge.material.opacity = this.edgeOpacity * value;
  }
  get opacity() { return this.opacityValue; }

  /**
   * The surface the hand sits on: false (default) dark or clear glass, where it glows (additive); true light glass, where
   * it is a tinted see-through body with a deeper silhouette, so it keeps its contrast. The inset well darkens a touch less.
   */
  setLightSurface(light: boolean): void {
    this.material.uniforms.uLight.value = light ? 1 : 0;
    const blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;
    if (this.material.blending !== blending) { this.material.blending = blending; this.material.needsUpdate = true; }
  }

  setColor(color: THREE.ColorRepresentation): void {
    const accent = new THREE.Color(color);
    this.material.uniforms.uColor.value.copy(accent);
    this.material.uniforms.uRim.value.copy(accent).lerp(new THREE.Color('#ffffff'), 0.55);
    if (this.lensStyle === 'dark') this.edge?.material.color.copy(accent);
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
    // Keep the hand in its lens: the wrist travels a quarter of the authored distance and follows it smoothly (a low-pass,
    // so a sharp turn in the clip never shows as a jump); the fingers keep their full motion.
    const { wrist } = this.rig;
    if (wrist) {
      const target = new THREE.Vector3().lerpVectors(this.rig.wristRest, wrist.position, WRIST_KEEP);
      if (!this.rig.wristShown || !playing) this.rig.wristShown = target.clone();
      else this.rig.wristShown.lerp(target, 1 - Math.exp(-WRIST_FOLLOW * dt));
      wrist.position.copy(this.rig.wristShown);
    }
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
      this.rig = { root, mixer: new THREE.AnimationMixer(root), clips: model.animations, meshes, wrist, wristRest: wrist ? wrist.position.clone() : new THREE.Vector3(), wristShown: null };
      this.start();
      if (!this.current) this.frame();
      this.lensGroup.visible = true;
      this.ready = true;
    });
  }

  /** Fits the whole gesture (every pose it passes through) to the lens (its widest poses just inside the rim) and turns it to its view and orientation. */
  private frame(action?: THREE.AnimationAction, clip?: THREE.AnimationClip): void {
    if (!this.rig) return;
    const { root, wrist, wristRest, mixer } = this.rig;
    const view = this.options.views?.[this.gesture];
    root.rotation.set(...(view ?? [0, 0, 0]));
    if ((this.options.orientation ?? 'user') === 'user') root.quaternion.premultiply(USER_VIEW);
    root.position.set(0, 0, 0); root.scale.setScalar(1);
    // Measured on the posed, skinned vertices in the holder's space (not the bind pose), over poses across the clip with
    // the wrist damped as it is shown, so the hand stays centred in its lens through the whole motion.
    this.holder.updateMatrixWorld(true);
    const toHolder = this.holder.matrixWorld.clone().invert();
    const box = new THREE.Box3();
    const samples = action && clip ? [0, 0.17, 0.33, 0.5, 0.67, 0.83, 1] : [null];
    for (const at of samples) {
      if (at !== null && action && clip) {
        action.time = clip.duration * at; mixer.update(0);
        if (wrist) wrist.position.lerpVectors(wristRest, wrist.position, WRIST_KEEP);
      }
      root.updateMatrixWorld(true);
      box.union(new THREE.Box3().setFromObject(root, true).applyMatrix4(toHolder));
    }
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const scale = sphere.radius > 0 ? (this.size * 0.54) / sphere.radius : 1;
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
    this.frame(action, clip);
    action.time = 0; rig.mixer.update(0);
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
