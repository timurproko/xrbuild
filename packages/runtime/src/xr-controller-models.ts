// Realistic controller models in a headset session. A headset build with the `realistic` setting carries the models in
// the app's own `xr-controllers/` folder with a manifest; this module reads that manifest, matches each tracked
// controller's WebXR profile list to a staged profile, loads its glTF lazily, places it at the grip pose and moves its
// buttons, trigger and thumbstick from the gamepad. It holds no model file, names no device and requests nothing
// remote. A controller without a match, or whose model fails, keeps the simple ray.
import * as THREE from 'three';
import type { Vec3 } from './protocol.ts';
import { outsideCrop } from './stereo.ts';

/** The built app's folder for controller models (the control panel stages the same name). */
export const CONTROLLER_MODELS_FOLDER = 'xr-controllers';

export interface ControllerModelProfile { id: string; path: string; fallbacks: readonly string[]; hands: readonly ('left' | 'right')[] }
export interface ControllerModelsManifest { version: 1; profiles: readonly ControllerModelProfile[] }

/** A gamepad as read in one frame. */
export interface ControllerGamepad { buttons: readonly { value: number; pressed: boolean; touched: boolean }[]; axes: readonly number[] }

/** One tracked controller this frame, in the panel frame (metres). */
export interface ControllerModelInput {
  id: number;
  handedness: 'left' | 'right' | 'none';
  profiles: readonly string[];
  grip: { position: Vec3; orientation: readonly [number, number, number, number] } | null;
  gamepad: ControllerGamepad | null;
  /** true: this controller's model is not drawn this frame (a hand of its side is drawn); its slot and loaded model stay */
  hidden?: boolean;
}

const relative = (p: unknown): p is string => typeof p === 'string' && p.length > 0 && !p.startsWith('/') && !p.includes('\\')
  && !/^[a-z][a-z0-9+.-]*:/i.test(p) && p.split('/').every((s) => s !== '' && s !== '.' && s !== '..');

/** The staged manifest, or null when its shape or a path is not acceptable. */
export function parseControllerModelsManifest(value: unknown): ControllerModelsManifest | null {
  const m = value as { version?: unknown; profiles?: unknown } | null;
  if (!m || typeof m !== 'object' || m.version !== 1 || !Array.isArray(m.profiles)) return null;
  const profiles: ControllerModelProfile[] = [];
  for (const p of m.profiles as Record<string, unknown>[]) {
    if (!p || typeof p.id !== 'string' || !p.id || !relative(p.path)) return null;
    if (!Array.isArray(p.fallbacks) || !p.fallbacks.every((f) => typeof f === 'string')) return null;
    if (!Array.isArray(p.hands) || !p.hands.every((h) => h === 'left' || h === 'right')) return null;
    profiles.push({ id: p.id, path: p.path, fallbacks: [...p.fallbacks as string[]], hands: [...p.hands as ('left' | 'right')[]] });
  }
  return { version: 1, profiles };
}

/**
 * The staged profile a controller uses: the first id of its WebXR profile list (device first, then its fallbacks) that is
 * staged, has a model for its hand and has not failed. A failed profile's own staged fallbacks are tried before the rest of
 * the list. Generic ids and controllers without a hand never match. Null: keep the simple ray.
 */
export function resolveControllerProfile(sourceProfiles: readonly string[], manifest: ControllerModelsManifest, handedness: string,
  failed: ReadonlySet<string> = new Set()): ControllerModelProfile | null {
  if (handedness !== 'left' && handedness !== 'right') return null;
  const byId = new Map(manifest.profiles.map((p) => [p.id, p]));
  const usable = (id: string) => {
    const p = byId.get(id);
    return p && !id.startsWith('generic-') && !failed.has(id) && p.hands.includes(handedness) ? p : null;
  };
  for (const id of sourceProfiles) {
    const p = byId.get(id);
    if (!p) continue;
    if (failed.has(id)) {
      for (const fallback of p.fallbacks) { const f = usable(fallback); if (f) return f; }
      continue;
    }
    const u = usable(id);
    if (u) return u;
  }
  return null;
}

// ---- gamepad to visual responses (the input-profile rules: states, touch thresholds, axes on a unit circle) ----------

interface ComponentLayout { gamepadIndices?: { button?: number; xAxis?: number; yAxis?: number }; visualResponses?: Record<string, VisualResponseLayout> }
interface VisualResponseLayout { componentProperty: 'button' | 'xAxis' | 'yAxis' | 'state'; states: readonly string[]; valueNodeProperty: 'transform' | 'visibility'; valueNodeName: string; minNodeName?: string; maxNodeName?: string }
export interface ControllerProfileJson { profileId?: string; layouts?: Record<string, { components?: Record<string, ComponentLayout> }> }

const BUTTON_TOUCH = 0.05, AXIS_TOUCH = 0.1;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A component's state and values from the gamepad. */
export function componentValues(indices: ComponentLayout['gamepadIndices'] = {}, gamepad: ControllerGamepad | null) {
  let state: 'default' | 'touched' | 'pressed' = 'default', button = 0, xAxis = 0, yAxis = 0;
  if (gamepad && indices.button !== undefined && gamepad.buttons.length > indices.button) {
    const b = gamepad.buttons[indices.button];
    button = clamp(b.value, 0, 1);
    if (b.pressed || button === 1) state = 'pressed';
    else if (b.touched || button > BUTTON_TOUCH) state = 'touched';
  }
  if (gamepad && indices.xAxis !== undefined && gamepad.axes.length > indices.xAxis) {
    xAxis = clamp(gamepad.axes[indices.xAxis], -1, 1);
    if (state === 'default' && Math.abs(xAxis) > AXIS_TOUCH) state = 'touched';
  }
  if (gamepad && indices.yAxis !== undefined && gamepad.axes.length > indices.yAxis) {
    yAxis = clamp(gamepad.axes[indices.yAxis], -1, 1);
    if (state === 'default' && Math.abs(yAxis) > AXIS_TOUCH) state = 'touched';
  }
  return { state, button, xAxis, yAxis };
}

/** A visual response's weight (0..1) or visibility for those values. */
export function responseValue(r: VisualResponseLayout, v: ReturnType<typeof componentValues>): number | boolean {
  const on = r.states.includes(v.state);
  const h = Math.hypot(v.xAxis, v.yAxis), x = h > 1 ? v.xAxis / h : v.xAxis, y = h > 1 ? v.yAxis / h : v.yAxis;
  switch (r.componentProperty) {
    case 'xAxis': return on ? x * 0.5 + 0.5 : 0.5;
    case 'yAxis': return on ? y * 0.5 + 0.5 : 0.5;
    case 'button': return on ? v.button : 0;
    default: return r.valueNodeProperty === 'visibility' ? on : on ? 1 : 0;
  }
}

interface BoundResponse { layout: VisualResponseLayout; indices: ComponentLayout['gamepadIndices']; value: THREE.Object3D; min?: THREE.Object3D; max?: THREE.Object3D }

/** Finds each response's nodes once; a response missing a node is skipped (reported through `missing`). */
export function bindVisualResponses(root: THREE.Object3D, profile: ControllerProfileJson, hand: string, missing: (name: string) => void): BoundResponse[] {
  const out: BoundResponse[] = [];
  for (const component of Object.values(profile.layouts?.[hand]?.components ?? {})) {
    for (const [name, layout] of Object.entries(component.visualResponses ?? {})) {
      const value = root.getObjectByName(layout.valueNodeName);
      const transform = layout.valueNodeProperty === 'transform';
      const min = transform ? layout.minNodeName && root.getObjectByName(layout.minNodeName) : undefined;
      const max = transform ? layout.maxNodeName && root.getObjectByName(layout.maxNodeName) : undefined;
      if (!value || transform && (!min || !max)) { missing(name); continue; }
      out.push({ layout, indices: component.gamepadIndices, value, min: min || undefined, max: max || undefined });
    }
  }
  return out;
}

/** Moves the bound nodes for this frame's gamepad. */
export function applyVisualResponses(bound: readonly BoundResponse[], gamepad: ControllerGamepad | null, diagnose = false): boolean {
  let buttonMoved = false;
  for (const b of bound) {
    const weight = responseValue(b.layout, componentValues(b.indices, gamepad));
    if (b.layout.valueNodeProperty === 'visibility') { b.value.visible = !!weight; continue; }
    const t = Number(weight);
    b.value.quaternion.slerpQuaternions(b.min!.quaternion, b.max!.quaternion, t);
    b.value.position.lerpVectors(b.min!.position, b.max!.position, t);
    if (diagnose && b.layout.componentProperty === 'button' && t > 0 && (!b.value.position.equals(b.min!.position) || b.value.quaternion.angleTo(b.min!.quaternion) > 0.001)) buttonMoved = true;
  }
  return buttonMoved;
}

// ---- the models in the session ----------------------------------------------------------------------------------------

interface LoadedModel { scene: THREE.Object3D; profile: ControllerProfileJson }
interface Shown { key: string; source: string; root: THREE.Object3D; bound: BoundResponse[] }
interface Slot { failed: Set<string>; loading: string | null; shown: Shown | null; none: boolean }

export interface ControllerModelsOptions {
  /** the page's base address; the manifest is `xr-controllers/manifest.json` under it */
  base?: string;
  fetchJson?: (url: string) => Promise<unknown>;
  /** loads a glTF scene; default: three.js GLTFLoader, imported on first use */
  loadModel?: (url: string) => Promise<THREE.Object3D>;
  warn?: (message: string) => void;
  debug?: (message: string) => void;
}

async function gltfScene(url: string): Promise<THREE.Object3D> {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  return (await new GLTFLoader().loadAsync(url)).scene;
}

const defaultBase = () => typeof document !== 'undefined' ? document.baseURI : typeof location !== 'undefined' ? location.href : 'http://localhost/';

/** Each controller's model at its grip pose, animated from its gamepad. Add to a scene drawn with the controller rays. */
export class ControllerModels extends THREE.Group {
  private manifest: Promise<ControllerModelsManifest | null> | null = null;
  private resolved: ControllerModelsManifest | null = null;
  private unavailable = false;
  private enabled = true;
  private readonly cache = new Map<string, Promise<LoadedModel>>();
  private readonly slots = new Map<number, Slot>();
  private readonly warned = new Set<string>();
  private readonly holder = new THREE.Group();
  private readonly options: Required<Omit<ControllerModelsOptions, 'base'>> & { base: string | undefined };
  private generation = 0;
  private readonly local = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly one = new THREE.Vector3(1, 1, 1);

  constructor(options: ControllerModelsOptions = {}) {
    super();
    this.name = 'controller-models';
    this.options = {
      base: options.base,
      fetchJson: options.fetchJson ?? (async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }),
      loadModel: options.loadModel ?? gltfScene,
      warn: options.warn ?? ((m) => console.warn(m)),
      debug: options.debug ?? ((m) => console.debug(m)),
    };
    // The models' own light: this group is drawn in the controller pass, apart from the app's scene and its lights.
    this.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.2); sun.position.set(0.3, 1, 0.5); this.add(sun);
    this.add(this.holder);
  }

  /**
   * Whether the models are drawn: the manifest and the files are asked for on the first frame after this is turned on,
   * and never while it stays off. Turned off, every shown model hides and the loaded ones stay for the next time.
   */
  setEnabled(on: boolean): void { this.enabled = on; }

  loadState(id: number) {
    const slot = this.slots.get(id);
    return !this.enabled ? 'off' : slot?.shown ? 'loaded' : this.unavailable || slot?.none ? 'failed' : 'pending';
  }

  /** True while at least one model is shown. */
  get showing(): boolean {
    for (const s of this.slots.values()) if (s.shown?.root.visible) return true;
    return false;
  }

  get visibleCount(): number {
    let count = 0;
    for (const s of this.slots.values()) if (s.shown?.root.visible) count++;
    return count;
  }

  buttonMotion = 0;
  private buttonMoved = false;

  /**
   * Places and animates the models for this frame. `toWorld` maps the panel frame (metres) to the scene. A model hides
   * for its own controller's `hidden`, never for another's. Controllers not listed are removed.
   */
  update(controllers: readonly ControllerModelInput[], toWorld: THREE.Matrix4, diagnose = false): void {
    const present = new Set<number>();
    let moved = false;
    for (const c of controllers) {
      present.add(c.id);
      let slot = this.slots.get(c.id);
      if (!slot) { slot = { failed: new Set(), loading: null, shown: null, none: false }; this.slots.set(c.id, slot); }
      if (!this.enabled || this.unavailable || slot.none || c.handedness === 'none') { if (slot.shown) slot.shown.root.visible = false; continue; }
      if (!slot.shown && !slot.loading) this.start(c, slot);
      const shown = slot.shown;
      if (!shown) continue;
      if (c.hidden || !c.grip) { shown.root.visible = false; continue; }
      shown.root.visible = true;
      const [x, y, z] = c.grip.position, [qx, qy, qz, qw] = c.grip.orientation;
      this.local.compose(this.p.set(x, y, z), this.q.set(qx, qy, qz, qw), this.one);
      shown.root.matrix.multiplyMatrices(toWorld, this.local);
      shown.root.matrixWorldNeedsUpdate = true;
      moved = applyVisualResponses(shown.bound, c.gamepad, diagnose) || moved;
    }
    if (moved && !this.buttonMoved) this.buttonMotion++;
    this.buttonMoved = moved;
    for (const [id, slot] of [...this.slots]) if (!present.has(id)) this.drop(id, slot);
  }

  /** Session end: removes every model and frees the loaded ones; the next session reads the manifest again. */
  clearModels(): void {
    this.generation++;
    for (const [id, slot] of [...this.slots]) this.drop(id, slot);
    for (const loaded of this.cache.values()) loaded.then((m) => disposeTree(m.scene), () => {});
    this.cache.clear();
    this.manifest = null; this.resolved = null; this.unavailable = false;
  }

  dispose(): void { this.clearModels(); }

  private warnOnce(key: string, message: string): void {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    this.options.warn(`[runtime] ${message}`);
  }

  private loadManifest(): Promise<ControllerModelsManifest | null> {
    this.manifest ??= (async () => {
      const url = new URL(`${CONTROLLER_MODELS_FOLDER}/manifest.json`, this.options.base ?? defaultBase()).href;
      try {
        const m = parseControllerModelsManifest(await this.options.fetchJson(url));
        if (!m) throw new Error('unexpected contents');
        return m;
      } catch (error) {
        this.warnOnce('manifest', `controller models unavailable, controllers keep the simple ray: ${url} (${error instanceof Error ? error.message : String(error)})`);
        this.unavailable = true;
        return null;
      }
    })();
    return this.manifest;
  }

  private start(c: ControllerModelInput, slot: Slot): void {
    const generation = this.generation, hand = c.handedness as 'left' | 'right', profiles = [...c.profiles];
    slot.loading = 'manifest';
    void (async () => {
      const manifest = this.resolved ?? (this.resolved = await this.loadManifest());
      for (;;) {
        if (generation !== this.generation || this.slots.get(c.id) !== slot) return;
        const profile = manifest && resolveControllerProfile(profiles, manifest, hand, slot.failed);
        if (!profile) {
          slot.none = true; slot.loading = null;
          if (manifest) this.options.debug(`[runtime] no staged controller model for ${hand} controller (${profiles.join(', ') || 'no profiles'}); keeping the ray`);
          return;
        }
        slot.loading = profile.id;
        try {
          const loaded = await this.model(profile, hand);
          if (generation !== this.generation || this.slots.get(c.id) !== slot) return;
          const root = loaded.scene.clone(true);
          const bound = bindVisualResponses(root, loaded.profile, hand, (name) => this.warnOnce(`${profile.id}:${hand}:${name}`, `controller model ${profile.id} (${hand}) has no nodes for ${name}; it does not move`));
          const responses = Object.values(loaded.profile.layouts?.[hand]?.components ?? {}).reduce((n, comp) => n + Object.keys(comp.visualResponses ?? {}).length, 0);
          if (responses > 0 && bound.length === 0) throw new Error('no animation nodes found');
          root.matrixAutoUpdate = false;
          root.traverse((o) => {
            o.raycast = () => {};
            const material = (o as THREE.Mesh).material;
            for (const m of Array.isArray(material) ? material : material ? [material] : []) outsideCrop(m);
          });
          root.visible = false;
          this.holder.add(root);
          slot.shown = { key: `${profile.id}:${hand}`, source: profile.id, root, bound };
          slot.loading = null;
          return;
        } catch (error) {
          if (generation !== this.generation || this.slots.get(c.id) !== slot) return;
          slot.failed.add(profile.id);
          this.warnOnce(`load:${profile.id}:${hand}`, `controller model ${profile.id} (${hand}) failed to load: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    })();
  }

  private model(profile: ControllerModelProfile, hand: 'left' | 'right'): Promise<LoadedModel> {
    const key = `${profile.id}:${hand}`;
    let loaded = this.cache.get(key);
    if (!loaded) {
      const base = new URL(`${CONTROLLER_MODELS_FOLDER}/${profile.path}/`, this.options.base ?? defaultBase());
      loaded = (async () => {
        const json = await this.options.fetchJson(new URL('profile.json', base).href) as ControllerProfileJson;
        if (!json?.layouts?.[hand]) throw new Error(`profile has no ${hand} layout`);
        return { scene: await this.options.loadModel(new URL(`${hand}.glb`, base).href), profile: json };
      })();
      this.cache.set(key, loaded);
      loaded.catch(() => { if (this.cache.get(key) === loaded) this.cache.delete(key); });
    }
    return loaded;
  }

  private drop(id: number, slot: Slot): void {
    if (slot.shown) this.holder.remove(slot.shown.root);
    this.slots.delete(id);
  }
}

/** Frees a loaded model's geometries, materials and textures (clones share them, so only the originals are freed). */
function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    for (const material of Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
      material.dispose();
    }
  });
}
