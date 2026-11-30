/** Opt-in constrained hand mathematics. No live input, rendering or model dependencies. */
import { add, clamp, conjugate, distance, finitePoint, median, mul, norm, normalizeQ, rigidFit, rotate, sub, type Point, type Quaternion } from './hand-refiner-math.ts';
export type { Point, Quaternion } from './hand-refiner-math.ts';
export type HandSide = 'left' | 'right';
export type JointProvenance = 'observed' | 'corrected' | 'held';
export type FingerAngles = readonly [number, number, number, number];
export interface RefinedPose {
  readonly wrist: Point;
  readonly rotation: Quaternion;
  /** Thumb: opposition, abduction, MCP, IP. Others: spread, MCP, PIP, DIP. Radians. */
  readonly fingers: readonly FingerAngles[];
}
export interface HandAnatomy {
  /** Canonical right-hand wrist-relative bases, thumb first; metres. */
  readonly bases: readonly Point[];
  readonly segments: readonly (readonly [number, number, number])[];
}
export interface RawRefinerFrame {
  readonly joints: readonly Point[];
  readonly scores: readonly number[];
  readonly captureTimeMs: number;
  readonly handId: number;
  readonly handedness: HandSide | 'unknown';
  readonly sourceId: string;
  readonly epoch: string | number;
  readonly geometryRevision: string | number;
}
export interface RefinerOptions {
  readonly graceMs: number;
  /** Wide hard feasibility bounds only; no typical-pose penalty. Default true. */
  readonly limits?: boolean;
}
export interface CalibrationSample {
  readonly timeMs: number;
  readonly lengths: readonly number[];
  readonly bases: readonly Point[];
}
export interface RefinerState {
  readonly context: Pick<RawRefinerFrame, 'handId' | 'handedness' | 'sourceId' | 'epoch' | 'geometryRevision'>;
  readonly captureTimeMs: number;
  readonly lastPalmSupportMs: number;
  readonly supportTimeMs: readonly (number | null)[];
  readonly anatomy: HandAnatomy;
  readonly calibrated: boolean;
  readonly limits: boolean;
  readonly calibration: readonly CalibrationSample[];
  readonly pose: RefinedPose;
  readonly linearVelocity: Point;
  readonly angularVelocity: Point;
  readonly fingerVelocity: readonly FingerAngles[];
  readonly acceptedRaw: readonly (Point | null)[];
}
export type RefinerResult = {
  readonly available: true;
  readonly joints: readonly Point[];
  readonly provenance: readonly JointProvenance[];
  /** Euclidean raw-to-refined displacement, metres; null for nonfinite raw coordinates. */
  readonly residualM: readonly (number | null)[];
  readonly state: RefinerState;
} | {
  readonly available: false;
  readonly reason: 'stale-capture' | 'unsupported-palm' | 'unknown-handedness' | 'expired';
  readonly state: RefinerState | null;
};

export const HAND_PARENTS: readonly number[] = Object.freeze([-1, 0, 1, 2, 3, 0, 5, 6, 7, 0, 9, 10, 11, 0, 13, 14, 15, 0, 17, 18, 19]);
const rad = (d: number): number => d * Math.PI / 180;
/** Operational limits, not clinical claims. Thumb CMC has its own opposition frame. */
export const HAND_ANGLE_LIMITS: readonly (readonly (readonly [number, number])[])[] = Object.freeze(
  [[[-60, 130], [-75, 90], [-40, 110], [-40, 120]], ...Array.from({ length: 4 }, () => [[-45, 45], [-35, 120], [-15, 150], [-25, 120]])]
    .map(f => Object.freeze(f.map(pair => Object.freeze(pair.map(rad)) as unknown as readonly [number, number]))));

export function defaultHandAnatomy(scale = 1): HandAnatomy {
  if (!Number.isFinite(scale) || scale < 0.25 || scale > 2.5) throw new RangeError('Anatomy scale must be 0.25..2.5');
  return {
    bases: [[-.028, .022, 0], [-.026, .057, 0], [0, .063, 0], [.023, .057, 0], [.041, .044, 0]].map(p => mul(p as unknown as Point, scale)),
    segments: [[.034, .026, .022], [.040, .025, .018], [.044, .028, .020], [.041, .026, .019], [.033, .021, .017]]
      .map(s => s.map(v => v * scale) as [number, number, number]),
  };
}
export function neutralRefinerPose(): RefinedPose {
  return { wrist: [0, 0, 0], rotation: [0, 0, 0, 1], fingers: Array.from({ length: 5 }, () => [0, 0, 0, 0] as FingerAngles) };
}
export function constrainRefinerPose(pose: RefinedPose, limits = true): RefinedPose {
  if (!finitePoint(pose.wrist) || pose.fingers.length !== 5 || pose.rotation.length !== 4) throw new RangeError('Invalid pose');
  return { wrist: [...pose.wrist], rotation: normalizeQ(pose.rotation), fingers: pose.fingers.map((f, i) => {
    if (f.length !== 4 || !f.every(Number.isFinite)) throw new RangeError('Invalid finger angles');
    return f.map((v, j) => limits ? clamp(v, ...HAND_ANGLE_LIMITS[i][j]) : v) as unknown as FingerAngles;
  }) };
}
/** Canonical finger points including its base. Caller supplies already bounded angles. */
export function fingerKinematics(anatomy: HandAnatomy, finger: number, angles: FingerAngles): Point[] {
  const thumb = finger === 0;
  const yaw = thumb ? Math.atan2(.8, .6) - angles[0] : angles[0];
  let flex = angles[1], p = anatomy.bases[finger];
  const out: Point[] = [[...p]];
  for (let k = 0; k < 3; k++) {
    if (k > 0) flex += angles[k + 1];
    const c = Math.cos(flex), direction: Point = [-Math.sin(yaw) * c, Math.cos(yaw) * c, Math.sin(flex)];
    p = add(p, mul(direction, anatomy.segments[finger][k]));
    out.push(p);
  }
  return out;
}
/** 21 joints in panel metres; only this output is guaranteed fixed-length. */
export function forwardHandKinematics(pose: RefinedPose, anatomy: HandAnatomy = defaultHandAnatomy(), side: HandSide = 'right', options: Pick<RefinerOptions, 'limits'> = {}): Point[] {
  validateAnatomy(anatomy);
  const bounded = constrainRefinerPose(pose, options.limits !== false), points: Point[] = [[...bounded.wrist]];
  for (let f = 0; f < 5; f++) for (const p of fingerKinematics(anatomy, f, bounded.fingers[f])) {
    points.push(add(bounded.wrist, rotate(bounded.rotation, side === 'left' ? [-p[0], p[1], p[2]] : p)));
  }
  return points;
}
export function handBoneLengths(anatomy: HandAnatomy): number[] {
  return anatomy.bases.flatMap((b, f) => [norm(b), ...anatomy.segments[f]]);
}
const PALM = [0, 1, 5, 9, 13, 17] as const;
const mirror = (p: Point, side: HandSide): Point => side === 'left' ? [-p[0], p[1], p[2]] : p;
const zeroFingers = (): FingerAngles[] => Array.from({length:5}, () => [0,0,0,0]);

function validateFrame(frame: RawRefinerFrame, options: RefinerOptions): void {
  if (frame.joints.length !== 21 || frame.joints.some(p => !Array.isArray(p) || p.length !== 3) || frame.scores.length !== 21 ||
      frame.scores.some(s => !Number.isFinite(s) || s < 0 || s > 1) || !Number.isFinite(frame.captureTimeMs) ||
      !Number.isSafeInteger(frame.handId) || !['left','right','unknown'].includes(frame.handedness) || typeof frame.sourceId !== 'string' ||
      ![frame.epoch, frame.geometryRevision].every(v => typeof v === 'string' || typeof v === 'number' && Number.isFinite(v)) ||
      !Number.isFinite(options.graceMs) || options.graceMs < 0 || options.graceMs > 400 ||
      options.limits !== undefined && typeof options.limits !== 'boolean') throw new RangeError('Invalid refinement frame or options');
}
function sameContext(a: RefinerState['context'], b: RawRefinerFrame): boolean {
  return a.handId === b.handId && a.handedness === b.handedness && a.sourceId === b.sourceId && a.epoch === b.epoch && a.geometryRevision === b.geometryRevision;
}
function measuredLengths(frame: RawRefinerFrame): number[] {
  return HAND_PARENTS.slice(1).map((p,i) => distance(frame.joints[p],frame.joints[i+1]));
}
function seededAnatomy(frame: RawRefinerFrame): HandAnatomy {
  const defaults = defaultHandAnatomy(), lengths = handBoneLengths(defaults);
  const ratios = measuredLengths(frame).flatMap((l,i) => frame.scores[i+1] >= .5 && frame.scores[HAND_PARENTS[i+1]] >= .5 &&
    Number.isFinite(l) && l > .005 && l < .2 ? [l/lengths[i]] : []);
  return defaultHandAnatomy(ratios.length >= 8 ? clamp(median(ratios),.25,2.5) : 1);
}
function lengthWeights(frame: RawRefinerFrame, anatomy: HandAnatomy, calibrated: boolean): number[] {
  const expected = handBoneLengths(anatomy), adjacent: number[][] = Array.from({length:21}, () => []);
  for (let j=1;j<21;j++) {
    const p = HAND_PARENTS[j];
    if (frame.scores[j] <= 0 || frame.scores[p] <= 0 || !finitePoint(frame.joints[j]) || !finitePoint(frame.joints[p])) continue;
    const e = Math.abs(distance(frame.joints[j],frame.joints[p])/expected[j-1]-1);
    adjacent[j].push(e); adjacent[p].push(e);
  }
  return frame.scores.map((s,j) => {
    if (!finitePoint(frame.joints[j]) || s <= 0) return 0;
    // A bad child must not condemn a proximal joint whose own bone remains coherent.
    const error = adjacent[j].length ? Math.min(...adjacent[j]) : 0;
    if (error > (calibrated ? .65 : 1)) return 0;
    return s / (1 + (error/(calibrated ? .18 : .35))**4);
  });
}
function palmFit(frame: RawRefinerFrame, anatomy: HandAnatomy, weights: readonly number[], side: HandSide) {
  if (weights[0] < .05 || PALM.slice(1).filter(j => weights[j] >= .05).length < 3) return null;
  const source: Point[] = [[0,0,0], ...anatomy.bases.map(p => mirror(p,side))];
  return rigidFit(source, PALM.map(j => frame.joints[j]), PALM.map(j => weights[j]));
}
function trustWeights(frame: RawRefinerFrame, anatomy: HandAnatomy, previous: RefinerState | null, pose: RefinedPose, options: RefinerOptions): number[] {
  const weights = lengthWeights(frame,anatomy,previous?.calibrated ?? false);
  if (!previous) return weights;
  const dt = Math.max(0,frame.captureTimeMs-previous.captureTimeMs)/1000;
  const motion = frame.joints.map((p,j) => {
    const old = previous.acceptedRaw[j];
    if (!old || weights[j] <= 0) return null;
    const local = rotate(conjugate(previous.pose.rotation),sub(old,previous.pose.wrist));
    return distance(p,add(pose.wrist,rotate(pose.rotation,local)));
  });
  const predicted = forwardHandKinematics(pose,anatomy,frame.handedness as HandSide,options);
  return weights.map((w,j) => {
    if (!w) return 0;
    const neighbors = HAND_PARENTS.flatMap((p,k) => p === j ? [k] : []).concat(j ? [HAND_PARENTS[j]] : []);
    const near = neighbors.flatMap(k => motion[k] === null ? [] : [motion[k]!]);
    if (motion[j] !== null && motion[j]! > .035 + .5*dt && near.length && median(near) < motion[j]!*.35) return 0;
    const predictionFactor = Math.max(.25,1/(1+(distance(frame.joints[j],predicted[j])/.06)**2));
    const age = previous.supportTimeMs[j] === null ? 0 : frame.captureTimeMs-previous.supportTimeMs[j]!;
    return w * predictionFactor * Math.max(.3,1/(1+Math.max(0,age-50)/400));
  });
}
function calibrate(frame: RawRefinerFrame, anatomy: HandAnatomy, previous: RefinerState | null, pose: RefinedPose, weights: readonly number[], side: HandSide): { anatomy: HandAnatomy; calibrated: boolean; calibration: readonly CalibrationSample[] } {
  if (previous?.calibrated) return {anatomy,calibrated:true,calibration:[]};
  const lengths = measuredLengths(frame), baseLengths = handBoneLengths(defaultHandAnatomy());
  const eligible = frame.scores.every((s,j) => s >= .5 && weights[j] >= .05 && finitePoint(frame.joints[j])) &&
    lengths.every((l,i) => l >= baseLengths[i]*.2 && l <= baseLengths[i]*3);
  if (!eligible) return {anatomy,calibrated:false,calibration:[]};
  const bases = PALM.slice(1).map(j => mirror(rotate(conjugate(pose.rotation),sub(frame.joints[j],frame.joints[0])),side));
  const sample = {timeMs:frame.captureTimeMs,lengths,bases};
  let window = [...(previous?.calibration ?? []),sample].slice(-32);
  const center = lengths.map((_,j) => median(window.map(s => s.lengths[j])));
  // A single large dimension discontinuity starts a new window instead of hiding in a median.
  if (lengths.some((l,j) => Math.abs(l/center[j]-1) > .08)) window = [sample];
  if (window.length < 12 || frame.captureTimeMs-window[0].timeMs < 500) return {anatomy,calibrated:false,calibration:window};
  if (center.some((m,j) => median(window.map(s => Math.abs(s.lengths[j]-m)))/m > .015)) return {anatomy,calibrated:false,calibration:window};
  const acceptedBases = bases.map((_,f) => {
    const v = [0,1,2].map(k => median(window.map(s => s.bases[f][k]))) as unknown as Point;
    return mul(v,center[f*4]/norm(v));
  });
  if (acceptedBases.some(b => !finitePoint(b))) return {anatomy,calibrated:false,calibration:[]};
  return {anatomy:{bases:acceptedBases,segments:bases.map((_,f) => center.slice(f*4+1,f*4+4) as [number,number,number])},calibrated:true,calibration:[]};
}

/** Pure causal transition. An unavailable result never contains a reusable pose. */
export function refineHandStep(frame: RawRefinerFrame, previousState: RefinerState | null, options: RefinerOptions): RefinerResult {
  validateFrame(frame,options);
  const limits = options.limits !== false;
  let previous = previousState && sameContext(previousState.context,frame) && previousState.limits === limits ? previousState : null;
  if (frame.handedness === 'unknown') return {available:false,reason:'unknown-handedness',state:null};
  if (previous && frame.captureTimeMs <= previous.captureTimeMs) return {available:false,reason:'stale-capture',state:previous};
  if (previous && frame.captureTimeMs-previous.captureTimeMs > Math.max(options.graceMs,50)) previous = null;
  const side = frame.handedness;
  let anatomy = previous?.anatomy ?? seededAnatomy(frame);
  let weights = lengthWeights(frame,anatomy,previous?.calibrated ?? false);
  let palm = palmFit(frame,anatomy,weights,side);
  let pose: RefinedPose = {...(previous?.pose ?? neutralRefinerPose()), ...(palm ? {wrist:palm.translation,rotation:palm.rotation} : {})};
  weights = trustWeights(frame,anatomy,previous,pose,options);
  palm = palmFit(frame,anatomy,weights,side);
  if (!palm && (!previous || frame.captureTimeMs-previous.lastPalmSupportMs >= options.graceMs)) {
    return {available:false,reason:previousState ? 'expired' : 'unsupported-palm',state:null};
  }
  if (palm) pose = {...pose,wrist:palm.translation,rotation:palm.rotation};
  else { pose = previous!.pose; weights = Array(21).fill(0); }
  const calibrated = palm ? calibrate(frame,anatomy,previous,pose,weights,side) : {anatomy,calibrated:previous!.calibrated,calibration:[]};
  anatomy = calibrated.anatomy;
  const joints = forwardHandKinematics(pose,anatomy,side,options);
  const residualM = frame.joints.map((p,j) => finitePoint(p) ? distance(p,joints[j]) : null);
  const accepted = weights.map(w => w >= .05);
  const state: RefinerState = {
    context:{handId:frame.handId,handedness:side,sourceId:frame.sourceId,epoch:frame.epoch,geometryRevision:frame.geometryRevision},
    captureTimeMs:frame.captureTimeMs,lastPalmSupportMs:palm ? frame.captureTimeMs : previous!.lastPalmSupportMs,
    supportTimeMs:accepted.map((ok,j) => ok ? frame.captureTimeMs : previous?.supportTimeMs[j] ?? null),
    ...calibrated,limits,pose,linearVelocity:[0,0,0],angularVelocity:[0,0,0],fingerVelocity:zeroFingers(),
    acceptedRaw:frame.joints.map((p,j) => accepted[j] ? [...p] as Point : previous?.acceptedRaw[j] ? [...previous.acceptedRaw[j]!] as Point : null),
  };
  return {available:true,joints,residualM,provenance:accepted.map((ok,j) => !ok ? 'held' : residualM[j]! > .002 ? 'corrected' : 'observed'),state};
}

function validateAnatomy(a: HandAnatomy): void {
  if (a.bases.length !== 5 || a.segments.length !== 5 || a.bases.some(b => !finitePoint(b) || norm(b) < 1e-6) ||
      a.segments.some(s => s.length !== 3 || s.some(n => !Number.isFinite(n) || n <= 0))) throw new RangeError('Invalid hand anatomy');
}
