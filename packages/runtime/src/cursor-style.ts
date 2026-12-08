/** Shared finite cursor policy; usable by launchers without constructing a renderer. */
export const CURSOR_STYLES = ['auto', 'system', 'ring', 'ring-dot', 'arrow'] as const;
export type CursorStyle = typeof CURSOR_STYLES[number];
/**
 * A style the page actually shows: `auto` resolved for the current display and view. `pointer` is the system pointer
 * drawn in the scene, for `system` where the operating system's pointer is not part of the 3D picture.
 */
export type EffectiveCursorStyle = Exclude<CursorStyle, 'auto'> | 'pointer';
/** The style the host hears; it only tells whether the operating system's pointer is shown. */
export type NativeCursorStyle = Exclude<EffectiveCursorStyle, 'pointer'>;
export const DEFAULT_CURSOR_STYLE: CursorStyle = 'auto';
export function isCursorStyle(value: unknown): value is CursorStyle {
  return (CURSOR_STYLES as readonly unknown[]).includes(value);
}
export function resolveCursorStyle(value: unknown): CursorStyle {
  return isCursorStyle(value) ? value : DEFAULT_CURSOR_STYLE;
}

export interface CursorContext {
  /** the page shows both eyes (3D view) */
  stereo: boolean;
  /** the display's window shows the whole panel, so the system pointer is not part of the 3D picture */
  pointerSpansPanel: boolean;
}

/**
 * `auto`: the scene arrow in stereo on a display whose window spans the panel, the system pointer otherwise
 * (ordinary desktops, 2D view, a fallback display). `system`: on that same display and view, the operating system's
 * pointer is not part of the 3D picture, so the system pointer is drawn in the scene (`pointer`); elsewhere it is the
 * real one. The other styles are kept on every display and view.
 */
export function resolveEffectiveStyle(style: CursorStyle, context: CursorContext): EffectiveCursorStyle {
  const scene = context.stereo && context.pointerSpansPanel;
  if (style === 'auto') return scene ? 'arrow' : 'system';
  if (style === 'system') return scene ? 'pointer' : 'system';
  return style;
}

/**
 * What the host hears. The host shows the operating system's pointer for `system` only and hides it for every other
 * style; it knows no `pointer`, so a drawn system pointer is sent as `arrow` (both hide the real pointer).
 */
export function nativeCursorStyle(style: EffectiveCursorStyle): NativeCursorStyle {
  return style === 'pointer' ? 'arrow' : style;
}

/** The cursor's size, a factor on every cursor drawn in the scene (arrow, ring, ring with dot, drawn system pointer). */
export const CURSOR_SCALE = Object.freeze({ min: 1, max: 5, step: 0.1, default: 1 });
/** A scale from CURSOR_SCALE.min to .max in steps of .step. */
export function isCursorScale(value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < CURSOR_SCALE.min || value > CURSOR_SCALE.max) return false;
  const steps = value / CURSOR_SCALE.step;
  return Math.abs(steps - Math.round(steps)) < 1e-6;
}
/** A scale as stored: a valid one, or one from before the minimum was 1 (above 0, below 1), which reads as 1. */
export function isStoredCursorScale(value: unknown): value is number {
  return isCursorScale(value) || typeof value === 'number' && Number.isFinite(value) && value > 0 && value < CURSOR_SCALE.min;
}
/** A valid scale (a number, or its text as a launch parameter gives it); one below the minimum reads as the minimum; else the default. */
export function resolveCursorScale(value: unknown): number {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof number === 'number' && Number.isFinite(number) && number > 0 && number < CURSOR_SCALE.min) return CURSOR_SCALE.min;
  return isCursorScale(number) ? Number(number.toFixed(1)) : CURSOR_SCALE.default;
}
