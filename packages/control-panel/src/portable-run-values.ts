// The portable Run payload shared by the new preset library and app working copies: what a person chose, per Run platform.
// Pure storage shape: nothing here reads a manifest, preference, device or library, fills a default or drops a hidden choice.
<<<<<<< HEAD
import { isCursorScale, isCursorStyle, isQualityPreset, renderingChoiceErrors, schemaBindingsErrors, type CursorStyle, type QualityPreset, type RenderingChoice, type SchemaBindings } from '@app/runtime';
import { GOVERNOR_TUNING, isGovernorTuning } from '../ui/shared/models/frame-governor-tuning.ts';
=======
import { isCursorScale, isCursorStyle, isPointerColor, isPointerDotStyle, isQualityPreset, renderingChoiceErrors, schemaBindingsErrors, type CursorStyle, type QualityPreset, type RenderingChoice, type SchemaBindings } from '@app/runtime';
import { GOVERNOR_TUNING, isGovernorTuning } from '../ui/shared/models/frame-governor-tuning.js';
>>>>>>> 24c9bd3b0 (feat(headset): add a Pointer tab with a live preview and live controller options)
import { validHandPresetId } from './hand-preset-id.ts';
import { isRunPlatform, parsePluginBlocks, plainList, plainRecord, PortableRunValueError, type PluginBlock } from './portable-run-plugins.ts';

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
/** Hand ray and Controller models stay saved whatever the inputs are. */
export interface GeneralHeadset { inputs?: HeadsetInput[]; handRay?: boolean; controllerModels?: 'off' | 'realistic' | 'simple' }
/** Both controllers' bindings, whole: an input a hand does not name does nothing. Absent, the app's own mapping applies. */
export type PortableControllers = SchemaBindings;
/** The headset's ray colour and dot look (`headset.pointer`); an absent field is today's look. */
export interface PortablePointer { rayColor?: string; rayDot?: boolean; dotStyle?: 'dot' | 'ring' | 'ring-dot'; dotScale?: number; dotColor?: string }
export interface PortableMouse { cursor?: CursorStyle; cursorScale?: number }
export interface PortableHands { presetId: string }
export interface PortableDebug { layoutIds: string[] }
/** An absent field is Inherit; a saved `auto`, `off` or scale 1 is an explicit choice. */
export interface PortableRender extends RenderingChoice { preset?: QualityPreset }
export interface PortableRunValuesByPlatform {
  browser: { general?: GeneralHost; mouse?: PortableMouse; hands?: PortableHands; render?: PortableRender; plugins?: PluginBlock[] };
  desktop: { general?: GeneralDesktop & { display?: DisplayChoice }; mouse?: PortableMouse; hands?: PortableHands; debug?: PortableDebug; render?: PortableRender; plugins?: PluginBlock[] };
  headset: { general?: GeneralHeadset; pointer?: PortablePointer; hands?: PortableHands; controllers?: PortableControllers; render?: PortableRender; plugins?: PluginBlock[] };
}
export type PortableRunValues<P extends RunPlatform = RunPlatform> = PortableRunValuesByPlatform[P];

type Field = (value: unknown, field: string) => unknown;
const MAX_LAYOUTS = 64;
const LOGICAL_ID = '[a-z][a-z0-9-]{0,47}', DISPLAY = new RegExp(`^(?:desktop|provider:${LOGICAL_ID})$`), MONITOR = new RegExp(`^(?:primary|slot:${LOGICAL_ID})$`);
const LAYOUT = /^[a-z0-9][a-z0-9-]{0,47}$/;

const refuse = (field: string): never => { throw new PortableRunValueError(`${field} is invalid`); };
const when = (valid: (value: unknown) => boolean): Field => (value, field) => valid(value) ? value : refuse(field);
const bool = when(value => typeof value === 'boolean');
const oneOf = (...choices: string[]) => when(value => choices.includes(value as string));
const matches = (pattern: RegExp) => when(value => typeof value === 'string' && pattern.test(value));
/** A distinct choice list in canonical order; an empty list is an explicit choice. */
const inputs = (...order: string[]): Field => (value, field) => {
  const list = plainList(value, field, order.length);
  return list.every(item => order.includes(item as string)) && new Set(list).size === list.length ? order.filter(item => list.includes(item)) : refuse(field);
};
/** A sparse group: only fields present in the input, undefined when there are none. */
const group = (fields: Record<string, Field>): Field => (value, field) => {
  const source = plainRecord(value, field, Object.keys(fields));
  const entries = Object.keys(fields).filter(key => key in source).map(key => [key, fields[key](source[key], `${field} ${key}`)]);
  return entries.length ? Object.fromEntries(entries) : undefined;
};
const required = (key: string, check: Field): Field => (value, field) => {
  const source = plainRecord(value, field, [key]);
  return key in source ? { [key]: check(source[key], `${field} ${key}`) } : refuse(field);
};
const rendering = (key: keyof RenderingChoice): Field => (value, field) => {
  if (renderingChoiceErrors({ [key]: value }).length) return refuse(field);
  return key === 'renderScale' ? Math.round((value as number) * 4) / 4 : key === 'foveation' ? Math.round((value as number) * 10) / 10 : value;
};

const host = { monitor: matches(MONITOR), inputs: inputs('mouse', 'keyboard', 'hand'), fullscreen: bool, perspective: bool };
const mouse = group({ cursor: when(isCursorStyle), cursorScale: (value, field) => isCursorScale(value) ? Number(value.toFixed(1)) : refuse(field) });
const pointer = group({ rayColor: when(isPointerColor), rayDot: bool, dotStyle: when(isPointerDotStyle), dotScale: (value, field) => isCursorScale(value) ? Number(value.toFixed(1)) : refuse(field), dotColor: when(isPointerColor) });
const hands = required('presetId', when(value => validHandPresetId(value) && value !== 'default'));
const debug = required('layoutIds', (value, field) => {
  const ids = plainList(value, field, MAX_LAYOUTS);
  return ids.every(id => typeof id === 'string' && LAYOUT.test(id) && id !== 'none') ? [...new Set(ids as string[])].sort() : refuse(field);
});
const render = group({ antialias: rendering('antialias'), ambientOcclusion: rendering('ambientOcclusion'), renderScale: rendering('renderScale'), upscale: rendering('upscale'), upscaler: rendering('upscaler'), eyeWidth: rendering('eyeWidth'), foveation: rendering('foveation'), quality: rendering('quality'), preset: when(isQualityPreset) });
const governorTuning = Object.fromEntries(GOVERNOR_TUNING.map(setting => [setting.key, when(value => isGovernorTuning(setting, value))]));
const plugins: Field = value => { const blocks = parsePluginBlocks(value); return blocks.length ? blocks : undefined; };
/** Both hands are stored together, so a preset carries a whole mapping and never mixes one hand with the app's other. */
const controllers: Field = (value, field) => {
  const source = plainRecord(value, field, ['left', 'right']);
  if (!('left' in source) || !('right' in source) || schemaBindingsErrors(source).length) return refuse(field);
  const hand = (side: unknown) => ({ ...plainRecord(side, field) }) as SchemaBindings['left'];
  return { left: hand(source.left), right: hand(source.right) };
};
const PAYLOADS: Record<RunPlatform, Record<string, Field>> = {
  browser: { general: group(host), mouse, hands, render, plugins },
  desktop: { general: group({ display: matches(DISPLAY), ...host, frameGovernor: bool, ...governorTuning }), mouse, hands, debug, render, plugins },
  // Each field is checked on its own: an input edit never rejects or erases the saved ray or model choice.
  headset: { general: group({ inputs: inputs('hand', 'controller'), handRay: bool, controllerModels: oneOf('off', 'realistic', 'simple') }), pointer, hands, controllers, render: group({ antialias: rendering('antialias'), renderScale: rendering('renderScale'), foveation: rendering('foveation') }), plugins },
};

/**
 * Check and normalize one platform's payload into a detached value. Refuses every field that platform does not store, rather than
 * stripping it. Referenced libraries, hardware and plugin owners are not looked up.
 */
export function parsePortableRunValues<P extends RunPlatform>(platform: P, raw: unknown): PortableRunValues<P> {
  if (!isRunPlatform(platform)) throw new PortableRunValueError('Run platform is invalid');
  const fields = PAYLOADS[platform as RunPlatform], source = plainRecord(raw, 'Run values', Object.keys(fields)), values: Record<string, unknown> = {};
  for (const key of Object.keys(fields)) {
    if (!(key in source)) continue;
    const value = fields[key](source[key], `Run ${key}`);
    if (value !== undefined) values[key] = value;
  }
  return values as PortableRunValues<P>;
}
