/** Settings of the Corrective skeleton: defaults, limits, sanitising and the declarations its Layers card renders. Light on purpose: registering the module imports this, not the corrector. */
import type { CorrectionSettingDeclaration } from './hand-correction-modules.ts';

export interface PoseCorrectorSettings {
  /** Hz; lower keeps the wrist and palm steadier at rest. */
  palmSteadiness: number;
  /** Hz; lower keeps finger bones steadier at rest. */
  fingerSteadiness: number;
  /** 0 smooths everything at the resting cutoff; higher opens the filters faster in motion. */
  responsiveness: number;
  /** Cap on how far ahead of capture the display pose is predicted. */
  predictionMs: number;
  /** 0 follows each frame's measured bone lengths, 1 uses only the learned lengths. */
  boneLengthLock: number;
  /** 0 follows each frame's measured palm shape, 1 uses only the learned shape. */
  palmRigidity: number;
  /** 0 leaves middle and end finger joints free, 1 removes their sideways bend. */
  fingerHinge: number;
  outlierRejection: boolean;
}
export const POSE_CORRECTOR_DEFAULTS: Readonly<PoseCorrectorSettings> = Object.freeze({
  palmSteadiness: 1.5, fingerSteadiness: 1.5, responsiveness: 1, predictionMs: 50, boneLengthLock: .75, palmRigidity: .3, fingerHinge: .5, outlierRejection: true });
export const POSE_CORRECTOR_LIMITS = Object.freeze({
  palmSteadiness: [.2, 5], fingerSteadiness: [.2, 5], responsiveness: [0, 3], predictionMs: [0, 50], boneLengthLock: [0, 1], palmRigidity: [0, 1], fingerHinge: [0, 1] } as const);
/** Anything missing or out of range falls back to the default or the nearest limit; never throws. */
export function poseCorrectorSettings(value: Readonly<Record<string, unknown>> = {}): PoseCorrectorSettings {
  const out: Record<string, number | boolean> = { ...POSE_CORRECTOR_DEFAULTS };
  for (const [key, [lo, hi]] of Object.entries(POSE_CORRECTOR_LIMITS)) {
    const v = value[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = Math.min(hi, Math.max(lo, v));
  }
  if (typeof value.outlierRejection === 'boolean') out.outlierRejection = value.outlierRejection;
  return out as unknown as PoseCorrectorSettings;
}

export const POSE_CORRECTOR_SETTINGS_VERSION = 1;
const limit = (key: keyof typeof POSE_CORRECTOR_LIMITS) => POSE_CORRECTOR_LIMITS[key];
const number = (key: keyof typeof POSE_CORRECTOR_LIMITS, label: string, step: number, hint: string): CorrectionSettingDeclaration =>
  ({ key, label, type: 'number', default: POSE_CORRECTOR_DEFAULTS[key], min: limit(key)[0], max: limit(key)[1], step, hint });
/** The card's controls, in the order they should be tuned: how steady, how fast, how far ahead, how strict. */
export const POSE_CORRECTOR_SETTING_DECLARATIONS: readonly CorrectionSettingDeclaration[] = Object.freeze([
  number('palmSteadiness', 'Palm steadiness (Hz)', .1, 'Cutoff of the wrist and palm filters at rest. Lower is steadier but lags more.'),
  number('fingerSteadiness', 'Finger steadiness (Hz)', .1, 'Cutoff of the finger bone filters at rest. Lower is steadier but lags more.'),
  number('responsiveness', 'Responsiveness', .05, 'How fast the filters open up when the hand moves. 0 keeps every motion smoothed.'),
  number('predictionMs', 'Prediction (ms)', 1, 'How far ahead of capture the shown hand is predicted, at most.'),
  number('boneLengthLock', 'Bone length lock', .05, '1 uses only the learned bone lengths; 0 follows each frame\'s measured lengths.'),
  number('palmRigidity', 'Palm rigidity', .05, '1 uses only the learned palm shape; 0 follows each frame\'s measured palm.'),
  number('fingerHinge', 'Finger hinge', .05, 'How much sideways bend is removed from middle and end finger joints and the thumb tip.'),
  { key: 'outlierRejection', label: 'Outlier rejection', type: 'boolean', default: POSE_CORRECTOR_DEFAULTS.outlierRejection,
    hint: 'Hold a joint that jumps away from the rest of the hand for a single frame.' },
]);

