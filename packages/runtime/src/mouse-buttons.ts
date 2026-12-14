// Mouse buttons as app input (mouse-buttons): which buttons a real mouse pressed and released over the app, by name.
// Pointer events report a press of a second button while another is held as a pointermove (a chord), so buttons are
// tracked from each event's `buttons` mask rather than from pointerdown/pointerup alone.
import type * as THREE from 'three';

export type MouseButtonName = 'left' | 'middle' | 'right' | 'back' | 'forward';

/** One button pressed (`down`) or released (`up`) over the app surface. */
export interface MouseButtonEvent {
  type: 'down' | 'up';
  button: MouseButtonName;
  /** Every button held after this change, in left, middle, right, back, forward order. */
  buttons: readonly MouseButtonName[];
  /** Where the pointer is on the canvas, 0..1 from the top left. */
  u: number;
  v: number;
  /** The pick ray through that point, in world coordinates, as the interaction targets use it. */
  ray: THREE.Ray;
  /** The pointer event that carried the change. */
  event: PointerEvent;
}
export type MouseButtonListener = (event: MouseButtonEvent) => void;

const BITS: ReadonlyArray<readonly [number, MouseButtonName]> = [[1, 'left'], [4, 'middle'], [2, 'right'], [8, 'back'], [16, 'forward']];
/** Button names held in a PointerEvent `buttons` mask. */
export const mouseButtonsOf = (mask: number): MouseButtonName[] => BITS.filter(([bit]) => (mask & bit) !== 0).map(([, name]) => name);

/** Turns successive `buttons` masks into the presses and releases between them (releases first). */
export class MouseButtonTracker {
  private mask = 0;
  get held(): MouseButtonName[] { return mouseButtonsOf(this.mask); }
  update(buttons: number): Array<{ type: 'down' | 'up'; button: MouseButtonName }> {
    const next = Number.isInteger(buttons) && buttons > 0 ? buttons & 31 : 0, previous = this.mask;
    this.mask = next;
    return [
      ...BITS.filter(([bit]) => (previous & bit) && !(next & bit)).map(([, button]) => ({ type: 'up' as const, button })),
      ...BITS.filter(([bit]) => !(previous & bit) && (next & bit)).map(([, button]) => ({ type: 'down' as const, button })),
    ];
  }
}

/** Keeps the browser's context menu off the app page (a right click is app input); returns the undo. */
export function suppressContextMenu(target: EventTarget | null | undefined): () => void {
  if (!target?.addEventListener) return () => {};
  const prevent = (event: Event) => event.preventDefault();
  target.addEventListener('contextmenu', prevent);
  return () => target.removeEventListener('contextmenu', prevent);
}
