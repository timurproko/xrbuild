import type { CorrectionReadouts } from './hand-correction-readouts.ts';
export type { CorrectionReadouts };
/** Immutable correction contract, independent of provider ABI and transport. */
export const HAND_CORRECTION_VERSION = 1;
/** Soft wall allowance for a returned callback plus validation; cannot preempt trusted code. */
export const HAND_CORRECTION_ALLOWANCE_MS = 2;
export type CorrectionPoint = readonly [number, number, number];
export interface CorrectionToken {
  readonly provider: string;
  readonly epoch: string;
  readonly sequence: number;
  readonly ingressGeneration: number;
  readonly geometryGeneration: number;
  readonly configurationGeneration: number;
}
export interface CorrectionObservation {
  /** Exact provider score, not a probability or fit confidence. */
  readonly score: number | null;
  readonly supported: boolean | null;
  readonly supportedCapturePageMs: number | null;
}
export interface CorrectionRawHand {
  readonly id: number;
  readonly handedness: -1 | 0 | 1;
  readonly keypoints: readonly CorrectionPoint[];
  readonly observations: readonly CorrectionObservation[];
}
export interface CorrectionCaptureInput {
  readonly version: 1;
  readonly token: CorrectionToken;
  readonly capturePageMs: number;
  readonly arrivalPageMs: number;
  readonly mappingUncertaintyMs: number | null;
  /** Original provider clock stamps remain evidence, never replaced by completion time. */
  readonly providerCaptureMs: number;
  readonly providerPublicationMs: number;
  readonly hands: readonly CorrectionRawHand[];
}
export interface CorrectionJointProvenance {
  readonly kind: 'unchanged' | 'constrained' | 'inferred' | 'held';
  readonly reason: string;
  readonly residualM: number | null;
  /** Present only for held coordinates; does not replace acquisition evidence. */
  readonly heldFrom?: { readonly sequence: number; readonly capturePageMs: number };
}
export type CorrectionQuaternion = readonly [number, number, number, number];
export interface CorrectionPoseHand {
  readonly id: number;
  readonly handedness: -1 | 0 | 1;
  readonly keypoints: readonly CorrectionPoint[];
  readonly provenance: readonly CorrectionJointProvenance[];
  /** Optional: one unit rotation (x, y, z, w) per joint in the keypoints' space, kept by the runtime beside the positions. */
  readonly rotations?: readonly CorrectionQuaternion[];
  /** Neutral thumb basis in wrist-local coordinates; only if the matching thumb rotations describe the posed bones. */
  readonly thumbRestFrame?: CorrectionQuaternion;
}
/**
 * owns-smoothing and pre-filter modules sit before the SDK input; post-filter modules (core only) run on the final
 * joints, after the SDK filter or after an owns-smoothing module, and see capture poses and predicted display poses.
 */
export type CorrectionFilteringPolicy = 'owns-smoothing' | 'pre-filter' | 'post-filter';
export type CorrectionOutcome = 'converged' | 'stalled' | 'budget-exhausted' | 'insufficient-measurements';
export function correctionFilteringPolicy(value: unknown = 'owns-smoothing'): CorrectionFilteringPolicy {
  if (value !== 'owns-smoothing' && value !== 'pre-filter' && value !== 'post-filter') throw new Error('Invalid hand correction filtering policy');
  return value;
}
export interface CorrectionUnavailable {
  readonly version: 1;
  readonly token: CorrectionToken;
  readonly available: false;
  readonly status: 'insufficient-measurements';
}
export interface CorrectionCaptureOutput {
  readonly status?: CorrectionOutcome;
  readonly version: 1;
  readonly token: CorrectionToken;
  readonly hands: readonly CorrectionPoseHand[];
}
export interface CorrectionSampleRequest {
  readonly token: CorrectionToken;
  readonly samplePageMs: number;
  /**
   * Owns-smoothing modules only: how far `samplePageMs` lies past the page's own draw, the measured time until the frame
   * lights the panel (8 ms where nothing measures it). A look-ahead limit tuned for 8 ms moves out by the rest, so the
   * hand drawn on a slower display still reaches the panel time. Missing from an older runtime: read it as 8 ms.
   */
  readonly displayLeadMs?: number;
  /** Post-filter modules only: the joints shown at this time, which the module returns constrained. */
  readonly hands?: readonly { readonly id: number; readonly handedness: -1 | 0 | 1; readonly keypoints: readonly CorrectionPoint[] }[];
}
export interface CorrectionSampleOutput extends CorrectionCaptureOutput {
  /** Target pose time only. Acquisition ages still refer to the original supported capture. */
  readonly samplePageMs: number;
}
export interface CorrectionReset {
  readonly reason: 'source' | 'epoch' | 'clock' | 'identity' | 'geometry' | 'configuration' | 'failure' | 'stop';
  readonly token: CorrectionToken;
  /** Omit to reset every hand; otherwise retire just this identity. */
  readonly handId?: number;
}
export interface HandCorrectionInstance {
  /** Capture-time anatomical correction and plugin-owned constrained temporal smoothing. */
  process(input: CorrectionCaptureInput): CorrectionCaptureOutput | CorrectionUnavailable;
  /** Plugin-owned constraint-preserving display-time prediction. Not SDK per-axis extrapolation. */
  sample(request: CorrectionSampleRequest): CorrectionSampleOutput;
  reset(context: CorrectionReset): void;
  dispose(): void;
  /**
   * Optional. New values for the settings the instance was created with, applied to the next capture and sample
   * without a reset: hands, learned data and filters stay. Without it, a settings change rebuilds the instance.
   */
  configure?(settings: Readonly<Record<string, boolean | number | string>>): void;
  /** Optional, core layers only: what the layer reports about itself while it runs, for its card (hand-correction-readouts.ts). */
  readouts?(): CorrectionReadouts | null;
}
export interface HandCorrectionModule {
  readonly filteringPolicy?: CorrectionFilteringPolicy;
  create(context: { readonly version: 1; readonly settingsVersion: number; readonly settings: Readonly<Record<string, boolean | number | string>> }): HandCorrectionInstance;
}

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const fail = (): never => { throw new Error('Invalid hand correction capture contract'); };
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const integer = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const items = (v: unknown, n: number): v is unknown[] => Array.isArray(v) && v.length === n && Array.from(v).every(x => x !== undefined);
function keys(v: Record<string, unknown>, allowed: readonly string[]): void { if (Object.keys(v).some(k => !allowed.includes(k))) fail(); }
function point(v: unknown): CorrectionPoint {
  if (!items(v, 3) || !v.every(finite)) return fail();
  return Object.freeze([v[0], v[1], v[2]] as [number, number, number]);
}
function rotation(v: unknown): CorrectionQuaternion {
  if (!items(v, 4) || !v.every(finite) || Math.abs(Math.hypot(...(v as number[])) - 1) > 1e-3) return fail();
  return Object.freeze([v[0], v[1], v[2], v[3]] as [number, number, number, number]);
}
const tokenKeys = ['provider', 'epoch', 'sequence', 'ingressGeneration', 'geometryGeneration', 'configurationGeneration'] as const;
function token(v: unknown): CorrectionToken {
  if (!object(v)) return fail();
  keys(v, tokenKeys);
  for (const k of ['provider', 'epoch']) if (typeof v[k] !== 'string' || !v[k].length || v[k].length > 256 || /[\x00-\x1f\x7f]/.test(v[k])) fail();
  for (const k of tokenKeys.slice(2)) if (!integer(v[k])) fail();
  return Object.freeze({ ...v }) as unknown as CorrectionToken;
}
function identity(v: Record<string, unknown>): { id: number; handedness: -1 | 0 | 1 } {
  if (!integer(v.id) || ![-1, 0, 1].includes(v.handedness as number)) return fail();
  return { id: v.id, handedness: v.handedness as -1 | 0 | 1 };
}
/** Validates, copies and deeply freezes capture data; does not change raw provider buffers. */
export function correctionCaptureInput(value: unknown): CorrectionCaptureInput {
  if (!object(value)) return fail();
  keys(value, ['version', 'token', 'capturePageMs', 'arrivalPageMs', 'mappingUncertaintyMs', 'providerCaptureMs', 'providerPublicationMs', 'hands']);
  if (value.version !== 1 || !finite(value.capturePageMs) || !finite(value.arrivalPageMs) || !finite(value.providerCaptureMs) || !finite(value.providerPublicationMs)
    || value.mappingUncertaintyMs !== null && (!finite(value.mappingUncertaintyMs) || value.mappingUncertaintyMs < 0)
    || !Array.isArray(value.hands) || value.hands.length > 255) return fail();
  const capture = value.capturePageMs;
  const hands = Array.from(value.hands, raw => {
    if (!object(raw)) return fail();
    keys(raw, ['id', 'handedness', 'keypoints', 'observations']);
    if (!items(raw.keypoints, 21) || !items(raw.observations, 21)) return fail();
    const observations = raw.observations.map(v => {
      if (!object(v)) return fail();
      keys(v, ['score', 'supported', 'supportedCapturePageMs']);
      if (v.score !== null && (!finite(v.score) || v.score < 0 || v.score > 1)
        || v.supported !== null && typeof v.supported !== 'boolean'
        || v.supportedCapturePageMs !== null && (!finite(v.supportedCapturePageMs) || v.supportedCapturePageMs > capture)
        || v.score === 0 && v.supported === true) return fail();
      return Object.freeze({ ...v }) as unknown as CorrectionObservation;
    });
    return Object.freeze({ ...identity(raw), keypoints: Object.freeze(raw.keypoints.map(point)), observations: Object.freeze(observations) });
  });
  if (new Set(hands.map(h => h.id)).size !== hands.length) return fail();
  return Object.freeze({ version: 1, token: token(value.token), capturePageMs: capture, arrivalPageMs: value.arrivalPageMs,
    mappingUncertaintyMs: value.mappingUncertaintyMs, providerCaptureMs: value.providerCaptureMs, providerPublicationMs: value.providerPublicationMs,
    hands: Object.freeze(hands) }) as CorrectionCaptureInput;
}
export interface CheckedCorrectionHand extends CorrectionPoseHand {
  /** Computed by the consumer; never accepted as a plugin confidence or displacement claim. */
  readonly displacementM: readonly number[];
}
export interface CheckedCorrectionCapture extends CorrectionCaptureOutput { readonly hands: readonly CheckedCorrectionHand[] }
/** Capture results only, not predicted samples: preserves the raw wrist and all acquisition evidence. */
export function correctionCaptureOutput(input: CorrectionCaptureInput, value: unknown): CheckedCorrectionCapture {
  return checkedPose(input, value, false);
}
function checkedPose(input: CorrectionCaptureInput, value: unknown, predicted: boolean): CheckedCorrectionCapture {
  if (!object(value)) return fail();
  keys(value, ['version', 'token', 'hands', 'status']);
  if (value.status !== undefined && !['converged', 'stalled', 'budget-exhausted', 'insufficient-measurements'].includes(value.status as string)) return fail();
  const resultToken = token(value.token);
  if (value.version !== 1 || !tokenKeys.every(k => resultToken[k] === input.token[k]) || !items(value.hands, input.hands.length)) return fail();
  const hands = value.hands.map((raw, i) => {
    if (!object(raw)) return fail();
    keys(raw, ['id', 'handedness', 'keypoints', 'provenance', 'rotations', 'thumbRestFrame']);
    const source = input.hands[i], id = identity(raw);
    if (id.id !== source.id || id.handedness !== source.handedness || !items(raw.keypoints, 21) || !items(raw.provenance, 21)) return fail();
    const keypoints = raw.keypoints.map(point);
    if (!predicted && !keypoints[0].every((v, a) => v === source.keypoints[0][a])) return fail();
    const displacementM = keypoints.map((p, j) => Math.hypot(...p.map((v, a) => v - source.keypoints[j][a])));
    if (!displacementM.every(finite)) return fail();
    const provenance = raw.provenance.map((v, j) => {
      if (!object(v)) return fail();
      keys(v, ['kind', 'reason', 'residualM', 'heldFrom']);
      if (!['unchanged', 'constrained', 'inferred', 'held'].includes(v.kind as string) || typeof v.reason !== 'string' || !/^[a-z][a-z0-9-]{0,47}$/.test(v.reason)
        || v.residualM !== null && (!finite(v.residualM) || v.residualM < 0)
        || !predicted && v.kind === 'unchanged' && displacementM[j] !== 0) return fail();
      let heldFrom: { sequence: number; capturePageMs: number } | undefined;
      if (v.kind === 'held') {
        if (!object(v.heldFrom)) return fail();
        keys(v.heldFrom, ['sequence', 'capturePageMs']);
        if (!integer(v.heldFrom.sequence) || v.heldFrom.sequence > input.token.sequence || !finite(v.heldFrom.capturePageMs) || v.heldFrom.capturePageMs > input.capturePageMs) return fail();
        heldFrom = Object.freeze({ sequence: v.heldFrom.sequence, capturePageMs: v.heldFrom.capturePageMs });
      } else if (v.heldFrom !== undefined) return fail();
      return Object.freeze({ kind: v.kind, reason: v.reason, residualM: v.residualM, ...(heldFrom ? { heldFrom } : {}) }) as CorrectionJointProvenance;
    });
    let rotations: readonly CorrectionQuaternion[] | undefined;
    if (raw.rotations !== undefined) {
      if (!items(raw.rotations, 21)) return fail();
      rotations = Object.freeze(raw.rotations.map(rotation));
    }
    const thumbRestFrame = raw.thumbRestFrame === undefined ? undefined : rotations && id.handedness !== -1 ? rotation(raw.thumbRestFrame) : fail();
    return Object.freeze({ ...id, keypoints: Object.freeze(keypoints), provenance: Object.freeze(provenance), displacementM: Object.freeze(displacementM),
      ...(rotations ? { rotations } : {}), ...(thumbRestFrame ? { thumbRestFrame } : {}) });
  });
  return Object.freeze({ version: 1, token: resultToken, hands: Object.freeze(hands), ...(value.status === undefined ? {} : { status: value.status as CorrectionOutcome }) });
}
export function correctionProcessOutput(input: CorrectionCaptureInput, value: unknown): CheckedCorrectionCapture | CorrectionUnavailable {
  if (object(value) && value.available === false) {
    keys(value, ['version', 'token', 'available', 'status']);
    const t = token(value.token);
    if (value.version !== 1 || value.status !== 'insufficient-measurements' || !tokenKeys.every(k => t[k] === input.token[k])) return fail();
    return Object.freeze({ version: 1, token: t, available: false, status: 'insufficient-measurements' });
  }
  return correctionCaptureOutput(input, value);
}
/** Display prediction may move the wrist, but may not change capture identity or evidence. */
export function correctionSampleOutput(input: CorrectionCaptureInput, value: unknown, samplePageMs: number): CorrectionSampleOutput {
  if (!object(value) || !finite(samplePageMs) || value.samplePageMs !== samplePageMs) return fail();
  const { samplePageMs: at, ...pose } = value;
  return Object.freeze({ ...checkedPose(input, pose, true), samplePageMs: at as number });
}
