// The portable Run payload shared by the new preset library and app working copies: what a person chose, per Run platform.
// Pure storage shape: nothing here reads a manifest, preference, device or library, fills a default or drops a hidden choice.
import { isCursorScale, isCursorStyle, isPointerColor, isPointerDotStyle, isQualityPreset, renderingChoiceErrors, schemaBindingsErrors, selectRendering, type CursorStyle, type QualityPreset, type RenderingChoice, type SchemaBindings } from '@app/runtime';
import { GOVERNOR_TUNING, isGovernorTuning } from '../ui/shared/models/frame-governor-tuning.ts';
import { checkedDomain } from './package-storage.ts';
import { validHandPresetId } from './hand-preset-id.ts';
import { isRunPlatform, parsePluginBlocks, plainList, plainRecord, PortableRunValueError, type PluginBlock } from './portable-run-plugins.ts';

import type { RunPlatform, DisplayChoice, MonitorChoice, PointerInput, HeadsetInput, GeneralHost, GeneralDesktop, GeneralHeadset, PortableControllers, PortablePointer, PortableMain, PortableMouse, PortableHands, PortableDebug, PortableRender, PortableRunValuesByPlatform, PortableRunValues } from '../ui/shared/models/portable-run-types.ts';
export type { RunPlatform, DisplayChoice, MonitorChoice, PointerInput, HeadsetInput, GeneralHost, GeneralDesktop, GeneralHeadset, PortableControllers, PortablePointer, PortableMouse, PortableHands, PortableDebug, PortableRender, PortableRunValuesByPlatform, PortableRunValues } from '../ui/shared/models/portable-run-types.ts';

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
  if (key === 'upscaler') return selectRendering({ upscaler: value }).upscaler;
  return key === 'renderScale' ? Math.round((value as number) * 4) / 4 : key === 'foveation' ? Math.round((value as number) * 10) / 10 : value;
};

const host = { monitor: matches(MONITOR), inputs: inputs('mouse', 'keyboard', 'hand'), fullscreen: bool, perspective: bool };
/** Text, judged by the packager's own Domain rule; an empty one is kept as the explicit choice of no Domain. */
const main = group({ domain: (value, field) => {
  if (typeof value !== 'string') return refuse(field);
  try { checkedDomain(value); } catch { return refuse(field); }
  return value;
} });
const mouse = group({ cursor: when(isCursorStyle), cursorScale: (value, field) => isCursorScale(value) ? Number(value.toFixed(1)) : refuse(field) });
const pointer = group({ rayColor: when(isPointerColor), rayDot: bool, dotStyle: when(isPointerDotStyle), dotScale: (value, field) => isCursorScale(value) ? Number(value.toFixed(1)) : refuse(field), dotColor: when(isPointerColor), handDot: bool, controllerDot: bool });
/** The Color (VR) and the MR look, each kept only when set: a View type or preset an earlier build saved reads as Color and is dropped. */
const environment: Field = (value, field) => {
  const source = plainRecord(value, field, ['view', 'color', 'preset', 'brightness', 'tint', 'tintStrength']);
  const percent = (key: string) => typeof source[key] === 'number' && Number.isFinite(source[key]) && source[key] >= 0 && source[key] <= 100 ? source[key] : refuse(`${field} ${key}`);
  const color = (key: string) => isPointerColor(source[key]) ? source[key].toLowerCase() : refuse(`${field} ${key}`);
  const kept = Object.fromEntries([...('color' in source ? [['color', color('color')]] : []), ...('brightness' in source ? [['brightness', percent('brightness')]] : []), ...('tint' in source ? [['tint', color('tint')]] : []), ...('tintStrength' in source ? [['tintStrength', percent('tintStrength')]] : [])]);
  return Object.keys(kept).length ? kept : undefined;
};
const hands = required('presetId', when(value => validHandPresetId(value) && value !== 'default'));
const debug = group({ layoutIds: (value, field) => {
  const ids = plainList(value, field, MAX_LAYOUTS);
  return ids.every(id => typeof id === 'string' && LAYOUT.test(id) && id !== 'none') ? [...new Set(ids as string[])].sort() : refuse(field);
}, overlay: bool, closeButton: bool });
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
  desktop: { main, general: group({ display: matches(DISPLAY), ...host, frameGovernor: bool, ...governorTuning }), mouse, hands, debug, render, plugins },
  // Each field is checked on its own: an input edit never rejects or erases the saved ray or model choice.
  headset: { general: group({ inputs: inputs('hand', 'controller'), handRay: bool, controllerModels: oneOf('off', 'realistic', 'simple'), controllerRay: bool, mode: oneOf('vr', 'mr'), environment }), pointer, hands, controllers, render: group({ antialias: rendering('antialias'), renderScale: rendering('renderScale'), foveation: rendering('foveation') }), plugins },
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
