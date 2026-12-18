export function mergedTabOrder(saved: readonly string[], visible: readonly string[]): string[];
export function applyTabOrder(list: Element, order?: string[]): boolean;
export function moveTab(tab: HTMLElement, index: number): boolean;
export function navigateTab(event: KeyboardEvent, tab: HTMLElement): HTMLElement | null;
export function installTabReorder(root?: Document | Element): void;
