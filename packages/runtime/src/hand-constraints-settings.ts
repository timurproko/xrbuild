/** Constraints' setting values: type, defaults, limits and sanitising. Imported only by the lazily loaded layer; the registration side keeps its own declaration table in hand-correction-settings.ts so the lazy chunk never imports back from the entry chunk. */
export interface ConstraintsSettings {
  /** 0 keeps each finger's measured sideways bend at its middle and end joints, 1 removes it. */
  fingerHinge: number;
  /** Soft anatomical limits on every finger joint. */
  jointLimits: boolean;
  /** Degrees each knuckle may spread sideways; the limit halves as the finger bends to 90 degrees. */
  spreadLimit: number;
  /** 0 leaves the end joint as measured, 1 pulls it to two thirds of the middle joint's bend. */
  dipFollowsPip: number;
  /** Treat the thumb's knuckle and end joint as hinges too. */
  thumbHinges: boolean;
  /** 0 weights the fingertip half as much as the joint behind it, 1 weights it ten times as much and holds it where it was measured. */
  fingertipHold: number;
}
export const CONSTRAINTS_DEFAULTS: Readonly<ConstraintsSettings> = Object.freeze({
  fingerHinge: 1, jointLimits: true, spreadLimit: 20, dipFollowsPip: .3, thumbHinges: true, fingertipHold: 1 });
export const CONSTRAINTS_LIMITS = Object.freeze({
  fingerHinge: [0, 1], spreadLimit: [10, 30], dipFollowsPip: [0, 1], fingertipHold: [0, 1] } as const);
/** Anything missing or out of range falls back to the default or the nearest limit; never throws. */
export function constraintsSettings(value: Readonly<Record<string, unknown>> = {}): ConstraintsSettings {
  const out: Record<string, number | boolean> = { ...CONSTRAINTS_DEFAULTS };
  for (const [key, [lo, hi]] of Object.entries(CONSTRAINTS_LIMITS)) {
    const v = value[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = Math.min(hi, Math.max(lo, v));
  }
  for (const key of ['jointLimits', 'thumbHinges']) if (typeof value[key] === 'boolean') out[key] = value[key];
  return out as unknown as ConstraintsSettings;
}
