// Offline-only hand stability metrics and variant adapters. No runtime import points here.
import { DEFAULT_HAND_INPUT, HandInput, KP, type HandInputOptions } from '../src/hands.ts';
import type { HandsMessage, Vec3 } from '../src/protocol.ts';
import type { JointGateEvidence as CaptureGateEvidence } from '../src/hand-joint-gate.ts';

export const BONES: [number, number][] = Array.from({ length: 5 }, (_, f) => {
  const b = 1 + f * 4;
  return [[0, b], [b, b + 1], [b + 1, b + 2], [b + 2, b + 3]] as [number, number][];
}).flat();
export const ANGLES: [number, number, number][] = Array.from({ length: 5 }, (_, f) => {
  const b = 1 + f * 4;
  return [[0, b, b + 1], [b, b + 1, b + 2], [b + 1, b + 2, b + 3]] as [number, number, number][];
}).flat();
export const METRIC_SETTINGS = { maxGapMs: 50, stillSpeedMps: 0.03, angleBaseDeg: 20 };
export interface AnatomyEvidence {
  revision:number; updateCaptureTimeMs:number|null; changedDimensions:readonly number[];
  stages:readonly string[];
  updates?:readonly {readonly dimension:number;readonly kind:string;readonly oldLengthM:number;readonly newLengthM:number;
    readonly oldBase:readonly number[]|null;readonly newBase:readonly number[]|null;readonly directionOnly?:boolean;
    readonly measuredTargetLengthM?:number;readonly targetLengthM?:number;
    readonly shrinkBaselineQuality?:number|null;readonly evidenceCount:number;readonly evidenceSpanMs:number;readonly quality:number}[];
}
export interface PoseHand { id: number; handedness: number; keypoints: Vec3[]; supported: boolean[]; anatomy?:AnatomyEvidence }
export interface StabilizerEvidence {
  readonly available:boolean; readonly reason:string|null; readonly boneRevisions:readonly (number|null)[]; readonly activeLengthsM:readonly (number|null)[];
  readonly stages:readonly string[]; readonly events:readonly import('../src/hand-bone-lengths.ts').LengthEvent[];
  readonly provenance:readonly string[]; readonly accepted:readonly boolean[]; readonly dependency:readonly boolean[]; readonly reasons:readonly string[];
  readonly lengthReasons:readonly string[]; readonly heldFrom:readonly ({readonly sequence:number;readonly capturePageMs:number}|null)[];
  readonly observationAgeMs:readonly (number|null)[];
}
export interface JointGateEvidence extends CaptureGateEvidence {
  readonly available:boolean; readonly reason:string|null; readonly sequence:number;
  readonly exactObserved:readonly boolean[]; readonly residualM:readonly (number|null)[];
}
export interface PoseFrame { t: number; hands: PoseHand[]; stabilizer?:Readonly<Record<number,StabilizerEvidence>>; gate?:Readonly<Record<number,JointGateEvidence>> }
export interface Correction<S> {
  initialState: () => S;
  /** Pure step: never mutate frame or previous state. Return explicit next state. */
  step: (frame: HandsMessage, state: S) => { frame: HandsMessage; state: S;
    /** Optional accepted observation support, separate from unchanged acquisition scores. */
    supported?: Readonly<Record<number,readonly boolean[]>>;
    anatomy?: Readonly<Record<number,AnatomyEvidence>>;
    stabilizer?:Readonly<Record<number,StabilizerEvidence>>;
    gate?:Readonly<Record<number,JointGateEvidence>> };
  /**
   * A correction that owns display-time prediction shows this instead of the stepped frame, which is the capture
   * pose. leadMs is how far past the frame's capture time the hand is shown (0 for the capture-time pose).
   */
  display?: (state: S, frame: HandsMessage, leadMs: number) => HandsMessage;
}
export interface Variant<S = unknown> {
  name: string;
  sdk: boolean;
  options?: HandInputOptions;
  /** Serializable settings distinguish configurations of the same correction function. */
  configuration?: Record<string, unknown>;
  correction?: Correction<S>;
}
export const BUILTIN_VARIANTS: Variant[] = [{ name: 'provider raw', sdk: false }, { name: 'SDK defaults', sdk: true }];
export const effectiveOptions = (v: Variant<any>) => v.sdk ? { ...DEFAULT_HAND_INPUT, ...v.options } : null;
export const distance = (a: Vec3, b: Vec3) => Math.hypot(...a.map((v, k) => v - b[k]));
export const finitePoint = (p: Vec3 | undefined): p is Vec3 => !!p && p.length === 3 && p.every(Number.isFinite);
export const percentile = (xs: number[], p: number): number | null => xs.length ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))] : null;
export function errors(xs: number[]) {
  return { samples: xs.length, rms: xs.length ? Math.sqrt(xs.reduce((s, x) => s + x * x, 0) / xs.length) : null,
    p95: percentile(xs, 0.95), peak: xs.length ? Math.max(...xs) : null };
}

/**
 * Deep copy of decoded hand data. structuredClone costs a few microseconds per call, which made up a third of a default
 * stability bench run, so plain objects and arrays are copied here. Parts shared within the value stay shared in the
 * copy, as structuredClone keeps them; anything that is not a plain object or array still goes through structuredClone.
 */
export function clonePlain<T>(value: T, copies = new Map<object, unknown>()): T {
  if (value === null || typeof value !== 'object') return value;
  if (copies.has(value)) return copies.get(value) as T;
  if (Array.isArray(value)) {
    const out: unknown[] = new Array(value.length);
    copies.set(value, out);
    for (let i = 0; i < value.length; i++) if (i in value) out[i] = clonePlain(value[i], copies);
    return out as T;
  }
  if (Object.getPrototypeOf(value) !== Object.prototype) {
    const out = structuredClone(value);
    copies.set(value, out);
    return out;
  }
  const out: Record<string, unknown> = {};
  copies.set(value, out);
  for (const key of Object.keys(value)) out[key] = clonePlain((value as Record<string, unknown>)[key], copies);
  return out as T;
}

/** Each call is an independent run. Correction state resets on roster/chirality/gap changes. */
export function replayVariant<S>(frames: HandsMessage[], variant: Variant<S>, leadMs = 30): PoseFrame[] {
  const input = variant.sdk ? new HandInput(variant.options) : null;
  let state = variant.correction?.initialState(), previousRoster = '', last = -Infinity;
  return frames.map((original) => {
    const roster = original.hands.map((h) => `${h.id}:${h.handedness}`).sort().join(',');
    if (roster !== previousRoster || original.captureTimeMs - last > 50 || original.captureTimeMs <= last) state = variant.correction?.initialState();
    previousRoster = roster; last = original.captureTimeMs;
    let frame = clonePlain(original);
    let correctedSupport:Readonly<Record<number,readonly boolean[]>>|undefined;
    let anatomy:Readonly<Record<number,AnatomyEvidence>>|undefined;
    let stabilizer:Readonly<Record<number,StabilizerEvidence>>|undefined;
    let gate:Readonly<Record<number,JointGateEvidence>>|undefined;
    if (variant.correction) {
      const next = variant.correction.step(frame, state as S);
      frame = next.frame; state = next.state; correctedSupport=next.supported;anatomy=next.anatomy;stabilizer=next.stabilizer;gate=next.gate;
    }
    let hands: PoseHand[];
    if (input) {
      input.push(frame, original.captureTimeMs);
      hands = input.sample(original.captureTimeMs + leadMs).filter((h) => !h.coasting).map((h) => ({
        id: h.id, handedness: h.handedness === 'left' ? 0 : h.handedness === 'right' ? 1 : -1,
        anatomy:anatomy?.[h.id], keypoints: clonePlain(h.keypoints), supported: h.observations?.supported.map((s,j) => s === true && (correctedSupport?.[h.id]?.[j] ?? true)) ?? Array(21).fill(false),
      }));
    } else hands = (variant.correction?.display?.(state as S, frame, leadMs) ?? frame).hands.map((h) => ({ id: h.id, handedness: h.handedness,
      anatomy:anatomy?.[h.id], keypoints: clonePlain(h.keypoints), supported: h.scores.map((s,j) => s > 0 && (correctedSupport?.[h.id]?.[j] ?? true)) }));
    return { t: original.captureTimeMs, hands, ...(stabilizer?{stabilizer}:{}), ...(gate?{gate}:{}) };
  });
}

export interface Observation { t: number; frame: number; hand: PoseHand; track: string }
/** Split identities across absence, handedness changes and clock discontinuities. */
export function observations(frames: PoseFrame[]): Observation[] {
  let previous = new Map<number, Observation>();
  const epochs = new Map<number, number>(), out: Observation[] = [];
  frames.forEach((f, i) => {
    const current = new Map<number, Observation>();
    for (const hand of f.hands) {
      const old = previous.get(hand.id);
      if (!old || old.hand.handedness !== hand.handedness || f.t <= old.t || f.t - old.t > 50) epochs.set(hand.id, (epochs.get(hand.id) ?? 0) + 1);
      const o = { t: f.t, frame: i, hand, track: `${hand.id}:${epochs.get(hand.id)}` };
      current.set(hand.id, o); out.push(o);
    }
    previous = current;
  });
  return out;
}

/** Binary lookup; never interpolate unsupported points, outside a track, or across >50 ms. */
export function pointAt(track: Observation[], t: number, joint: number): Vec3 | null {
  if (!track.length || t < track[0].t || t > track[track.length - 1].t) return null;
  let lo = 0, hi = track.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (track[mid].t <= t) lo = mid; else hi = mid; }
  const a = track[lo], b = track[hi];
  if (b.t - a.t > 50 || !a.hand.supported[joint] || !b.hand.supported[joint]) return null;
  const x = a.hand.keypoints[joint], y = b.hand.keypoints[joint];
  if (!finitePoint(x) || !finitePoint(y)) return null;
  const k = a.t === b.t ? 0 : (t - a.t) / (b.t - a.t);
  return x.map((v, j) => v + (y[j] - v) * k) as Vec3;
}
export function groupTracks(frames: PoseFrame[]) {
  const tracks = new Map<string, Observation[]>();
  for (const o of observations(frames)) { if (!tracks.has(o.track)) tracks.set(o.track, []); tracks.get(o.track)!.push(o); }
  return tracks;
}

// Deliberately follows replayAccuracy's index-tip definition, including its raw-speed gate.
export function accuracy(reference: PoseFrame[], shown: PoseFrame[], leadMs = 30) {
  const byId = new Map<number, { t: number; tip: Vec3 }[]>();
  for (const f of reference) for (const h of f.hands) {
    if (!byId.has(h.id)) byId.set(h.id, []);
    byId.get(h.id)!.push({ t: f.t, tip: h.keypoints[KP.INDEX_TIP] });
  }
  const lag: number[] = [], still: number[] = [], rawStill: number[] = [];
  let lagEligible = 0, stillEligible = 0;
  const outputs = new Map<number, Map<number, Vec3>>();
  for (const f of shown) for (const h of f.hands) {
    if (!outputs.has(h.id)) outputs.set(h.id, new Map());
    outputs.get(h.id)!.set(f.t, h.keypoints[KP.INDEX_TIP]);
  }
  for (const [id, raw] of byId) {
    const out = outputs.get(id);
    let lo = 0;
    for (const s of raw) {
      const t = s.t + leadMs;
      if (t < raw[0].t || t > raw[raw.length - 1].t) continue;
      while (lo + 1 < raw.length - 1 && raw[lo + 1].t <= t) lo++;
      const a = raw[lo], b = raw[Math.min(lo + 1, raw.length - 1)];
      if (b.t - a.t > 50) continue;
      lagEligible++;
      const p = out?.get(s.t), k = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t);
      if (p) lag.push(distance(p, a.tip.map((v, j) => v + (b.tip[j] - v) * k) as Vec3));
    }
    for (let i = 2; i < raw.length; i++) {
      const [a, b, c] = [raw[i - 2], raw[i - 1], raw[i]];
      if (c.t - a.t > 50 || distance(c.tip, b.tip) / ((c.t - b.t) / 1000) >= 0.03) continue;
      stillEligible++;
      rawStill.push(distance(c.tip, b.tip.map((v, j) => 2 * v - a.tip[j]) as Vec3));
      const [x, y, z] = [out?.get(a.t), out?.get(b.t), out?.get(c.t)];
      if (x && y && z) still.push(distance(z, y.map((v, j) => 2 * v - x[j]) as Vec3));
    }
  }
  return { lag: { ...errors(lag), eligible: lagEligible }, still: { ...errors(still), eligible: stillEligible }, rawStill: errors(rawStill) };
}

function supported(h: PoseHand, joints: number[]) { return joints.every((j) => h.supported[j] && finitePoint(h.keypoints[j])); }
function bend(h: PoseHand, [a, b, c]: [number, number, number]) {
  if (!supported(h, [a, b, c])) return null;
  const x = h.keypoints[a].map((v, j) => v - h.keypoints[b][j]);
  const y = h.keypoints[c].map((v, j) => v - h.keypoints[b][j]);
  const lx = Math.hypot(...x), ly = Math.hypot(...y);
  if (Math.min(lx, ly) <= 1e-9) return null;
  return { angle: Math.acos(Math.max(-1, Math.min(1, x.reduce((s, v, j) => s + v * y[j], 0) / (lx * ly)))), length: Math.min(lx, ly) };
}

export const SIDEWAYS_LIMIT_DEG = 15;
/**
 * Sideways bend of the middle and end finger joints: the angle between a bone and the plane that holds the previous
 * bone and the palm's across direction (index to pinky knuckle). A finger bends like a hinge, so only measurement
 * noise and constraint-free smoothing push this up; thumbs are excluded because their joints are not hinges in that plane.
 */
export function sidewaysBend(shown: PoseFrame[]) {
  const unit = (v: number[]) => { const n = Math.hypot(...v); return v.map(x => x / n); };
  const angles: number[] = [];
  for (const frame of shown) for (const h of frame.hands) {
    if (!supported(h, [5, 17])) continue;
    const across = h.keypoints[5].map((v, i) => v - h.keypoints[17][i]);
    for (const base of [5, 9, 13, 17]) for (const k of [0, 1]) {
      const ids = [base + k, base + k + 1, base + k + 2];
      if (!supported(h, ids)) continue;
      const [a, b, c] = ids.map(i => h.keypoints[i]);
      const u1 = b.map((v, i) => v - a[i]), u2 = c.map((v, i) => v - b[i]);
      if (Math.hypot(...u1) < 1e-6 || Math.hypot(...u2) < 1e-6) continue;
      const w1 = unit(u1), w2 = unit(u2), along = across.reduce((t, v, i) => t + v * w1[i], 0);
      const axis = across.map((v, i) => v - along * w1[i]);
      if (Math.hypot(...axis) < 1e-6) continue;
      const n = unit(axis);
      angles.push(Math.asin(Math.min(1, Math.abs(w2.reduce((t, v, i) => t + v * n[i], 0)))) * 180 / Math.PI);
    }
  }
  return { samples: angles.length, p95Deg: percentile(angles, 0.95), overLimitFraction: angles.length ? angles.filter(a => a > SIDEWAYS_LIMIT_DEG).length / angles.length : null };
}

type V3 = [number, number, number];
const v3 = {
  sub: (a: readonly number[], b: readonly number[]): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot: (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a: readonly number[], b: readonly number[]): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit: (a: readonly number[]): V3 => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; },
  scale: (a: readonly number[], k: number): V3 => [a[0] * k, a[1] * k, a[2] * k],
};
const deg = (r: number) => r * 180 / Math.PI;

/** One finger's angles in its own frame: the palm frame turned by the finger's MCP spread and flex, never built from its bent bones. */
function fingerAngles(k: readonly Vec3[], base: number, normal: V3) {
  const { sub, dot, cross, unit, scale } = v3;
  const perp = (a: V3, u: V3) => unit(sub(a, scale(u, dot(a, u))));
  const m = unit(sub(k[base], k[0])), nm = perp(normal, m), am = cross(m, nm);
  const u1 = unit(sub(k[base + 1], k[base])), u2 = unit(sub(k[base + 2], k[base + 1])), u3 = unit(sub(k[base + 3], k[base + 2]));
  const asin = (x: number) => Math.asin(Math.max(-1, Math.min(1, x)));
  const a1 = perp(am, u1), n1 = cross(a1, u1), a2 = perp(a1, u2), n2 = cross(a2, u2);
  return { spread: deg(asin(dot(u1, am))), pipSide: deg(asin(dot(u2, a1))), dipSide: deg(asin(dot(u3, a2))),
    pip: deg(Math.atan2(dot(u2, n1), dot(u2, u1))), dip: deg(Math.atan2(dot(u3, n2), dot(u3, u2))) };
}
function palmNormal(k: readonly Vec3[], right: boolean): V3 {
  const { sub, dot, cross, unit, scale } = v3;
  const y = unit(sub(k[9], k[0])), across = sub(k[5], k[17]), x = unit(sub(across, scale(y, dot(across, y))));
  const n = cross(x, y);
  return right ? n : scale(n, -1);
}

/**
 * Finger anatomy in each finger's own frame, beside the knuckle-line `sidewaysBend`. Four fractions are over finger samples:
 * sideways (a PIP or DIP side angle over 15 deg), dipBackward (DIP bent back past 20 deg), spread (MCP spread over 30 deg) and
 * dipOffCoupling (DIP more than 30 deg from 2/3 of PIP, counted where PIP is over 20 deg). `movedMm` is how far each finger
 * joint sits from `reference` (the same capture, unconstrained), `jitterMm` the mean second difference of the five tips while they are still (under 0.03 m/s, the bench's own still test), and
 * `thumbAxisStepDeg` the thumb's hinge-axis turn between frames while the thumb is under 10 deg bent, after carrying the
 * previous axis along the thumb's own swing so a moving thumb is not counted as an unstable axis.
 */
export function fingerFrameMetrics(shown: PoseFrame[], reference?: PoseFrame[]) {
  const { sub, dot, cross, unit } = v3;
  const ref = new Map<string, PoseHand>();
  for (const f of reference ?? []) for (const h of f.hands) ref.set(`${h.id}:${h.handedness}:${f.t}`, h);
  const flags = { sideways: [] as boolean[], dipBackward: [] as boolean[], spread: [] as boolean[], dipOffCoupling: [] as boolean[] };
  const moved: number[] = [], tipMoved: number[] = [], thumbStep: number[] = [], jitter: number[] = [];
  const tips = [4, 8, 12, 16, 20];
  let fingers = 0;
  for (const samples of groupTracks(shown).values()) {
    let lastAxis: V3 | null = null, lastBone: V3 | null = null, lastT = -Infinity, window: Vec3[][] = [], windowT = -Infinity;
    for (const { t, hand: h } of samples) {
      if (!h.supported.every(Boolean) || !h.keypoints.every(finitePoint)) { lastAxis = null; window = []; continue; }
      const n = palmNormal(h.keypoints, h.handedness !== 0);
      for (const base of [5, 9, 13, 17]) {
        const a = fingerAngles(h.keypoints, base, n);
        fingers++;
        flags.sideways.push(Math.abs(a.pipSide) > 15, Math.abs(a.dipSide) > 15);
        flags.dipBackward.push(a.dip < -20); flags.spread.push(Math.abs(a.spread) > 30);
        if (a.pip > 20) flags.dipOffCoupling.push(Math.abs(a.dip - 2 / 3 * a.pip) > 30);
      }
      const r = ref.get(`${h.id}:${h.handedness}:${t}`);
      if (r && r.supported.every(Boolean)) for (const base of [1, 5, 9, 13, 17]) for (let j = base + 1; j <= base + 3; j++) {
        const d = distance(h.keypoints[j], r.keypoints[j]) * 1000;
        moved.push(d); if (tips.includes(j)) tipMoved.push(d);
      }
      if (t - windowT >= 50) window = [];
      const windowPrev = windowT; window.push(h.keypoints); if (window.length > 3) window.shift(); windowT = t;
      if (window.length === 3) for (const j of tips) {
        const [p0, p1, p2] = window.map(k => k[j]);
        if (distance(p2, p1) / ((t - windowPrev) / 1000) >= 0.03) continue;
        jitter.push(Math.hypot(p2[0] - 2 * p1[0] + p0[0], p2[1] - 2 * p1[1] + p0[1], p2[2] - 2 * p1[2] + p0[2]) * 1000);
      }
      const k = h.keypoints, b1 = unit(sub(k[2], k[1])), b2 = unit(sub(k[3], k[2])), c = cross(b1, b2), s = Math.hypot(c[0], c[1], c[2]);
      if (s <= 1e-9) { lastAxis = null; continue; }
      const axis = unit(c);
      if (lastAxis && lastBone && t - lastT < 40 && deg(Math.asin(Math.min(1, s))) < 10) {
        const sw = cross(lastBone, b1), sa = Math.hypot(sw[0], sw[1], sw[2]);
        let carried = lastAxis;
        if (sa > 1e-9) {
          const kx = unit(sw), ang = Math.atan2(sa, dot(lastBone, b1)), kc = cross(kx, lastAxis), kd = dot(kx, lastAxis);
          const from = lastAxis;
          carried = [0, 1, 2].map(i => from[i] * Math.cos(ang) + kc[i] * Math.sin(ang) + kx[i] * kd * (1 - Math.cos(ang))) as V3;
        }
        const d = Math.max(-1, Math.min(1, dot(carried, axis)));
        thumbStep.push(Math.min(deg(Math.acos(d)), deg(Math.acos(-d))));
      }
      lastAxis = axis; lastBone = b1; lastT = t;
    }
  }
  const frac = (xs: boolean[]) => xs.length ? xs.filter(Boolean).length / xs.length : null;
  return { fingers,
    sideways: frac(flags.sideways), dipBackward: frac(flags.dipBackward), spread: frac(flags.spread), dipOffCoupling: frac(flags.dipOffCoupling),
    movedMm: { p50: percentile(moved, 0.5), p95: percentile(moved, 0.95) }, tipMovedMm: { p50: percentile(tipMoved, 0.5), p95: percentile(tipMoved, 0.95) },
    jitterMm: { mean: jitter.length ? jitter.reduce((a, b) => a + b, 0) / jitter.length : null, p95: percentile(jitter, 0.95) },
    thumbAxisStepDeg: { samples: thumbStep.length, p95: percentile(thumbStep, 0.95) } };
}

/** Split from skeletonMetrics so a caller that reads only bone length spread skips the angle and sideways passes. */
export function boneTrackMetrics(shown: PoseFrame[], tracks = groupTracks(shown)) {
  return [...tracks].map(([track, samples]) => ({ track, id: samples[0].hand.id, bones: BONES.map(([parent, child]) => {
    const lengths: number[] = []; let missing = 0, zero = 0;
    for (const s of samples) {
      if (!supported(s.hand, [parent, child])) { missing++; continue; }
      const d = distance(s.hand.keypoints[parent], s.hand.keypoints[child]);
      if (d <= 1e-9) { zero++; continue; } lengths.push(d);
    }
    const mean = lengths.length ? lengths.reduce((s, x) => s + x, 0) / lengths.length : null;
    const stddev = mean === null ? null : Math.sqrt(lengths.reduce((s, x) => s + (x - mean) ** 2, 0) / lengths.length);
    return { parent, child, samples: lengths.length, unsupported: missing, degenerate: zero, mean, stddev, cv: mean === null ? null : stddev! / mean };
  }) }));
}

/** Split from skeletonMetrics so a caller that reads only joint angle jumps skips the bone and sideways passes. */
export function angleJumpMetrics(shown: PoseFrame[], tracks = groupTracks(shown)) {
  const jumps: number[] = [], excess: number[] = [], speeds: number[] = [];
  let eligible = 0, unsupported = 0, degenerate = 0, missingSpeed = 0;
  for (const samples of tracks.values()) {
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1], b = samples[i], dt = (b.t - a.t) / 1000;
      const motion = [0, 1, 5, 9, 13, 17].filter((j) => supported(a.hand, [j]) && supported(b.hand, [j]))
        .map((j) => distance(a.hand.keypoints[j], b.hand.keypoints[j]) / dt);
      if (motion.length < 3) { missingSpeed += ANGLES.length; continue; }
      const speed = percentile(motion, 0.5)!; speeds.push(speed);
      for (const js of ANGLES) {
        if (!supported(a.hand, js) || !supported(b.hand, js)) { unsupported++; continue; }
        const x = bend(a.hand, js), y = bend(b.hand, js);
        if (!x || !y) { degenerate++; continue; }
        eligible++;
        const jump = Math.abs(y.angle - x.angle);
        const allowance = Math.min(Math.PI, METRIC_SETTINGS.angleBaseDeg * Math.PI / 180 + speed * dt / Math.min(x.length, y.length));
        if (jump > allowance) { jumps.push(jump * 180 / Math.PI); excess.push((jump - allowance) * 180 / Math.PI); }
      }
    }
  }
  return { count: jumps.length, eligible, unsupported, degenerate, missingSpeed,
    sizeDeg: errors(jumps), excessDeg: errors(excess), handSpeedMps: errors(speeds) };
}

export function skeletonMetrics(shown: PoseFrame[]) {
  const tracks = groupTracks(shown), boneTracks = boneTrackMetrics(shown, tracks);
  const cvs = boneTracks.flatMap((t) => t.bones.flatMap((b) => b.cv === null ? [] : [b.cv]));
  return { sideways: sidewaysBend(shown), boneTracks, boneCv: { median: percentile(cvs, 0.5), worst: cvs.length ? Math.max(...cvs) : null },
    angleJumps: angleJumpMetrics(shown, tracks) };
}

export const JOINT_GROUPS = {wrist:[0],MCP:[5,9,13,17],thumb:[1,2,3,4],PIP:[6,10,14,18],DIP:[7,11,15,19],tips:[8,12,16,20]} as const;
/** Same capture time, provider eligibility only. Fitted support cannot hide a displaced joint. */
export function providerDistances(reference:PoseFrame[],captureShown:PoseFrame[]) {
  const all:number[]=[],still:number[]=[], group=Object.fromEntries(Object.keys(JOINT_GROUPS).map(k=>[k,{all:[] as number[],still:[] as number[]}]));
  const output=captureShown.map(f=>new Map(f.hands.map(h=>[`${h.id}:${h.handedness}`,h])));
  let eligible=0,stillEligible=0,missing=0,stillMissing=0;
  for(const samples of groupTracks(reference).values()) for(let i=0;i<samples.length;i++) {
    const o=samples[i], h=o.hand, prior=samples[i-1], older=samples[i-2];
    const isStill=!!older && o.t-older.t<=50 && supported(h,[8]) && supported(prior.hand,[8]) &&
      distance(h.keypoints[8],prior.hand.keypoints[8])/((o.t-prior.t)/1000)<.03;
    const shown=output[o.frame]?.get(`${h.id}:${h.handedness}`);
    for(let j=0;j<21;j++) {
      if(!supported(h,[j])) continue;
      eligible++;if(isStill) stillEligible++;
      const p=shown?.keypoints[j];
      if(!finitePoint(p)) {missing++;if(isStill) stillMissing++;continue;}
      const e=distance(h.keypoints[j],p);all.push(e);if(isStill) still.push(e);
      for(const [name,ids] of Object.entries(JOINT_GROUPS)) if((ids as readonly number[]).includes(j)) {
        group[name].all.push(e);if(isStill) group[name].still.push(e);
      }
    }
  }
  return {all:{...errors(all),eligible,missing},still:{...errors(still),eligible:stillEligible,missing:stillMissing},
    groups:Object.fromEntries(Object.entries(group).map(([k,v])=>[k,{all:errors(v.all),still:errors(v.still)}]))};
}
/** Active bone variation with anatomy revisions split, alongside ordinary whole-track CV. */
export function anatomyMetrics(shown:PoseFrame[]) {
  const events:{timeMs:number;handId:number;revision:number;changedDimensions:readonly number[];updates:AnatomyEvidence['updates']|null}[]=[];
  const phases={fallback:0,partial:0,calibrated:0,unknown:0};
  const perRevision=new Map<string,number[][]>();
  for(const [track,samples] of groupTracks(shown)) for(const {hand:h,t} of samples) {
    const a=h.anatomy;
    if(!a) {phases.unknown++;continue;}
    phases[a.stages.every(s=>s==='calibrated') ? 'calibrated' : a.stages.some(s=>s!=='fallback') ? 'partial' : 'fallback']++;
    if(a.updateCaptureTimeMs===t) events.push({timeMs:t,handId:h.id,revision:a.revision,changedDimensions:a.changedDimensions,updates:a.updates ?? null});
    const key=`${track}:${a.revision}`;
    if(!perRevision.has(key)) perRevision.set(key,BONES.map(()=>[]));
    BONES.forEach(([p,c],i)=>{if(supported(h,[p,c])) perRevision.get(key)![i].push(distance(h.keypoints[p],h.keypoints[c]));});
  }
  const cvs=[...perRevision.values()].flatMap(bones=>bones.flatMap(xs=>{
    if(xs.length<2) return [];
    const mean=xs.reduce((s,v)=>s+v,0)/xs.length;
    return mean>0 ? [Math.sqrt(xs.reduce((s,v)=>s+(v-mean)**2,0)/xs.length)/mean] : [];
  }));
  return {phases,events,betweenUpdatesBoneCv:{samples:cvs.length,median:percentile(cvs,.5),worst:cvs.length ? Math.max(...cvs) : null}};
}
export function baselineMetrics(reference: PoseFrame[], shown: PoseFrame[], leadMs = 30, captureShown=shown) {
  return { ...accuracy(reference, shown, leadMs), ...skeletonMetrics(shown), capture:providerDistances(reference,captureShown),anatomy:anatomyMetrics(captureShown) };
}
