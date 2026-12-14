// Gesture icons for instructions ("WIPE the molecules away"): flat line icons in Lucide's 24-unit box and stroke
// conventions (round caps and joins, no fills, no glow), so they sit with Lucide icons and draw with the theme's stroke.
// Each shows the hand's motion, not a hand: a mark and an arrow read at a glance at icon size on a 3D display.
import type { IconNode } from 'lucide';

/** Press: a fingertip's path straight down onto a target. */
export const Press: IconNode = [
  ['path', { d: 'M12 3v8' }],
  ['path', { d: 'm8.5 7.5 3.5 3.5 3.5-3.5' }],
  ['circle', { cx: '12', cy: '17.5', r: '3.5' }],
];

/** Wipe (sweep): a flat hand's arc across, clearing marks in its path. */
export const Wipe: IconNode = [
  ['path', { d: 'M3.5 14c2.5-5 14.5-5 17 0' }],
  ['path', { d: 'm17.2 10.4 3.3 3.6-4.8 1' }],
  ['path', { d: 'M7 19h.01' }],
  ['path', { d: 'M12 19h.01' }],
  ['path', { d: 'M17 19h.01' }],
];

/** Grab: fingers closing around an object (a square held in a bracket of fingers). */
export const Grab: IconNode = [
  ['rect', { x: '8.5', y: '8.5', width: '7', height: '7', rx: '1.5' }],
  ['path', { d: 'M5 9V7a2 2 0 0 1 2-2h2' }],
  ['path', { d: 'M15 5h2a2 2 0 0 1 2 2v2' }],
  ['path', { d: 'M19 15v2a2 2 0 0 1-2 2h-2' }],
  ['path', { d: 'M9 19H7a2 2 0 0 1-2-2v-2' }],
];

/** Rotate: a held object turned about its centre. */
export const Rotate: IconNode = [
  ['path', { d: 'M20 12a8 8 0 1 1-2.35-5.65' }],
  ['path', { d: 'M20 4v4.5h-4.5' }],
  ['circle', { cx: '12', cy: '12', r: '2' }],
];

/** Pinch: thumb and index tip moving together to one point. */
export const Pinch: IconNode = [
  ['path', { d: 'm4.5 4.5 5 5' }],
  ['path', { d: 'M9.5 5v4.5H5' }],
  ['path', { d: 'm19.5 19.5-5-5' }],
  ['path', { d: 'M14.5 19v-4.5H19' }],
];

/** The gesture icons by name, for instructions chosen at run time. */
export const GESTURE_ICONS = Object.freeze({ press: Press, wipe: Wipe, grab: Grab, rotate: Rotate, pinch: Pinch });
export type GestureIconName = keyof typeof GESTURE_ICONS;
