// WebXR headset runtime: the same app in a standalone headset's browser engine, without a host.
// The headset's hand joints become the SDK's 21-keypoint hands, and a virtual panel anchored in the
// room in front of the user stands in for the physical panel, so panel mappings, hand-to-scene
// conversion and the controls' physical sizes mean the same as on a 3D display.
// Only the WebXR calls the SDK uses are typed here (no dependency on the WebXR type package).
import * as THREE from 'three';
import type { DisplayInfo } from './host.ts';
import { MSG_HANDS, NUM_KEYPOINTS, PROTOCOL_VERSION, type HandCapabilities, type HandsMessage, type Vec3, type WireHand } from './protocol.ts';
import { FIRST_CONTROLLER_ID } from './interaction/core/interactor.ts';
import type { ControllerButtonInput } from './controller-mapping.ts';
import { THUMBSTICK } from './controller-actions.ts';

export type XrMode = 'immersive-ar' | 'immersive-vr';

export interface XrPose {
  transform: { position: { x: number; y: number; z: number }; orientation: { x: number; y: number; z: number; w: number } };
  /** XRJointPose only: the joint's radius in metres. */
  radius?: number;
  /** The system estimated this position rather than tracking it. */
  emulatedPosition?: boolean;
}
export interface XrView extends XrPose {
  eye: 'left' | 'right' | 'none';
}
export interface XrViewerPose extends XrPose {
  views: readonly XrView[];
}
/** A controller's gamepad; xr-standard mapping: 0 trigger, 1 squeeze, 3 thumbstick click, 4/5 face buttons, axes 2/3 thumbstick. */
export interface XrGamepadLike {
  mapping: string;
  buttons: readonly { pressed: boolean; value?: number; touched?: boolean }[];
  axes: readonly number[];
}
export interface XrInputSource {
  handedness: 'left' | 'right' | 'none';
  /** XRHand: joint name -> joint space */
  hand?: { get(joint: string): unknown } | null;
  /** 'tracked-pointer' for controllers and hands; 'gaze', 'screen' and 'transient-pointer' are not controllers */
  targetRayMode?: string;
  targetRaySpace?: unknown;
  gripSpace?: unknown;
  gamepad?: XrGamepadLike | null;
  profiles?: readonly string[];
}
/** A select or squeeze session event. */
export interface XrInputSourceEventLike extends Event {
  inputSource?: XrInputSource;
}
export interface XrSessionLike extends EventTarget {
  readonly environmentBlendMode?: 'opaque' | 'additive' | 'alpha-blend';
  readonly visibilityState?: 'visible' | 'visible-blurred' | 'hidden';
  inputSources: Iterable<XrInputSource>;
  /** with the optional `tracked-sources` feature: every tracked source, including those that are not the active input */
  trackedSources?: Iterable<XrInputSource> | null;
  end(): Promise<void>;
}
export interface XrFrameLike {
  session: XrSessionLike;
  getViewerPose(space: unknown): XrViewerPose | null | undefined;
  getJointPose?(joint: unknown, space: unknown): XrPose | null | undefined;
  getPose?(space: unknown, base: unknown): XrPose | null | undefined;
}
export interface XrSystemLike {
  addEventListener?(type: 'sessiongranted', fn: () => void): void;
  isSessionSupported(mode: XrMode): Promise<boolean>;
  requestSession(mode: XrMode, init?: { optionalFeatures?: string[]; requiredFeatures?: string[] }): Promise<XrSessionLike>;
}

export interface XrPanelOptions {
  /** virtual panel size in metres; default: the nominal display's (about 0.60 x 0.34 m) */
  widthM?: number;
  heightM?: number;
  /** panel centre in front of the head (metres) */
  distanceM?: number;
  /** panel centre below the head (metres) */
  dropM?: number;
}

export interface XrOptions {
  /** session kind; default: passthrough ('immersive-ar') when the headset offers it, else 'immersive-vr' */
  mode?: XrMode;
  /** show the SDK's Enter button when a session is available; default true */
  button?: boolean;
  /** hide the scene background in passthrough so the room shows through; default true */
  passthroughBackground?: boolean;
  /**
   * enter the session as soon as it is available, without the Enter button: for an app installed as an
   * immersive headset app, whose launch counts as the user's gesture. Default: the page URL has `app-xr=enter`
   * (what a headset packager puts in the app's start address).
   */
  autoEnter?: boolean;
  panel?: XrPanelOptions;
}

export const XR_PANEL_DEFAULTS = { distanceM: 0.45, dropM: 0.15 };
/** How near and far the move-panel action may place the panel, metres in front of the head. */
export const XR_PANEL_DISTANCE_LIMITS = { minM: 0.2, maxM: 1.5 };

/**
 * WebXR hand joints in the SDK's keypoint order (wrist, then thumb, index, middle, ring, pinky from the
 * base to the tip). The thumb's metacarpal is its first keypoint; the other fingers' metacarpals are dropped.
 */
export const XR_JOINTS: readonly string[] = [
  'wrist',
  'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip',
  ...['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'].flatMap((f) => [
    `${f}-phalanx-proximal`, `${f}-phalanx-intermediate`, `${f}-phalanx-distal`, `${f}-tip`,
  ]),
];

/** The headset tracks keypoints only: pinch and grab are computed by the SDK. */
export const XR_HAND_CAPABILITIES: HandCapabilities = { pinch: false, grab: false, palm: false };

/** The immersive session this browser offers: `preferred` when given, else passthrough before VR; null when none. */
export async function detectXrMode(xr: XrSystemLike | null | undefined, preferred?: XrMode): Promise<XrMode | null> {
  if (!xr) return null;
  const order: XrMode[] = preferred ? [preferred] : ['immersive-ar', 'immersive-vr'];
  for (const mode of order) {
    try {
      if (await xr.isSessionSupported(mode)) return mode;
    } catch {
      // a browser may refuse the query (e.g. no secure context): treated as unsupported
    }
  }
  return null;
}

/**
 * The session a managed headset page enters for its saved Mode. VR asks for `immersive-vr` alone. MR asks for
 * `immersive-ar` and falls back to `immersive-vr` only when the browser says AR is unsupported, so the page then draws its
 * own background; `fellBack` is true then. A refused or failed request is never retried, only an unsupported query moves on.
 */
export async function detectMode(xr: XrSystemLike | null | undefined, mode: 'vr' | 'mr'): Promise<{ mode: XrMode | null; fellBack: boolean }> {
  if (mode === 'vr') return { mode: await detectXrMode(xr, 'immersive-vr'), fellBack: false };
  const ar = await detectXrMode(xr, 'immersive-ar');
  if (ar) return { mode: ar, fellBack: false };
  return { mode: await detectXrMode(xr, 'immersive-vr'), fellBack: true };
}

/** Whether a page address asks to enter the headset session at once (`?app-xr=enter`). */
export function wantsAutoEnter(search: string): boolean {
  return new URLSearchParams(search).get('app-xr') === 'enter';
}

/**
 * The optional features a headset session asks for. `tracked-sources` comes only with both inputs ticked: it is what lets
 * a hand and a controller be tracked at once, and a page that wants one input has no use for the other's positions.
 */
export function xrSessionFeatures(inputs: { hands: boolean; controllers: boolean }): string[] {
  return [...(inputs.hands ? ['hand-tracking'] : []), ...(inputs.hands && inputs.controllers ? ['tracked-sources'] : [])];
}

export type XrSourceKind = 'hand' | 'unsupported-hand' | 'controller' | 'other';

/**
 * What an input source is, for frames and for button events alike. A source with joints is a hand, first, whatever its
 * profiles say. A tracked pointer whose profiles are all hand-only (`generic-hand`, `generic-hand-select`) but that has no
 * joints is a hand this page cannot read (`unsupported-hand`): neither drawn nor a controller. Any other tracked pointer is
 * a controller, including one with a `generic-` profile such as `generic-trigger-squeeze-thumbstick`.
 */
export function classifySource(source: XrInputSource): XrSourceKind {
  if (source.hand) return 'hand';
  if ((source.targetRayMode ?? 'tracked-pointer') !== 'tracked-pointer' || !source.targetRaySpace) return 'other';
  const profiles = source.profiles ?? [];
  return profiles.length > 0 && profiles.every(id => id.startsWith('generic-hand')) ? 'unsupported-hand' : 'controller';
}

/** A source of the session and whether it is the active input (one of `inputSources`) or only tracked. */
export interface XrSourceEntry { source: XrInputSource; active: boolean }

/**
 * The session's sources: `inputSources` first, then `trackedSources` that add something. A tracked source is dropped when
 * it is an input source or when an active source of the same kind and hand exists (the same device seen twice), so the
 * active one is always preferred and nothing is counted twice.
 */
export function sessionSources(session: XrSessionLike): XrSourceEntry[] {
  const out: XrSourceEntry[] = [];
  const seen = new Set<object>();
  for (const source of session.inputSources) { seen.add(source); out.push({ source, active: true }); }
  for (const source of session.trackedSources ?? []) {
    if (seen.has(source)) continue;
    seen.add(source);
    const kind = classifySource(source);
    const sameDevice = source.handedness !== 'none' && out.some(e => e.active && e.source.handedness === source.handedness && classifySource(e.source) === kind);
    if (!sameDevice) out.push({ source, active: false });
  }
  return out;
}

export type XrSide = 'left' | 'right';

/** How long a side stays held after its controller stopped being an input source, before its hand comes back, ms. */
export const HELD_CONTROLLER_RELEASE_MS = 250;

/**
 * The sides whose controller is held. With hands and controllers tracked together, the headset makes the controller in a
 * hand that side's input source and keeps the hand around it in `trackedSources`; a controller lying down is only tracked
 * and leaves its side's hand the input. A side is held from the first frame its controller is an input source, and stays
 * held until that controller has not been one for HELD_CONTROLLER_RELEASE_MS, so the hand does not flicker while the headset
 * settles at pick-up and put-down.
 */
export class HeldControllers {
  private readonly lastHeldMs = new Map<XrSide, number>();
  private readonly held = new Set<XrSide>();

  /** `enabled` false (Hands or Controllers is not ticked): no side is held and the hold is forgotten. */
  update(session: XrSessionLike, timeMs: number, enabled: boolean): ReadonlySet<XrSide> {
    this.held.clear();
    if (!enabled) { this.lastHeldMs.clear(); return this.held; }
    for (const source of session.inputSources) {
      if ((source.handedness === 'left' || source.handedness === 'right') && classifySource(source) === 'controller') this.lastHeldMs.set(source.handedness, timeMs);
    }
    for (const [side, at] of this.lastHeldMs) {
      if (timeMs - at < HELD_CONTROLLER_RELEASE_MS) this.held.add(side);
      else this.lastHeldMs.delete(side);
    }
    return this.held;
  }

  reset(): void { this.lastHeldMs.clear(); this.held.clear(); }
}

const NO_SIDES: ReadonlySet<XrSide> = new Set();

/** The size of the virtual panel as the display the SDK renders for. */
export function virtualDisplay(base: DisplayInfo, panel: XrPanelOptions = {}): DisplayInfo {
  return { ...base, widthM: panel.widthM ?? base.widthM, heightM: panel.heightM ?? base.heightM, tiltRad: 0 };
}

const v3 = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);
const quat = (q: { x: number; y: number; z: number; w: number }) => new THREE.Quaternion(q.x, q.y, q.z, q.w);

/**
 * The virtual panel in the session's reference space (metres): anchored in front of the head, upright,
 * turned to face it (yaw only). `toPanel` maps reference-space points into the panel frame.
 */
export class VirtualPanel {
  /** panel frame -> reference space */
  readonly pose = new THREE.Matrix4();
  /** reference space -> panel frame */
  readonly toPanel = new THREE.Matrix4();
  anchored = false;
  /** Counts each placement or move of the panel in the session's space; a reading of the panel frame belongs to one epoch. */
  epoch = 0;
  private readonly distanceM: number;
  private readonly dropM: number;
  /** metres added to the anchoring distance by moving the panel (kept by a recenter) */
  private offsetM = 0;

  constructor(options: XrPanelOptions = {}) {
    this.distanceM = options.distanceM ?? XR_PANEL_DEFAULTS.distanceM;
    this.dropM = options.dropM ?? XR_PANEL_DEFAULTS.dropM;
  }

  /** Places the panel in front of a head pose (reference space). */
  anchor(headPosition: THREE.Vector3, headQuaternion: THREE.Quaternion): void {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(headQuaternion);
    forward.y = 0;
    if (forward.lengthSq() < 1e-8) forward.set(0, 0, -1);  // looking straight up or down: keep the reference heading
    forward.normalize();
    const yaw = Math.atan2(-forward.x, -forward.z);
    const centre = headPosition.clone().addScaledVector(forward, this.distance);
    centre.y -= this.dropM;
    this.pose.compose(centre, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1));
    this.toPanel.copy(this.pose).invert();
    this.anchored = true;
    this.epoch++;
  }

  /** Distance in front of the head the panel is anchored at, metres. */
  get distance(): number {
    return this.distanceM + this.offsetM;
  }

  /**
   * Moves the panel this many metres farther from the head it was anchored to (negative: nearer), along its facing
   * direction, keeping it between XR_PANEL_DISTANCE_LIMITS. Returns the metres actually moved.
   */
  moveBy(deltaM: number): number {
    const min = Math.min(XR_PANEL_DISTANCE_LIMITS.minM, this.distanceM), max = Math.max(XR_PANEL_DISTANCE_LIMITS.maxM, this.distanceM);
    const next = THREE.MathUtils.clamp(this.distance + deltaM, min, max);
    const moved = next - this.distance;
    if (moved === 0) return 0;
    this.offsetM += moved;
    this.epoch++;
    if (this.anchored) {
      // The panel faces the head along its +z: farther is -z in its own frame.
      this.pose.multiply(new THREE.Matrix4().makeTranslation(0, 0, -moved));
      this.toPanel.copy(this.pose).invert();
    }
    return moved;
  }

  /** Forgets the anchor: the next frame places the panel in front of the head again. */
  reset(): void {
    this.anchored = false;
  }

  pointToPanel(p: { x: number; y: number; z: number }): Vec3 {
    const v = v3(p).applyMatrix4(this.toPanel);
    return [v.x, v.y, v.z];
  }
}

/** One XRHand's joints as the 21 keypoints in the panel frame; null when a joint has no pose this frame. */
export function handKeypoints(frame: XrFrameLike, hand: NonNullable<XrInputSource['hand']>, space: unknown, panel: VirtualPanel): Vec3[] | null {
  if (!frame.getJointPose) return null;
  const out: Vec3[] = [];
  for (const name of XR_JOINTS) {
    const joint = hand.get(name);
    const pose = joint ? frame.getJointPose(joint, space) : null;
    if (!pose) return null;
    out.push(panel.pointToPanel(pose.transform.position));
  }
  return out;
}

/** A tracked hand in the host's wire format, so the headset feeds the same hand input as any provider. */
export function wireHand(id: number, handedness: XrInputSource['handedness'], keypoints: Vec3[]): WireHand {
  const zero: Vec3 = [0, 0, 0];
  return {
    id,
    handedness: handedness === 'left' ? 0 : handedness === 'right' ? 1 : -1,
    grabbing: false,
    pinch: [false, false, false, false],
    keypoints,
    scores: Array(NUM_KEYPOINTS).fill(1),
    pinchPositions: [zero, zero, zero, zero],
    grabPosition: zero,
    palm: [keypoints[0], zero, zero, zero],
  };
}

/** Reads the session's hands each frame; ids stay stable per input source. */
export class XrHands {
  private readonly ids = new WeakMap<object, number>();
  private nextId = 1;
  private seq = 0;

  /**
   * `enabled` false (Hands is not ticked): the frame carries no hand, whatever the session reports. A hand of a `held`
   * side holds a controller: it is left out, so it neither draws, touches nor pinches.
   */
  read(frame: XrFrameLike, space: unknown, panel: VirtualPanel, timeMs: number, enabled = true, held: ReadonlySet<XrSide> = NO_SIDES): HandsMessage {
    const hands: WireHand[] = [];
    for (const { source } of enabled ? sessionSources(frame.session) : []) {
      if (classifySource(source) !== 'hand' || held.has(source.handedness as XrSide)) continue;
      const keypoints = handKeypoints(frame, source.hand!, space, panel);
      if (!keypoints) continue;
      let id = this.ids.get(source);
      if (id === undefined) this.ids.set(source, (id = this.nextId++));
      hands.push(wireHand(id, source.handedness, keypoints));
    }
    return { type: MSG_HANDS, version: PROTOCOL_VERSION, seq: this.seq++, hostTimeMs: timeMs, captureTimeMs: timeMs, trackingHz: 0, capabilities: XR_HAND_CAPABILITIES, hands };
  }

  /**
   * Each hand's target ray (the headset's system ray for that hand) in the panel frame, by the hand id `read` gave
   * it; null without a pose this frame. Hands `read` has not seen, and hands of a `held` side, are left out.
   */
  readRays(frame: XrFrameLike, space: unknown, panel: VirtualPanel, held: ReadonlySet<XrSide> = NO_SIDES): XrHandRayState[] {
    const out: XrHandRayState[] = [];
    for (const { source } of sessionSources(frame.session)) {
      if (classifySource(source) !== 'hand' || held.has(source.handedness as XrSide)) continue;
      const handId = this.ids.get(source);
      if (handId === undefined) continue;
      const pose = source.targetRaySpace ? frame.getPose?.(source.targetRaySpace, space) ?? null : null;
      out.push({ handId, handedness: source.handedness, ray: pose ? panelRay(pose, panel) : null });
    }
    return out;
  }
}

/** A tracked hand's target ray in one frame, in the virtual panel's frame (metres). */
export interface XrHandRayState {
  /** the hand's id, as in the hands `XrHands.read` gives */
  handId: number;
  handedness: XrInputSource['handedness'];
  /** null without a pose this frame */
  ray: { origin: Vec3; direction: Vec3 } | null;
}

/** Eye positions of a viewer pose in the panel frame (left, right); both at the head without per-eye views. */
export function eyesInPanel(pose: XrViewerPose, panel: VirtualPanel): { left: Vec3; right: Vec3 } {
  const left = pose.views.find((v) => v.eye === 'left') ?? pose;
  const right = pose.views.find((v) => v.eye === 'right') ?? pose;
  return { left: panel.pointToPanel(left.transform.position), right: panel.pointToPanel(right.transform.position) };
}

/** Head position and orientation of a viewer pose. */
export function headOf(pose: XrPose): { position: THREE.Vector3; quaternion: THREE.Quaternion } {
  return { position: v3(pose.transform.position), quaternion: quat(pose.transform.orientation) };
}

/**
 * Reference space -> world for the XR camera's parent: the virtual panel lands where the app's panel
 * mapping puts the panel in the scene (`panelToWorld`, scale included).
 */
export function rigMatrix(panelToWorld: THREE.Matrix4, panel: VirtualPanel, out = new THREE.Matrix4()): THREE.Matrix4 {
  return out.multiplyMatrices(panelToWorld, panel.toPanel);
}

/** A tracked controller in one frame, in the virtual panel's frame (metres). */
export interface XrControllerState {
  /** ray pointer id: FIRST_CONTROLLER_ID and below, stable per input source */
  id: number;
  handedness: XrInputSource['handedness'];
  /** the target ray; null without a pose this frame */
  ray: { origin: Vec3; direction: Vec3 } | null;
  /** the grip pose; null without one */
  grip: { position: Vec3; orientation: [number, number, number, number] } | null;
  /**
   * The headset's active input. A tracked but inactive controller (only in `trackedSources`) is just a position: no ray,
   * no buttons, no taps, no gamepad, so it never clicks or points.
   */
  active: boolean;
  pressed: Partial<Record<ControllerButtonInput, boolean>>;
  /** presses that started and ended since the last read (session events), per button */
  taps: Partial<Record<ControllerButtonInput, number>>;
  /** the press held at the last read ended and a new one started since (session events), per button */
  repressed: Partial<Record<ControllerButtonInput, boolean>>;
  /** thumbstick, -1..1, x right and y up positive */
  axes: { x: number; y: number };
  profiles: readonly string[];
  /** the gamepad's buttons and axes as read this frame (for drawing the controller); null without a gamepad */
  gamepad: { buttons: { value: number; pressed: boolean; touched: boolean }[]; axes: number[] } | null;
}

interface ControllerRecord {
  id: number;
  /** held down according to the session's select / squeeze events */
  eventDown: { trigger: boolean; squeeze: boolean };
  /** a start event since the last read, per button: a following end counts as a tap */
  started: { trigger: boolean; squeeze: boolean };
  taps: { trigger: number; squeeze: number };
  /** an end event since the last read for a press that started before it */
  endedHeld: { trigger: boolean; squeeze: boolean };
  /** a start event that followed such an end: a release edge plus a new press */
  repressed: { trigger: boolean; squeeze: boolean };
  /** the `XrControllers` off-switch count this record has caught up with */
  epoch: number;
  /** gamepad buttons already down when Controllers turned back on: not a press until they are released */
  carried: Partial<Record<number, boolean>>;
  /** the thumbstick was off its centre at turn-on: read as centred until it returns */
  stickCarried: boolean;
}

/** xr-standard gamepad buttons other than trigger and squeeze (which also come from session events). */
const XR_STANDARD_BUTTONS: readonly [number, ControllerButtonInput, XrInputSource['handedness'] | null][] = [
  [3, 'thumbstick-click', null],
  [4, 'button-a', 'right'], [5, 'button-b', 'right'],
  [4, 'button-x', 'left'], [5, 'button-y', 'left'],
  // Not part of xr-standard: read when a browser exposes it.
  [6, 'menu', null],
];

/**
 * Reads the session's tracked controllers each frame: every source `classifySource` calls a controller, active or only tracked. Ids stay
 * stable per input source; a source that turns into a hand (or back) is a new source object, so its pointer leaves.
 * Trigger and squeeze also follow the session's select / squeeze events, so a press shorter than a frame counts.
 */
export class XrControllers {
  private readonly records = new WeakMap<object, ControllerRecord>();
  private nextId = FIRST_CONTROLLER_ID;
  private session: XrSessionLike | null = null;
  private on = true;
  /** Counts the times this was switched off, so a record drops what it queued or saw before the last switch. */
  private epoch = 0;
  /** While false a press that starts is ignored when it happens, so nothing made or queued before it turns on fires after. */
  get enabled(): boolean { return this.on; }
  set enabled(value: boolean) {
    if (this.on && !value) this.epoch++;
    this.on = value;
  }
  private readonly onEvent = (e: Event): void => {
    const source = (e as XrInputSourceEventLike).inputSource;
    if (!source || classifySource(source) !== 'controller') return;
    const r = this.recordOf(source);
    const button = e.type.startsWith('select') ? 'trigger' : 'squeeze';
    if (this.on) this.catchUp(r, source);
    if (!this.on) {
      // A press that began while enabled still ends cleanly, without counting as a tap.
      if (e.type.endsWith('end')) { r.eventDown[button] = false; r.started[button] = false; }
      return;
    }
    if (e.type.endsWith('start')) {
      if (r.endedHeld[button]) r.repressed[button] = true;
      r.eventDown[button] = true; r.started[button] = true;
    } else if (e.type.endsWith('end')) {
      if (r.started[button]) r.taps[button]++;
      else r.endedHeld[button] = true;
      r.eventDown[button] = false;
      r.started[button] = false;
    }
  };

  /** A new ray pointer id from the controllers' range, for another ray pointer such as a hand's ray. */
  allocateId(): number {
    return this.nextId--;
  }

  /** Listens to a session's select and squeeze events (until detach). */
  attach(session: XrSessionLike): void {
    this.detach();
    this.session = session;
    for (const type of CONTROLLER_EVENTS) session.addEventListener(type, this.onEvent);
  }

  detach(): void {
    if (this.session) for (const type of CONTROLLER_EVENTS) this.session.removeEventListener(type, this.onEvent);
    this.session = null;
  }

  read(frame: XrFrameLike, space: unknown, panel: VirtualPanel): XrControllerState[] {
    const out: XrControllerState[] = [];
    for (const { source, active } of sessionSources(frame.session)) {
      if (classifySource(source) !== 'controller') continue;
      const r = this.recordOf(source);
      this.catchUp(r, source);
      if (!active) {
        const grip = source.gripSpace ? frame.getPose?.(source.gripSpace, space) ?? null : null;
        out.push({ id: r.id, handedness: source.handedness, active: false, pressed: {}, taps: {}, repressed: {}, axes: { x: 0, y: 0 }, profiles: source.profiles ?? [],
          gamepad: null, ray: null, grip: grip ? panelPose(grip, panel) : null });
        continue;
      }
      const rayPose = frame.getPose?.(source.targetRaySpace, space) ?? null;
      const gripPose = source.gripSpace ? frame.getPose?.(source.gripSpace, space) ?? null : null;
      const pad = source.gamepad ?? null;
      const standard = pad?.mapping === 'xr-standard';
      const pressed: Partial<Record<ControllerButtonInput, boolean>> = {
        trigger: r.eventDown.trigger || (standard && this.padDown(r, pad!, 0)),
        squeeze: r.eventDown.squeeze || (standard && this.padDown(r, pad!, 1)),
      };
      if (standard) {
        for (const [index, input, hand] of XR_STANDARD_BUTTONS) {
          if (hand && hand !== source.handedness && !(hand === 'right' && source.handedness === 'none')) continue;
          if (this.padDown(r, pad!, index)) pressed[input] = true;
        }
      }
      if (r.stickCarried && centred(pad?.axes)) r.stickCarried = false;
      const axes = standard && !r.stickCarried ? { x: pad!.axes[2] ?? 0, y: -(pad!.axes[3] ?? 0) } : { x: 0, y: 0 };
      const taps: Partial<Record<ControllerButtonInput, number>> = {};
      if (r.taps.trigger) taps.trigger = r.taps.trigger;
      if (r.taps.squeeze) taps.squeeze = r.taps.squeeze;
      const repressed: Partial<Record<ControllerButtonInput, boolean>> = {};
      if (r.repressed.trigger) repressed.trigger = true;
      if (r.repressed.squeeze) repressed.squeeze = true;
      r.taps.trigger = r.taps.squeeze = 0;
      r.started.trigger = r.started.squeeze = false;
      r.endedHeld.trigger = r.endedHeld.squeeze = false;
      r.repressed.trigger = r.repressed.squeeze = false;
      out.push({
        id: r.id, handedness: source.handedness, active: true, pressed, taps, repressed, axes, profiles: source.profiles ?? [],
        gamepad: pad ? { buttons: pad.buttons.map((b) => ({ value: b.value ?? (b.pressed ? 1 : 0), pressed: !!b.pressed, touched: !!b.touched })), axes: [...pad.axes] } : null,
        ray: rayPose ? panelRay(rayPose, panel) : null,
        grip: gripPose ? panelPose(gripPose, panel) : null,
      });
    }
    return out;
  }

  /** After a switch off: forget queued taps and held events, and carry the buttons already down so they do not read as a new press. */
  private catchUp(r: ControllerRecord, source: XrInputSource): void {
    if (r.epoch === this.epoch) return;
    r.epoch = this.epoch;
    r.eventDown.trigger = r.eventDown.squeeze = r.started.trigger = r.started.squeeze = false;
    r.taps.trigger = r.taps.squeeze = 0;
    r.endedHeld.trigger = r.endedHeld.squeeze = r.repressed.trigger = r.repressed.squeeze = false;
    r.carried = {};
    r.stickCarried = !centred(source.gamepad?.axes);
    source.gamepad?.buttons.forEach((b, i) => { if (b.pressed) r.carried[i] = true; });
  }

  /** A gamepad button's state, treating one carried across a switch off as up until it is released. */
  private padDown(r: ControllerRecord, pad: NonNullable<XrInputSource['gamepad']>, index: number): boolean {
    const down = !!pad.buttons[index]?.pressed;
    if (!r.carried[index]) return down;
    if (!down) delete r.carried[index];
    return false;
  }

  /** A controller first seen after Controllers was ever switched off starts behind the epoch, so what it already holds is carried. */
  private recordOf(source: object): ControllerRecord {
    let r = this.records.get(source);
    if (!r) {
      r = { id: this.nextId--, eventDown: { trigger: false, squeeze: false }, started: { trigger: false, squeeze: false }, taps: { trigger: 0, squeeze: 0 },
        endedHeld: { trigger: false, squeeze: false }, repressed: { trigger: false, squeeze: false }, epoch: this.epoch > 0 ? -1 : this.epoch, carried: {}, stickCarried: false };
      this.records.set(source, r);
    }
    return r;
  }
}

/** Inside the thumbstick dead zone, where `ControllerActions` reads no direction. */
const centred = (axes: readonly number[] | undefined): boolean => Math.abs(axes?.[2] ?? 0) < THUMBSTICK.DEAD_ZONE && Math.abs(axes?.[3] ?? 0) < THUMBSTICK.DEAD_ZONE;

const CONTROLLER_EVENTS = ['selectstart', 'selectend', 'squeezestart', 'squeezeend'] as const;

/** A target ray pose (looking down its -z) in the panel frame. */
function panelRay(pose: XrPose, panel: VirtualPanel): { origin: Vec3; direction: Vec3 } {
  const q = quat(pose.transform.orientation);
  const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(q).transformDirection(panel.toPanel);
  return { origin: panel.pointToPanel(pose.transform.position), direction: [direction.x, direction.y, direction.z] };
}

function panelPose(pose: XrPose, panel: VirtualPanel): { position: Vec3; orientation: [number, number, number, number] } {
  const rotation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(panel.toPanel));
  const q = rotation.multiply(quat(pose.transform.orientation));
  return { position: panel.pointToPanel(pose.transform.position), orientation: [q.x, q.y, q.z, q.w] };
}