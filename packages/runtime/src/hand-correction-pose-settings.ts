/** Smoothing's setting values: type, defaults, limits and sanitising. Imported only by the lazily loaded corrector; the registration side keeps its own table in hand-correction-settings.ts so the lazy chunk never imports back from the entry chunk. */
export interface PoseCorrectorSettings {
  /** Multiplies the noise the filter assumes in the tracker: higher trusts each pose less, so the hand is steadier and lags more. */
  steadiness: number;
  /** Multiplies the hand movement the filter expects between poses: higher follows a change of speed sooner and passes more noise. */
  responsiveness: number;
  /** Share of the display lead (draw to the frame lighting the panel) that the hand is predicted ahead of the draw, percent. 0 draws the hand where it is when the frame is drawn. */
  prediction: number;
  /** 0 follows each frame's measured bone lengths, 1 uses only the learned lengths. */
  boneLengthLock: number;
  /** 0 follows each frame's measured palm shape, 1 uses only the learned shape. */
  palmRigidity: number;
  outlierRejection: boolean;
}
export const POSE_CORRECTOR_DEFAULTS: Readonly<PoseCorrectorSettings> = Object.freeze({
  steadiness: 1, responsiveness: 1, prediction: 100, boneLengthLock: .75, palmRigidity: .3, outlierRejection: true });
export const POSE_CORRECTOR_LIMITS = Object.freeze({
  steadiness: [.25, 4], responsiveness: [.25, 4], prediction: [0, 100], boneLengthLock: [0, 1], palmRigidity: [0, 1] } as const);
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
