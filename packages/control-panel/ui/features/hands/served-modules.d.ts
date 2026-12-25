// Modules the panel serves by URL rather than from this folder: the runtime's controller schema at /sdk/ and the controller art.
declare module '/sdk/*' {
  export const CONTROLLER_SLOTS: readonly { id: string; hand: string }[];
  export function slotValue(bindings: unknown, slot: unknown): string;
}
declare module '/shared/*' {
  export const SLOT_GROUP: Readonly<Record<string, string>>;
  export function controllerAnchors(hand: string): Record<string, unknown>;
  export function controllerArtSvg(hand: string): string;
}
