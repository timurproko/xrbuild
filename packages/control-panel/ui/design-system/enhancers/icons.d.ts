import type { XrbIconName } from '../design-system.js';

/** Every icon's SVG markup, by name. */
export const icons: Readonly<Record<XrbIconName, string>>;
export function iconSvg(name: XrbIconName): string;
export function installIcons(root?: Document | Element): () => void;
