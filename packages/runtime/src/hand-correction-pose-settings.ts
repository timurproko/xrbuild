/** The Corrective skeleton's setting values: type, defaults, limits and sanitising. Imported only by the lazily loaded corrector; the registration side keeps its own table in hand-correction-settings.ts so the lazy chunk never imports back from the entry chunk. */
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
