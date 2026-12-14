// Gesture icons for instructions ("WIPE the molecules away"): Lucide's own line icons (the kit's icon set), so every
// gesture shares the stroke, optical size and corner style of the kit's other icons and reads at a glance. Draw them
// with the kit Icon (or any Lucide renderer).
import { Hand, HandGrab, Minimize2, Pointer, Rotate3d, type IconNode } from 'lucide';

/** Press: a hand pointing with the index finger (Lucide `pointer`). */
export const Press: IconNode = Pointer;
/** Wipe: an open, flat hand (Lucide `hand`), the hand that sweeps across. */
export const Wipe: IconNode = Hand;
/** Grab: a hand closing around an object (Lucide `hand-grab`). */
export const Grab: IconNode = HandGrab;
/** Rotate: turning an object about its axes (Lucide `rotate-3d`). */
export const Rotate: IconNode = Rotate3d;
/** Pinch: two points moving together (Lucide `minimize-2`). */
export const Pinch: IconNode = Minimize2;

/** The gesture icons by name, for instructions chosen at run time. */
export const GESTURE_ICONS = Object.freeze({ press: Press, wipe: Wipe, grab: Grab, rotate: Rotate, pinch: Pinch });
export type GestureIconName = keyof typeof GESTURE_ICONS;
