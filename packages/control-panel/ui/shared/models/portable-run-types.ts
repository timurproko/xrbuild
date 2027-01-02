// The portable Run payload's types, per Run platform: what a person chose, stored in a preset or an app's working copy.
// Types only, so the server and the page share one declaration with no runtime code. The server's values module
// (src/portable-run-values.ts) and its plugin codec re-export these names.
import type { CursorStyle, QualityPreset, RenderingChoice, SchemaBindings } from '@app/runtime';

/** Scopes a record; it is never a value inside the payload. */
export type RunPlatform = 'browser' | 'desktop' | 'headset';
/** A logical display: the desktop or a stable provider name. Mapping it to a device is local resolution. */
export type DisplayChoice = 'desktop' | `provider:${string}`;
/** A semantic monitor slot, never a monitor number or a name derived from hardware. */
export type MonitorChoice = 'primary' | `slot:${string}`;
export type PointerInput = 'mouse' | 'keyboard' | 'hand';
export type HeadsetInput = 'hand' | 'controller';
/** `perspective: true` is the perspective view: the inverse of the older `flat`. */
export interface GeneralHost { monitor?: MonitorChoice; inputs?: PointerInput[]; fullscreen?: boolean; perspective?: boolean }
/** The desktop host's own switch, whether the page frame rate may drop while camera tracking falls behind, and its steppers. */
export interface GeneralDesktop extends GeneralHost { frameGovernor?: boolean; frameGovernorMinFps?: number; frameGovernorTargetHz?: number; frameGovernorStepFps?: number }
/** Hand ray, Controller models and the controller ray stay saved whatever the inputs are. */
export interface GeneralHeadset { inputs?: HeadsetInput[]; handRay?: boolean; controllerModels?: 'off' | 'realistic' | 'simple'; controllerRay?: boolean; mode?: 'vr' | 'mr'; environment?: PortableEnvironment }
/** Both controllers' bindings, whole: an input a hand does not name does nothing. Absent, the app's own mapping applies. */
export type PortableControllers = SchemaBindings;
/** The headset's Environment: VR's Color behind the app, and what MR puts over the room (each MR value is left out at its default). */
export interface PortableEnvironment { color?: string; brightness?: number; tint?: string; tintStrength?: number }
/** The headset's ray colour and dot look (`headset.pointer`); an absent field is today's look. */
export interface PortablePointer { rayColor?: string; rayDot?: boolean; dotStyle?: 'dot' | 'ring' | 'ring-dot'; dotScale?: number; dotColor?: string; handDot?: boolean; controllerDot?: boolean }
/** The Windows package data folder's Domain; an explicit empty one means no Domain. */
export interface PortableMain { domain?: string }
export interface PortableMouse { cursor?: CursorStyle; cursorScale?: number }
export interface PortableHands { presetId: string }
/**
 * Desktop's Debug tab: the chosen layouts, whether the overlay shows them in the app and whether the app draws its close X.
 * An absent `overlay` or `closeButton` is the app's own choice.
 */
export interface PortableDebug { layoutIds?: string[]; overlay?: boolean; closeButton?: boolean }
/** An absent field is Inherit; a saved `auto`, `off` or scale 1 is an explicit choice. */
export interface PortableRender extends RenderingChoice { preset?: QualityPreset }

/** A boolean, a bounded finite number, or an enum token; a string is never free text. */
export type PluginScalar = boolean | number | string;
/** One plugin's stored values inside a Run payload, keyed by its owner, schema and schema version. */
export interface PluginBlock { owner: string; schema: string; schemaVersion: string; values: Record<string, PluginScalar> }

export interface PortableRunValuesByPlatform {
  browser: { general?: GeneralHost; mouse?: PortableMouse; hands?: PortableHands; render?: PortableRender; plugins?: PluginBlock[] };
  desktop: { main?: PortableMain; general?: GeneralDesktop & { display?: DisplayChoice }; mouse?: PortableMouse; hands?: PortableHands; debug?: PortableDebug; render?: PortableRender; plugins?: PluginBlock[] };
  headset: { general?: GeneralHeadset; pointer?: PortablePointer; hands?: PortableHands; controllers?: PortableControllers; render?: PortableRender; plugins?: PluginBlock[] };
}
export type PortableRunValues<P extends RunPlatform = RunPlatform> = PortableRunValuesByPlatform[P];
