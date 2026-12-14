// How frosted the kit's glass panels are (the Board's surface, the Dialog's pane, GlassCard and GuideBar). Glass themes
// read it when they style a panel: 'light' lets the scene behind read, 'regular' (the default) blurs it so text on the
// panel reads on any background, 'strong' turns it into soft colour. Themes without glass panels ignore it.
import type * as THREE from 'three';

export type Frost = 'light' | 'regular' | 'strong';
export const FROST_LEVELS: readonly Frost[] = Object.freeze(['light', 'regular', 'strong']);
let fallback: Frost = 'regular';

const valid = (value: unknown): value is Frost => typeof value === 'string' && (FROST_LEVELS as readonly string[]).includes(value);

/**
 * The frost of every glass panel that does not choose its own. Panels styled after the call use it; set it before
 * building the UI (or set the theme again to restyle existing panels).
 */
export function setDefaultFrost(frost: Frost): void {
  if (!valid(frost)) throw new TypeError(`frost must be one of ${FROST_LEVELS.join(', ')}`);
  fallback = frost;
}
export const defaultFrost = (): Frost => fallback;

/** Marks a panel's material with its own frost (kept through theme changes); undefined leaves the default. */
export function withFrost<T extends THREE.Material>(material: T, frost: Frost | undefined): T {
  if (frost !== undefined) {
    if (!valid(frost)) throw new TypeError(`frost must be one of ${FROST_LEVELS.join(', ')}`);
    material.userData.frost = frost;
  }
  return material;
}

/** The frost a panel's material asks for. */
export const frostOf = (material: THREE.Material): Frost => valid(material.userData.frost) ? material.userData.frost : fallback;
