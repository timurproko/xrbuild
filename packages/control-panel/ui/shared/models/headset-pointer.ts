// The Pointer tab's values as the page reads them. The runtime owns the look (`DEFAULT_POINTER_LOOK`, packages/runtime
// pointer-look.ts); a test keeps these constants equal to it, because the page cannot import the runtime's TypeScript.
export interface PointerValues { rayColor: string; rayDot: boolean; dotStyle: string; dotScale: number; dotColor: string }
export const POINTER_DEFAULTS: Readonly<PointerValues> = Object.freeze({ rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' });
export const POINTER_DOT_STYLES = Object.freeze([
  { value: 'dot', label: 'Dot filled' },
  { value: 'ring', label: 'Ring' },
  { value: 'ring-dot', label: 'Ring with dot' },
]);
export const POINTER_DOT_SCALE = Object.freeze({ min: 1, max: 5, step: 0.1, default: 1 });
/** The form fields of the Pointer tab and the `headset.pointer` value each one sets. */
export const POINTER_FIELDS = Object.freeze({ pointerRayColor: 'rayColor', pointerRayDot: 'rayDot', pointerDotStyle: 'dotStyle', pointerDotScale: 'dotScale', pointerDotColor: 'dotColor' });

/** The saved or live values over today's look. */
export const pointerLook = (...layers: Array<Partial<PointerValues> | null | undefined>): PointerValues => Object.assign({}, POINTER_DEFAULTS, ...layers.map(layer => Object.fromEntries(Object.entries(layer ?? {}).filter(([, value]) => value !== undefined))));
