/** Opt-in constrained hand mathematics. No live input, rendering or model dependencies. */
import { add, clamp, finitePoint, mul, norm, normalizeQ, rotate, type Point, type Quaternion } from './hand-refiner-math.ts';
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
export interface RefinerOptions { readonly graceMs: number }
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
  [[[-40, 100], [-50, 60], [-20, 80], [-15, 90]], ...Array.from({ length: 4 }, () => [[-30, 30], [-20, 100], [0, 120], [-10, 90]])]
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
export function constrainRefinerPose(pose: RefinedPose): RefinedPose {
  if (!finitePoint(pose.wrist) || pose.fingers.length !== 5 || pose.rotation.length !== 4) throw new RangeError('Invalid pose');
  return { wrist: [...pose.wrist], rotation: normalizeQ(pose.rotation), fingers: pose.fingers.map((f, i) => {
    if (f.length !== 4 || !f.every(Number.isFinite)) throw new RangeError('Invalid finger angles');
    return f.map((v, j) => clamp(v, ...HAND_ANGLE_LIMITS[i][j])) as unknown as FingerAngles;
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
export function forwardHandKinematics(pose: RefinedPose, anatomy: HandAnatomy = defaultHandAnatomy(), side: HandSide = 'right'): Point[] {
  validateAnatomy(anatomy);
  const bounded = constrainRefinerPose(pose), points: Point[] = [[...bounded.wrist]];
  for (let f = 0; f < 5; f++) for (const p of fingerKinematics(anatomy, f, bounded.fingers[f])) {
    points.push(add(bounded.wrist, rotate(bounded.rotation, side === 'left' ? [-p[0], p[1], p[2]] : p)));
  }
  return points;
}
export function handBoneLengths(anatomy: HandAnatomy): number[] {
  return anatomy.bases.flatMap((b, f) => [norm(b), ...anatomy.segments[f]]);
}
function validateAnatomy(a: HandAnatomy): void {
  if (a.bases.length !== 5 || a.segments.length !== 5 || a.bases.some(b => !finitePoint(b) || norm(b) < 1e-6) ||
      a.segments.some(s => s.length !== 3 || s.some(n => !Number.isFinite(n) || n <= 0))) throw new RangeError('Invalid hand anatomy');
}
