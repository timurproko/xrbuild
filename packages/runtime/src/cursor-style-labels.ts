import { CURSOR_SCALE, CURSOR_STYLES, DEFAULT_CURSOR_STYLE } from './cursor-style.ts';

/** Display names for the cursor styles; a style without one shows its id in words. */
export const CURSOR_STYLE_LABELS: Readonly<Record<string, string>> = {
  auto: 'Auto', system: 'System', ring: 'Ring', 'ring-dot': 'Ring with hover dot', arrow: 'Arrow',
};
export function cursorStyleLabel(style: string): string {
  return CURSOR_STYLE_LABELS[style] ?? style.split('-').map((word, index) => index ? word : word[0]!.toUpperCase() + word.slice(1)).join(' ');
}
/** The styles an app can choose, in the runtime's order, with their names and the runtime default; and the scale's range. */
export function cursorStyleChoices(): { styles: { value: string; label: string }[]; default: string; scale: typeof CURSOR_SCALE } {
  return { styles: CURSOR_STYLES.map(value => ({ value, label: cursorStyleLabel(value) })), default: DEFAULT_CURSOR_STYLE, scale: CURSOR_SCALE };
}
