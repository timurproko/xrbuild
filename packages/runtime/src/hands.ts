// Tracked hands for the page: smoothed, predicted to display time, with a short
// grace period across tracking dropouts and debounced pinch/grab events.
// Gestures work with any input provider: pinch and grab are computed from the keypoints, and the
// provider's own flags are used only when its frames declare them (HandsMessage.capabilities).
// Everything here is in the panel frame (metres); the SDK converts to scene space.
// Defaults are tuned by replaying rig recordings (test/tune.ts, test/hand-signal.test.ts).
import { OneEuro, type OneEuroParams } from './one-euro.ts';
import { RigidHandFilter } from './hand-rigid-filter.ts';
import { DEFAULT_DISPLAY_LEAD_MS, MAX_DISPLAY_LEAD_MS } from './display-lead.ts';
import { ALL_CAPABILITIES, NUM_KEYPOINTS, type HandCapabilities, type HandsMessage, type Vec3, type WireHand } from './protocol.ts';

export const KP = {
  WRIST: 0, THUMB_TIP: 4, INDEX_MCP: 5, INDEX_TIP: 8, MIDDLE_MCP: 9, MIDDLE_TIP: 12, RING_MCP: 13, RING_TIP: 16, PINKY_MCP: 17, PINKY_TIP: 20,
} as const;

export interface HandInputOptions {
  /** One-Euro in metres (beta per m/s): per keypoint axis with `rigid: false`, otherwise one cutoff for the whole hand in the palm frame */
  smoothing?: OneEuroParams | false;
  /** show the hand between tracker poses: predict forward to display time or interpolate (see `gaps`) */
  prediction?: boolean;
  /**
   * Least look-ahead the prediction may reach, ms. The limit follows the measured capture-to-arrival delay plus 2.5
   * tracker intervals, so at tracking 26 to 32 fps (a pose arrives 35 to 61 ms after its camera frame) it grows past this.
   */
  maxPredictionMs?: number;
  /** most the limit may grow to, ms */
  maxPredictionCeilingMs?: number;
  /**
   * What fills the time between two tracker poses. 'predict': extrapolate the newest pose at its velocity; the
   * look-ahead keeps its speed until the next pose is half a tracker interval overdue, then fades out over one
   * interval, and a new pose moves the drawn hand to its own look-ahead over one interval instead of at once.
   * 'interpolate': draw the hand one tracker interval late, blended between the last two poses.
   */
  gaps?: 'predict' | 'interpolate';
  /**
   * velocity used for prediction: 'window' = from the newest raw samples, never larger than its low-passed
   * value and zero when they disagree, so a stop ends the prediction at once; 'filter' = the One-Euro derivative
   */
  predictionVelocity?: 'window' | 'filter';
  /**
   * Filter and predict the palm as one rigid frame and every joint relative to it, so the skeleton keeps its shape
   * while the hand moves; false: each coordinate on its own. Needs 'window' prediction velocity.
   */
  rigid?: boolean;
  /** low-pass cutoff of the 'window' velocity, Hz */
  velocityCutoffHz?: number;
  /** keypoints slower than this (m/s) are not predicted, faster than twice this fully; keeps a still hand still */
  predictionMinSpeed?: number;
  /** keep a hand this long after it stops being tracked: a tracker may restart its filter after an empty frame (seen: a one-frame glitch returns ~200 ms later) */
  graceMs?: number;
  /** thumb-index distance hysteresis for pinch (metres) */
  pinchEnterM?: number;
  pinchExitM?: number;
  /** time (ms) the distance must stay past a threshold, from the first tracking pose past it; the same at any tracking fps */
  pinchEnterMs?: number;
  pinchExitMs?: number;
  /** thumb-index distance at which pinch strength is 0 (metres) */
  pinchOpenM?: number;
  /** also count the provider's own pinch flag when it declares one (often slower: e.g. a 3/5-frame debounce) */
  nativePinch?: boolean;
  /**
   * grab from the keypoints when the provider has no grab of its own: the mean fingertip-to-palm distance of the
   * four fingers, in hand lengths (wrist to middle knuckle); a fist is below `grabEnterCurl`, an open hand above
   * `grabExitCurl` (open hands on the rig recordings: >= 0.65)
   */
  grabEnterCurl?: number;
  grabExitCurl?: number;
  grabEnterMs?: number;
  grabExitMs?: number;
  /** use the provider's grab when it declares one (default); false: always the keypoint grab */
  nativeGrab?: boolean;
}

type Settings = Required<Omit<HandInputOptions, 'smoothing'>> & { smoothing: OneEuroParams | false };

export const DEFAULT_HAND_INPUT: Settings & { smoothing: OneEuroParams } = {
  smoothing: { minCutoff: 1.5, beta: 40, dCutoff: 3 },
  prediction: true,
  maxPredictionMs: 50,
  maxPredictionCeilingMs: 150,
  gaps: 'predict',
  predictionVelocity: 'window',
  rigid: true,
  velocityCutoffHz: 8,
  predictionMinSpeed: 0.05,
  graceMs: 400,
  pinchEnterM: 0.0275,
  pinchExitM: 0.0325,
  pinchEnterMs: 8,
  pinchExitMs: 8,
  pinchOpenM: 0.08,
  nativePinch: false,
  grabEnterCurl: 0.45,
  grabExitCurl: 0.55,
  grabEnterMs: 8,
  grabExitMs: 8,
  nativeGrab: true,
};

export interface HandObservations {
  /** Provider scores, not calibrated probabilities; null means unknown. */
  confidence: (number | null)[];
  /** Current observation support, not support inferred from prediction. */
  supported: (boolean | null)[];
  /** Age at the requested sample time since last supported capture; null if unknown. */
  ageMs: (number | null)[];
}

export interface Hand {
  id: number;
  handedness: 'left' | 'right' | 'unknown';
  /** 21 keypoints, smoothed and predicted to the requested display time */
  keypoints: Vec3[];
  /** raw keypoints of the newest result */
  rawKeypoints: Vec3[];
  /** Optional for source compatibility with custom/older Hand producers. */
  observations?: HandObservations;
  pinching: boolean;
  /** 0 with thumb and index open (`pinchOpenM` apart), 1 at the pinch enter distance and while pinching */
  pinchStrength: number;
  grabbing: boolean;
  /** index fingertip (same as keypoints[KP.INDEX_TIP]) */
  tip: Vec3;
  /** between thumb tip and index tip */
  pinchPoint: Vec3;
  /**
   * Running count of this hand's pinch and grab starts and ends since it appeared, kept per sample() call so a
   * reader that runs once per render frame sees a pinch that opened and closed between two of its frames. Read it
   * with `HandEdgeCursor`; absent on hands from producers that only know the current flags.
   */
  edges?: HandEdgeCounts;
  /** true while inside the grace period (not in the newest tracking result) */
  coasting: boolean;
  /** page time (ms) of the newest tracking result for this hand */
  lastSeen: number;
}

export interface HandEdgeCounts { pinchStarts: number; pinchEnds: number; grabStarts: number; grabEnds: number }
export type HandEdges = { pinchStart: number; pinchEnd: number; grabStart: number; grabEnd: number };

/**
 * One reader's place in a hand's edge counts. Each render-frame reader (Interactor, pointer) owns a cursor, so
 * several hand samples between its frames still show up as the exact number of starts and ends it missed.
 *
 * A cursor's first read starts from the hand's counts at that moment: edges that happened before the reader
 * first saw the hand (an id reused after a loss, a pinch replayed during a seek's warm-up) are history, and only
 * a pinch still held counts as a start.
 */
export class HandEdgeCursor {
  private seen: HandEdgeCounts | null = null;
  private pinching = false;
  private grabbing = false;
  /** Completed pinches among the starts the last `take` returned. */
  private queuedPinches = 0;
  /** What the reader chose to carry into its next `take`; nothing unless it calls `keepQueuedPinches`. */
  private keptPinches = 0;

  /**
   * Edges since the previous call. Hands without counts fall back to comparing the flag with the last call's.
   * `pinchStart` also includes the completed pinches the reader carried over with `keepQueuedPinches`.
   */
  take(hand: Hand): HandEdges {
    const e = hand.edges;
    let out: HandEdges;
    if (e) {
      const first = this.seen === null;
      // A held pinch or grab is one start that the baseline leaves unseen, so the hand's current state still reads as a start.
      const seen = this.seen ??= {
        pinchStarts: Math.max(0, e.pinchStarts - (hand.pinching ? 1 : 0)), pinchEnds: e.pinchEnds,
        grabStarts: Math.max(0, e.grabStarts - (hand.grabbing ? 1 : 0)), grabEnds: e.grabEnds,
      };
      out = {
        pinchStart: this.delta(seen, e.pinchStarts, 'pinchStarts', first), pinchEnd: this.delta(seen, e.pinchEnds, 'pinchEnds', first),
        grabStart: this.delta(seen, e.grabStarts, 'grabStarts', first), grabEnd: this.delta(seen, e.grabEnds, 'grabEnds', first),
      };
    } else {
      out = { pinchStart: hand.pinching && !this.pinching ? 1 : 0, pinchEnd: !hand.pinching && this.pinching ? 1 : 0, grabStart: hand.grabbing && !this.grabbing ? 1 : 0, grabEnd: !hand.grabbing && this.grabbing ? 1 : 0 };
    }
    out.pinchStart += this.keptPinches;
    this.keptPinches = 0;
    // The pinch still held is read through hand.pinching, so only the ones that already closed wait for a press.
    this.queuedPinches = Math.max(0, out.pinchStart - (hand.pinching ? 1 : 0));
    this.pinching = hand.pinching;
    this.grabbing = hand.grabbing;
    return out;
  }

  /** Completed pinches still waiting for a press after the last `take`. */
  get queued(): number { return this.queuedPinches; }

  /** Carries at most `count` of those completed pinches into the next `take` as starts; a reader that cannot press for them now never calls this. */
  keepQueuedPinches(count: number): void { this.keptPinches = Math.min(this.queuedPinches, Math.max(0, count)); }

  // A lower count means another HandInput feeds this reader: count from zero.
  private delta(seen: HandEdgeCounts, now: number, key: keyof HandEdgeCounts, first: boolean): number {
    const before = seen[key];
    seen[key] = now;
    return first || now >= before ? now - before : now;
  }
}

export type HandEvent =
  | { type: 'appear' | 'lost'; hand: Hand }
  | { type: 'pinchstart' | 'pinchend' | 'grabstart' | 'grabend'; hand: Hand };

/**
 * Runs on a hand's joints once per capture, after the SDK filter: the constrained joints replace them for gestures and
 * for what is shown, or null keeps them. `scores` are the tracker's per-joint scores.
 */
export type HandFinalizer = (id: number, handedness: number, keypoints: readonly Vec3[], scores: readonly number[], capturePageMs: number) => Vec3[] | null;
export interface HandCaptureCorrection {
  policy: 'pre-filter' | 'owns-smoothing';
  held: ReadonlyMap<number, readonly boolean[]>;
}
const BONE_PARENT = [0, 0, 1, 2, 3, 0, 5, 6, 7, 0, 9, 10, 11, 0, 13, 14, 15, 0, 17, 18, 19];
/** Preserve the sampled wrist and filtered directions, then restore accepted capture lengths. */
export function restoreHandBoneLengths(points: Vec3[], reference: readonly Vec3[]): Vec3[] {
  const out = points.map(p => [...p] as Vec3);
  for (let j = 1; j < NUM_KEYPOINTS; j++) {
    const parent = BONE_PARENT[j];
    const d = points[j].map((v, a) => v - points[parent][a]);
    const accepted = reference[j].map((v, a) => v - reference[parent][a]);
    const length = Math.hypot(...accepted), norm = Math.hypot(...d);
    const direction = norm > 1e-12 ? d.map(v => v / norm) : length > 1e-12 ? accepted.map(v => v / length) : [0, 0, 0];
    out[j] = direction.map((v, a) => out[parent][a] + v * length) as Vec3;
  }
  return out;
}
/** IDs for the current anchor and direct previous raw input, not recursive filter ancestry. */
export type HandObservationSink = (anchor: number, previousRaw: number, recursive: boolean) => void;
interface Track {
  observation?: { anchor: number; previous: number; filtered: boolean; velocityHistory: boolean };
  correction?: { policy: HandCaptureCorrection['policy']; held: readonly boolean[] };
  id: number;
  handedness: number;
  filters: OneEuro[];
  /** the rigid-frame filter, when the default filter runs in rigid mode */
  rigid: RigidHandFilter | null;
  raw: Vec3[];
  /** The joints as the source gave them (after correction before the SDK), which prediction velocity differences; `raw` may be finalized. */
  measured: Vec3[];
  smoothed: Vec3[];
  /** velocity used for prediction, per keypoint */
  velocity: Vec3[];
  /** low-passed frame-to-frame velocity per keypoint ('window' prediction) */
  windowVelocity: Vec3[];
  captureTime: number;
  /** page time the newest pose arrived (its capture time plus the measured delay when the source gave no arrival) */
  arrivalTime: number;
  /** low-passed capture-to-arrival delay and capture interval, ms */
  delayMs: number;
  delayKnown: boolean;
  intervalMs: number;
  intervalKnown: boolean;
  /** the previous pose's filtered joints, which 'interpolate' blends from */
  previousSmoothed: Vec3[] | null;
  /** Per joint, where the newest draw showed it minus the newest pose's own look-ahead at that time (limited): added to the drawn joints and faded out over `glideMs` from `glideStart`; null: none */
  glide: Vec3[] | null;
  glideStart: number;
  glideMs: number;
  confidence: (number | null)[];
  supportedAt: (number | null)[];
  lastSeen: number;
  nativePinch: boolean;
  grab: boolean;
  nativeGrab: boolean;
  distancePinch: boolean;
  /** capture time of the first pose past the pinch threshold, or null */
  pinchSince: number | null;
  curlGrab: boolean;
  grabSince: number | null;
  pinching: boolean;
  grabbing: boolean;
  edges: HandEdgeCounts;
}

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Interval assumed until a hand has two poses: tracking at 60 fps. */
const NOMINAL_INTERVAL_MS = 1000 / 60;
/** Capture-to-arrival delays outside this are clock mismatches, not measurements. */
const MAX_PLAUSIBLE_DELAY_MS = 200;
const MAX_INTERVAL_MS = 100;
const TIMING_SMOOTHING = 0.25;
/**
 * A pose is late once the measured delay plus one interval passed since its predecessor's capture. The look-ahead keeps
 * its speed for this many intervals more and then fades out over LATE_POSE_FADE_INTERVALS. Passes of a tracker that
 * shares the GPU with the page vary (seen: 95th percentile about twice the median), so a hold of zero slowed a moving
 * hand at most poses; each interval held adds one interval of travel past a stop that falls on a late pose.
 */
const LATE_POSE_HOLD_INTERVALS = 0.5;
const LATE_POSE_FADE_INTERVALS = 1;
/**
 * A new pose may glide the drawn joint from where it was drawn by at most this many times the joint's own movement
 * since the previous pose; the rest moves at once. A hand that stopped has not moved, so its look-ahead still ends at
 * once, while a moving hand's correction (about one interval of travel when it accelerates) fits.
 */
const GLIDE_REACH = 2;
/**
 * At tracking 50 fps and above (capture intervals up to FAST_TRACKING_INTERVAL_MS) a new pose glides over this many
 * intervals. Over one, a 60 fps page's next draw already carries the whole correction, so each pose re-aims the look-ahead
 * in one draw and a moving hand advances in small uneven steps, the more so the longer the display lead. Slower tracking
 * keeps one interval: in a replay at 27 fps three intervals made the hand trail 6 mm more, against 2.5 mm at 59 fps.
 */
const FAST_GLIDE_INTERVALS = 3;
const FAST_TRACKING_INTERVAL_MS = 1000 / 50;
/** A newest draw further than this past a pose's arrival is not the draw before it (a seek, another clock), ms. */
const MAX_DRAW_AHEAD_MS = 50;
const zeros = (n: number) => Array.from({ length: n }, () => [0, 0, 0] as Vec3);

/**
 * How curled the fingers are: the mean distance of the index, middle, ring and pinky tips from the palm centre
 * (wrist and the four knuckles), in hand lengths (wrist to middle knuckle). About 1 for an open hand, under 0.45 for a fist.
 */
export function fingerCurl(k: Vec3[]): number {
  const palmIdx = [KP.WRIST, KP.INDEX_MCP, KP.MIDDLE_MCP, KP.RING_MCP, KP.PINKY_MCP];
  const palm = [0, 1, 2].map((a) => palmIdx.reduce<number>((s, i) => s + k[i][a], 0) / palmIdx.length) as Vec3;
  const size = dist(k[KP.WRIST], k[KP.MIDDLE_MCP]);
  if (size <= 1e-6) return Infinity;
  return [KP.INDEX_TIP, KP.MIDDLE_TIP, KP.RING_TIP, KP.PINKY_TIP].reduce((s, i) => s + dist(k[i], palm), 0) / 4 / size;
}

/** The core validity rule: at least half of the keypoint scores above zero. */
export function isValidHand(h: WireHand): boolean {
  return h.scores.filter((s) => s > 0).length * 2 >= NUM_KEYPOINTS;
}

export class HandInput {
  private readonly opts: Settings;
  private readonly tracks = new Map<number, Track>();
  private readonly listeners = new Map<(e: HandEvent) => void, boolean>();
  /** Kept past a hand's loss so a reused id keeps counting up and readers never mistake a new track for an old one. */
  private readonly edgeTotals = new Map<number, HandEdgeCounts>();
  private silentDepth = 0;
  /** Reconstruct causal input state without emitting historical application actions. */
  silently<T>(work: () => T): T { this.silentDepth++; try { return work(); } finally { this.silentDepth--; } }
  /** The default filter runs on the palm frame; the options that read per-coordinate filter state keep the per-coordinate path. */
  private get rigidMode(): boolean { return this.opts.rigid && this.opts.predictionVelocity === 'window'; }
  /** capture time of the newest HANDS message */
  private newestCapture = -Infinity;
  /** arrival page time of the newest HANDS message; a hand missing from it fades its look-ahead from here */
  private newestArrival = -Infinity;
  private newestInterval = NOMINAL_INTERVAL_MS;
  /** display time of the newest `sample`, which a new pose glides from, and the lead past the default it was drawn with */
  private lastDraw = -Infinity;
  private lastDrawShift = 0;
  /**
   * Time from a `sample` call to the panel showing what it drew, ms: `sample` takes the sample time plus this. The page
   * sets it from the measured display delay. The prediction window, the coast fade and the glide's draw check count from
   * page time, so with a lead past DEFAULT_DISPLAY_LEAD_MS each moves out by the difference and the drawn hand keeps up.
   */
  displayLeadMs = DEFAULT_DISPLAY_LEAD_MS;
  private get leadShift(): number {
    return Number.isFinite(this.displayLeadMs) ? Math.min(Math.max(this.displayLeadMs, DEFAULT_DISPLAY_LEAD_MS), MAX_DISPLAY_LEAD_MS) - DEFAULT_DISPLAY_LEAD_MS : 0;
  }
  /** Optional last step of every capture: see HandFinalizer. Set by the ingress while a post-filter layer runs. */
  finalizer: HandFinalizer | null = null;

  constructor(options: HandInputOptions = {}) {
    const given = Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined));
    this.opts = { ...DEFAULT_HAND_INPUT, ...given };
  }

  on(fn: (e: HandEvent) => void, duringReconstruction = false): () => void {
    this.listeners.set(fn, duringReconstruction);
    return () => this.listeners.delete(fn);
  }

  /**
   * Feeds one HANDS message. `capturePageMs` is its capture time on the page clock, `arrivalPageMs` the page time it
   * arrived: their difference is the delay the prediction limit follows (unknown: the limit stays at `maxPredictionMs`).
   */
  push(msg: HandsMessage, capturePageMs: number, correction?: HandCaptureCorrection, observation?: number, arrivalPageMs?: number): void {
    const arrival = arrivalPageMs !== undefined && arrivalPageMs - capturePageMs >= 0 && arrivalPageMs - capturePageMs <= MAX_PLAUSIBLE_DELAY_MS ? arrivalPageMs : capturePageMs;
    // Read before this pose changes which hands are the newest: a hand missing from it fades its look-ahead.
    const drawn = this.drawnBefore(msg, capturePageMs, arrival === arrivalPageMs ? arrival : null);
    if (capturePageMs >= this.newestCapture) this.newestArrival = arrival;
    this.newestCapture = Math.max(this.newestCapture, capturePageMs);
    const caps: HandCapabilities = msg.capabilities ?? ALL_CAPABILITIES;
    for (const wire of msg.hands) {
      if (wire.id < 0 || !isValidHand(wire)) continue;
      let t = this.tracks.get(wire.id);
      const isNew = !t;
      if (!t) {
        t = {
          id: wire.id, handedness: wire.handedness, filters: [], rigid: null, raw: [], measured: [], smoothed: [],
          velocity: zeros(NUM_KEYPOINTS), windowVelocity: zeros(NUM_KEYPOINTS),
          captureTime: capturePageMs, arrivalTime: capturePageMs, delayMs: 0, delayKnown: false, intervalMs: NOMINAL_INTERVAL_MS, intervalKnown: false, previousSmoothed: null, glide: null, glideStart: 0, glideMs: 0, confidence: Array(NUM_KEYPOINTS).fill(null), supportedAt: Array(NUM_KEYPOINTS).fill(null),
          lastSeen: capturePageMs, nativePinch: false, grab: false, nativeGrab: false,
          distancePinch: false, pinchSince: null, curlGrab: false, grabSince: null, pinching: false, grabbing: false,
          edges: this.edgeTotals.get(wire.id) ?? this.newEdgeTotals(wire.id),
        };
        if (this.opts.smoothing && !this.rigidMode) for (let i = 0; i < NUM_KEYPOINTS * 3; i++) t.filters.push(new OneEuro(this.opts.smoothing));
        this.tracks.set(wire.id, t);
      }
      const raw = wire.keypoints.map((p) => [p[0], p[1], p[2]] as Vec3);
      const track = t;
      track.correction = correction ? { policy: correction.policy, held: correction.held.get(wire.id) ?? [] } : undefined;
      const smoothing = this.opts.smoothing && correction?.policy !== 'owns-smoothing';
      const rigid = this.rigidMode && correction?.policy !== 'owns-smoothing' ? track.rigid ??= new RigidHandFilter(this.opts.smoothing, this.opts.velocityCutoffHz, this.opts.predictionMinSpeed) : null;
      const hadVelocityState = observation !== undefined && (rigid ? rigid.predicting : track.windowVelocity.some(v => v[0] !== 0 || v[1] !== 0 || v[2] !== 0));
      const rigidOut = rigid?.push(raw, capturePageMs, { rates: true, smooth: !!smoothing }) ?? null;
      const windowUpdated = rigidOut ? rigidOut.ratesUpdated : correction?.policy !== 'owns-smoothing' && this.opts.predictionVelocity === 'window' && this.updateWindowVelocity(track, raw, capturePageMs);
      if (observation !== undefined) {
        const previous = windowUpdated ? track.observation?.anchor ?? 0 : 0;
        // Accumulated velocity can use an older pose even if that callback had no trace identity.
        const velocityHistory = windowUpdated && hadVelocityState;
        track.observation = { anchor: observation, previous, filtered: !isNew && !!smoothing, velocityHistory };
      } else if (track.observation) delete track.observation;
      track.handedness = wire.handedness;
      this.measureTiming(track, isNew, capturePageMs, arrivalPageMs);
      track.previousSmoothed = isNew || capturePageMs - track.captureTime > MAX_INTERVAL_MS ? null : track.smoothed;
      track.captureTime = capturePageMs;
      track.confidence = Array.from({ length: NUM_KEYPOINTS }, (_, i) => {
        const score = wire.scores[i];
        const valid = Number.isFinite(score) && score >= 0 && score <= 1;
        if (valid && score > 0 && Number.isFinite(capturePageMs)) track.supportedAt[i] = capturePageMs;
        return valid ? score : null;
      });
      track.lastSeen = capturePageMs;
      track.raw = raw; track.measured = raw;
      if (rigidOut?.smoothed) {
        track.smoothed = rigidOut.smoothed;
      } else if (smoothing) {
        track.smoothed = raw.map((p, k) => [0, 1, 2].map((a) => track.filters[k * 3 + a].filter(p[a], capturePageMs)) as Vec3);
        if (this.opts.predictionVelocity === 'filter') track.velocity = raw.map((_, k) => [0, 1, 2].map((a) => track.filters[k * 3 + a].velocity) as Vec3);
      } else {
        track.smoothed = raw;
        if (this.opts.predictionVelocity === 'filter') track.velocity = zeros(NUM_KEYPOINTS);
      }
      if (this.finalizer) {
        const own = track.smoothed === track.raw;
        const raw2 = this.finalizer(wire.id, wire.handedness, track.raw, wire.scores, capturePageMs);
        const smoothed2 = own ? raw2 : this.finalizer(wire.id, wire.handedness, track.smoothed, wire.scores, capturePageMs);
        if (raw2) track.raw = raw2;
        if (smoothed2) track.smoothed = smoothed2; else if (own) track.smoothed = track.raw;
      }
      this.startGlide(track, drawn.get(wire.id));
      track.nativePinch = caps.pinch && wire.pinch[0];
      this.updateDistancePinch(track);
      this.updateCurlGrab(track);
      track.nativeGrab = caps.grab && this.opts.nativeGrab;
      track.grab = track.nativeGrab ? wire.grabbing : track.curlGrab;
      if (isNew) this.emit({ type: 'appear', hand: this.view(track, capturePageMs) });
      this.updateGestures(track, capturePageMs);
    }
  }

  /**
   * Hands for a frame shown at `displayPageMs`: drops hands past the grace period
   * (emitting `lost`) and predicts the rest forward to the display time.
   */
  sample(displayPageMs: number, observe?: HandObservationSink): Hand[] {
    const out: Hand[] = [], shift = this.leadShift;
    if (Number.isFinite(displayPageMs)) { this.lastDraw = displayPageMs; this.lastDrawShift = shift; }
    for (const [id, t] of this.tracks) {
      if (this.expired(id, t, displayPageMs - shift)) continue;
      if (observe && t.observation) {
        const coasting = t.lastSeen < this.newestCapture;
        const faded = coasting && displayPageMs - shift >= this.newestArrival + this.newestInterval;
        const usesVelocity = this.opts.prediction && this.opts.maxPredictionMs > 0 && t.correction?.policy !== 'owns-smoothing' && displayPageMs > t.captureTime && !faded
          && (this.opts.gaps === 'interpolate' ? !coasting && t.previousSmoothed !== null : true);
        observe(t.observation.anchor, usesVelocity ? t.observation.previous : 0, t.observation.filtered || (usesVelocity && t.observation.velocityHistory));
      }
      out.push(this.view(t, displayPageMs, true, shift));
    }
    return out;
  }

  /** Drops hands past the grace period at `pageMs`, emitting `lost`. Unlike `sample` it is not a draw: the next pose still glides from the newest `sample`. */
  expire(pageMs: number): void {
    for (const [id, t] of this.tracks) this.expired(id, t, pageMs);
  }

  private expired(id: number, t: Track, pageMs: number): boolean {
    if (pageMs - t.lastSeen <= this.opts.graceMs) return false;
    this.tracks.delete(id);
    if (t.pinching) this.emit({ type: 'pinchend', hand: this.view(t, pageMs) });
    if (t.grabbing) this.emit({ type: 'grabend', hand: this.view(t, pageMs) });
    this.emit({ type: 'lost', hand: this.view(t, pageMs) });
    return true;
  }

  /** Genuine neutral observation for an opt-in discontinuity barrier, not debounce's initial false.
   * Reads the current raw pose and this input's configured release thresholds; it changes no gesture state.
   * Callers must separately require a fresh, supported visible capture before using this evidence.
   */
  activationNeutral(hand: Hand): { pinch: boolean; grab: boolean } {
    const t = this.tracks.get(hand.id);
    if (!t || hand.coasting || t.raw.length !== NUM_KEYPOINTS) return { pinch: false, grab: false };
    const pinch = !hand.pinching && dist(t.raw[KP.THUMB_TIP], t.raw[KP.INDEX_TIP]) > this.opts.pinchExitM && !(this.opts.nativePinch && t.nativePinch);
    return { pinch, grab: pinch && !hand.grabbing && (t.nativeGrab ? !t.grab : fingerCurl(t.raw) > this.opts.grabExitCurl) };
  }

  get count(): number {
    return this.tracks.size;
  }
  /** Includes grace-held tracks, so ingress can retire a reacquired identity safely. */
  hasIdentity(id: number): boolean { return this.tracks.has(id); }
  /** Read-only freshness check for a drawing-only capture comparison. */
  hasCapture(capturePageMs: number, samplePageMs: number): boolean {
    return [...this.tracks.values()].some(t => t.lastSeen === capturePageMs && samplePageMs - t.lastSeen <= this.opts.graceMs);
  }

  /** End a source/session immediately, without coasting retired hands through the dropout grace. */
  reset(now: number): void {
    for (const track of this.tracks.values()) {
      const hand = this.view(track, now);
      if (track.pinching) this.emit({ type: 'pinchend', hand });
      if (track.grabbing) this.emit({ type: 'grabend', hand });
      this.emit({ type: 'lost', hand });
    }
    this.tracks.clear();
    this.newestCapture = -Infinity;
  }

  /**
   * 'window' prediction velocity: the newest frame-to-frame velocity, limited per axis to its
   * low-passed value (noise spikes do not pass) and zero when the two disagree in sign (a stop or
   * reversal ends the prediction at once instead of carrying the old motion on).
   */
  private updateWindowVelocity(t: Track, raw: Vec3[], now: number): boolean {
    const dt = (now - t.captureTime) / 1000;
    if (!t.measured.length || dt > 0.1 || dt <= 0) {
      t.windowVelocity = zeros(NUM_KEYPOINTS);
      t.velocity = zeros(NUM_KEYPOINTS);
      return false;
    }
    const alpha = 1 / (1 + 1 / (2 * Math.PI * this.opts.velocityCutoffHz * dt));
    const min = this.opts.predictionMinSpeed;
    t.velocity = raw.map((p, k) => {
      const f = t.windowVelocity[k];
      const v = [0, 1, 2].map((a) => {
        const now = (p[a] - t.measured[k][a]) / dt;
        f[a] += alpha * (now - f[a]);
        return Math.sign(now) !== Math.sign(f[a]) ? 0 : Math.sign(f[a]) * Math.min(Math.abs(now), Math.abs(f[a]));
      }) as Vec3;
      // Fade prediction in with speed: tracking noise alone must not move a still hand.
      const gain = min > 0 ? Math.min(1, Math.max(0, Math.hypot(f[0], f[1], f[2]) / min - 1)) : 1;
      return [v[0] * gain, v[1] * gain, v[2] * gain] as Vec3;
    });
    return true;
  }

  private measureTiming(t: Track, isNew: boolean, capturePageMs: number, arrivalPageMs: number | undefined): void {
    const gap = capturePageMs - t.captureTime;
    if (!isNew && gap > 0 && gap <= MAX_INTERVAL_MS) {
      t.intervalMs = t.intervalKnown ? t.intervalMs + TIMING_SMOOTHING * (gap - t.intervalMs) : gap;
      t.intervalKnown = true;
    }
    const delay = arrivalPageMs === undefined ? NaN : arrivalPageMs - capturePageMs;
    if (delay >= 0 && delay <= MAX_PLAUSIBLE_DELAY_MS) {
      t.delayMs = t.delayKnown ? t.delayMs + TIMING_SMOOTHING * (delay - t.delayMs) : delay;
      t.delayKnown = true;
      t.arrivalTime = arrivalPageMs!;
    } else t.arrivalTime = capturePageMs + t.delayMs;
    this.newestInterval = t.intervalMs;
  }

  /**
   * Where the look-ahead's full speed ends and where its limit is, ms after capture. The velocity keeps its speed until
   * the next pose is half an interval overdue (the measured delay plus 1.5 tracker intervals, never before
   * `maxPredictionMs`), then fades out over one interval: the limit is the delay plus 2.5 intervals, up to
   * `maxPredictionCeilingMs`. A pose that is late then slows the hand down instead of freezing it, and at 60 fps the
   * floor keeps the old 50 ms look-ahead. All of it moves out by `shift`, the display lead past the default: a draw
   * shown that much later still finds the next pose as overdue as before.
   */
  private predictionWindow(t: Track, shift: number): { limit: number; fadeStart: number } {
    const o = this.opts, fade = LATE_POSE_FADE_INTERVALS * t.intervalMs;
    const ceiling = Math.max(o.maxPredictionMs, o.maxPredictionCeilingMs) + shift;
    const fadeStart = Math.max(0, Math.min(Math.max(o.maxPredictionMs, t.delayMs + (1 + LATE_POSE_HOLD_INTERVALS) * t.intervalMs) + shift, ceiling - fade));
    return { limit: Math.min(fadeStart + fade, ceiling), fadeStart };
  }

  /**
   * The joints each hand of `msg` had at the newest draw, for the hands a new pose may glide: the pose follows its
   * predecessor, its arrival is known and a draw happened within one tracker interval before it. Slower draws, a
   * hidden page or a recording without arrival times leave the map empty and the pose applies at once, as it does
   * with `gaps: 'interpolate'`, which already moves between poses.
   */
  private drawnBefore(msg: HandsMessage, capturePageMs: number, arrival: number | null): Map<number, Vec3[]> {
    const drawn = new Map<number, Vec3[]>();
    if (arrival === null || !this.opts.prediction || this.opts.gaps !== 'predict' || this.opts.maxPredictionMs <= 0) return drawn;
    for (const wire of msg.hands) {
      const t = this.tracks.get(wire.id);
      if (!t || capturePageMs <= t.captureTime || capturePageMs - t.captureTime > MAX_INTERVAL_MS) continue;
      const drawnAt = this.lastDraw - this.lastDrawShift;
      if (drawnAt < arrival - t.intervalMs || drawnAt > arrival + MAX_DRAW_AHEAD_MS) continue;
      drawn.set(wire.id, this.shown(t, this.lastDraw, true, this.lastDrawShift));
    }
    return drawn;
  }

  /**
   * A new pose replaces the look-ahead the hand was drawn with. Applied at once, that correction lands in one draw
   * and the draws until the next pose move by less than the hand did: at tracking 28 fps a fast hand advances in
   * short and long steps and reads as sticking. So the drawn joints start from where the newest draw had them and
   * reach the new look-ahead over one tracker interval, which is when the next pose is due, or over FAST_GLIDE_INTERVALS
   * at tracking 50 fps and above, where the next pose's own glide takes over from what is left.
   */
  private startGlide(t: Track, drawn: Vec3[] | undefined): void {
    t.glide = null;
    const previous = t.previousSmoothed;
    if (!drawn || !previous || t.correction?.policy === 'owns-smoothing' || drawn.length !== t.smoothed.length || previous.length !== t.smoothed.length) return;
    t.glide = this.shown(t, this.lastDraw, true, this.lastDrawShift).map((now, i) => {
      const back: Vec3 = [drawn[i][0] - now[0], drawn[i][1] - now[1], drawn[i][2] - now[2]];
      const length = Math.hypot(back[0], back[1], back[2]), reach = GLIDE_REACH * dist(t.smoothed[i], previous[i]);
      const kept = length > reach ? reach / length : 1;
      return [back[0] * kept, back[1] * kept, back[2] * kept] as Vec3;
    });
    t.glideStart = this.lastDraw;
    t.glideMs = t.intervalMs <= FAST_TRACKING_INTERVAL_MS ? FAST_GLIDE_INTERVALS * t.intervalMs : t.intervalMs;
  }

  /** The look-ahead in seconds a velocity covers when the pose is shown `lateMs` after its capture. Continuous and rising up to the limit. */
  private effectiveLead(t: Track, lateMs: number, shift: number): number {
    const { limit, fadeStart } = this.predictionWindow(t, shift);
    const x = Math.max(lateMs, 0);
    if (x <= fadeStart) return x / 1000;
    const u = Math.min(x, limit) - fadeStart, w = limit - fadeStart;
    return (fadeStart + u - (u * u) / (2 * w)) / 1000;
  }

  private updateDistancePinch(t: Track): void {
    if (!t.distancePinch && t.correction && [KP.THUMB_TIP, KP.INDEX_TIP].some(j => t.correction!.held[j])) { t.pinchSince = null; return; }
    const d = dist(t.raw[KP.THUMB_TIP], t.raw[KP.INDEX_TIP]);
    const past = t.distancePinch ? d > this.opts.pinchExitM : d < this.opts.pinchEnterM;
    t.pinchSince = this.debounce(t.pinchSince, past, t.captureTime, t.distancePinch ? this.opts.pinchExitMs : this.opts.pinchEnterMs, () => { t.distancePinch = !t.distancePinch; });
  }

  private updateCurlGrab(t: Track): void {
    if (!t.curlGrab && t.correction && [0, 5, 9, 13, 17, 8, 12, 16, 20].some(j => t.correction!.held[j])) { t.grabSince = null; return; }
    const c = fingerCurl(t.raw);
    const past = t.curlGrab ? c > this.opts.grabExitCurl : c < this.opts.grabEnterCurl;
    t.grabSince = this.debounce(t.grabSince, past, t.captureTime, t.curlGrab ? this.opts.grabExitMs : this.opts.grabEnterMs, () => { t.curlGrab = !t.curlGrab; });
  }

  /** Flips once a condition has held for `holdMs` of capture time, so tracking at 30 or 60 fps changes a gesture after the same delay. Returns the new `since`. */
  private debounce(since: number | null, past: boolean, now: number, holdMs: number, flip: () => void): number | null {
    if (!past) return null;
    const start = since ?? now;
    if (now > start && now - start >= holdMs) { flip(); return null; }
    return start;
  }

  private updateGestures(t: Track, now: number): void {
    const pinching = t.distancePinch || (this.opts.nativePinch && t.nativePinch);
    if (pinching !== t.pinching) {
      t.pinching = pinching;
      t.edges[pinching ? 'pinchStarts' : 'pinchEnds']++;
      this.emit({ type: pinching ? 'pinchstart' : 'pinchend', hand: this.view(t, now, false) });
    }
    if (t.grab !== t.grabbing) {
      t.grabbing = t.grab;
      t.edges[t.grab ? 'grabStarts' : 'grabEnds']++;
      this.emit({ type: t.grab ? 'grabstart' : 'grabend', hand: this.view(t, now, false) });
    }
  }

  private newEdgeTotals(id: number): HandEdgeCounts {
    const totals = { pinchStarts: 0, pinchEnds: 0, grabStarts: 0, grabEnds: 0 };
    this.edgeTotals.set(id, totals);
    return totals;
  }

  /** The hand one tracker interval late: the previous pose when the newest arrives, the newest one interval after that. */
  private interpolated(t: Track, pageMs: number): Vec3[] {
    const s = Math.min(1, Math.max(0, (pageMs - t.arrivalTime) / Math.max(t.intervalMs, 1)));
    return t.smoothed.map((p, i) => { const q = t.previousSmoothed![i]; return [q[0] + (p[0] - q[0]) * s, q[1] + (p[1] - q[1]) * s, q[2] + (p[2] - q[2]) * s] as Vec3; });
  }

  /**
   * The filtered joints as drawn at `displayPageMs`: predicted or interpolated to it, plus what is left of the newest pose's
   * glide. `leadShift` is the display lead past the default the draw uses; it sampled at the display time minus it.
   */
  private shown(t: Track, displayPageMs: number, gliding = true, leadShift = this.leadShift): Vec3[] {
    const coasting = t.lastSeen < this.newestCapture;
    const predicting = this.opts.prediction && t.correction?.policy !== 'owns-smoothing';
    const interpolating = predicting && this.opts.gaps === 'interpolate';
    // A hand missing from the newest pose keeps its look-ahead and fades it over one tracker interval after that pose arrived.
    const coastFade = coasting ? Math.min(1, Math.max(0, 1 - (displayPageMs - leadShift - this.newestArrival) / Math.max(this.newestInterval, 1))) : 1;
    const k = predicting && !interpolating && this.opts.maxPredictionMs > 0 ? this.effectiveLead(t, displayPageMs - t.captureTime, leadShift) * coastFade : 0;
    const shift = t.rigid && k > 0 ? t.rigid.offsets(k) : null;
    const base = interpolating && !coasting && t.previousSmoothed?.length === t.smoothed.length ? this.interpolated(t, displayPageMs - leadShift) : t.smoothed;
    const left = gliding && t.glide && t.glideMs > 0 ? Math.min(1, Math.max(0, 1 - (displayPageMs - t.glideStart) / t.glideMs)) : 0;
    return base.map((p, i) => {
      const q: Vec3 = shift ? [p[0] + shift[i][0], p[1] + shift[i][1], p[2] + shift[i][2]] : [p[0] + t.velocity[i][0] * k, p[1] + t.velocity[i][1] * k, p[2] + t.velocity[i][2] * k];
      if (left > 0) { const g = t.glide![i]; q[0] += g[0] * left; q[1] += g[1] * left; q[2] += g[2] * left; }
      return q;
    });
  }

  /** `gliding` false: the pose as captured, which a gesture event reports, not the draw moving toward it. */
  private view(t: Track, displayPageMs: number, gliding = true, leadShift = this.leadShift): Hand {
    const coasting = t.lastSeen < this.newestCapture;
    const filtered = this.shown(t, displayPageMs, gliding, leadShift);
    const keypoints = t.correction?.policy === 'pre-filter' ? restoreHandBoneLengths(filtered, t.raw) : filtered;
    const a = keypoints[KP.THUMB_TIP], b = keypoints[KP.INDEX_TIP];
    const { pinchOpenM: open, pinchEnterM: enter } = this.opts;
    const strengthPoints = t.correction ? t.raw : t.smoothed;
    const strength = (open - dist(strengthPoints[KP.THUMB_TIP], strengthPoints[KP.INDEX_TIP])) / (open - enter);
    return {
      id: t.id,
      handedness: t.handedness === 0 ? 'left' : t.handedness === 1 ? 'right' : 'unknown',
      keypoints,
      rawKeypoints: t.raw,
      observations: {
        confidence: [...t.confidence],
        supported: t.confidence.map(score => score === null ? null : !coasting && score > 0),
        ageMs: t.supportedAt.map(at => at === null || !Number.isFinite(displayPageMs) ? null : Math.max(0, displayPageMs - at)),
      },
      edges: { ...t.edges },
      pinching: t.pinching,
      pinchStrength: t.pinching ? 1 : Math.min(1, Math.max(0, strength)),
      grabbing: t.grabbing,
      tip: b,
      pinchPoint: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      coasting,
      lastSeen: t.lastSeen,
    };
  }

  private emit(e: HandEvent): void {
    for (const [fn, internal] of this.listeners) if (!this.silentDepth || internal) fn(e);
  }
}
