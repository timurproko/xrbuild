// The arbiter (design D6): every frame, converts the hands into each target's local metres,
// gives each hand one hovered target (the nearest that qualifies), starts a capture on an engage
// edge, keeps captures through tracking noise and grace-period coasting, and ends them only on
// the target kind's release rule. Ray pointers - the mouse, controllers and hands' rays - are
// further "hands" (rays) through the same rules: each has its own id and its own hover and hold.
import * as THREE from 'three';
import { HandEdgeCursor, KP } from '../../hands.ts';
import type { SceneHand } from '../../scene-hands.ts';
import { GrabTarget, PinchTarget, PokeTarget, VolumeTarget, type AnyTarget, type EventSource, type RaySource, type Target, type TargetEvent, type TargetKind } from './targets.ts';
import { DEFAULT_TUNING, type InteractionTuning } from './tuning.ts';
import { pointerProvenance } from '../../pointer-provenance.ts';

const HAND_JOINTS = Array.from({ length: 21 }, (_, i) => i);
export const MOUSE_ID = -1;
/** Ids of controller and hand ray pointers start here and count down (-2, -3, ...): never a hand id (>= 0) or the mouse. */
export const FIRST_CONTROLLER_ID = -2;

/** Whether a holder id is a hand's (not the mouse or a controller ray). */
export const isHandId = (id: number | null): boolean => id !== null && id >= 0;

/** A ray pointer's public state. */
export interface RayPointerState {
  id: number;
  source: RaySource;
  ray: THREE.Ray;
  /** the target under the ray or held by it */
  target: AnyTarget | null;
  /** while it holds a target: the world point it drags */
  world: THREE.Vector3 | null;
  /** where the ray meets the hovered (or held) target */
  hit: THREE.Vector3 | null;
  down: boolean;
}

/** A press by any input, whether or not it took a target (Interactor.onPress). */
export interface PressEvent {
  /** the input: the kind of target a hand took by touch ('poke' for a fingertip pushed through the glass), or the ray pointer */
  source: EventSource;
  /** hand id (>= 0), -1 for the mouse, -2 and below for controllers and hand rays */
  handId: number;
  /** the target the press took, or null where it took none (empty space, a panel, a model) */
  target: AnyTarget | null;
  /** a press that took no target: the pointer's ray, or for a fingertip a ray along the finger through the tip */
  ray: THREE.Ray | null;
}

export interface RayDownOptions {
  /** target kinds this press may take; default: every kind */
  kinds?: readonly TargetKind[];
}

interface RayPointer {
  id: number;
  source: RaySource;
  ray: THREE.Ray | null;
  down: boolean;
  target: AnyTarget | null;
  hit: THREE.Vector3 | null;
}

interface Capture {
  target: AnyTarget;
  source: EventSource;
  /** poke: the fingertip stays pressed until it retracts past the release depth */
  depth: number;
  /** last known local point, kept while the hand coasts */
  local: THREE.Vector3;
  world: THREE.Vector3;
  points: THREE.Vector3[];
  /** pinch: when the fingers first read as open during this hold (ms), for the release grace */
  openSince?: number;
  /** poke taken from behind its surface (inside a modal): the surface this press measures against, local z */
  top?: number;
}

interface HandMemory {
  edges: HandEdgeCursor;
  /** poke targets this hand has approached from the front */
  armed: Set<PokeTarget>;
  /** targets hovered last frame (for the hover hysteresis) */
  hovered: Set<AnyTarget>;
  /**
   * Modal poke targets reached from behind (the finger is already past the raised sheet): the surface is taken to be
   * at the fingertip and follows it back out, so a further push presses and the touch ring shows where it is.
   */
  behind: Map<PokeTarget, number>;
}

/** A target's frame for this frame: world -> local metres and back. */
interface Frame {
  toLocal: THREE.Matrix4;
  /** local units -> metres */
  unit: number;
}

interface Candidate {
  target: AnyTarget;
  /** smaller = nearer; used to pick one target per hand */
  distance: number;
  proximity: number;
  engage: boolean;
  local: THREE.Vector3;
  world: THREE.Vector3;
  depth: number;
  points: THREE.Vector3[];
  /** poke: the surface this candidate measured against (the real one, or a modal finger-behind one) */
  top?: number;
}

/** Optional SDK-owned component route; no separate DOM event manager. */
export type MouseObserver = (type: 'pointermove' | 'pointerdown' | 'pointerup' | 'pointercancel' | 'pointerleave' | 'click', ray: THREE.Ray, event: PointerEvent, blocked: boolean) => void;

export interface InteractorOptions {
  tuning?: Partial<InteractionTuning>;
  /** clock in milliseconds for time-based rules (the pinch release grace); default performance.now */
  now?: () => number;
}

export class Interactor {
  tuning: InteractionTuning;
  private readonly targets = new Set<AnyTarget>();
  private readonly captures = new Map<number, Capture>();
  private touchPressCount = 0;
  private rayPressCount = 0;

  get handPresses() { return { touch: this.touchPressCount, ray: this.rayPressCount }; }
  private readonly memory = new Map<number, HandMemory>();
  private readonly frames = new Map<AnyTarget, Frame>();
  /** Ray pointers by id: the mouse (MOUSE_ID), controllers and hand rays. */
  private readonly rays = new Map<number, RayPointer>();
  /** Hands that take nothing by touch for now (their ray holds a target). */
  private readonly directPaused = new Set<number>();
  /** scene units per metre of the last update */
  private unitsPerMetre = 1;
  private readonly now: () => number;
  /** While set, only targets inside this object take input (an open dialog): nothing behind it reacts. */
  private modal: THREE.Object3D | null = null;
  private inputBlocked = false;
  private recordedBarrier = false;
  private neutralEvidence: ((hand: SceneHand['hand']) => { pinch: boolean; grab: boolean }) | undefined;
  private rearm = new Map<number, { sequence: number | null; pinch: boolean; grab: boolean; armed: Set<AnyTarget> }>();
  private visibleCapture = new Set<number>();
  private readonly pressListeners = new Set<(e: PressEvent) => void>();
  /** Each hand's index fingertip last frame: how far in front of the glass (panel metres) and where (world). */
  private readonly lastTip = new Map<number, { depth: number; world: THREE.Vector3 }>();
  /** Explicit input discontinuity only. Ordinary live interaction keeps its existing policy. */
  resetRecordedInput(neutralEvidence?: (hand: SceneHand['hand']) => { pinch: boolean; grab: boolean }): void {
    this.neutralEvidence = neutralEvidence;
    for (const [id, c] of [...this.captures]) if (!this.rays.has(id)) this.end(id, c, 'lost');
    this.memory.clear(); this.rearm.clear(); this.visibleCapture.clear(); this.lastTip.clear(); this.recordedBarrier = true;
  }

  constructor(options: InteractorOptions = {}) {
    this.tuning = { ...DEFAULT_TUNING, ...options.tuning };
    this.now = options.now ?? (() => performance.now());
  }

  /**
   * Restricts input to the targets inside `root` (a dialog while it is open), or lifts the restriction with null.
   * Holds on targets outside it end; their hover and touch feedback stop.
   */
  setModal(root: THREE.Object3D | null): void {
    this.modal = root;
    if (!root) return;
    for (const [id, c] of [...this.captures]) if (!this.inModal(c.target)) this.end(id, c, 'disabled');
  }

  /** The app's current UI scope; suspending its draws need not close or replace the modal. */
  get modalRoot(): THREE.Object3D | null { return this.modal; }

  /** The host confirmation has its own input route, without replacing an app's modal scope. */
  setInputBlocked(blocked: boolean): void {
    this.inputBlocked = blocked;
    if (!blocked) return;
    for (const [id, c] of [...this.captures]) this.end(id, c, 'disabled');
    for (const p of this.rays.values()) { p.ray = null; p.down = false; p.target = null; p.hit = null; }
  }

  private inModal(t: AnyTarget): boolean {
    if (this.inputBlocked) return false;
    if (!this.modal) return true;
    for (let o: THREE.Object3D | null = t.object; o; o = o.parent) if (o === this.modal) return true;
    return false;
  }

  /**
   * Hears every press from now on, whether or not it takes a target: a ray pointer's press (the mouse, a controller, a
   * hand's ray), a hand taking a target by touch, and a free index fingertip pushed through the glass where it takes none.
   * Called before the pressed target's own `start`, so a control can react to a press elsewhere first (a text field is
   * left by a press outside it). Returns the unsubscribe.
   */
  onPress(listener: (e: PressEvent) => void): () => void {
    this.pressListeners.add(listener);
    return () => { this.pressListeners.delete(listener); };
  }

  private pressed(e: PressEvent): void {
    if (this.inputBlocked) return;
    for (const listener of [...this.pressListeners]) listener(e);
  }

  add<T extends AnyTarget>(target: T): T {
    this.targets.add(target);
    return target;
  }

  remove(target: AnyTarget): void {
    this.targets.delete(target);
    for (const [id, c] of this.captures) if (c.target === target) this.end(id, c, 'removed');
    this.frames.delete(target);
    for (const state of this.rearm.values()) state.armed.delete(target);
    this.resetState(target);
  }

  has(target: AnyTarget): boolean {
    return this.targets.has(target);
  }

  /** The target a hand holds, or null. */
  captured(handId: number): AnyTarget | null {
    return this.captures.get(handId)?.target ?? null;
  }

  /**
   * The mouse: its last ray, the target under it or held by it, and - only while it holds a target -
   * the world point it drags (a cursor sits on the glass otherwise, and moves onto an object only
   * once the button takes it). `hit` is where the ray meets the hovered target, for a cursor that sits on it.
   */
  get pointer(): { ray: THREE.Ray; target: AnyTarget | null; world: THREE.Vector3 | null; hit: THREE.Vector3 | null; down: boolean } | null {
    const p = this.rayPointer(MOUSE_ID);
    return p && { ray: p.ray, target: p.target, world: p.world, hit: p.hit, down: p.down };
  }

  /** One ray pointer's state (its last ray, the target under or held by it), or null while it has no ray. */
  rayPointer(id: number): RayPointerState | null {
    const p = this.rays.get(id);
    if (!p?.ray) return null;
    const c = this.captures.get(id);
    return { id, source: p.source, ray: p.ray, target: c?.target ?? p.target, world: c ? c.world.clone() : null,
      hit: c ? c.world.clone() : p.hit?.clone() ?? null, down: p.down };
  }

  /** Every ray pointer that has a ray: the mouse, the controllers and the hands' rays. */
  rayPointers(): RayPointerState[] {
    const out: RayPointerState[] = [];
    for (const id of this.rays.keys()) { const p = this.rayPointer(id); if (p) out.push(p); }
    return out;
  }

  /** Pointer left the canvas: no hover, no cursor. */
  pointerLeave(): void {
    const m = this.ray(MOUSE_ID, 'mouse');
    m.ray = null;
    m.target = null;
    m.hit = null;
    for (const t of this.targets) t.state.mouseOver = false;
  }

  private ray(id: number, source: RaySource): RayPointer {
    let p = this.rays.get(id);
    if (!p) { p = { id, source, ray: null, down: false, target: null, hit: null }; this.rays.set(id, p); }
    return p;
  }

  private tuningOf(t: Target): InteractionTuning {
    return Object.keys(t.tuning).length ? { ...this.tuning, ...t.tuning } : this.tuning;
  }

  /**
   * One frame. `hands` are the current scene hands (coasting hands included); `unitsPerMetre`
   * is the scene's scale (runtime.metre). Targets whose hand is gone are released.
   */
  update(hands: SceneHand[], unitsPerMetre: number, capture?: { sequence: number; visible: boolean }): void {
    this.visibleCapture.clear();
    if (this.recordedBarrier) {
      const present = new Set(hands.map(h => h.hand.id));
      for (const id of this.rearm.keys()) if (!present.has(id)) this.rearm.delete(id);
      for (const h of hands) {
        let state = this.rearm.get(h.hand.id);
        if (!state) { state = { sequence: null, pinch: false, grab: false, armed: new Set() }; this.rearm.set(h.hand.id, state); }
        if (!h.hand.coasting && capture?.visible && Number.isSafeInteger(capture.sequence) && capture.sequence >= 0 && (state.sequence === null || capture.sequence > state.sequence)) {
          state.sequence = capture.sequence; this.visibleCapture.add(h.hand.id);
          const neutral = this.neutralEvidence?.(h.hand) ?? { pinch: !h.hand.pinching, grab: !h.hand.grabbing && !h.hand.pinching };
          if (neutral.pinch && this.observed(h, [KP.THUMB_TIP, KP.INDEX_TIP])) state.pinch = true;
          if (neutral.grab && this.observed(h, HAND_JOINTS)) state.grab = true;
        }
      }
    }
    this.unitsPerMetre = unitsPerMetre;
    for (const t of this.targets) this.frames.set(t, this.frameOf(t));
    const present = new Map<number, SceneHand>();
    for (const h of hands) present.set(h.hand.id, h);

    // Disabled targets drop their capture.
    for (const [id, c] of this.captures) if (!c.target.enabled || !this.targets.has(c.target)) this.end(id, c, c.target.enabled ? 'removed' : 'disabled');

    // Captures first: hands keep their target until its release rule says otherwise.
    for (const [id, c] of [...this.captures]) {
      if (this.rays.has(id)) continue;  // a ray pointer moves its hold itself
      const h = present.get(id);
      if (!h) { this.end(id, c, 'lost'); continue; }
      if (h.hand.coasting) continue;  // no new data: hold on, no move
      this.updateCapture(id, h, c);
    }

    // Hover and engage for the free hands.
    const hoverNow = new Map<AnyTarget, { proximity: number; cursor: THREE.Vector3; depth: number }>();
    for (const h of hands) {
      const id = h.hand.id;
      const mem = this.memoryOf(id);
      const edges = mem.edges.take(h.hand);
      const pinchEdge = edges.pinchStart > 0;
      const grabEdge = edges.grabStart > 0;
      // Pinches that closed while the hand held a target wait for it to let go; any other pinch it could not take is dropped.
      if (this.captures.has(id) && !h.hand.pinching) mem.edges.keepQueuedPinches(mem.edges.queued);
      if (this.directPaused.has(id)) { mem.hovered = new Set(); continue; }
      if (this.captures.has(id) || h.hand.coasting) continue;
      let best: Candidate | null = null, engaging: Candidate | null = null, engagedNow = false;
      for (const t of this.targets) {
        if (!t.enabled || this.holderOf(t) !== null || !this.inModal(t)) continue;
        const c = this.candidate(t, h, mem, pinchEdge, grabEdge);
        if (!c) continue;
        if (!best || c.distance < best.distance) best = c;
        if (c.engage && (!engaging || c.distance < engaging.distance)) engaging = c;
      }
      // A target the hand is taking right now (a pinch closing at a slider handle) beats a nearer one it only hovers
      // (the index tip over the same handle's touch surface).
      if (engaging) best = engaging;
      // Hover hysteresis: a target hovered last frame keeps hover a little further out.
      const keep = new Set<AnyTarget>();
      if (best) {
        keep.add(best.target);
        const prev = hoverNow.get(best.target);
        if (!prev || best.proximity > prev.proximity) hoverNow.set(best.target, { proximity: best.proximity, cursor: best.local, depth: best.depth });
        if (best.engage) {
          this.begin(id, h, best);
          engagedNow = true;
        }
      }
      if (engagedNow && !h.hand.pinching) mem.edges.keepQueuedPinches(mem.edges.queued - 1);
      mem.hovered = keep;
    }
    for (const id of [...this.memory.keys()]) if (!present.has(id) && id !== MOUSE_ID) this.memory.delete(id);
    this.touchesOnNothing(hands, unitsPerMetre);

    // Ray pointers: hover from each one's last ray.
    for (const p of this.rays.values()) {
      if (!p.ray || this.captures.has(p.id)) continue;
      const hit = this.pick(p.ray);
      p.target = hit?.target ?? null;
      p.hit = hit?.world ?? null;
    }
    const mouseTarget = this.rays.get(MOUSE_ID)?.target ?? null;
    const rayTargets = new Set<AnyTarget>();
    for (const p of this.rays.values()) {
      if (p.id === MOUSE_ID || !p.ray) continue;
      const t = this.captures.get(p.id)?.target ?? p.target;
      if (t) rayTargets.add(t);
    }

    // Publish state.
    for (const t of this.targets) {
      const s = t.state;
      const hover = hoverNow.get(t);
      s.hovering = !!hover;
      s.proximity = hover?.proximity ?? 0;
      if (hover) s.cursor.copy(hover.cursor);
      const holder = this.holderOf(t);
      s.held = holder !== null;
      s.holder = holder;
      s.depth = holder !== null ? this.captures.get(holder)!.depth : hover?.depth ?? 0;
      s.mouseOver = mouseTarget === t;
      s.rayOver = rayTargets.has(t);
    }
  }

  /**
   * A free index fingertip that passes through the glass (the panel's plane, z = 0 of the hand's panel metres) toward
   * it presses there: on a 3D display the finger meets the screen, in a headset the virtual panel in front of the board.
   * A hand that holds or just took a target, whose ray holds one, or that coasts is not free.
   */
  private touchesOnNothing(hands: SceneHand[], unitsPerMetre: number): void {
    const present = new Set<number>();
    for (const h of hands) {
      const id = h.hand.id, depth = h.hand.keypoints[KP.INDEX_TIP]?.[2];
      present.add(id);
      if (h.hand.coasting || depth === undefined) continue;
      const last = this.lastTip.get(id);
      this.lastTip.set(id, { depth, world: h.tip.clone() });
      if (!last || last.depth <= 0 || depth > 0 || !this.pressListeners.size || this.captures.has(id) || this.directPaused.has(id)) continue;
      // Along the finger (its last joint to the tip), else the way the tip moved; from a little behind the tip, so what the
      // finger passed through on its way in lies ahead of the ray.
      const joint = h.points[KP.INDEX_TIP - 1];
      const along = joint ? h.tip.clone().sub(joint) : new THREE.Vector3();
      if (along.lengthSq() < 1e-10) along.copy(h.tip).sub(last.world);
      if (along.lengthSq() < 1e-12) continue;
      along.normalize();
      const origin = h.tip.clone().addScaledVector(along, -TOUCH_RAY_BACK * unitsPerMetre);
      this.pressed({ source: 'poke', handId: id, target: null, ray: new THREE.Ray(origin, along) });
    }
    for (const id of [...this.lastTip.keys()]) if (!present.has(id)) this.lastTip.delete(id);
  }

  // ---- hands near controls (for a hand's ray) -----------------------------------------------

  /** Whether a hand hovered a target by touch in the last update (poke, pinch, grab or volume). */
  handHovers(handId: number): boolean {
    return (this.memory.get(handId)?.hovered.size ?? 0) > 0;
  }

  /**
   * While paused, a hand takes and hovers nothing by touch (its pinch edges are still tracked, so none fires late):
   * a hand whose ray holds a target. A hold it already has by touch is not affected.
   */
  pauseDirect(handId: number, paused: boolean): void {
    if (paused) this.directPaused.add(handId);
    else this.directPaused.delete(handId);
  }

  /** A fingertip already this close to a specific poke target must retreat before a newly opened control can arm. */
  inPokeApproachZone(object: THREE.Object3D, world: THREE.Vector3): boolean {
    for (const target of this.targets) {
      if (target.kind !== 'poke' || target.object !== object || !target.enabled) continue;
      const p = this.toLocal(this.frameOf(target), world), tune = this.tuningOf(target);
      if (p.z - target.top < Math.max(.002, tune.holdLift) && this.insideWithMargin(target, p.x, p.y, tune.pokeMargin)) return true;
    }
    return false;
  }

  /**
   * Metres from a hand's index fingertip or pinch point to the nearest enabled target it could take by touch (inside
   * an open modal only): a poke target's surface, a pinch or grab target's engage sphere, a volume's sphere. 0 inside
   * one; Infinity when none is within `limit` (the search stops there).
   */
  directDistance(hand: SceneHand, limit = Infinity): number {
    let best = limit;
    let found = false;
    for (const t of this.targets) {
      if (!t.enabled || !this.inModal(t)) continue;
      const f = this.frames.get(t) ?? this.frameOf(t);
      for (const w of [hand.tip, hand.pinchPoint]) {
        const p = this.toLocal(f, w);
        let d: number;
        if (t.kind === 'poke') d = Interactor.pokeDistance(t, p, best);
        else if (t.kind === 'pinch' || t.kind === 'grab') {
          const radius = t.radius ?? (t.kind === 'pinch' ? this.tuningOf(t).pinchRadius : this.tuningOf(t).grabRadius);
          d = Math.max(0, p.distanceTo(t.position) - radius);
        } else d = Math.max(0, p.distanceTo(t.position) - t.radius);
        if (d <= best) { best = d; found = true; }
      }
    }
    return found ? best : Infinity;
  }

  /**
   * Distance from a local point (metres) to a poke target's surface: its outline from the rest surface down to full
   * travel. The outline is only a test, so the sideways distance is sampled on rings 5 mm apart, up to `limit`.
   */
  private static pokeDistance(t: PokeTarget, p: THREE.Vector3, limit: number): number {
    const gap = p.z - t.top;
    const dz = gap >= 0 ? gap : Math.max(0, -gap - t.travel);
    if (dz > limit) return Infinity;
    if (t.inside(p.x, p.y)) return dz;
    const reach = Number.isFinite(limit) ? Math.sqrt(limit * limit - dz * dz) : 1;
    for (let r = POKE_RING_STEP; r <= reach + 1e-9; r += POKE_RING_STEP) {
      for (let i = 0; i < POKE_RING_SAMPLES; i++) {
        const a = (i / POKE_RING_SAMPLES) * Math.PI * 2;
        if (t.inside(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r)) return Math.hypot(r, dz);
      }
    }
    return Infinity;
  }

  // ---- mouse --------------------------------------------------------------------------------

  /** Pointer moved: `ray` in world coordinates (from the camera through the pointer). */
  pointerMove(ray: THREE.Ray): void {
    this.rayMove(MOUSE_ID, ray, 'mouse');
  }

  /** Pointer pressed: takes the nearest target under the ray. Returns true if one was taken. */
  pointerDown(ray: THREE.Ray): boolean {
    return this.rayDown(MOUSE_ID, ray, {}, 'mouse');
  }

  pointerUp(): void {
    this.rayUp(MOUSE_ID);
  }

  /** The eligible target under a ray, without moving or pressing it. */
  targetUnder(ray: THREE.Ray): AnyTarget | null { return this.pick(ray)?.target ?? null; }

  /** Pointer cancelled (replay discontinuity, capture loss): ends a hold as `lost`, never a release activation. */
  pointerCancel(): void {
    const p = this.rays.get(MOUSE_ID);
    if (p) p.down = false;
    const c = this.captures.get(MOUSE_ID);
    if (c) this.end(MOUSE_ID, c, 'lost');
  }

  // ---- ray pointers -------------------------------------------------------------------------

  /** A ray pointer moved: `ray` in world coordinates. A held target follows it (a move event). */
  rayMove(id: number, ray: THREE.Ray, source: RaySource = 'controller'): void {
    const p = this.ray(id, source);
    p.ray = ray.clone();
    const c = this.captures.get(id);
    if (!c) return;
    const f = this.frames.get(c.target) ?? this.frameOf(c.target);
    const local = this.rayPoint(c.target, f, ray);
    if (!local) return;
    c.local.copy(local);
    c.world.copy(this.toWorld(c.target, f, local));
    if (c.target.kind === 'poke') c.depth = c.target.travel;
    c.target.emit(this.event('move', c.target, p.source, id, null, c, ray));
  }

  /**
   * A ray pointer pressed: takes the nearest free target under the ray (of `kinds`, when given). Returns true if one
   * was taken. A pointer that already holds a target keeps it.
   */
  rayDown(id: number, ray: THREE.Ray, options: RayDownOptions = {}, source: RaySource = 'controller'): boolean {
    const p = this.ray(id, source);
    p.ray = ray.clone();
    p.down = true;
    if (id !== MOUSE_ID && this.captures.has(id)) return false;
    const hit = this.pick(ray, options.kinds);
    // A press that may take a poke target presses wherever it lands; a grab-only press that takes nothing is no press.
    if (hit || !options.kinds || options.kinds.includes('poke')) this.pressed({ source: p.source, handId: id, target: hit?.target ?? null, ray: ray.clone() });
    if (!hit) return false;
    const c: Capture = { target: hit.target, source: p.source, depth: hit.target.kind === 'poke' ? hit.target.travel : 0, local: hit.local, world: hit.world, points: [] };
    this.captures.set(id, c);
    if (p.source === 'hand-ray' && hit.target.kind === 'poke') this.rayPressCount++;
    hit.target.emit(this.event('start', hit.target, p.source, id, null, c, ray));
    return true;
  }

  /** A ray pointer released: its held target ends with reason `release`. */
  rayUp(id: number): void {
    const p = this.rays.get(id);
    if (p) p.down = false;
    const c = this.captures.get(id);
    if (c) this.end(id, c, 'release');
  }

  /**
   * A controller or hand ray pointer is gone (no longer tracked, replaced, or a hand's ray switched off): its hold
   * ends with reason `lost` and it hovers nothing. The mouse leaving the canvas is `pointerLeave`, which keeps a hold.
   */
  rayLeave(id: number): void {
    const p = this.rays.get(id);
    if (!p) return;
    const c = this.captures.get(id);
    if (c) this.end(id, c, 'lost');
    if (id === MOUSE_ID) { p.ray = null; p.target = null; p.hit = null; p.down = false; return; }
    this.rays.delete(id);
    for (const t of this.targets) if (t.state.rayOver && ![...this.rays.values()].some(o => o.id !== MOUSE_ID && (this.captures.get(o.id)?.target ?? o.target) === t)) t.state.rayOver = false;
  }

  /**
   * Steps the target a ray pointer holds, or else hovers, by one step up (+1) or down (-1), when that target has a
   * step handler (a Slider, Dial or Segmented). Returns true if a target stepped.
   */
  rayStep(id: number, delta: 1 | -1): boolean {
    const p = this.rays.get(id);
    const t = this.captures.get(id)?.target ?? (p?.ray ? p.target : null);
    if (!t || !t.enabled || !t.step || !this.inModal(t)) return false;
    t.step(delta);
    return true;
  }

  /**
   * Binds pointer events of a canvas. `rayAt(u, v)` turns a position on the canvas (0..1 from the
   * top left) into a world ray; Runtime.bindMouse passes the ray from the viewer's eye through that
   * point of the glass. `accept` filters input before raycasting; `interact: false` only
   * observes accepted events without enabling physical Mouse state, cursor or capture.
   * Returns an unbind function.
   */
  bindMouse(canvas: HTMLElement, rayAt: (u: number, v: number, event?: PointerEvent) => THREE.Ray, {
    systemCursor: systemCursorOption = true, observe, accept = () => true, interact = true,
  }: { systemCursor?: boolean | (() => boolean); observe?: MouseObserver; accept?: (event: PointerEvent) => boolean; interact?: boolean } = {}): () => void {
    const previousCursor = canvas.style?.cursor ?? '';
    // A function: the cursor style can change while bound (an automatic style follows the view).
    const systemCursorNow = typeof systemCursorOption === 'function' ? systemCursorOption : () => systemCursorOption;
    if (interact && canvas.style && !systemCursorNow()) canvas.style.cursor = 'none';
    const ray = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return rayAt((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, e);
    };
    // Mouse and hand-derived DOM pointers share the mouse slot; a cancel only ends a hold its own source owns.
    let heldByHand = false;
    // Targets are pressed and released by the primary button only; the right and middle buttons are app input of their
    // own (Runtime.onMouseButton) and never take or release a target. Hand-derived pointers always press as primary.
    const primary = (e: PointerEvent) => !!pointerProvenance(e) || (e.button ?? 0) === 0;
    // Whether the real mouse's primary button is down: browsers send a press or release of one button while another is
    // held as a pointermove (a chord), so moves change it too. Hand-derived pointers press through pointerdown only.
    let primaryHeld = false;
    const down = (e: PointerEvent) => {
      if (!accept(e)) return;
      if (primary(e) && !pointerProvenance(e)) primaryHeld = true;
      const r = ray(e), captured = interact && primary(e) && this.pointerDown(r);
      if (captured) { heldByHand = !!pointerProvenance(e); canvas.setPointerCapture(e.pointerId); }
      observe?.('pointerdown', r, e, captured);
    };
    const move = (e: PointerEvent) => {
      if (!accept(e)) return;
      const r = ray(e);
      // Hand-only component observation must not enable Mouse targets, cursor or capture.
      if (!interact) { observe?.('pointermove', r, e, false); return; }
      this.pointerMove(r);
      // The primary button pressed or released while another stays held arrives as a move (a chord): press or release then.
      if (e.button === 0 && !pointerProvenance(e)) {
        const held = ((e.buttons ?? 0) & 1) !== 0;
        if (held && !primaryHeld) {
          primaryHeld = true;
          if (!this.captures.has(MOUSE_ID) && this.pointerDown(r)) { heldByHand = false; canvas.setPointerCapture(e.pointerId); }
        } else if (!held && primaryHeld) {
          primaryHeld = false;
          if (this.captures.has(MOUSE_ID) && !heldByHand) this.pointerUp();
        }
      }
      const m = this.ray(MOUSE_ID, 'mouse');
      if (!this.captures.has(MOUSE_ID)) {
        const hit = this.pick(m.ray!);
        m.target = hit?.target ?? null;
        m.hit = hit?.world ?? null;
        for (const t of this.targets) t.state.mouseOver = m.target === t;
        if (canvas.style) canvas.style.cursor = systemCursorNow() ? (m.target ? 'pointer' : 'auto') : 'none';
      }
      observe?.('pointermove', r, e, this.captures.has(MOUSE_ID) || !!m.target);
    };
    const up = (e: PointerEvent) => {
      if (!accept(e)) return;
      const captured = interact && this.captures.has(MOUSE_ID);
      if (!pointerProvenance(e) && !((e.buttons ?? 0) & 1)) primaryHeld = false;
      if (interact && primary(e)) this.pointerUp();
      observe?.('pointerup', ray(e), e, captured);
    };
    const cancel = (e: PointerEvent) => {
      if (!accept(e)) return;
      const captured = interact && this.captures.has(MOUSE_ID);
      const owned = !captured || heldByHand === !!pointerProvenance(e);
      if (!pointerProvenance(e)) primaryHeld = false;
      if (interact && owned) this.pointerCancel();
      if (owned) observe?.('pointercancel', ray(e), e, captured);
    };
    const leave = (e: PointerEvent) => {
      if (!accept(e)) return;
      const captured = interact && this.captures.has(MOUSE_ID);
      if (interact && !captured) this.pointerLeave();
      observe?.('pointerleave', ray(e), e, captured);
    };
    const click = (e: PointerEvent) => {
      if (!accept(e)) return;
      const r = ray(e);
      observe?.('click', r, e, interact && (!!this.pick(r) || this.captures.has(MOUSE_ID)));
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', cancel);
    canvas.addEventListener('pointerleave', leave);
    if (observe) canvas.addEventListener('click', click);
    return () => {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', cancel);
      canvas.removeEventListener('pointerleave', leave);
      if (observe) canvas.removeEventListener('click', click);
      if (interact && canvas.style) canvas.style.cursor = previousCursor;
    };
  }

  // ---- frames -------------------------------------------------------------------------------

  private frameOf(t: AnyTarget): Frame {
    t.object.updateMatrixWorld();
    const scale = new THREE.Vector3();
    t.object.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale);
    const objectScale = (scale.x + scale.y + scale.z) / 3;
    return { toLocal: t.object.matrixWorld.clone().invert(), unit: objectScale / this.unitsPerMetre };
  }

  /** World point -> target local, metres. */
  private toLocal(f: Frame, p: THREE.Vector3): THREE.Vector3 {
    return p.clone().applyMatrix4(f.toLocal).multiplyScalar(f.unit);
  }

  private toWorld(t: AnyTarget, f: Frame, localMetres: THREE.Vector3): THREE.Vector3 {
    return localMetres.clone().divideScalar(f.unit).applyMatrix4(t.object.matrixWorld);
  }

  private localRay(f: Frame, ray: THREE.Ray): THREE.Ray {
    const r = ray.clone().applyMatrix4(f.toLocal);
    r.origin.multiplyScalar(f.unit);
    r.direction.normalize();
    return r;
  }

  // ---- hands --------------------------------------------------------------------------------

  private memoryOf(id: number): HandMemory {
    let m = this.memory.get(id);
    if (!m) { m = { edges: new HandEdgeCursor(), armed: new Set(), hovered: new Set(), behind: new Map() }; this.memory.set(id, m); }
    return m;
  }

  private holderOf(t: AnyTarget): number | null {
    for (const [id, c] of this.captures) if (c.target === t) return id;
    return null;
  }

  private observed(h: SceneHand, joints: readonly number[]) {
    const o = h.hand.observations;
    return !!o && joints.every(i => o.supported[i] === true && o.ageMs[i] !== null && Number.isFinite(o.ageMs[i]) && o.ageMs[i]! >= 0 && o.ageMs[i]! <= 250);
  }

  private candidate(t: AnyTarget, h: SceneHand, mem: HandMemory, pinchEdge: boolean, grabEdge: boolean): Candidate | null {
    const f = this.frames.get(t)!;
    const tune = this.tuningOf(t);
    const barrier = this.recordedBarrier ? this.rearm.get(h.hand.id) : undefined;
    const joints = t.kind === 'poke' ? [KP.INDEX_TIP] : t.kind === 'pinch' ? [KP.THUMB_TIP, KP.INDEX_TIP] : HAND_JOINTS;
    const fresh = this.visibleCapture.has(h.hand.id) && this.observed(h, joints) && (t.kind !== 'volume' || h.points.length === 21);
    if (barrier && fresh && !barrier.armed.has(t)) {
      if (t.kind === 'volume' && h.points.every(w => this.toLocal(f, w).distanceTo(t.position) >= t.radius * 1.2)) barrier.armed.add(t);
      if (t.kind === 'poke') { const tip = this.toLocal(f, h.tip); if (tip.z - t.top >= Math.max(0, tune.holdLift)) barrier.armed.add(t); }
    }
    if (t.kind === 'poke') {
      const tip = this.toLocal(f, h.tip);
      const inside = this.insideWithMargin(t, tip.x, tip.y, tune.pokeMargin);
      let top = t.top;
      let gap = tip.z - top;  // > 0: in front of the surface
      if (!inside) {
        mem.behind.delete(t);
        if (gap > 0 || gap < -t.travel) mem.armed.delete(t);  // left in front of it, or reached past it from the side
        return null;
      }
      // Inside an open modal a finger already behind the raised sheet still uses its controls: the surface is taken
      // at the fingertip (following it back out), so the touch ring shows there and a further push presses.
      if (this.modal && !barrier && gap < -tune.pokeArmDepth && !mem.armed.has(t)) {
        top = Math.max(mem.behind.get(t) ?? tip.z, tip.z);
        mem.behind.set(t, top);
        gap = tip.z - top;
        mem.armed.add(t);
      } else if (gap >= 0) mem.behind.delete(t);
      else if (mem.behind.has(t)) { top = Math.max(mem.behind.get(t)!, tip.z); mem.behind.set(t, top); gap = tip.z - top; }
      if (gap > -tune.pokeArmDepth) mem.armed.add(t);
      const hoverLimit = mem.hovered.has(t) ? tune.hoverRelease : tune.hoverDistance;
      const depth = Math.min(t.travel, Math.max(0, -gap));
      const armed = mem.armed.has(t) || !!barrier?.armed.has(t);
      const engage = armed && depth >= t.travel * tune.pressAt && (!barrier || fresh && barrier.armed.has(t));
      if (gap > hoverLimit || (gap < 0 && !armed)) return null;
      const proximity = gap >= 0 ? 1 - Math.min(1, gap / tune.hoverDistance) : 1;
      const lateral = Math.hypot(tip.x - t.centre.x, tip.y - t.centre.y);
      return { target: t, distance: Math.max(0, gap) + lateral * 0.1, proximity, engage, local: tip, world: h.tip.clone(), depth, points: [], top };
    }
    if (t.kind === 'pinch' || t.kind === 'grab') {
      const p = this.toLocal(f, h.pinchPoint);
      const radius = t.radius ?? (t.kind === 'pinch' ? tune.pinchRadius : tune.grabRadius);
      const d = p.distanceTo(t.position);
      const limit = mem.hovered.has(t) ? radius * 1.2 : radius;
      if (d > limit) return null;
      const engage = d <= radius && (pinchEdge && (!barrier || fresh && barrier.pinch) || t.kind === 'grab' && grabEdge && (!barrier || fresh && barrier.grab));
      // While the fingers are already closed (no edge), the target is not available to this hand.
      if (!engage && (h.hand.pinching || (t.kind === 'grab' && h.hand.grabbing))) return null;
      return { target: t, distance: d, proximity: 1 - Math.min(1, d / radius), engage, local: p, world: h.pinchPoint.clone(), depth: 0, points: [] };
    }
    // volume
    const insideW: THREE.Vector3[] = [];
    const sum = new THREE.Vector3();
    for (const w of h.points) {
      const l = this.toLocal(f, w);
      if (l.distanceTo(t.position) < t.radius) { insideW.push(w.clone()); sum.add(l); }
    }
    const n = insideW.length;
    if (n === 0) return null;
    const mean = sum.divideScalar(n);
    const engage = n >= tune.volumeEngage && (!barrier || fresh && barrier.armed.has(t));
    return { target: t, distance: mean.distanceTo(t.position), proximity: Math.min(1, n / tune.volumeEngage), engage, local: mean, world: this.toWorld(t, f, mean), depth: 0, points: insideW };
  }

  private insideWithMargin(t: PokeTarget, x: number, y: number, margin: number): boolean {
    if (t.inside(x, y)) return true;
    if (margin <= 0) return false;
    // The outline grown by `margin`: any point within `margin` of an inside point. Sampled on a ring.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (t.inside(x + Math.cos(a) * margin, y + Math.sin(a) * margin)) return true;
    }
    return false;
  }

  private begin(id: number, h: SceneHand, c: Candidate): void {
    const capture: Capture = { target: c.target, source: c.target.kind, depth: c.depth, local: c.local.clone(), world: c.world.clone(), points: c.points, ...(c.top !== undefined && c.target.kind === 'poke' && c.top !== c.target.top ? { top: c.top } : {}) };
    this.captures.set(id, capture);
    if (c.target.kind === 'poke') this.touchPressCount++;
    this.pressed({ source: c.target.kind, handId: id, target: c.target, ray: null });
    c.target.emit(this.event('start', c.target, c.target.kind, id, h, capture, null));
  }

  private updateCapture(id: number, h: SceneHand, c: Capture): void {
    const t = c.target;
    const f = this.frames.get(t)!;
    const tune = this.tuningOf(t);
    if (t.kind === 'poke') {
      const tip = this.toLocal(f, h.tip);
      const gap = tip.z - (c.top ?? t.top);
      c.depth = Math.min(t.travel, Math.max(0, -gap));
      c.local.copy(tip);
      c.world.copy(h.tip);
      const lifted = tune.holdLift > 0 ? gap >= tune.holdLift : c.depth <= t.travel * tune.releaseAt;
      if (lifted) { this.end(id, c, 'release'); return; }
    } else if (t.kind === 'pinch' || t.kind === 'grab') {
      const held = t.kind === 'pinch' ? h.hand.pinching : h.hand.pinching || h.hand.grabbing;
      if (!held) {
        // Release grace: a pinch that reads open only briefly keeps its hold, without moving the target meanwhile.
        const now = this.now();
        c.openSince ??= now;
        if (now - c.openSince >= tune.pinchReleaseGrace * 1000) { this.end(id, c, 'release'); return; }
        return;
      }
      c.openSince = undefined;
      c.local.copy(this.toLocal(f, h.pinchPoint));
      c.world.copy(h.pinchPoint);
    } else {
      const insideW: THREE.Vector3[] = [];
      const sum = new THREE.Vector3();
      for (const w of h.points) {
        const l = this.toLocal(f, w);
        if (l.distanceTo(t.position) < t.radius * 1.02) { insideW.push(w.clone()); sum.add(l); }
      }
      if (insideW.length <= tune.volumeRelease) { this.end(id, c, 'release'); return; }
      c.points = insideW;
      c.local.copy(sum.divideScalar(insideW.length));
      c.world.copy(this.toWorld(t, f, c.local));
    }
    t.emit(this.event('move', t, c.source, id, h, c, null));
  }

  private end(id: number, c: Capture, reason: TargetEvent['reason']): void {
    this.captures.delete(id);
    const e = this.event('end', c.target, c.source, id, null, c, this.rays.get(id)?.ray ?? null);
    e.reason = reason;
    if (c.target.kind === 'poke') { const mem = this.memoryOf(id); mem.armed.delete(c.target); mem.behind.delete(c.target); }
    c.target.emit(e);
  }

  private event(type: TargetEvent['type'], target: AnyTarget, source: EventSource, handId: number, hand: SceneHand | null, c: Capture, ray: THREE.Ray | null): TargetEvent {
    return { type, target, source, handId, hand, local: c.local.clone(), world: c.world.clone(), depth: c.depth, points: c.points, ray };
  }

  private resetState(t: AnyTarget): void {
    Object.assign(t.state, { hovering: false, proximity: 0, held: false, depth: 0, holder: null, mouseOver: false, rayOver: false });
  }

  // ---- mouse picking ------------------------------------------------------------------------

  /**
   * The front-most visible surface of a control under a world ray (the meshes of the objects that own the registered
   * targets: a tray, a track, a cap edge), or null over empty space. The scene cursor sits there when no target is hit.
   */
  surfaceUnder(ray: THREE.Ray): THREE.Vector3 | null {
    const owners = new Set<THREE.Object3D>();
    for (const t of this.targets) if (this.inModal(t)) owners.add(t.object);
    return nearestSurface(ray, owners);
  }


  /** Where a local ray meets the plane z = `z`, or null. */
  private static planeHit(r: THREE.Ray, z: number): THREE.Vector3 | null {
    if (Math.abs(r.direction.z) < 1e-6) return null;
    const t = (z - r.origin.z) / r.direction.z;
    return t < 0 ? null : r.at(t, new THREE.Vector3());
  }

  /** The point on a target the mouse ray addresses (local metres), for a captured target. */
  private rayPoint(t: AnyTarget, f: Frame, ray: THREE.Ray): THREE.Vector3 | null {
    const r = this.localRay(f, ray);
    if (t.kind === 'poke') return Interactor.planeHit(r, t.top);
    if (t.kind === 'pinch' || t.kind === 'grab') return Interactor.planeHit(r, t.position.z) ?? r.closestPointToPoint(t.position, new THREE.Vector3());
    const hit = r.intersectSphere(new THREE.Sphere(t.position, t.radius), new THREE.Vector3());
    return hit ?? r.closestPointToPoint(t.position, new THREE.Vector3());
  }

  /**
   * Nearest enabled, free target under the ray. A surface the ray actually meets (a poke outline, a
   * volume sphere) beats a pinch / grab target the ray merely passes near, whatever their depth.
   */
  private pick(ray: THREE.Ray, kinds?: readonly TargetKind[]): { target: AnyTarget; local: THREE.Vector3; world: THREE.Vector3 } | null {
    let best: { target: AnyTarget; local: THREE.Vector3; world: THREE.Vector3; t: number; rank: number } | null = null;
    for (const t of this.targets) {
      if (!t.enabled || this.holderOf(t) !== null || !this.inModal(t)) continue;
      if (kinds && !kinds.includes(t.kind)) continue;
      const f = this.frames.get(t) ?? this.frameOf(t);
      const r = this.localRay(f, ray);
      let local: THREE.Vector3 | null = null;
      if (t.kind === 'poke') {
        const p = Interactor.planeHit(r, t.top);  // the surface at rest (its face)
        if (p && t.inside(p.x, p.y)) local = p;
      } else if (t.kind === 'pinch' || t.kind === 'grab') {
        const radius = t.radius ?? (t.kind === 'pinch' ? this.tuningOf(t).pinchRadius : this.tuningOf(t).grabRadius);
        const p = r.closestPointToPoint(t.position, new THREE.Vector3());
        if (p.distanceTo(t.position) <= radius && p.clone().sub(r.origin).dot(r.direction) >= 0) local = Interactor.planeHit(r, t.position.z) ?? p;
      } else {
        local = r.intersectSphere(new THREE.Sphere(t.position, t.radius), new THREE.Vector3());
      }
      if (!local) continue;
      const world = this.toWorld(t, f, local);
      // Compare in one frame. A shallow pill and the sheet behind it have different local z scales.
      const along = world.clone().sub(ray.origin).dot(ray.direction);
      const rank = t.kind === 'pinch' || t.kind === 'grab' ? 1 : 0;
      if (!best || rank < best.rank || (rank === best.rank && along < best.t)) best = { target: t, local, world, t: along, rank };
    }
    return best;
  }
}

/** A fingertip's press ray starts this far behind the tip, along the finger (metres). */
const TOUCH_RAY_BACK = 0.06;

/** Sideways sampling of a poke outline for directDistance: ring spacing (metres) and samples per ring. */
const POKE_RING_STEP = 0.005;
const POKE_RING_SAMPLES = 12;

const surfaceCaster = new THREE.Raycaster();
/** The nearest point where a world ray meets a visible, drawn mesh under any of `roots`, or null. */
export function nearestSurface(ray: THREE.Ray, roots: Iterable<THREE.Object3D>): THREE.Vector3 | null {
  surfaceCaster.ray.copy(ray);
  let best: THREE.Intersection | null = null;
  for (const root of roots) {
    let shown = true;
    for (let at: THREE.Object3D | null = root.parent; at; at = at.parent) if (!at.visible) { shown = false; break; }
    if (!shown) continue;
    root.updateWorldMatrix(true, true);
    root.traverseVisible(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      // Not a surface: undrawn (fully transparent) helpers such as a control's own touch cursor.
      if (materials.every(m => !m || !m.visible || (m.transparent && m.opacity <= 0.001))) return;
      for (const hit of surfaceCaster.intersectObject(mesh, false)) { if (!best || hit.distance < best.distance) best = hit; break; }
    });
  }
  return best ? (best as THREE.Intersection).point.clone() : null;
}

/** Index fingertip and the other keypoints a volume reads: re-exported for convenience. */
export { KP };
