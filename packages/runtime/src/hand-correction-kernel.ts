/**
 * Pose-space hand corrector kernel. A hand is a wrist, a palm rotation, five knuckle offsets in the palm frame and
 * fifteen world-space finger bone directions. Everything is filtered in that space and joints are rebuilt from learned
 * bone lengths, so smoothing cannot stretch or fold a finger the way per-joint filtering does.
 * Pure data in and out per hand; the correction module owns scheduling, held hands and contract checks.
 */
import { learnBoneLengths, type LengthLearning } from './hand-bone-lengths.ts';
import { HAND_PARENTS, HAND_SEGMENTS } from './hand-calibration.ts';
import { rigidFit } from './hand-refiner-math.ts';
import type { PoseCorrectorSettings } from './hand-correction-pose-settings.ts';

export type V3 = [number, number, number];
type Q4 = [number, number, number, number];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3, fallback: V3 = [0, 1, 0]): V3 => { const n = norm(a); return n > 1e-9 ? mul(a, 1 / n) : fallback; };
const qmul = (a: Q4, b: Q4): Q4 => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qconj = (q: Q4): Q4 => [-q[0], -q[1], -q[2], q[3]];
const qnorm = (q: Q4): Q4 => { const n = Math.hypot(q[0], q[1], q[2], q[3]); return [q[0] / n, q[1] / n, q[2] / n, q[3] / n]; };
const qrot = (q: Q4, v: V3): V3 => { const t = mul(cross([q[0], q[1], q[2]], v), 2); return add(add(v, mul(t, q[3])), cross([q[0], q[1], q[2]], t)); };
const qexp = (r: V3): Q4 => { const a = norm(r); if (a < 1e-12) return qnorm([r[0] / 2, r[1] / 2, r[2] / 2, 1]); const s = Math.sin(a / 2) / a; return [r[0] * s, r[1] * s, r[2] * s, Math.cos(a / 2)]; };
const qlog = (q: Q4): V3 => { let w = q[3], v: V3 = [q[0], q[1], q[2]]; if (w < 0) { w = -w; v = mul(v, -1); } const s = norm(v); return s < 1e-12 ? mul(v, 2) : mul(v, 2 * Math.atan2(s, w) / s); };
function qFromBasis(x: V3, y: V3, z: V3): Q4 {
  const tr = x[0] + y[1] + z[2];
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; return qnorm([(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]); }
  if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; return qnorm([s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]); }
  if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; return qnorm([(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]); }
  const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2; return qnorm([(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]);
}
/** Rotation vector that turns unit a onto unit b. */
function turn(a: V3, b: V3): V3 {
  const c = cross(a, b), s = norm(c), d = dot(a, b);
  if (s < 1e-12) return d > 0 ? [0, 0, 0] : mul(unit(Math.abs(a[0]) < .9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0])), Math.PI);
  return mul(c, Math.atan2(s, d) / s);
}
const rotateBy = (r: V3, v: V3): V3 => qrot(qexp(r), v);
const alpha = (cutoff: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));

export const ROOTS = [1, 5, 9, 13, 17] as const;
const ROOT_SET = new Set<number>(ROOTS);
/** The fifteen finger bones, identified by their distal joint. */
export const FINGER_BONES: readonly number[] = HAND_SEGMENTS;
const IS_FINGER_BONE = Array.from({ length: 21 }, (_, c) => FINGER_BONES.includes(c));
const THUMB_END = 4;
/** Tuned on the recorded rig session (seed 12345) with the real stage; see docs/hand-correction-results.md. */
const T = Object.freeze({ D_CUTOFF_HZ: 7.2, PALM_BETA: 85.8, PALM_ROT_BETA: .256, FINGER_BETA: 4.09, SHAPE_LEARN_S: 1.315, VELOCITY_LOWPASS_HZ: 6.06, MIN_WRIST_SPEED: .087, MIN_ROTATION_SPEED: .633, MIN_BONE_SPEED: 10.8, MIN_BONE_M: .003, LENGTH_HZ: 3.36, PBD_PASSES: 4, PALM_OUTLIER_M: .03, LENGTH_JUMP_M: .02, ROOT_MOBILITY: .35, JOINT_PRED: .063, JOINT_MIN_SPEED: .066 });

/** Window-style velocity: the newest rate limited by its low-passed value, zero on sign disagreement, faded in with speed. */
function windowVelocity(now: V3, lowpassed: V3, dt: number, minSpeed: number): { low: V3; velocity: V3 } {
  const a = alpha(T.VELOCITY_LOWPASS_HZ, dt);
  const low: V3 = [lowpassed[0] + a * (now[0] - lowpassed[0]), lowpassed[1] + a * (now[1] - lowpassed[1]), lowpassed[2] + a * (now[2] - lowpassed[2])];
  const v = [0, 1, 2].map(i => Math.sign(now[i]) !== Math.sign(low[i]) ? 0 : Math.sign(low[i]) * Math.min(Math.abs(now[i]), Math.abs(low[i]))) as V3;
  return { low, velocity: mul(v, Math.min(1, Math.max(0, norm(low) / minSpeed - 1))) };
}

interface Motion { raw: V3; low: V3; velocity: V3 }
/** Rigid palm body: the wrist and the five finger roots. */
export const PALM = [0, 1, 5, 9, 13, 17] as const;
export interface PoseState {
  readonly timeMs: number;
  /** Palm body origin (centre of the fitted palm points), its rotation, and the filtered rates that open the filters. */
  origin: V3; originRate: V3; rotation: Q4; rotationRate: V3;
  /** Palm shape in the palm frame, per PALM point: measured and low-passed, slowly learned, and this capture's own. */
  shape: V3[]; learnedShape: V3[]; measuredShape: V3[];
  dirs: V3[]; dirRates: V3[]; measuredLength: number[];
  /** Measured bone lengths low-passed, so the unconstrained chain still follows the tracked joints. */
  followedLength: number[];
  /** This capture's own palm pose and bone directions, for the unfiltered constrained pose. */
  measuredOrigin: V3; measuredRotation: Q4; measuredDirs: V3[];
  lengths: LengthLearning | null;
  originMotion: Motion; rotationMotion: Motion; dirMotion: Motion[]; jointMotion: Motion[];
}
export interface PoseMeasurement {
  /** 21 joints after the outlier gate; unsupported joints are never read. */
  joints: readonly (readonly [number, number, number])[];
  supported: readonly boolean[];
  /** Provider scores for bone length learning. */
  scores: readonly (number | null)[];
  timeMs: number;
}
/** Wrist, index, middle and pinky knuckles must all be measured; the palm frame cannot be built without them. */
export const hasPalmSupport = (supported: readonly boolean[]) => supported[0] && supported[5] && supported[9] && supported[17];

function palmRotation(J: readonly (readonly number[])[]): Q4 | null {
  const wrist = J[0] as V3, y = sub(J[9] as V3, wrist), across = sub(J[5] as V3, J[17] as V3);
  if (norm(y) < 1e-6) return null;
  const yu = unit(y), lateral = sub(across, mul(yu, dot(across, yu)));
  if (norm(lateral) < 1e-6) return null;
  const x = unit(lateral);
  return qFromBasis(x, yu, cross(x, yu));
}
const sameHemisphere = (q: Q4, ref: Q4): Q4 => q[0] * ref[0] + q[1] * ref[1] + q[2] * ref[2] + q[3] * ref[3] < 0 ? [-q[0], -q[1], -q[2], -q[3]] : q;

/** Advance one hand. Returns null when the palm cannot be measured; the caller then holds the previous state. */
export function poseStep(m: PoseMeasurement, previous: PoseState | null, s: PoseCorrectorSettings): PoseState | null {
  if (!hasPalmSupport(m.supported)) return null;
  const J = m.joints, R3 = palmRotation(J);
  if (!R3) return null;
  // The palm is one rigid body: its pose is the best fit of the learned shape to every measured palm point, so no
  // single noisy knuckle or wrist defines it. The first frame, and a fit that cannot be solved, use three knuckles.
  const palm = PALM.map(j => J[j] as V3), weights: number[] = PALM.map(j => m.supported[j] ? 1 : 0);
  let R0 = R3, origin: V3;
  let fit = previous ? rigidFit(previous.learnedShape, palm, weights) : null;
  if (fit && previous) {
    // A palm point far from where the rigid palm puts it is a tracking glitch: fit again without it.
    const far = palm.map((p, i) => weights[i] && norm(sub(p, add(fit!.translation as V3, qrot(fit!.rotation as unknown as Q4, previous.learnedShape[i])))) > T.PALM_OUTLIER_M);
    if (far.some(Boolean)) {
      const kept = weights.map((w, i) => far[i] ? 0 : w);
      const again = kept.reduce((a, b) => a + b, 0) >= 4 ? rigidFit(previous.learnedShape, palm, kept) : null;
      if (again) { fit = again; weights.splice(0, weights.length, ...kept); }
    }
  }
  if (fit) { R0 = sameHemisphere(fit.rotation as unknown as Q4, previous!.rotation); origin = [...fit.translation] as V3; }
  else {
    const used = palm.filter((_, i) => weights[i]);
    origin = mul(used.reduce<V3>((t, p) => add(t, p), [0, 0, 0]), 1 / used.length);
  }
  const shapeNow = PALM.map((j, i) => weights[i] ? qrot(qconj(R0), sub(palm[i], origin)) : null);
  const lengths = FINGER_BONES.map(c => {
    const p = HAND_PARENTS[c];
    return m.supported[c] && m.supported[p] ? norm(sub(J[c] as V3, J[p] as V3)) : null;
  });
  const learning = learnBoneLengths({ timeMs: m.timeMs, lengths, quality: FINGER_BONES.map((c, i) => lengths[i] === null ? 0 :
    Math.min(m.scores[c] ?? 0, m.scores[HAND_PARENTS[c]] ?? 0)) }, previous?.lengths ?? null).state;
  const directions = (fallback: readonly V3[] | null): V3[] => {
    const out: V3[] = Array.from({ length: 21 }, () => [0, 1, 0] as V3);
    for (const c of FINGER_BONES) {
      const p = HAND_PARENTS[c], d = sub(J[c] as V3, J[p] as V3);
      out[c] = m.supported[c] && m.supported[p] && norm(d) >= T.MIN_BONE_M ? unit(d) : fallback ? fallback[c] : qrot(R0, [0, 1, 0]);
    }
    return out;
  };
  if (!previous) {
    const shape = PALM.map((_, i) => shapeNow[i] ?? ([0, 0, 0] as V3));
    const dirs = directions(null);
    return { timeMs: m.timeMs, origin, originRate: [0, 0, 0], rotation: R0, rotationRate: [0, 0, 0], shape, learnedShape: shape.map(p => [...p] as V3), measuredShape: shape,
      dirs, dirRates: dirs.map(() => [0, 0, 0] as V3), measuredLength: lengths.map(l => l ?? 0), followedLength: lengths.map(l => l ?? 0), lengths: learning,
      measuredOrigin: origin, measuredRotation: R0, measuredDirs: dirs,
      originMotion: { raw: origin, low: [0, 0, 0], velocity: [0, 0, 0] }, rotationMotion: { raw: R0 as unknown as V3, low: [0, 0, 0], velocity: [0, 0, 0] },
      dirMotion: dirs.map(d => ({ raw: d, low: [0, 0, 0], velocity: [0, 0, 0] })),
      jointMotion: J.map(p => ({ raw: p as V3, low: [0, 0, 0], velocity: [0, 0, 0] })) };
  }
  const dt = Math.max(1e-4, (m.timeMs - previous.timeMs) / 1000), ad = alpha(T.D_CUTOFF_HZ, dt);
  const measured = directions(previous.dirs);
  // Origin: one cutoff for all axes, raised by the filtered speed.
  const rate = mul(sub(origin, previous.origin), 1 / dt);
  const originRate = add(previous.originRate, mul(sub(rate, previous.originRate), ad));
  const outOrigin = add(previous.origin, mul(sub(origin, previous.origin), alpha(s.palmSteadiness + T.PALM_BETA * s.responsiveness * norm(originRate), dt)));
  // Palm rotation: the same on the rotation vector between filtered and measured.
  const delta = qlog(qmul(R0, qconj(previous.rotation)));
  const rotationRate = add(previous.rotationRate, mul(sub(mul(delta, 1 / dt), previous.rotationRate), ad));
  const rotation = qnorm(qmul(qexp(mul(delta, alpha(s.palmSteadiness + T.PALM_ROT_BETA * s.responsiveness * norm(rotationRate), dt))), previous.rotation));
  // Palm shape: the measured offsets are low-passed, the learned shape follows them slowly.
  const sa = alpha(s.palmSteadiness, dt), la = 1 - Math.exp(-dt / T.SHAPE_LEARN_S);
  const shape = PALM.map((_, i) => shapeNow[i] ? add(previous.shape[i], mul(sub(shapeNow[i]!, previous.shape[i]), sa)) : previous.shape[i]);
  const learnedShape = PALM.map((_, i) => shapeNow[i] ? add(previous.learnedShape[i], mul(sub(shapeNow[i]!, previous.learnedShape[i]), la)) : previous.learnedShape[i]);
  const measuredShape = PALM.map((_, i) => shapeNow[i] ?? previous.measuredShape[i]);
  // Bones: unit directions in world space, filtered on the sphere.
  const dirRates = previous.dirRates.slice();
  const dirs = previous.dirs.map((u, c) => {
    if (!IS_FINGER_BONE[c]) return u;
    const dv = turn(u, measured[c]), w = previous.dirRates[c];
    const nw = dirRates[c] = add(w, mul(sub(mul(dv, 1 / dt), w), ad));
    return unit(rotateBy(mul(dv, alpha(s.fingerSteadiness + T.FINGER_BETA * s.responsiveness * norm(nw), dt)), u));
  });
  // Velocity for display prediction comes from the unfiltered measurements so smoothing adds no lag to it.
  const originMotion = (() => { const r = windowVelocity(mul(sub(origin, previous.originMotion.raw), 1 / dt), previous.originMotion.low, dt, T.MIN_WRIST_SPEED); return { raw: origin, ...r }; })();
  const rotationMotion = (() => {
    const prev = previous.rotationMotion.raw as unknown as Q4, now = sameHemisphere(R0, prev);
    const r = windowVelocity(mul(qlog(qmul(now, qconj(prev))), 1 / dt), previous.rotationMotion.low, dt, T.MIN_ROTATION_SPEED);
    return { raw: now as unknown as V3, ...r };
  })();
  const dirMotion = previous.dirMotion.map((old, c) => {
    if (!IS_FINGER_BONE[c]) return old;
    const r = windowVelocity(mul(turn(old.raw, measured[c]), 1 / dt), old.low, dt, T.MIN_BONE_SPEED);
    return { raw: measured[c], ...r };
  });
  return { timeMs: m.timeMs, origin: outOrigin, originRate, rotation, rotationRate, shape, learnedShape, measuredShape, dirs, dirRates,
    measuredLength: lengths.map((l, i) => l ?? previous.measuredLength[i]),
    followedLength: previous.followedLength.map((f, i) => lengths[i] === null || Math.abs(lengths[i]! - f) > T.LENGTH_JUMP_M ? f : f + (lengths[i]! - f) * alpha(T.LENGTH_HZ, dt)), lengths: learning,
    measuredOrigin: origin, measuredRotation: R0, measuredDirs: measured, originMotion, rotationMotion, dirMotion,
    jointMotion: previous.jointMotion.map((old, j) => { if (!m.supported[j]) return old; const r = windowVelocity(mul(sub(J[j] as V3, old.raw), 1 / dt), old.low, dt, T.JOINT_MIN_SPEED); return { raw: J[j] as V3, ...r }; }) };
}

/**
 * The displayed pose at leadMs after capture. Bone lengths come from the learned lengths only (blended with this
 * frame's measured length by the lock), never from the predicted points, so prediction cannot stretch a finger.
 */
export function poseJoints(st: PoseState, leadMs: number, s: PoseCorrectorSettings): V3[] {
  const kj = Math.min(Math.max(leadMs, 0), s.predictionMs) / 1000, k = kj * (1 - T.JOINT_PRED);
  const origin = k > 0 ? add(st.origin, mul(st.originMotion.velocity, k)) : st.origin;
  const rot = k > 0 ? qnorm(qmul(qexp(mul(st.rotationMotion.velocity, k)), st.rotation)) : st.rotation;
  const out: V3[] = Array.from({ length: 21 }, () => [0, 0, 0] as V3);
  PALM.forEach((j, i) => {
    const local = add(mul(st.learnedShape[i], s.palmRigidity), mul(st.shape[i], 1 - s.palmRigidity));
    out[j] = add(origin, qrot(rot, local));
  });
  // Unconstrained chain: filtered directions at the lengths measured now, so it still follows the tracked joints.
  FINGER_BONES.forEach((c, i) => {
    const d = k > 0 ? unit(rotateBy(mul(st.dirMotion[c].velocity, k), st.dirs[c])) : st.dirs[c];
    out[c] = add(out[HAND_PARENTS[c]], mul(d, st.followedLength[i]));
  });
  // Lengths: move joints the least that makes each bone its target length. The root joint is pinned to the palm,
  // so the error is shared along the finger instead of piling up at the tip.
  const target = FINGER_BONES.map((_, i) => {
    const learned = st.lengths?.bones[i]?.length ?? st.followedLength[i];
    return learned + (1 - s.boneLengthLock) * (st.followedLength[i] - learned);
  });
  if (s.boneLengthLock > 0) for (let pass = 0; pass < T.PBD_PASSES; pass++) {
    const order = pass % 2 ? [...FINGER_BONES.keys()].reverse() : [...FINGER_BONES.keys()];
    for (const i of order) {
      const c = FINGER_BONES[i], p = HAND_PARENTS[c], delta = sub(out[c], out[p]), len = norm(delta);
      if (len < 1e-9) continue;
      const mobility = ROOT_SET.has(p) ? T.ROOT_MOBILITY : 1, error = (len - target[i]) / len;
      const shareChild = 1 / (1 + mobility), shareParent = mobility / (1 + mobility);
      out[c] = sub(out[c], mul(delta, error * shareChild));
      if (shareParent) out[p] = add(out[p], mul(delta, error * shareParent));
    }
  }
  if (s.fingerHinge > 0) {
    const across = sub(out[5], out[17]);
    const dirs = new Map<number, V3>(), bone = new Map(FINGER_BONES.map(c => [c, sub(out[c], out[HAND_PARENTS[c]])] as const));
    for (const c of FINGER_BONES) {
      const p = HAND_PARENTS[c];
      let d = unit(bone.get(c)!), axis: V3 | null = null, weight = 1;
      if (c > THUMB_END && !ROOT_SET.has(p)) {
        // Fingers: the knuckle line, taken across the previous bone, is the sideways axis.
        const u1 = dirs.get(p)!;
        axis = unit(sub(across, mul(u1, dot(across, u1))));
      } else if (c === THUMB_END) {
        const u1 = dirs.get(p)!, u0 = dirs.get(HAND_PARENTS[p])!, n = cross(u0, u1), sine = norm(n);
        // A nearly straight thumb has no plane yet: fade the projection in with the bend.
        axis = sine > 1e-6 ? mul(n, 1 / sine) : null; weight = Math.min(1, sine / .1);
      }
      if (axis) d = unit(sub(d, mul(axis, dot(d, axis) * s.fingerHinge * weight)));
      dirs.set(c, d);
      out[c] = add(out[p], mul(d, norm(bone.get(c)!)));
    }
  }
  if (T.JOINT_PRED > 0 && kj > 0) for (let j = 0; j < 21; j++) out[j] = add(out[j], mul(st.jointMotion[j].velocity, kj * T.JOINT_PRED));
  return out;
}

/** This capture's own constrained pose (learned lengths, palm shape, hinge), anchored on the tracked wrist and not filtered. */
export function captureJoints(st: PoseState, trackedWrist: V3, s: PoseCorrectorSettings): V3[] {
  const joints = poseJoints({ ...st, origin: st.measuredOrigin, rotation: st.measuredRotation, shape: st.measuredShape, dirs: st.measuredDirs, followedLength: st.measuredLength }, 0, s);
  const shift = sub(trackedWrist, joints[0]);
  return joints.map(p => add(p, shift));
}
