// GestureHand: a small animated 3D hand that shows a gesture (press, wipe, grab, rotate, pinch), for the GuideBar's
// icon slot or anywhere an app explains an input. A close-up in a shallow glass well, with real parallax in both
// eyes of a 3D display. By default it is
// turned to the user's own view: their hand seen from behind, fingers up, palm toward the scene.
//
// The hand is the APP's asset: a skinned glTF with one named clip per gesture, in the app's assets/ folder
//   setGestureHandModel(assetUrl('models/hand.glb'));
// The kit ships no hand model. Until the model has loaded, or when there is none or it fails, the bar keeps its line
// icon. Loading is lazy (GLTFLoader and the meshopt decoder are imported on first use) and cached per URL; each hand
// takes a skeleton clone, one draw call per eye, no lights and no textures.
import * as THREE from 'three';
import { COLORS } from './theme.ts';
import { gestureCheck } from './gesture-check.ts';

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
  // Intersect this eye's view ray with the glass. A local XY cut lets the wrist spill over the rim at oblique angles.
  vec3 p = (uWorldToLens * modelMatrix * vec4(transformed, 1.0)).xyz;
  vec3 eye = (uWorldToLens * vec4(cameraPosition, 1.0)).xyz;
  vLens = p.xy + (p.xy - eye.xy) * p.z / max(eye.z - p.z, 1e-5);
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
  float edge = length(vLens);
  float mask = 1.0 - smoothstep(uLens - max(fwidth(edge), 1e-6), uLens, edge);
  if (uLens > 0.0 && edge > uLens) discard;
  float f = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.6);
  float fade = (1.0 - smoothstep(0.0, uFade, vAlong)) * (uLens > 0.0 ? mask : 1.0);
  if (uLight > 0.5) {
    // Broad, directional modelling keeps individual fingers legible even at icon size.
    float light = clamp(dot(normalize(vNormal), normalize(vec3(-0.45, 0.7, 0.6))), 0.0, 1.0);
    vec3 c = uColor * mix(0.30, 0.88, light) * (1.0 - 0.34 * f);
    gl_FragColor = vec4(c, 0.94 * fade * uOpacity);
    #include <colorspace_fragment>
  } else {
    vec3 c = mix(uColor, uRim, smoothstep(0.55, 1.0, f)) * (0.12 + 1.6 * f);
    gl_FragColor = vec4(c * fade * uOpacity, 1.0);
  }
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
/** Keep a suggestion of wrist travel without shrinking the fingers to fit the arm's entire swing. */
const WRIST_KEEP = 0.25, WRIST_FOLLOW = 12;
/** Half a turn about the vertical: the authored hand faces the viewer palm first; the user sees theirs from behind. */
const USER_VIEW = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

interface Rigged {
  root: THREE.Group; mixer: THREE.AnimationMixer; clips: THREE.AnimationClip[];
  wrist: THREE.Bone | null; fingers: THREE.Bone[];
}

/** Bone pose in the model's space. Never write damped values to an animation track: the mixer skips
 * unchanged samples, so feeding them back into the next frame causes a jump when a hold ends. */
function relativePose(bone: THREE.Object3D, root: THREE.Object3D, matrix: THREE.Matrix4): THREE.Matrix4 {
  matrix.identity();
  for (let b: THREE.Object3D | null = bone; b && b !== root; b = b.parent) {
    b.updateMatrix(); matrix.premultiply(b.matrix);
  }
  return matrix;
}
const fingerChains = (bone: THREE.Bone) => bone.children.filter((child): child is THREE.Bone =>
  !!(child as THREE.Bone).isBone && child.children.some(next => (next as THREE.Bone).isBone));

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
  private check?: ReturnType<typeof gestureCheck>;
  private completion = 0;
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
  private readonly rest = new THREE.Vector3();
  private readonly restRotation = new THREE.Quaternion();
  private readonly view = new THREE.Quaternion();
  private readonly anchor = new THREE.Vector3();
  private readonly travel = new THREE.Vector3();
  private readonly wristRotation = new THREE.Quaternion();
  private readonly pose = new THREE.Matrix4();
  private readonly point = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly correction = new THREE.Quaternion();
  private readonly boneScale = new THREE.Vector3();
  private readonly from = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3() };
  private fit = 1;
  private opacityValue = 1;
  private disposed = false;

  constructor(options: GestureHandOptions) {
    super();
    this.name = 'GestureHand';
    // The kit's rig settings apply to the kit's model; a hand's own options win.
    this.options = options.model === undefined ? { ...defaultRig, ...stripUndefined(options), gesture: options.gesture } : options;
    this.gesture = options.gesture;
    this.size = options.size ?? 0.032;
    this.material = holographicMaterial(options.color ?? COLORS.accent);
    this.material.uniforms.uLens.value = this.size / 2;
    this.lensStyle = options.lens === false ? 'none' : options.lens === true || options.lens === undefined ? 'inset' : options.lens;
    const dark = this.lensStyle === 'dark';
    this.lensOpacity = dark ? 0.9 : 0.055;
    this.edgeOpacity = dark ? 0.55 : 0.5;
    if (this.lensStyle !== 'none') {
      const r = this.size / 2;
      // A film of frost with a lit lower rim separates the blue relief from a dark transmitted scene.
      this.lens = new THREE.Mesh(new THREE.CircleGeometry(r, 64), new THREE.MeshBasicMaterial({ color: dark ? LENS_INK : COLORS.well, transparent: true, opacity: this.lensOpacity, depthWrite: false }));
      if (!dark) {
        // Feather the circular lip in screen pixels so the same well stays smooth in both eyes.
        this.lens.material.onBeforeCompile = shader => {
          shader.vertexShader = '#define USE_UV\n' + shader.vertexShader;
          shader.fragmentShader = '#define USE_UV\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `
            vec2 p = vUv * 2.0 - 1.0;
            float r = length(p), aa = max(fwidth(r), 1e-5);
            float lip = 1.0 - smoothstep(0.0, aa, abs(1.0 - aa - r));
            diffuseColor.a *= (1.0 - smoothstep(1.0 - aa, 1.0, r)) * (0.78 - p.y * 0.17 + lip * 0.65);
            #include <opaque_fragment>`);
        };
      }
      const edge = dark ? new THREE.RingGeometry(r - 0.0005, r, 64) : new THREE.RingGeometry(r - 0.0004, r, 64, 1, Math.PI * 1.08, Math.PI * 0.84);
      this.edge = new THREE.Mesh(edge, new THREE.MeshBasicMaterial({ color: dark ? options.color ?? COLORS.accent : COLORS.text, transparent: true, opacity: this.edgeOpacity, depthWrite: false }));
      this.edge.position.z = 0.0001;
      for (const mesh of [this.lens, this.edge]) { mesh.userData.keepLook = true; mesh.renderOrder = 2; this.lensGroup.add(mesh); }
    }
    this.holder.position.z = 0.002;  // a shallow relief, clear of the pane in both eyes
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
    this.material.uniforms.uOpacity.value = value * (1 - this.completion);
    if (this.check) this.check.material.uniforms.uOpacity.value = value * this.completion;
    if (this.lens) this.lens.material.opacity = (this.lensStyle === 'inset' && this.material.uniforms.uLight.value ? 0.5 : this.lensOpacity) * value;
    if (this.edge) this.edge.material.opacity = this.edgeOpacity * value;
  }
  get opacity() { return this.opacityValue; }

  /** Crossfade only the contents of the well; the glass and rim stay at the sheet's opacity. */
  setCompletion(value: number): void {
    value = THREE.MathUtils.clamp(value, 0, 1);
    if (value === this.completion) return;
    this.completion = value;
    if (!this.check) {
      this.check = gestureCheck(this.size, this.material);
      this.lensGroup.add(this.check);
    }
    this.holder.visible = value < 1;
    this.check.visible = value > 0;
    this.check.rotation.y = reducedMotion() ? 0 : (value - 1) * 0.32;
    this.opacity = this.opacityValue;
  }

  /**
   * The surface the hand sits on: false (default) dark or clear glass, where it glows (additive); true light glass, where
   * it is a tinted body with a deeper silhouette, against the inset's light film of frost.
   */
  setLightSurface(light: boolean): void {
    this.material.uniforms.uLight.value = light ? 1 : 0;
    if (this.lensStyle === 'inset' && this.lens && this.edge) {
      this.lens.material.color.set(light ? COLORS.text : COLORS.well);
      this.edge.visible = !light; // on light glass the inset itself carries the bright lip
    }
    this.opacity = this.opacityValue;
    const blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;
    if (this.material.blending !== blending) {
      this.material.blending = blending;
      this.material.side = light ? THREE.FrontSide : THREE.DoubleSide;
      this.material.needsUpdate = true;
      if (this.check) {
        this.check.material.blending = blending;
        this.check.material.side = this.material.side;
        this.check.material.needsUpdate = true;
      }
    }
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
      const weight = ease(this.previous.fade);
      this.previous.action.setEffectiveWeight(weight);
      this.current.action.setEffectiveWeight(1 - weight);
      if (this.previous.fade <= 0) { this.previous.action.stop(); this.previous = null; }
    }
    this.rig.mixer.update(0);
    this.place(playing ? 1 - Math.exp(-WRIST_FOLLOW * dt) : 1);
    this.updateWorldMatrix(true, false);
    this.updateMatrixWorld(true);
    this.material.uniforms.uWorldToLens.value.copy(this.lensGroup.matrixWorld).invert();
  }

  private build(model: GestureHandModel): void {
    void import('three/examples/jsm/utils/SkeletonUtils.js').then(({ clone }) => {
      if (this.disposed) return;
      // Frame the clone from outside, even when the clip animates its own scene root.
      const root = new THREE.Group();
      const modelRoot = clone(model.scene);
      root.add(modelRoot);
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
      // Some rigs start at the elbow. Frame the junction of the finger chains, not the first bone.
      const bones = skinned?.skeleton.bones ?? [];
      const palm = bones.find(b => fingerChains(b).length >= 4);
      const wrist = palm ?? bones.find(b => !(b.parent as THREE.Bone | null)?.isBone) ?? null;
      // The fade runs from the wrist toward the forearm, in the mesh's bind space (fixed to the mesh as it moves).
      if (skinned) {
        skinned.geometry.computeBoundingSphere();
        const center = skinned.geometry.boundingSphere!.center, radius = skinned.geometry.boundingSphere!.radius;
        const bind = wrist ? new THREE.Vector3().setFromMatrixPosition(skinned.skeleton.boneInverses[skinned.skeleton.bones.indexOf(wrist)].clone().invert()).applyMatrix4(skinned.bindMatrixInverse) : center.clone();
        const forearm = bind.clone().sub(center);
        if (palm && bones.includes(palm.parent as THREE.Bone)) {
          forearm.setFromMatrixPosition(skinned.skeleton.boneInverses[bones.indexOf(palm.parent as THREE.Bone)].clone().invert())
            .applyMatrix4(skinned.bindMatrixInverse).sub(bind);
        }
        if (forearm.lengthSq() < 1e-12) forearm.set(0, -1, 0);
        this.material.uniforms.uWrist.value.copy(bind);
        this.material.uniforms.uForearm.value.copy(forearm.normalize());
        this.material.uniforms.uFade.value = Math.max(1e-4, radius * 0.45);
      }
      this.holder.add(root);
      this.rig = { root, mixer: new THREE.AnimationMixer(modelRoot), clips: model.animations, wrist, fingers: palm ? fingerChains(palm) : [] };
      this.start();
    });
  }

  /** Fit once at the middle pose. Finger-chain lengths do not shrink when the hand closes. */
  private frame(): void {
    const { root, wrist, fingers } = this.rig!;
    const view = this.options.views?.[this.gesture];
    this.view.setFromEuler(new THREE.Euler(...(view ?? [0, 0, 0])));
    const user = this.options.orientation !== 'model';
    if (user) this.view.premultiply(USER_VIEW);
    if (wrist) relativePose(wrist, root, this.pose).decompose(this.rest, this.restRotation, this.point);
    this.travel.setScalar(0); this.wristRotation.copy(this.restRotation);
    if (fingers.length) {
      const up = new THREE.Vector3();
      let reach = 0;
      for (const finger of fingers) {
        const last = this.rest.clone();
        let length = 0;
        for (let joint: THREE.Object3D | undefined = finger; joint; joint = joint.children.find(b => (b as THREE.Bone).isBone)) {
          this.point.setFromMatrixPosition(relativePose(joint, root, this.pose));
          length += last.distanceTo(this.point);
          last.copy(this.point);
          if (joint === finger) up.add(this.point).sub(this.rest);
        }
        reach = Math.max(reach, length);
      }
      if (user && !view && up.lengthSq() > 0) {
        up.normalize().applyQuaternion(this.view);
        this.view.premultiply(this.turn.setFromUnitVectors(up, new THREE.Vector3(0, 1, 0)));
      }
      this.fit = this.size * 0.73 / Math.max(reach, 1e-6);
      this.anchor.set(0, -this.size * 0.32, 0);
    } else {
      // Minimal or unrecognised skeleton: fit the posed geometry instead of guessing its anatomy.
      root.position.setScalar(0); root.scale.setScalar(1); root.quaternion.copy(this.view);
      this.holder.updateWorldMatrix(true, false);
      this.holder.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root, true).applyMatrix4(this.pose.copy(this.holder.matrixWorld).invert());
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      this.fit = sphere.radius > 0 ? this.size * 0.5 / sphere.radius : 1;
      this.anchor.copy(this.rest).applyQuaternion(this.view).sub(sphere.center).multiplyScalar(this.fit);
    }
    this.place(1);
  }

  /** Compensate for wrist motion on the wrapper, preserving the mixer's full finger articulation. */
  private place(follow: number): void {
    const { root, wrist, fingers } = this.rig!;
    root.scale.setScalar(this.fit);
    root.quaternion.copy(this.view);
    root.position.copy(this.anchor);
    if (wrist) {
      relativePose(wrist, root, this.pose).decompose(this.point, this.turn, this.boneScale);
      this.travel.lerp(this.point.sub(this.rest).multiplyScalar(WRIST_KEEP), follow);
      this.point.setFromMatrixPosition(this.pose);
      if (fingers.length && this.gesture === 'wipe' && this.options.orientation !== 'model') {
        this.wristRotation.slerp(this.turn, follow);
        // Keep the open hand facing out during a sweep, without suppressing a deliberate rotate gesture.
        this.correction.copy(this.restRotation).slerp(this.wristRotation, 0.3).multiply(this.turn.invert());
        root.quaternion.multiply(this.correction);
      }
      root.position.copy(this.travel).applyQuaternion(this.view).multiplyScalar(this.fit)
        .clampLength(0, this.size * 0.13).add(this.anchor).sub(this.point.applyQuaternion(root.quaternion).multiplyScalar(this.fit));
    }
    if (this.previous) {
      const weight = ease(this.previous.fade);
      root.position.lerp(this.from.position, weight);
      root.scale.lerp(this.from.scale, weight);
      root.quaternion.slerp(this.from.quaternion, weight);
    }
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
    if (this.current) {
      this.from.position.copy(rig.root.position);
      this.from.quaternion.copy(rig.root.quaternion);
      this.from.scale.copy(rig.root.scale);
      this.previous?.action.stop(); this.previous = { ...this.current, fade: 1 };
    }
    this.ready = !!clip;
    this.lensGroup.visible = rig.root.visible = this.ready;
    if (!clip) { this.current = null; this.previous?.action.stop(); this.previous = null; return; }
    const action = rig.mixer.clipAction(clip);
    action.reset().setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true; action.paused = true; action.play();
    this.current = { action, clip, started: this.elapsed };
    // The gesture's middle pose sets the wrist's rest (the damping centre) and the fit, so each gesture sits in the lens.
    this.previous?.action.setEffectiveWeight(0);
    action.setEffectiveWeight(1); action.time = clip.duration * 0.5;
    rig.mixer.update(0);
    this.frame();
    if (this.previous) { this.previous.action.setEffectiveWeight(1); action.setEffectiveWeight(0); }
    action.time = (this.options.playing ?? !reducedMotion()) ? 0 : clip.duration * 0.5;
    rig.mixer.update(0);
    this.place(1);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.rig?.mixer.stopAllAction();
    if (this.rig) this.rig.mixer.uncacheRoot(this.rig.mixer.getRoot());
    this.material.dispose();
    for (const mesh of [this.lens, this.edge, this.check]) { mesh?.geometry.dispose(); mesh?.material.dispose(); }
    this.removeFromParent();
  }
}
