// Modules the panel serves by URL rather than from this folder: the runtime's controller schema at /sdk/ and the controller art.
declare module '/sdk/controller-schemas*' {
  export const CONTROLLER_SLOTS: readonly { id: string; hand: string }[];
  export function slotValue(bindings: unknown, slot: unknown): string;
}
declare module '/shared/controller-art*' {
  export const SLOT_GROUP: Readonly<Record<string, string>>;
  export function controllerAnchors(hand: string): Record<string, unknown>;
  export function controllerArtSvg(hand: string): string;
}
declare module '/sdk/protocol*' {
  /** Decodes one provider message; its shape is the SDK's, read by the session and the recorder. */
  export function decodeMessage(data: ArrayBuffer | Uint8Array | string): unknown;
}
declare module '/sdk/hand-profile*' {
  /** Normalizes a hand profile to the SDK's full shape. */
  export function handProfile(profile: unknown): Record<string, unknown>;
}
