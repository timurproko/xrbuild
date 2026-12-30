// The Pointer tab's values as the page reads them. The runtime owns the look (`DEFAULT_POINTER_LOOK`, packages/runtime
// pointer-look.ts) and how a stored controller and dot choice draws (`controllerRayOn`, `controllerDotOn`, `handDotOn`);
// a test keeps these copies equal to it, because the page cannot import the runtime's TypeScript.
export interface PointerValues { rayColor: string; rayDot: boolean; dotStyle: string; dotScale: number; dotColor: string; handDot?: boolean; controllerDot?: boolean }
export const POINTER_DEFAULTS: Readonly<PointerValues> = Object.freeze({ rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' });
export const POINTER_DOT_STYLES = Object.freeze([
  { value: 'dot', label: 'Dot' },
  { value: 'ring', label: 'Ring' },
  { value: 'ring-dot', label: 'Ring with dot' },
]);
export const POINTER_DOT_SCALE = Object.freeze({ min: 1, max: 5, step: 0.1, default: 1 });
/** The form fields of the Pointer tab that set one `headset.pointer` value each; Dot's Mode sets the dots (`dotModePatch`). */
export const POINTER_FIELDS = Object.freeze({ pointerRayColor: 'rayColor', pointerDotStyle: 'dotStyle', pointerDotScale: 'dotScale', pointerDotColor: 'dotColor' });

/** The saved or live values over today's look. */
export const pointerLook = (...layers: Array<Partial<PointerValues> | null | undefined>): PointerValues => Object.assign({}, POINTER_DEFAULTS, ...layers.map(layer => Object.fromEntries(Object.entries(layer ?? {}).filter(([, value]) => value !== undefined))));

/** The inputs each Mode of the Pointer tab chooses among, in the order Input lists them. */
export const POINTER_INPUTS = Object.freeze(['hand', 'controller'] as const);
export type PointerInput = typeof POINTER_INPUTS[number];
export const POINTER_INPUT_LABELS: Readonly<Record<PointerInput, string>> = Object.freeze({ hand: 'Hands', controller: 'Controllers' });

export type ControllerModels = 'off' | 'simple' | 'realistic';
/** A stored controller choice as the Pointer tab shows it: the Controller switch draws the model, Ray pointer's Mode the ray. */
export function controllerChoice(models: ControllerModels, controllerRay: boolean | undefined): { drawn: boolean; ray: boolean } {
  return { drawn: models === 'realistic', ray: models === 'simple' || models === 'realistic' && controllerRay !== false };
}
/**
 * The stored values for the Controller switch and the controller's ray: the old Style values keep their meaning (Realistic,
 * Simple ray, Off), and only a model without its ray stores `controllerRay: false`. A null `controllerRay` removes it.
 */
export function controllerStored(drawn: boolean, ray: boolean): { controllerModels: ControllerModels; controllerRay: false | null } {
  return { controllerModels: drawn ? 'realistic' : ray ? 'simple' : 'off', controllerRay: drawn && !ray ? false : null };
}

export const controllerDotOn = (look: Pick<PointerValues, 'rayDot' | 'controllerDot'>): boolean => look.rayDot && look.controllerDot !== false;
/** A look saved before hands had their own dot showed it only on the hand ray, so an unset `handDot` follows the hand ray. */
export const handDotOn = (look: Pick<PointerValues, 'rayDot' | 'handDot'>, handRay: boolean): boolean => look.rayDot && (look.handDot ?? handRay);

/** The `headset.pointer` values Dot's Mode writes: each input's dot, and Dot on while either shows one. */
export function dotModePatch(hand: boolean, controller: boolean): Pick<Required<PointerValues>, 'rayDot' | 'handDot' | 'controllerDot'> {
  return { rayDot: hand || controller, handDot: hand, controllerDot: controller };
}
