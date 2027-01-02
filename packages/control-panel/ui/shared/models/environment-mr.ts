// What MR shows over the room, as the Environment section edits it. The runtime owns the look (`MR_LOOK_DEFAULT`, packages/runtime
// xr-environment.ts); a test keeps these copies equal to it, because the page cannot import the runtime's TypeScript.
export interface MrValues { brightness: number; tint: string; strength: number }
export const MR_DEFAULTS: Readonly<MrValues> = Object.freeze({ brightness: 100, tint: '#ff9a4a', strength: 0 });
export const MR_PERCENT = Object.freeze({ min: 0, max: 100, step: 1 });
/** The form fields of the Environment section that set one MR value each. */
export const MR_FIELDS = Object.freeze({ environmentBrightness: 'brightness', environmentTint: 'tint', environmentTintStrength: 'strength' } as const);
/** Picking a Tint colour at Strength 0% would show nothing, so the pick raises Strength to this. */
export const MR_TINT_PICK_STRENGTH = 25;
export const pickTint = (values: MrValues, tint: string): MrValues => ({ ...values, tint, strength: values.strength === 0 ? MR_TINT_PICK_STRENGTH : values.strength });
type StoredMr = { brightness?: number; tint?: string; tintStrength?: number };

/** The saved `headset.environment` over the defaults. */
export const savedMr = (environment: StoredMr | null | undefined): MrValues => ({ brightness: environment?.brightness ?? MR_DEFAULTS.brightness, tint: environment?.tint ?? MR_DEFAULTS.tint, strength: environment?.tintStrength ?? MR_DEFAULTS.strength });

/** `headset.environment` with the MR values replaced, each left out at its default, so a value put back to its default is no longer saved. */
export function withMr<E extends StoredMr>(environment: E | null | undefined, values: MrValues): Omit<E, 'brightness' | 'tint' | 'tintStrength'> & StoredMr {
  const { brightness: _brightness, tint: _tint, tintStrength: _strength, ...rest } = (environment ?? {}) as E;
  return { ...rest, ...(values.brightness !== MR_DEFAULTS.brightness ? { brightness: values.brightness } : {}), ...(values.tint.toLowerCase() !== MR_DEFAULTS.tint ? { tint: values.tint.toLowerCase() } : {}), ...(values.strength !== MR_DEFAULTS.strength ? { tintStrength: values.strength } : {}) };
}
