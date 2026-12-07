/** Shared finite cursor policy; usable by launchers without constructing a renderer. */
export const CURSOR_STYLES = ['auto', 'system', 'ring', 'ring-dot', 'arrow'] as const;
export type CursorStyle = typeof CURSOR_STYLES[number];
/** A style the page actually shows: `auto` resolved for the current display and view. */
export type EffectiveCursorStyle = Exclude<CursorStyle, 'auto'>;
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
 * (ordinary desktops, 2D view, a fallback display). Explicit styles are kept on every display and view.
 */
export function resolveEffectiveStyle(style: CursorStyle, context: CursorContext): EffectiveCursorStyle {
  if (style !== 'auto') return style;
  return context.stereo && context.pointerSpansPanel ? 'arrow' : 'system';
}
