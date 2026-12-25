/** Wires the version menu; returns the function that wires each version field to open it on a right click. */
export function createVersionMenu(menu: HTMLElement, options: {
  closeMenu(): void;
  placeMenu(menu: HTMLElement, x: number, y: number): void;
  /** The project shown now, so a menu opened on one project acts on nothing after another is chosen. */
  selectedId(): string | null;
}): (input: HTMLInputElement | null) => void;
