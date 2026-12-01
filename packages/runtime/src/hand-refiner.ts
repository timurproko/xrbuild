/** Opt-in constrained hand mathematics. No live input, rendering or model dependencies. */
import { add, clamp, conjugate, cross, distance, dot, finitePoint, fromRotationVector, median, mul, norm, normalizeQ, product, rigidFit, rotate, rotationVector, solveSmall, sub, type Point, type Quaternion } from './hand-refiner-math.ts';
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
  /** Shared deterministic DLS iteration allowance; retries stay bounded at three. Default 60, range 0..120. */
  readonly maxIterations?: number;
  /** Scalar whitening before Huber. Fixed mode is the original 8 mm knee. Default adaptive. */
  readonly noiseModel?: 'adaptive' | 'fixed-8mm';
  /** Wide hard feasibility bounds only; no typical-pose penalty. Default true. */
  readonly limits?: boolean;
  /** Previous palm-local articulation penalty, separate from motion prediction. Default true. */
  readonly articulationContinuity?: boolean;
  /** @deprecated Alias used only when articulationContinuity is absent. */
  readonly shapeConsistency?: boolean;
  /** Pull toward the motion-predicted previous pose. Default true. */
  readonly temporalPrior?: boolean;
}
export type SolverStatus = 'converged' | 'stalled' | 'budget-exhausted' | 'insufficient-measurements';
export interface FingerSolveDiagnostics {
  readonly finger: number;
  readonly candidate: 'tracking' | 'recovery';
  readonly status: SolverStatus;
  readonly iterations: number;
  readonly rejectedSteps: number;
  readonly acceptedCosts: readonly number[];
  readonly finalDamping: number;
  readonly maxDamping: number;
}
interface SolverWork { remaining: number; readonly budget: number; readonly fits: FingerSolveDiagnostics[]; readonly noise: readonly number[] }
export type ConsistencyFlag = 'missing' | 'nonfinite' | 'length-inconsistent' | 'isolated-jump' | 'prediction-disagreement' | 'palm-insufficient';
export interface JointRefinementDiagnostics {
  readonly providerScore: number;
  readonly noiseScaleM: number;
  readonly consistencyFlags: readonly ConsistencyFlag[];
  readonly normalizedResidual: number | null;
  readonly robustWeight: number;
  readonly supported: boolean;
  readonly observationAgeMs: number | null;
}
interface NoiseSample { readonly local: Point; readonly model: Point; readonly timeMs: number }
export interface RecoveryDiagnostics {
  readonly fingers: readonly boolean[];
  readonly palm: boolean;
  readonly motion: 'coherent' | 'local' | 'steady';
  /** Same current-measurement objective for tracking and recovery, never prior cost. */
  readonly scores: readonly (readonly [number, number] | null)[];
}
export interface CalibrationSample {
  readonly timeMs: number;
  readonly lengths: readonly (number | null)[];
  readonly bases: readonly (Point | null)[];
  readonly quality: readonly number[];
}
export interface AnatomyUpdate {
  readonly dimension: number;
  readonly kind: 'seed' | 'calibration' | 'reestimate';
  readonly oldLengthM: number;
  readonly newLengthM: number;
  readonly oldBase: Point | null;
  readonly newBase: Point | null;
  /** Radial estimate is held while a separately admitted direction update is applied. */
  readonly directionOnly: boolean;
  readonly measuredTargetLengthM: number;
  /** Accepted target can differ from the measurement and this event's bounded newLengthM. */
  readonly targetLengthM: number;
  readonly shrinkBaselineQuality: number | null;
  readonly evidenceCount: number;
  readonly evidenceSpanMs: number;
  readonly quality: number;
}
export interface CalibrationShrinkTarget {
  readonly lengthM: number;
  readonly baselineQuality: number;
  readonly evidenceQuality: number;
}
export type CalibrationStage = 'fallback' | 'seeded' | 'calibrated';
export interface CalibrationDiagnostics {
  readonly revision: number;
  /** Null unless this capture accepted an update; never an observation timestamp. */
  readonly updateCaptureTimeMs: number | null;
  readonly seededDimensions: readonly number[];
  readonly calibratedDimensions: readonly number[];
  readonly changedDimensions: readonly number[];
  readonly stages: readonly CalibrationStage[];
  readonly sampleCounts: readonly number[];
  readonly admittedDimensions: readonly boolean[];
  readonly updates: readonly AnatomyUpdate[];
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
  readonly anatomyRevision: number;
  readonly calibrationStages: readonly CalibrationStage[];
  readonly calibrationUpdatedMs: readonly (number | null)[];
  /** Last radial acceptance quality; direction-only updates cannot promote this baseline. */
  readonly calibrationQuality: readonly number[];
  readonly calibrationHighWaterM: readonly number[];
  /** Authorization for remaining bounded steps, not reusable measurement evidence. */
  readonly calibrationShrinkTargets: readonly (CalibrationShrinkTarget | null)[];
  /** Independent raw-consistency reference; never calibration measurement evidence. */
  readonly calibrationRaw: readonly (Point | null)[];
  readonly pose: RefinedPose;
  readonly linearVelocity: Point;
  readonly angularVelocity: Point;
  readonly fingerVelocity: readonly FingerAngles[];
  readonly acceptedRaw: readonly (Point | null)[];
  readonly disagreementSinceMs: readonly (number | null)[];
  readonly supportedFingers: readonly FingerAngles[];
  readonly fingerSupportTimeMs: readonly (readonly (number | null)[])[];
  readonly noiseHistory: readonly (readonly number[])[];
  readonly noiseSamples: readonly (readonly NoiseSample[])[];
}
export type RefinerResult = {
  readonly available: true;
  readonly joints: readonly Point[];
  readonly provenance: readonly JointProvenance[];
  /** Euclidean raw-to-refined displacement, metres; null for nonfinite raw coordinates. */
  readonly residualM: readonly (number | null)[];
  readonly recovery: RecoveryDiagnostics;
  readonly calibrationDiagnostics: CalibrationDiagnostics;
  readonly observationAgeMs: readonly (number | null)[];
  readonly diagnostics: readonly JointRefinementDiagnostics[];
  /** Dimensionless rigid temporal error: translation / 20 mm, shortest relative rotation / .25 rad. */
  readonly temporalResidual: readonly number[];
  readonly status: SolverStatus;
  readonly solver: { readonly budget: number; readonly usedIterations: number; readonly fits: readonly FingerSolveDiagnostics[] };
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
/** Relative rigid temporal residual, with explicit independent metre/radian scales. */
export function refinerTemporalResidual(pose:RefinedPose,prediction:RefinedPose,translationScaleM=.02,rotationScaleRad=.25): readonly number[] {
  if(!Number.isFinite(translationScaleM) || translationScaleM<=0 || !Number.isFinite(rotationScaleRad) || rotationScaleRad<=0) throw new RangeError('Invalid prior scales');
  return [...mul(sub(pose.wrist,prediction.wrist),1/translationScaleM),
    ...mul(rotationVector(product(normalizeQ(pose.rotation),conjugate(normalizeQ(prediction.rotation)))),1/rotationScaleRad)];
}
/** Canonical finger points including its base. Caller supplies already bounded angles. */
export function fingerKinematics(anatomy: HandAnatomy, finger: number, angles: FingerAngles): Point[] {
  const thumb = finger === 0;
  const yaw = thumb ? Math.atan2(.8, .6) - angles[0] : angles[0];
  let flex = angles[1], p = anatomy.bases[finger];
  const out: Point[] = [[...p]];
  for (let k = 0; k < 3; k++) {
    if (k > 0) flex += angles[k + 1];
    const c = Math.cos(flex), direction: Point = [-Math.sin(yaw) * c, Math.cos(yaw) * c, -Math.sin(flex)];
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
      (options.noiseModel !== undefined && !['adaptive','fixed-8mm'].includes(options.noiseModel)) ||
      (options.maxIterations !== undefined && (!Number.isSafeInteger(options.maxIterations) || options.maxIterations < 0 || options.maxIterations > 120)) ||
      [options.limits,options.articulationContinuity,options.shapeConsistency,options.temporalPrior].some(v => v !== undefined && typeof v !== 'boolean')) throw new RangeError('Invalid refinement frame or options');
}
function sameContext(a: RefinerState['context'], b: RawRefinerFrame): boolean {
  return a.handId === b.handId && a.handedness === b.handedness && a.sourceId === b.sourceId && a.epoch === b.epoch && a.geometryRevision === b.geometryRevision;
}
function measuredLengths(frame: RawRefinerFrame): number[] {
  return HAND_PARENTS.slice(1).map((p,i) => distance(frame.joints[p],frame.joints[i+1]));
}
function seededAnatomy(frame: RawRefinerFrame): HandAnatomy {
  const defaults = defaultHandAnatomy(), lengths = measuredLengths(frame), ratios:number[]=[];
  const supported=(j:number):boolean=>frame.scores[j]>=.5 && finitePoint(frame.joints[j]);
  const palm:Point[]=[[0,0,0],...defaults.bases];
  // Long dimensions have less relative noise than single short distal segments.
  for(let a=0;a<PALM.length;a++) for(let b=a+1;b<PALM.length;b++) {
    const expected=distance(palm[a],palm[b]), actual=distance(frame.joints[PALM[a]],frame.joints[PALM[b]]);
    if(expected>=.04 && supported(PALM[a]) && supported(PALM[b]) && actual>.008 && actual<.4) ratios.push(actual/expected);
  }
  for(let f=0;f<5;f++) if([0,1,2,3].every(k=>supported(1+f*4+k))) {
    const actual=lengths.slice(f*4+1,f*4+4).reduce((s,l)=>s+l,0), expected=defaults.segments[f].reduce((s,l)=>s+l,0);
    if(actual>.015 && actual<.5) ratios.push(actual/expected);
  }
  const scale=median(ratios), uncertainty=1.5*median(ratios.map(r=>Math.abs(r-scale)));
  // Do not freeze a noisy single-frame scale shift that is smaller than its dimension disagreement.
  return defaultHandAnatomy(ratios.length>=5 && Math.abs(scale-1)>uncertainty ? clamp(scale,.25,2.5) : 1);
}
function lengthWeights(frame: RawRefinerFrame, anatomy: HandAnatomy, calibrated: boolean, excluded: readonly boolean[] = []): number[] {
  const expected = handBoneLengths(anatomy), adjacent: number[][] = Array.from({length:21}, () => []);
  for (let j=1;j<21;j++) {
    const p = HAND_PARENTS[j];
    if (excluded[j] || excluded[p] || frame.scores[j] <= 0 || frame.scores[p] <= 0 || !finitePoint(frame.joints[j]) || !finitePoint(frame.joints[p])) continue;
    const e = Math.abs(distance(frame.joints[j],frame.joints[p])/expected[j-1]-1);
    adjacent[j].push(e); adjacent[p].push(e);
  }
  return frame.scores.map((s,j) => {
    if (excluded[j] || !finitePoint(frame.joints[j]) || s <= 0) return 0;
    // A bad child must not condemn a proximal joint whose own bone remains coherent.
    const error = adjacent[j].length ? Math.min(...adjacent[j]) : 0;
    if (error > (calibrated ? .65 : 1)) return 0;
    return s / (1 + (error/(calibrated ? .18 : .35))**4);
  });
}
function palmFit(frame: RawRefinerFrame, anatomy: HandAnatomy, weights: readonly number[], side: HandSide, noise:readonly number[]) {
  if (weights[0] < .05 || PALM.slice(1).filter(j => weights[j] >= .05).length < 3) return null;
  const source: Point[] = [[0,0,0], ...anatomy.bases.map(p => mirror(p,side))], targets = PALM.map(j => frame.joints[j]);
  let robust = PALM.map(j => weights[j]*(.004/noise[j])**2), fit = rigidFit(source,targets,robust);
  for (let i=0;i<3 && fit;i++) {
    const current=fit;
    robust=PALM.map((j,k) => weights[j]*robustInfluence(distance(add(current.translation,rotate(current.rotation,source[k])),targets[k]),noise[j]));
    fit=rigidFit(source,targets,robust);
  }
  return fit;
}
function trustWeights(frame: RawRefinerFrame, anatomy: HandAnatomy, previous: RefinerState | null, pose: RefinedPose, options: RefinerOptions): { weights:number[]; isolated:boolean[] } {
  if (!previous) return {weights:lengthWeights(frame,anatomy,false),isolated:Array(21).fill(false)};
  const dt = Math.max(0,frame.captureTimeMs-previous.captureTimeMs)/1000;
  const motion = frame.joints.map((p,j) => {
    const old = previous.acceptedRaw[j];
    if (!old || frame.scores[j] <= 0 || !finitePoint(p) || previous.supportTimeMs[j] !== previous.captureTimeMs) return null;
    const local = rotate(conjugate(previous.pose.rotation),sub(old,previous.pose.wrist));
    return distance(p,add(pose.wrist,rotate(pose.rotation,local)));
  });
  const excluded=motion.map((m,j)=>{
    const neighbors=HAND_PARENTS.flatMap((p,k)=>p===j ? [k] : []).concat(j ? [HAND_PARENTS[j]] : []);
    const near=neighbors.flatMap(k=>motion[k]===null ? [] : [motion[k]!]);
    return m!==null && m>.025+.25*dt && near.length>0 && median(near)<m*.5;
  });
  // Once an isolated bad joint is identified, its incident edges are not evidence against good neighbours.
  const weights=lengthWeights(frame,anatomy,previous.calibrated,excluded);
  const predicted = forwardHandKinematics(pose,anatomy,frame.handedness as HandSide,options);
  return {isolated:excluded,weights:weights.map((w,j) => {
    if (!w) return 0;
    const predictionFactor = Math.max(.25,1/(1+(distance(frame.joints[j],predicted[j])/.06)**2));
    const age = previous.supportTimeMs[j] === null ? 0 : frame.captureTimeMs-previous.supportTimeMs[j]!;
    return w * predictionFactor * Math.max(.3,1/(1+Math.max(0,age-50)/400));
  })};
}
/** Raw palm coordinates, independent of the possibly undersized template/fit. */
function observedBases(frame:RawRefinerFrame, side:HandSide): (Point|null)[] {
  const supported=(j:number)=>frame.scores[j]>=.35 && finitePoint(frame.joints[j]);
  const anchors=[5,9,13,17].filter(supported);
  if(!supported(0) || anchors.length<3) return Array(5).fill(null);
  const origin=frame.joints[0];
  const forward=supported(9) ? sub(frame.joints[9],origin) : mul(anchors.reduce<Point>((s,j)=>add(s,sub(frame.joints[j],origin)),[0,0,0]),1/anchors.length);
  const lateral=mul(sub(frame.joints[anchors.at(-1)!],frame.joints[anchors[0]]),side==='left' ? -1 : 1);
  if(norm(forward)<.008) return Array(5).fill(null);
  const y=mul(forward,1/norm(forward)), across=sub(lateral,mul(y,dot(lateral,y)));
  if(norm(across)<.008 || norm(across)/norm(forward)<.08) return Array(5).fill(null);
  const x=mul(across,1/norm(across)), z=cross(x,y);
  return PALM.slice(1).map(j=>{
    if(!supported(j)) return null;
    const v=sub(frame.joints[j],origin);
    return mirror([dot(v,x),dot(v,y),dot(v,z)],side);
  });
}
/** Independent raw-to-raw consistency: a wrong active length must not veto relearning. */
function calibrationAdmission(frame:RawRefinerFrame, previous:RefinerState|null) {
  const supported=(j:number)=>frame.scores[j]>=.35 && finitePoint(frame.joints[j]);
  const old=previous?.calibrationRaw;
  const source=PALM.map(j=>old?.[j] ?? [0,0,0] as Point), target=PALM.map(j=>frame.joints[j]);
  let weights=PALM.map(j=>old?.[j] && supported(j) ? frame.scores[j] : 0);
  let fit=old ? rigidFit(source,target,weights) : null;
  for(let k=0;k<3 && fit;k++) {
    const current=fit;
    weights=PALM.map((j,i)=>old?.[j] && supported(j) ? frame.scores[j]*Math.min(1,.008/Math.max(1e-12,distance(target[i],add(current.translation,rotate(current.rotation,source[i]))))) : 0);
    fit=rigidFit(source,target,weights);
  }
  const transport=(p:Point)=>fit ? add(fit.translation,rotate(fit.rotation,p)) : p;
  const motion=frame.joints.map((p,j)=>fit && old?.[j] && supported(j) ? distance(p,transport(old[j]!)) : null);
  const limit=.025+.25*Math.max(0,frame.captureTimeMs-(previous?.captureTimeMs ?? frame.captureTimeMs))/1000;
  const rejected=motion.map((m,j)=>{
    const neighbors=HAND_PARENTS.flatMap((p,k)=>p===j ? [k] : []).concat(j ? [HAND_PARENTS[j]] : []);
    const near=neighbors.flatMap(k=>motion[k]===null ? [] : [motion[k]!]);
    return m!==null && m>limit && near.length>0 && median(near)<m*.5;
  });
  const palmMotion=PALM.flatMap(j=>motion[j]===null ? [] : [motion[j]!]);
  for(let f=0;f<5;f++) if(motion[1+4*f]!==null && motion[1+4*f]!>limit && median(palmMotion)<.015)
    for(let k=0;k<4;k++) rejected[1+4*f+k]=true;
  const raw=frame.joints.map((p,j):Point|null=>!supported(j) ? null : rejected[j] ? old?.[j] ? transport(old[j]!) : null : [...p] as Point);
  return {supported:(j:number)=>supported(j) && !rejected[j],raw};
}
function calibrate(frame: RawRefinerFrame, anatomy: HandAnatomy, previous: RefinerState | null, side: HandSide) {
  const stages:CalibrationStage[]=[...(previous?.calibrationStages ?? Array(20).fill('fallback'))];
  const updated=[...(previous?.calibrationUpdatedMs ?? Array(20).fill(null))];
  const quality=[...(previous?.calibrationQuality ?? Array(20).fill(0))];
  const highWater=[...(previous?.calibrationHighWaterM ?? Array(20).fill(0))];
  const shrinkTargets=[...(previous?.calibrationShrinkTargets ?? Array(20).fill(null))];
  const revision=previous?.anatomyRevision ?? 0;
  const seededDimensions:number[]=[], calibratedDimensions:number[]=[], changedDimensions:number[]=[], updates:AnatomyUpdate[]=[];
  const sampleCounts=Array(20).fill(0), admission=calibrationAdmission(frame,previous);
  const bases=observedBases({...frame,scores:frame.scores.map((s,j)=>admission.supported(j) ? s : 0)},side);
  // Absolute garbage bounds only, not template proportions or preferred hand anatomy.
  const lengths=measuredLengths(frame).map((l,i)=>admission.supported(i+1) && admission.supported(HAND_PARENTS[i+1]) && l>=.003 && l<=.4 && (i%4!==0 || bases[i/4]!==null) ? l : null);
  const sampleQuality=lengths.map((l,i)=>l===null ? 0 : Math.min(frame.scores[i+1],frame.scores[HAND_PARENTS[i+1]]));
  const prior=(previous?.calibration ?? []).filter(s=>frame.captureTimeMs-s.timeMs<=600);
  const window=prior.length && frame.captureTimeMs-prior.at(-1)!.timeMs<8 ? prior : [...prior,{timeMs:frame.captureTimeMs,lengths,bases,quality:sampleQuality}].slice(-64);
  const activeLengths=handBoneLengths(anatomy), nextBases=[...anatomy.bases];
  const nextSegments=anatomy.segments.map(s=>[...s] as [number,number,number]);
  const quantile=(values:number[],p:number)=>[...values].sort((a,b)=>a-b)[Math.min(values.length-1,Math.floor(values.length*p))];
  for(let i=0;i<20;i++) {
    const recovery=stages[i]==='calibrated', last=updated[i];
    let samples=window.filter(s=>s.lengths[i]!==null && (!recovery || last===null || s.timeMs>last));
    if(recovery && samples.length) {
      // Best-support band, then robust upper inlier quartile: no single longest sample.
      const best=quantile(samples.map(s=>s.quality[i]),.75);
      samples=samples.filter(s=>s.quality[i]>=Math.max(.35,best-.1));
    }
    sampleCounts[i]=samples.length;
    if(samples.length<4 || lengths[i]===null) continue;
    const values=samples.map(s=>s.lengths[i]!), medianLength=median(values), deviation=median(values.map(v=>Math.abs(v-medianLength)));
    const span=frame.captureTimeMs-samples[0].timeMs;
    const final=samples.length>=8 && span>=150;
    const gate=final ? Math.max(.001,medianLength*.03) : Math.max(.002,medianLength*.08);
    const inliers=samples.filter(s=>Math.abs(s.lengths[i]!-medianLength)<=gate*3);
    const evidenceSpan=inliers.length ? inliers.at(-1)!.timeMs-inliers[0].timeMs : 0;
    if(evidenceSpan<(recovery ? 250 : final ? 150 : 50) || deviation>gate || inliers.length<samples.length*.75 || inliers.length<(recovery || final ? 8 : 4) || Math.abs(lengths[i]!-medianLength)>gate*3) continue;
    if(recovery && (samples.length<8 || span<250 || last!==null && frame.captureTimeMs-last<1000 ||
      inliers.some((s,k)=>k>0 && s.timeMs-inliers[k-1].timeMs>150) || frame.captureTimeMs-inliers.at(-1)!.timeMs>75)) continue;
    if(!recovery && (!final && stages[i]==='seeded' || last!==null && frame.captureTimeMs-last<100)) continue;
    const evidenceQuality=median(inliers.map(s=>s.quality[i]));
    let target=recovery ? quantile(inliers.map(s=>s.lengths[i]!),.75) : medianLength;
    const measuredTarget=target;
    const oldLength=activeLengths[i], pending=shrinkTargets[i];
    // Continue only the same authorized target with fresh consistent evidence at comparable quality.
    // Do not demand another confidence improvement for each bounded step toward it.
    const continuingShrink=recovery && pending!==null && pending.lengthM<oldLength-1e-12 &&
      Math.abs(medianLength-pending.lengthM)<=gate && Math.abs(target-pending.lengthM)<=gate &&
      evidenceQuality>=pending.evidenceQuality-.05;
    if(continuingShrink) target=pending!.lengthM;
    const shrinkBaseline=continuingShrink ? pending!.baselineQuality : quality[i];
    let base:Point|null=null;
    if(i%4===0) {
      const vectors=inliers.map(s=>s.bases[i/4]!);
      base=[0,1,2].map(k=>median(vectors.map(v=>v[k]))) as unknown as Point;
      if(norm(base)<.003 || median(vectors.map(v=>distance(v,base!)))>gate*2) continue;
      base=mul(base,target/norm(base));
    }
    // Scalar size and palm direction are independent: compare directions at the old radius
    // so the upper length quartile cannot manufacture vector disagreement from noise.
    const trigger=Math.max(.002,oldLength*.08);
    let vectorDisagrees=false;
    if(recovery && base) {
      const oldBase=nextBases[i/4], delta=sub(mul(base,oldLength/norm(base)),oldBase), magnitude=norm(delta);
      if(magnitude>=trigger) {
        const direction=mul(delta,1/magnitude);
        const consistent=inliers.filter(s=>{
          const observed=s.bases[i/4]!;
          return dot(sub(mul(observed,oldLength/norm(observed)),oldBase),direction)>=trigger;
        });
        vectorDisagrees=consistent.length>=inliers.length*.75;
      }
    }
    // Noise's upper tail alone is not a persistent size discrepancy. A previously authorized
    // bounded shrink may finish inside this initial-trigger deadband, but still needs all gates.
    if(recovery && !continuingShrink && !vectorDisagrees && Math.abs(medianLength-oldLength)<trigger) continue;
    let shrink=target<oldLength-1e-12, directionOnly=false;
    const radialRejected=shrink && (highWater[i]>target+1e-12 ||
      recovery && (inliers.length<12 || evidenceSpan<500 || evidenceQuality<.65 || evidenceQuality<shrinkBaseline+.1));
    if(radialRejected) {
      if(!recovery || !base || !vectorDisagrees) continue;
      // A radius veto must not veto an independently supported direction. Hold the active
      // radius exactly; do not lower its high-water protection or borrow shrink permission.
      directionOnly=true;target=oldLength;shrink=false;
      base=mul(base,oldLength/norm(base));
    }
    const step=recovery ? .25 : .5;
    let nextLength=clamp(target,oldLength*(1-step),oldLength*(1+step));
    if(base) {
      const oldBase=nextBases[i/4], direction=mul(base,1/norm(base));
      let fraction=Math.min(1,oldLength*step/Math.max(1e-12,distance(oldBase,base)));
      let candidate:Point=oldBase;
      for(let retry=0;retry<12;retry++) {
        const v=add(mul(oldBase,1-fraction),mul(direction,oldLength*fraction));
        const length=oldLength+(nextLength-oldLength)*fraction;
        candidate=mul(v,length/norm(v));
        if(distance(candidate,oldBase)<=oldLength*step+1e-12) break;
        fraction*=.5;
      }
      base=candidate;nextLength=norm(base);
    }
    const changed=Math.abs(oldLength-nextLength)>1e-12 || base!==null && distance(base,nextBases[i/4])>1e-12;
    updates.push({dimension:i,kind:recovery ? 'reestimate' : final ? 'calibration' : 'seed',oldLengthM:oldLength,newLengthM:nextLength,
      oldBase:base ? nextBases[i/4] : null,newBase:base,directionOnly,measuredTargetLengthM:measuredTarget,targetLengthM:target,shrinkBaselineQuality:recovery && shrink ? shrinkBaseline : null,evidenceCount:inliers.length,evidenceSpanMs:evidenceSpan,quality:evidenceQuality});
    if(changed) {
      changedDimensions.push(i);
      if(base) nextBases[i/4]=base; else nextSegments[Math.floor(i/4)][i%4-1]=nextLength;
    }
    if(!directionOnly) {
      shrinkTargets[i]=recovery && shrink && nextLength>target+1e-12 ?
        {lengthM:target,baselineQuality:shrinkBaseline,evidenceQuality:continuingShrink ? Math.max(pending!.evidenceQuality,evidenceQuality) : evidenceQuality} : null;
      quality[i]=evidenceQuality;
      if(evidenceQuality>=.65 && final) highWater[i]=Math.max(highWater[i],target);
    }
    updated[i]=frame.captureTimeMs;
    stages[i]=final ? 'calibrated' : 'seeded';
    if(!recovery) (final ? calibratedDimensions : seededDimensions).push(i);
  }
  const nextRevision=revision+(changedDimensions.length ? 1 : 0);
  const calibrationDiagnostics:CalibrationDiagnostics={revision:nextRevision,updateCaptureTimeMs:seededDimensions.length || calibratedDimensions.length || changedDimensions.length ? frame.captureTimeMs : null,
    seededDimensions,calibratedDimensions,changedDimensions,stages,sampleCounts,admittedDimensions:lengths.map(l=>l!==null),updates};
  return {anatomy:changedDimensions.length ? {bases:nextBases,segments:nextSegments} : anatomy,calibrated:stages.every(s=>s==='calibrated'),
    calibration:window,anatomyRevision:nextRevision,calibrationStages:stages,calibrationUpdatedMs:updated,
    calibrationQuality:quality,calibrationHighWaterM:highWater,calibrationShrinkTargets:shrinkTargets,calibrationRaw:admission.raw,calibrationDiagnostics};
}

function boundedVector(v: Point, maximum: number): Point { return mul(v,Math.min(1,maximum/Math.max(1e-12,norm(v)))); }
/** Apply each articulation's own deadline, optionally extrapolating only still-supported parameters. */
function parameterSupported(weights:readonly number[],f:number,k:number):boolean {
  const base=1+f*4, segment=Math.max(1,k);
  return weights[base+segment-1]>=.05 && weights[base+segment]>=.05;
}
function retainedFingers(previous: RefinerState, frame: RawRefinerFrame, options: RefinerOptions, predictionSeconds = 0): FingerAngles[] {
  return previous.pose.fingers.map((a,f) => a.map((v,k) => {
    const last=previous.fingerSupportTimeMs[f][k];
    if (last === null || frame.captureTimeMs-last >= options.graceMs) return 0;
    return parameterSupported(frame.scores,f,k) ? v+previous.fingerVelocity[f][k]*predictionSeconds : previous.supportedFingers[f][k];
  }) as unknown as FingerAngles);
}
function predictPose(previous: RefinerState, frame: RawRefinerFrame, options: RefinerOptions): RefinedPose {
  const dt=Math.min(.05,(frame.captureTimeMs-previous.captureTimeMs)/1000);
  const fingers=retainedFingers(previous,frame,options,dt);
  return constrainRefinerPose({wrist:add(previous.pose.wrist,mul(previous.linearVelocity,dt)),
    rotation:product(fromRotationVector(mul(previous.angularVelocity,dt)),previous.pose.rotation),fingers},options.limits !== false);
}
function measuredSeed(f: number, target: readonly Point[], weights: readonly number[], fallback: FingerAngles, limits: boolean): FingerAngles {
  const dirs=target.slice(1).map((p,k)=>sub(p,target[k]));
  if (weights[0] < .05 || weights[1] < .05 || norm(dirs[0]) < 1e-8) return fallback;
  let yaw=Math.atan2(-dirs[0][0],dirs[0][1]);
  const reference=f===0 ? Math.atan2(.8,.6)-fallback[0] : fallback[0];
  if(f !== 0) {
    while(yaw-reference>Math.PI/2) yaw-=Math.PI;
    while(yaw-reference < -Math.PI/2) yaw+=Math.PI;
  }
  const elevation=(v:Point):number=>Math.atan2(-v[2],-Math.sin(yaw)*v[0]+Math.cos(yaw)*v[1]);
  const elevations=dirs.map(elevation), wrap=(v:number):number=>Math.atan2(Math.sin(v),Math.cos(v));
  const angles=[f===0 ? Math.atan2(.8,.6)-yaw : yaw,elevations[0],fallback[2],fallback[3]];
  for(let k=1;k<3;k++) if(weights[k]>=.05 && weights[k+1]>=.05) angles[k+1]=wrap(elevations[k]-elevations[k-1]);
  return angles.map((v,k)=>limits ? clamp(v,...HAND_ANGLE_LIMITS[f][k]) : v) as unknown as FingerAngles;
}
// Reference m² scale keeps the existing prior strengths comparable after whitening.
const huber = (r:number,sigma=.004):number => {
  const u=r/sigma;
  return .004**2*(u<=2 ? .5*u*u : 2*(u-1));
};
const robustInfluence=(r:number,sigma:number):number=>(.004/sigma)**2*Math.min(1,2/Math.max(1e-12,r/sigma));
function noiseScales(previous:RefinerState|null,options:RefinerOptions):number[] {
  return Array.from({length:21},(_,j)=>options.noiseModel==='fixed-8mm' || !previous || previous.noiseHistory[j].length<8 ? .004 : clamp(median(previous.noiseHistory[j])/1.538,.004,.012));
}
function updateNoise(frame:RawRefinerFrame,previous:RefinerState|null,pose:RefinedPose,joints:readonly Point[],accepted:readonly boolean[]) {
  const noiseHistory=Array.from({length:21},(_,j)=>[...(previous?.noiseHistory[j] ?? [])]);
  const noiseSamples=Array.from({length:21},(_,j)=>{
    if(!accepted[j]) return []; // Rejected points and gaps cannot enter innovations.
    const toLocal=(p:Point)=>rotate(conjugate(pose.rotation),sub(p,pose.wrist));
    const current:NoiseSample={local:toLocal(frame.joints[j]),model:toLocal(joints[j]),timeMs:frame.captureTimeMs};
    const old=previous?.noiseSamples[j] ?? [];
    if(old.length===2) {
      const [a,b]=old,dt=frame.captureTimeMs-b.timeMs, priorDt=b.timeMs-a.timeMs;
      if(dt>0 && dt<=50 && priorDt>0 && priorDt<=50) {
        const ratio=dt/priorDt;
        const innovation=sub(sub(current.local,b.local),mul(sub(b.local,a.local),ratio));
        const modelAcceleration=sub(sub(current.model,b.model),mul(sub(b.model,a.model),ratio));
        if(norm(modelAcceleration)<.003 && norm(innovation)<.025) {
          noiseHistory[j].push(norm(innovation)/Math.sqrt(1+ratio*ratio+(1+ratio)**2));
          noiseHistory[j]=noiseHistory[j].slice(-31);
        }
      }
    }
    return [...old,current].slice(-2);
  });
  return {noiseHistory,noiseSamples};
}
function fitFinger(anatomy: HandAnatomy, f: number, target: readonly Point[], weights: readonly number[], start: FingerAngles,
  prediction: readonly Point[], shape: readonly Point[], priorWeights: readonly number[], shapeWeights: readonly number[], limits: boolean,
  work:SolverWork, candidateKind:'tracking'|'recovery', active:readonly boolean[]=[true,true,true,true]): FingerAngles {
  const bound=(a:readonly number[]):FingerAngles=>a.map((v,k)=>!active[k] ? start[k] : limits ? clamp(v,...HAND_ANGLE_LIMITS[f][k]) : v) as unknown as FingerAngles;
  const cost=(angles:FingerAngles):number=>fingerKinematics(anatomy,f,angles).slice(1).reduce((sum,p,k)=>sum +
    weights[k+1]*huber(distance(p,target[k+1]),work.noise[1+f*4+k+1]) + .5*priorWeights[k]*distance(p,prediction[k+1])**2 + .5*shapeWeights[k]*distance(p,shape[k+1])**2,0);
  let angles=bound(start), value=cost(angles), damping=1e-6;
  const acceptedCosts=[value];let iterations=0,rejectedSteps=0,maxDamping=damping;
  let status:SolverStatus='budget-exhausted';
  const seed=measuredSeed(f,target,weights,angles,limits), seedCost=cost(seed);
  if(Number.isFinite(seedCost) && seedCost<value) {angles=seed;value=seedCost;acceptedCosts.push(value);}
  if(!weights.slice(1).some(w=>w>=.05) || !active.some(Boolean)) status='insufficient-measurements';
  for(let iteration=0;iteration<6 && status!=='insufficient-measurements';iteration++) {
    if(work.remaining<=0) break;
    work.remaining--;iterations++;
    const points=fingerKinematics(anatomy,f,angles);
    const jacobian=angles.map((_,k)=>fingerKinematics(anatomy,f,angles.map((a,i)=>a+(active[k] && i===k ? 1e-5 : 0)) as unknown as FingerAngles)
      .map((p,j)=>mul(sub(p,points[j]),1e5)));
    const h=Array.from({length:4},()=>[0,0,0,0]), g=[0,0,0,0];
    for(let j=1;j<4;j++) {
      const residual=sub(points[j],target[j]), w=weights[j]*robustInfluence(norm(residual),work.noise[1+f*4+j]);
      for(let axis=0;axis<3;axis++) for(let a=0;a<4;a++) {
        const ja=jacobian[a][j][axis], wp=priorWeights[j-1], ws=shapeWeights[j-1];
        g[a]+=ja*(w*residual[axis]+wp*(points[j][axis]-prediction[j][axis])+ws*(points[j][axis]-shape[j][axis]));
        for(let b=0;b<4;b++) h[a][b]+=(w+wp+ws)*ja*jacobian[b][j][axis];
      }
    }
    let improved=false;
    for(let retry=0;retry<3;retry++) {
      const matrix=h.map((row,i)=>row.map((v,j)=>v+(i===j ? damping : 0))), delta=solveSmall(matrix,g.map(v=>-v));
      if(!delta) {damping*=10;maxDamping=Math.max(maxDamping,damping);rejectedSteps++;continue;}
      const candidate=bound(angles.map((v,k)=>v+clamp(delta[k],-.5,.5))), next=cost(candidate);
      if(candidate.every(Number.isFinite) && Number.isFinite(next) && next<value) {angles=candidate;value=next;acceptedCosts.push(value);damping=Math.max(1e-9,damping/2);improved=true;break;}
      damping*=10;maxDamping=Math.max(maxDamping,damping);rejectedSteps++;
    }
    if(!improved || value<1e-16) {status=value<1e-16 ? 'converged' : 'stalled';break;}
    if(acceptedCosts.length>1 && acceptedCosts[acceptedCosts.length-2]-value<1e-12) {status='converged';break;}
  }
  work.fits.push({finger:f,candidate:candidateKind,status,iterations,rejectedSteps,acceptedCosts,finalDamping:damping,maxDamping});
  return angles;
}
function fittedFingers(frame: RawRefinerFrame, previous: RefinerState | null, pose: RefinedPose, anatomy: HandAnatomy,
  weights: number[], options: RefinerOptions, work:SolverWork): { fingers: FingerAngles[]; recovered: boolean[]; since: (number | null)[]; scores: (readonly [number, number] | null)[] } {
  const side=frame.handedness as HandSide;
  // Recovery evidence deliberately excludes prediction and previous-raw jump gates.
  const measured=lengthWeights(frame,anatomy,previous?.calibrated ?? false);
  const toLocal=(p:Point):Point=>mirror(rotate(conjugate(pose.rotation),sub(p,pose.wrist)),side);
  const local=frame.joints.map((p,j)=>weights[j]>=.05 ? toLocal(p) : [0,0,0] as Point);
  const measurementLocal=frame.joints.map((p,j)=>measured[j]>=.05 ? toLocal(p) : [0,0,0] as Point);
  const recovered:boolean[]=[], since:(number|null)[]=[], scores:(readonly [number,number]|null)[]=[];
  const fingers=pose.fingers.map((predictedStart,f)=>{
    const active=[0,1,2,3].map(k=>parameterSupported(weights,f,k));
    const start=predictedStart.map((v,k)=>{
      if(active[k] || !previous) return v;
      const last=previous.fingerSupportTimeMs[f][k];
      return last!==null && frame.captureTimeMs-last<options.graceMs ? previous.supportedFingers[f][k] : 0;
    }) as unknown as FingerAngles;
    const base=1+f*4, w=weights.slice(base,base+4).map(v=>v>=.05 ? v : 0), target=local.slice(base,base+4);
    const prediction=fingerKinematics(anatomy,f,start);
    // Previous anatomy is preserved in the aligned-shape term; no world-space motion penalty.
    const shape=previous ? fingerKinematics(previous.anatomy,f,previous.pose.fingers[f]) : prediction;
    const ageWeights=[1,2,3].map(k=>{
      const last=previous?.supportTimeMs[base+k];
      const age=last == null ? Infinity : frame.captureTimeMs-last;
      return age >= options.graceMs ? 0 : Math.exp(-age/100);
    });
    const prior=ageWeights.map(a=>previous && anatomy===previous.anatomy && options.temporalPrior !== false ? .02*a : 0);
    const shapeWeights=ageWeights.map(a=>previous && anatomy===previous.anatomy && (options.articulationContinuity ?? options.shapeConsistency) !== false ? .012*a : 0);
    const tracked=fitFinger(anatomy,f,target,w,start,prediction,shape,prior,shapeWeights,options.limits !== false,work,'tracking',active);
    const mw=measured.slice(base,base+4), current=measurementLocal.slice(base,base+4);
    // A translated/corrupt digit is not a plausible articulation of the current palm.
    const reliable=mw.every(v=>v>=.5) && distance(current[0],anatomy.bases[f])<.015 &&
      [1,2,3].every(k=>Math.abs(distance(current[k],current[k-1])/anatomy.segments[f][k-1]-1)<.35);
    const disagrees=!!previous && reliable && Math.max(...current.slice(1).map((p,k)=>distance(p,prediction[k+1])))>.006;
    since[f]=disagrees ? previous?.disagreementSinceMs[f] ?? frame.captureTimeMs : null;
    recovered[f]=false;scores[f]=null;
    if(since[f]!==null && frame.captureTimeMs-since[f]!>=20) {
      const seed=measuredSeed(f,current,mw,[0,0,0,0],options.limits !== false);
      const recovery=fitFinger(anatomy,f,current,mw,seed,prediction,shape,prior.map(v=>v*.05),shapeWeights.map(v=>v*.05),options.limits !== false,work,'recovery');
      const score=(a:FingerAngles):number=>fingerKinematics(anatomy,f,a).slice(1).reduce((s,p,k)=>s+mw[k+1]*huber(distance(p,current[k+1]),work.noise[base+k+1]),0);
      const normalScore=score(tracked), recoveryScore=score(recovery);
      scores[f]=[normalScore,recoveryScore];
      if(Number.isFinite(recoveryScore) && recovery.every(Number.isFinite) && recoveryScore<normalScore*.98-1e-10) {
        recovered[f]=true;since[f]=null;
        mw.forEach((v,k)=>{weights[base+k]=v;});
        return recovery;
      }
    }
    return tracked;
  });
  return {fingers,recovered,since,scores};
}

function poseVelocity(previous: RefinerState | null, pose: RefinedPose, frame: RawRefinerFrame, accepted: readonly boolean[], palm: boolean): Pick<RefinerState,'linearVelocity'|'angularVelocity'|'fingerVelocity'> {
  const dt=previous ? (frame.captureTimeMs-previous.captureTimeMs)/1000 : 0;
  if(!previous || dt<=0) return {linearVelocity:[0,0,0],angularVelocity:[0,0,0],fingerVelocity:zeroFingers()};
  const support=accepted.map(v=>v ? 1 : 0);
  return {linearVelocity:palm && dt<=.1 ? boundedVector(mul(sub(pose.wrist,previous.pose.wrist),1/dt),3) : [0,0,0],
    angularVelocity:palm && dt<=.1 ? boundedVector(mul(rotationVector(product(pose.rotation,conjugate(previous.pose.rotation))),1/dt),20) : [0,0,0],
    fingerVelocity:pose.fingers.map((a,f)=>a.map((v,k)=>palm && parameterSupported(support,f,k) ? clamp((v-previous.pose.fingers[f][k])/dt,-20,20) : previous.fingerVelocity[f][k]*Math.exp(-dt/.08)) as unknown as FingerAngles)};
}

/** Pure causal transition. An unavailable result never contains a reusable pose. */
export function refineHandStep(frame: RawRefinerFrame, previousState: RefinerState | null, options: RefinerOptions): RefinerResult {
  validateFrame(frame,options);
  const limits = options.limits !== false;
  let previous = previousState && sameContext(previousState.context,frame) && previousState.limits === limits ? previousState : null;
  if (frame.handedness === 'unknown') return {available:false,reason:'unknown-handedness',state:null};
  if (previous && frame.captureTimeMs <= previous.captureTimeMs) return {available:false,reason:'stale-capture',state:previous};
  let expiredGap=false;
  if (previous && frame.captureTimeMs-previous.captureTimeMs > Math.max(options.graceMs,50)) {previous=null;expiredGap=true;}
  const noise=noiseScales(previous,options);
  const work:SolverWork={remaining:options.maxIterations ?? 60,budget:options.maxIterations ?? 60,fits:[],noise};
  const side = frame.handedness;
  const {calibrationDiagnostics,...calibrated}=calibrate(frame,previous?.anatomy ?? seededAnatomy(frame),previous,side);
  const anatomy=calibrated.anatomy;
  let weights = lengthWeights(frame,anatomy,previous?.calibrated ?? false);
  const measurementPalm = palmFit(frame,anatomy,weights,side,noise);
  const predicted=previous ? predictPose(previous,frame,options) : neutralRefinerPose();
  let palm=measurementPalm;
  let pose: RefinedPose = {...predicted, ...(palm ? {wrist:palm.translation,rotation:palm.rotation} : {})};
  const trust=trustWeights(frame,anatomy,previous,pose,options);
  weights = trust.weights;
  palm = palmFit(frame,anatomy,weights,side,noise);
  // Rigid motion is measured from the whole anchor set, never vetoed by old XYZ.
  if(!palm && measurementPalm) {
    const current=lengthWeights(frame,anatomy,previous?.calibrated ?? false);
    const good=PALM.filter(j=>{
      const source=mirror(j ? anatomy.bases[(j-1)/4] : [0,0,0],side);
      return current[j]>=.5 && distance(frame.joints[j],add(measurementPalm.translation,rotate(measurementPalm.rotation,source)))<.008;
    });
    if(good.length>=4) {palm=measurementPalm;for(const j of PALM) weights[j]=current[j];}
  }
  if (!palm && (!previous || frame.captureTimeMs-previous.lastPalmSupportMs >= options.graceMs)) {
    return {available:false,reason:previous || expiredGap ? 'expired' : 'unsupported-palm',state:null};
  }
  if (palm) pose = {...pose,wrist:palm.translation,rotation:palm.rotation};
  else {
    // Holding the palm cannot restart a finger's older deadline or extrapolate unsupported motion.
    pose = {...previous!.pose,fingers:retainedFingers(previous!,frame,options)};
    weights = Array(21).fill(0);
  }
  const fitted=palm ? fittedFingers(frame,previous,pose,anatomy,weights,options,work) :
    {fingers:[...pose.fingers],recovered:Array(5).fill(false),since:Array(5).fill(null),scores:Array(5).fill(null)};
  pose={...pose,fingers:fitted.fingers};
  const temporalResidual=refinerTemporalResidual(pose,predicted);
  const coherent=!!previous && !!palm && (Math.hypot(...temporalResidual.slice(0,3))>3 || Math.hypot(...temporalResidual.slice(3))>3.2);
  const recovery:RecoveryDiagnostics={fingers:fitted.recovered,palm:coherent,motion:coherent ? 'coherent' : fitted.recovered.some(Boolean) ? 'local' : 'steady',scores:fitted.scores};
  const joints = forwardHandKinematics(pose,anatomy,side,options);
  const residualM = frame.joints.map((p,j) => finitePoint(p) ? distance(p,joints[j]) : null);
  const accepted = weights.map(w => w >= .05);
  const velocity=poseVelocity(previous,pose,frame,accepted,!!palm);
  const state: RefinerState = {
    context:{handId:frame.handId,handedness:side,sourceId:frame.sourceId,epoch:frame.epoch,geometryRevision:frame.geometryRevision},
    captureTimeMs:frame.captureTimeMs,lastPalmSupportMs:palm ? frame.captureTimeMs : previous!.lastPalmSupportMs,
    supportTimeMs:accepted.map((ok,j) => ok ? frame.captureTimeMs : previous?.supportTimeMs[j] ?? null),
    ...calibrated,limits,pose,...velocity,
    linearVelocity:coherent || calibrationDiagnostics.changedDimensions.some(i=>i%4===0) ? [0,0,0] : velocity.linearVelocity,
    angularVelocity:coherent || calibrationDiagnostics.changedDimensions.some(i=>i%4===0) ? [0,0,0] : velocity.angularVelocity,
    fingerVelocity:velocity.fingerVelocity.map((v,f)=>fitted.recovered[f] || calibrationDiagnostics.changedDimensions.some(i=>Math.floor(i/4)===f) ? [0,0,0,0] : v),
    ...updateNoise(frame,calibrationDiagnostics.changedDimensions.length ? null : previous,pose,joints,accepted),
    disagreementSinceMs:fitted.since,
    supportedFingers:pose.fingers.map((a,f)=>a.map((v,k)=>parameterSupported(weights,f,k) ? v : previous?.supportedFingers[f][k] ?? 0) as unknown as FingerAngles),
    fingerSupportTimeMs:pose.fingers.map((a,f)=>a.map((_,k)=>parameterSupported(weights,f,k) ? frame.captureTimeMs : previous?.fingerSupportTimeMs[f][k] ?? null)),
    acceptedRaw:frame.joints.map((p,j) => accepted[j] ? [...p] as Point : previous?.acceptedRaw[j] ? [...previous.acceptedRaw[j]!] as Point : null),
  };
  const observationAgeMs=state.supportTimeMs.map(t=>t===null ? null : frame.captureTimeMs-t);
  const status:SolverStatus=!palm || work.fits.every(f=>f.status==='insufficient-measurements') ? 'insufficient-measurements' :
    work.fits.some(f=>f.status==='budget-exhausted') ? 'budget-exhausted' : work.fits.some(f=>f.status==='stalled') ? 'stalled' : 'converged';
  const predictedJoints=forwardHandKinematics(predicted,anatomy,side,options);
  const geometry=lengthWeights(frame,anatomy,state.calibrated,trust.isolated);
  const diagnostics:JointRefinementDiagnostics[]=frame.joints.map((p,j)=>{
    const flags:ConsistencyFlag[]=[];
    if(frame.scores[j]<=0) flags.push('missing');
    if(!finitePoint(p)) flags.push('nonfinite');
    if(frame.scores[j]>0 && finitePoint(p) && geometry[j]<.05 && !trust.isolated[j]) flags.push('length-inconsistent');
    if(trust.isolated[j]) flags.push('isolated-jump');
    if(previous && finitePoint(p) && distance(p,predictedJoints[j])>.06) flags.push('prediction-disagreement');
    if(!palm) flags.push('palm-insufficient');
    const residual=residualM[j];
    return {providerScore:frame.scores[j],noiseScaleM:noise[j],consistencyFlags:flags,normalizedResidual:residual===null ? null : residual/noise[j],
      robustWeight:accepted[j] && residual!==null ? Math.min(1,2/Math.max(1e-12,residual/noise[j])) : 0,supported:accepted[j],observationAgeMs:observationAgeMs[j]};
  });
  return {available:true,joints,residualM,recovery,calibrationDiagnostics,observationAgeMs,status,diagnostics,temporalResidual,solver:{budget:work.budget,usedIterations:work.budget-work.remaining,fits:work.fits},provenance:accepted.map((ok,j) => !ok ? 'held' : residualM[j]! > .002 ? 'corrected' : 'observed'),state};
}

function validateAnatomy(a: HandAnatomy): void {
  if (a.bases.length !== 5 || a.segments.length !== 5 || a.bases.some(b => !finitePoint(b) || norm(b) < 1e-6) ||
      a.segments.some(s => s.length !== 3 || s.some(n => !Number.isFinite(n) || n <= 0))) throw new RangeError('Invalid hand anatomy');
}
