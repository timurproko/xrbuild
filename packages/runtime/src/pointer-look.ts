// How a headset's pointers look: the ray's colour, and the dot each input shows where it meets a control (the only mark
// of a controller drawn without its model or ray). Run values `headset.pointer` stamp these into the page.
import { isCursorScale } from './cursor-style.ts';

export const POINTER_DOT_STYLES = ['dot', 'ring', 'ring-dot'] as const;
export type PointerDotStyle = typeof POINTER_DOT_STYLES[number];

export interface PointerLook {
  rayColor: string;
  /** the dot where a ray meets a control: off hides it on every input, whatever `handDot` and `controllerDot` say */
  rayDot: boolean;
  dotStyle: PointerDotStyle;
  /** a factor on the dot's size, 1 to 5 in steps of 0.1; 1 is a 5 mm radius */
  dotScale: number;
  dotColor: string;
  /** a tracked hand's dot; unset in a look saved before hands had their own (see `handDotOn`) */
  handDot?: boolean;
  /** a controller's dot; unset reads as on */
  controllerDot?: boolean;
}

/** Today's look: a white ray with a light-blue dot of 5 mm radius. */
export const DEFAULT_POINTER_LOOK: Readonly<PointerLook> = Object.freeze({ rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' });

export const isPointerColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
export const isPointerDotStyle = (value: unknown): value is PointerDotStyle => (POINTER_DOT_STYLES as readonly unknown[]).includes(value);

/** A stored or stamped look: each field that is not valid reads as its default, so one bad field never changes the others. */
export function resolvePointerLook(value: unknown): PointerLook {
  const d = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return {
    rayColor: isPointerColor(d.rayColor) ? d.rayColor : DEFAULT_POINTER_LOOK.rayColor,
    rayDot: typeof d.rayDot === 'boolean' ? d.rayDot : DEFAULT_POINTER_LOOK.rayDot,
    dotStyle: isPointerDotStyle(d.dotStyle) ? d.dotStyle : DEFAULT_POINTER_LOOK.dotStyle,
    dotScale: isCursorScale(d.dotScale) ? d.dotScale : DEFAULT_POINTER_LOOK.dotScale,
    dotColor: isPointerColor(d.dotColor) ? d.dotColor : DEFAULT_POINTER_LOOK.dotColor,
    ...(typeof d.handDot === 'boolean' ? { handDot: d.handDot } : {}),
    ...(typeof d.controllerDot === 'boolean' ? { controllerDot: d.controllerDot } : {}),
  };
}

/** Whether a controller shows its dot where its ray meets a control, with or without its beam. */
export const controllerDotOn = (look: PointerLook): boolean => look.rayDot && look.controllerDot !== false;

/**
 * Whether a tracked hand shows its dot, and so points at controls out of reach. A look saved before hands had their own
 * dot showed it only on the hand ray, so an unset `handDot` follows the hand ray and such an app never starts pointing
 * at a distance on its own.
 */
export const handDotOn = (look: PointerLook, handRay: boolean): boolean => look.rayDot && (look.handDot ?? handRay);
