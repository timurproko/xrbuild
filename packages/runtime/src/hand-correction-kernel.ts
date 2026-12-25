/**
 * Pose-space hand corrector kernel. A hand is a wrist, a palm rotation, five knuckle offsets in the palm frame and
 * fifteen finger bone directions in the palm frame (the finger angles). Each of palm position, palm rotation and every
 * bone direction is one constant-velocity estimator (hand-correction-estimator.ts) updated at its pose's capture time,
 * and joints are rebuilt from learned bone lengths, so smoothing cannot stretch or fold a finger the way per-joint
 * filtering does.
 * Pure data in and out per hand; the correction module owns scheduling, held hands and contract checks.
 */
import { learnBoneLengths, type LengthLearning } from './hand-bone-lengths.ts';
import { HAND_PARENTS, HAND_SEGMENTS } from './hand-calibration.ts';
import { rigidFit } from './hand-refiner-math.ts';
import { certainty, newCov, noiseGrowth, perAxis, reach, update, wristNoiseM, type Cov } from './hand-correction-estimator.ts';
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
/**
 * Estimator constants. Process noise is the hand's own dynamics: white acceleration of spectral density Q (m^2/s^3, and
 * rad^2/s^3 for rotations). Q_POS is the value that, with the measured tracker noise, makes the replay of the Dec 25
 * timelines steadiest at no more lag than the old page filter (hand-correction-replay.test.ts).
 */
const T = Object.freeze({ Q_POS: .05, Q_ROT: 20, Q_DIR: 10, ROT_ARM_M: .05, FINGER_NOISE_RAD: .012, SHAPE_REST_HZ: 1.5, SHAPE_LEARN_S: 1.315,
  START_SPEED: .5, START_TURN: 3, START_DIR_TURN: 10, RESEED_AFTER: 3,
  KEEP_UP_SPEED: .1, RATE_SIGMAS: 2.5, CAP_POS_M: .008, CAP_ROT_RAD: .1, CAP_DIR_RAD: .25,
  MIN_BONE_M: .003, LENGTH_HZ: 3.36, PBD_PASSES: 4, PALM_OUTLIER_M: .03, LENGTH_JUMP_M: .02, ROOT_MOBILITY: .35 });

/** Rigid palm body: the wrist and the five finger roots. */
export const PALM = [0, 1, 5, 9, 13, 17] as const;
export interface PoseState {
  readonly timeMs: number;
  /** Palm body origin (centre of the fitted palm points) and its rotation, estimated, with their rates (m/s, rad/s) and the certainty of each. */
  origin: V3; originRate: V3; originCov: Cov; rotation: Q4; rotationRate: V3; rotationCov: Cov;
  /** Palm shape in the palm frame, per PALM point: measured and low-passed, slowly learned, and this capture's own. */
  shape: V3[]; learnedShape: V3[]; measuredShape: V3[];
  /** Finger bone directions in the palm frame (the finger angles), their rates, certainty and this capture's own in the palm frame. */
  dirs: V3[]; dirRates: V3[]; dirCov: Cov[]; measuredDirs: V3[]; measuredLength: number[];
  /** Measured bone lengths low-passed, so the unconstrained chain still follows the tracked joints. */
  followedLength: number[];
  /** This capture's own palm pose, for the unfiltered constrained pose. */
  measuredOrigin: V3; measuredRotation: Q4;
  lengths: LengthLearning | null;
  /** Consecutive captures whose origin, rotation or a bone's direction the estimate doubted; a run restarts that estimator at the measurement. */
  doubt: { origin: number; rotation: number; dirs: number[] };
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

/** A resting hand's estimate only gains noise: the process noise tuned for a moving hand passes the tracker's jitter straight through. Below its reference rate (m/s or rad/s) a quantity gets less process noise and more measurement noise, in proportion to how still it is. */
const stillness = (rate: number, ref: number): number => 1 - Math.min(1, (rate / ref) ** 2);
const restBoost = (rate: number, ref: number, boost: number): number => 1 + (boost - 1) * stillness(rate, ref);
/**
 * How much of a quantity's estimated rate the look-ahead carries: none at rest, where the rate is noise the extrapolation would draw as shake, all once the
 * quantity moves at `fade` times its rest reference. Rotation and finger directions fade late (12 times), which holds a resting fingertip below the unfiltered path
 * without a measured loss of lag. The origin is not faded: fading it measurably raised a resting wrist's jitter (hand-correction-pose.test.ts), so the wrist keeps its look-ahead.
 */
const carried = (rate: number, ref: number, fade: number): number => 1 - stillness(rate, ref * fade);
const restDamping = (rate: number, ref: number, floor: number): number => 1 - (1 - floor) * stillness(rate, ref);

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
  const restNoise = perAxis(wristNoiseM(0)) * s.steadiness;
  const toLocal = (world: V3[]) => world.map(d => qrot(qconj(R0), d));
  if (!previous) {
    const shape = PALM.map((_, i) => shapeNow[i] ?? ([0, 0, 0] as V3));
    const dirs = toLocal(directions(null));
    return { timeMs: m.timeMs, origin, originRate: [0, 0, 0], originCov: newCov(restNoise, T.START_SPEED), rotation: R0, rotationRate: [0, 0, 0],
      rotationCov: newCov(restNoise / T.ROT_ARM_M, T.START_TURN), shape, learnedShape: shape.map(p => [...p] as V3), measuredShape: shape,
      dirs, dirRates: dirs.map(() => [0, 0, 0] as V3), dirCov: dirs.map(() => newCov(T.FINGER_NOISE_RAD * s.steadiness, T.START_DIR_TURN)), measuredDirs: dirs,
      measuredLength: lengths.map(l => l ?? 0), followedLength: lengths.map(l => l ?? 0), lengths: learning, measuredOrigin: origin, measuredRotation: R0,
      doubt: { origin: 0, rotation: 0, dirs: dirs.map(() => 0) } };
  }
  const dt = Math.max(1e-4, (m.timeMs - previous.timeMs) / 1000), gate = s.outlierRejection;
  const speed = norm(previous.originRate), noise = perAxis(wristNoiseM(speed)) * s.steadiness, growth = noiseGrowth(speed);
  const doubt = { ...previous.doubt, dirs: previous.doubt.dirs.slice() };
  // Origin: predicted to this capture's time at the estimated rate, then pulled toward the measurement by its share of the doubt.
  const predicted = add(previous.origin, mul(previous.originRate, dt)), nu = sub(origin, predicted);
  const up = update(previous.originCov, dt, T.Q_POS * s.responsiveness * restDamping(norm(previous.originRate), .12, .05), (noise * restBoost(norm(previous.originRate), .12, 4)) ** 2, nu, gate);
  doubt.origin = up.doubted ? doubt.origin + 1 : 0;
  const reseedOrigin = doubt.origin >= T.RESEED_AFTER;
  const outOrigin: V3 = reseedOrigin ? origin : add(predicted, mul(nu, up.k0));
  const originRate: V3 = reseedOrigin ? [0, 0, 0] : add(previous.originRate, mul(nu, up.k1));
  const originCov = reseedOrigin ? newCov(noise, T.START_SPEED) : up.cov;
  if (reseedOrigin) doubt.origin = 0;
  // Palm rotation: the same on the rotation vector between the predicted and the measured rotation.
  const predictedRotation = qnorm(qmul(qexp(mul(previous.rotationRate, dt)), previous.rotation)), nuR = qlog(qmul(sameHemisphere(R0, predictedRotation), qconj(predictedRotation)));
  const upR = update(previous.rotationCov, dt, T.Q_ROT * s.responsiveness * restDamping(norm(previous.rotationRate), 2, .01), (noise * restBoost(norm(previous.rotationRate), 2, 4) / T.ROT_ARM_M) ** 2, nuR, gate);
  doubt.rotation = upR.doubted ? doubt.rotation + 1 : 0;
  const reseedRotation = doubt.rotation >= T.RESEED_AFTER;
  const rotation = reseedRotation ? R0 : qnorm(qmul(qexp(mul(nuR, upR.k0)), predictedRotation));
  const rotationRate: V3 = reseedRotation ? [0, 0, 0] : add(previous.rotationRate, mul(nuR, upR.k1));
  const rotationCov = reseedRotation ? newCov(noise / T.ROT_ARM_M, T.START_TURN) : upR.cov;
  if (reseedRotation) doubt.rotation = 0;
  // Palm shape: the measured offsets are low-passed, the learned shape follows them slowly.
  const sa = alpha(T.SHAPE_REST_HZ / s.steadiness, dt), la = 1 - Math.exp(-dt / T.SHAPE_LEARN_S);
  const shape = PALM.map((_, i) => shapeNow[i] ? add(previous.shape[i], mul(sub(shapeNow[i]!, previous.shape[i]), sa)) : previous.shape[i]);
  const learnedShape = PALM.map((_, i) => shapeNow[i] ? add(previous.learnedShape[i], mul(sub(shapeNow[i]!, previous.learnedShape[i]), la)) : previous.learnedShape[i]);
  const measuredShape = PALM.map((_, i) => shapeNow[i] ?? previous.measuredShape[i]);
  // Bones: unit directions in the palm frame, estimated on the sphere. A bone that is not measured keeps its estimate.
  const measured = toLocal(directions(previous.dirs.map(d => qrot(previous.rotation, d))));
  const dirRates = previous.dirRates.slice(), dirCov = previous.dirCov.slice();
  const dirNoiseOf = (c: number) => T.FINGER_NOISE_RAD * growth * s.steadiness * restBoost(norm(previous.dirRates[c]), 2, 2);
  const dirs = previous.dirs.map((u, c) => {
    if (!IS_FINGER_BONE[c]) return u;
    const ahead = unit(rotateBy(mul(previous.dirRates[c], dt), u)), towards = turn(ahead, measured[c]);
    const dirNoise = dirNoiseOf(c);
    const ud = update(previous.dirCov[c], dt, T.Q_DIR * s.responsiveness * restDamping(norm(previous.dirRates[c]), 2, .01), dirNoise * dirNoise, towards, gate);
    doubt.dirs[c] = ud.doubted ? doubt.dirs[c] + 1 : 0;
    if (doubt.dirs[c] >= T.RESEED_AFTER) { doubt.dirs[c] = 0; dirRates[c] = [0, 0, 0]; dirCov[c] = newCov(dirNoise, T.START_DIR_TURN); return measured[c]; }
    dirRates[c] = add(previous.dirRates[c], mul(towards, ud.k1)); dirCov[c] = ud.cov;
    return unit(rotateBy(mul(towards, ud.k0), ahead));
  });
  return { timeMs: m.timeMs, origin: outOrigin, originRate, originCov, rotation, rotationRate, rotationCov, shape, learnedShape, measuredShape, dirs, dirRates, dirCov, measuredDirs: measured,
    measuredLength: lengths.map((l, i) => l ?? previous.measuredLength[i]),
    followedLength: previous.followedLength.map((f, i) => lengths[i] === null || Math.abs(lengths[i]! - f) > T.LENGTH_JUMP_M ? f : f + (lengths[i]! - f) * alpha(T.LENGTH_HZ, dt)), lengths: learning,
    measuredOrigin: origin, measuredRotation: R0, doubt };
}

/**
 * The displayed pose predicted `leadMs` past capture, carried at least `keepUpMs` and otherwise no further than the estimate is certain of. Bone lengths come from the learned
 * lengths only (blended with this frame's measured length by the lock), never from the predicted points, so prediction
 * cannot stretch a finger.
 */
export function poseJoints(st: PoseState, leadMs: number, s: PoseCorrectorSettings, keepUpMs = 0): V3[] {
  // Each quantity is predicted at its own estimated rate, no further than its uncertainty allows (estimator.reach).
  const want = Math.max(leadMs, 0) / 1000;
  // A still hand's velocity is noise, which the full keep-up would carry 100 ms or more into a visible wobble.
  const keep = Math.hypot(...st.originRate) >= T.KEEP_UP_SPEED ? Math.min(want, Math.max(keepUpMs, 0) / 1000) : 0;
  const kp = Math.max(keep, reach(st.originCov, T.Q_POS * s.responsiveness, want, T.CAP_POS_M)), kr = Math.max(keep, reach(st.rotationCov, T.Q_ROT * s.responsiveness, want, T.CAP_ROT_RAD));
  const origin = kp > 0 ? add(st.origin, mul(st.originRate, kp * certainty(st.originRate, st.originCov, T.RATE_SIGMAS))) : st.origin;
  const rot = kr > 0 ? qnorm(qmul(qexp(mul(st.rotationRate, kr * certainty(st.rotationRate, st.rotationCov, T.RATE_SIGMAS) * carried(norm(st.rotationRate), 2, 12))), st.rotation)) : st.rotation;
  const out: V3[] = Array.from({ length: 21 }, () => [0, 0, 0] as V3);
  PALM.forEach((j, i) => {
    const local = add(mul(st.learnedShape[i], s.palmRigidity), mul(st.shape[i], 1 - s.palmRigidity));
    out[j] = add(origin, qrot(rot, local));
  });
  // Unconstrained chain: filtered directions at the lengths measured now, so it still follows the tracked joints.
  FINGER_BONES.forEach((c, i) => {
    const kd = Math.max(keep, reach(st.dirCov[c], T.Q_DIR * s.responsiveness, want, T.CAP_DIR_RAD));
    const local = kd > 0 ? unit(rotateBy(mul(st.dirRates[c], kd * certainty(st.dirRates[c], st.dirCov[c], T.RATE_SIGMAS) * carried(norm(st.dirRates[c]), 2, 12)), st.dirs[c])) : st.dirs[c];
    out[c] = add(out[HAND_PARENTS[c]], mul(qrot(rot, local), st.followedLength[i]));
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
  return out;
}

/** This capture's own constrained pose (learned lengths and palm shape), anchored on the tracked wrist and not filtered. */
export function captureJoints(st: PoseState, trackedWrist: V3, s: PoseCorrectorSettings): V3[] {
  const joints = poseJoints({ ...st, origin: st.measuredOrigin, rotation: st.measuredRotation, shape: st.measuredShape, dirs: st.measuredDirs, followedLength: st.measuredLength }, 0, s);
  const shift = sub(trackedWrist, joints[0]);
  return joints.map(p => add(p, shift));
}
