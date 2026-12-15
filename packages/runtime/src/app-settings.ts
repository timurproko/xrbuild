/** App-owned settings; independent of rendering and component library settings. */
interface BaseSetting { id: string; label: string }
export type AppSetting = BaseSetting & (
  | { type: 'enum'; default: string; choices: readonly { id: string; label: string }[] }
  | { type: 'toggle'; default: boolean }
  | { type: 'number'; default: number; min: number; max: number; step: number }
);
export type AppSettingValue = string | boolean | number;
export type AppSettingValues = Record<string, AppSettingValue>;
interface SettingError { field: string; message: string }

const MAX_SETTINGS = 16, MAX_CHOICES = 16;
export const APP_SETTINGS_PAYLOAD_MAX = 1280;
export const APP_SETTINGS_PARAMETER = 'app-settings';
const id = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(v)
  && v !== 'constructor' && v !== 'prototype' && !Object.hasOwn(Object.prototype, v);
const label = (v: unknown) => typeof v === 'string' && v.length <= 80 && !!v.trim() && !/[\x00-\x1f\x7f]/.test(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object'
  && [Object.prototype, null].includes(Object.getPrototypeOf(v));

/** Use the decimal representation of each JSON number, not floating-point division or subtraction. */
function decimal(v: number): { digits: bigint; exponent: number } {
  const [mantissa, power = '0'] = v.toString().split('e');
  const [whole, fraction = ''] = mantissa.split('.');
  return { digits: BigInt(whole + fraction), exponent: Number(power) - fraction.length };
}

function numberSetting(v: unknown, min: number, max: number, step: number): v is number {
  if (!finite(v) || v < min || v > max) return false;
  const [value, lower, increment] = [v, min, step].map(decimal);
  const exponent = Math.min(value.exponent, lower.exponent, increment.exponent);
  const scaled = (part: ReturnType<typeof decimal>) => part.digits * 10n ** BigInt(part.exponent - exponent);
  return (scaled(value) - scaled(lower)) % scaled(increment) === 0n;
}

export function appSettingDeclarationErrors(value: unknown): SettingError[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_SETTINGS) return [{ field: 'appSettings', message: `Declare at most ${MAX_SETTINGS} app settings in an array` }];
  const errors: SettingError[] = [], seen = new Set<string>();
  value.forEach((v: unknown, i) => {
    const field = `appSettings.${i}`;
    const error = (key: string, message: string) => errors.push({ field: key ? `${field}.${key}` : field, message });
    if (!object(v)) { error('', 'Setting must be an object'); return; }
    if (!id(v.id) || seen.has(v.id)) error('id', 'Use a unique, safe letter-led ID of up to 32 characters'); else seen.add(v.id);
    if (!label(v.label)) error('label', 'Use a plain-text label of 1 to 80 characters');
    const base = ['id', 'label', 'type', 'default'];
    if (v.type === 'enum') {
      base.push('choices');
      const choices = new Set<string>();
      if (!Array.isArray(v.choices) || !v.choices.length || v.choices.length > MAX_CHOICES) error('choices', `Declare 1 to ${MAX_CHOICES} enum choices`);
      else v.choices.forEach((c: unknown, j) => {
        if (!object(c) || !id(c.id) || choices.has(c.id) || !label(c.label) || Object.keys(c).some(k => k !== 'id' && k !== 'label')) {
          error(`choices.${j}`, 'Choice needs a unique safe ID and a plain-text label'); return;
        }
        choices.add(c.id);
      });
      if (typeof v.default !== 'string' || !choices.has(v.default)) error('default', 'Default must be a declared choice ID');
    } else if (v.type === 'toggle') {
      if (typeof v.default !== 'boolean') error('default', 'Default must be true or false');
    } else if (v.type === 'number') {
      base.push('min', 'max', 'step');
      if (!finite(v.min) || !finite(v.max) || v.max < v.min || !finite(v.step) || v.step <= 0 || !finite((v.max - v.min) / v.step)) {
        error('', 'Number needs finite ordered bounds and a positive finite step');
      } else if (!numberSetting(v.default, v.min, v.max, v.step)) error('default', 'Default must be within bounds and aligned to the step from min');
    } else error('type', 'Use enum, toggle or number');
    if (Object.keys(v).some(k => !base.includes(k))) error('', 'Unexpected fields for this setting type');
  });
  return errors;
}

function validValue(s: AppSetting, v: unknown): v is AppSettingValue {
  if (s.type === 'toggle') return typeof v === 'boolean';
  if (s.type === 'enum') return s.choices.some(c => c.id === v);
  return numberSetting(v, s.min, s.max, s.step);
}

/** Validate an entire snapshot or a partial field patch, with no coercion. */
export function appSettingValueErrors(settings: readonly AppSetting[], value: unknown, field = 'appSettingValues'): SettingError[] {
  if (!object(value) || Object.keys(value).length > MAX_SETTINGS) return [{ field, message: 'App settings must be a bounded value object' }];
  return Object.entries(value).flatMap(([key, val]) => {
    const setting = id(key) && settings.find(s => s.id === key);
    return setting && validValue(setting, val) ? [] : [{ field: `${field}.${key}`, message: setting ? `Invalid value for ${setting.label}` : 'Setting is not declared' }];
  });
}

export function resolveAppSettings(settings: readonly AppSetting[] = [], ...sources: unknown[]): AppSettingValues {
  return Object.fromEntries(settings.map(s => [s.id, sources.map(source => object(source) && Object.hasOwn(source, s.id) ? source[s.id] : undefined)
    .find(v => validValue(s, v)) ?? s.default]));
}

/** A bounded neutral value map used by both URL and page serialization; labels never travel. */
function encodeSettings(value: unknown): string | undefined {
  if (!object(value)) return;
  const entries = Object.entries(value);
  if (!entries.length || entries.length > MAX_SETTINGS || entries.some(([k, v]) => !id(k) || !(typeof v === 'boolean' || finite(v) || id(v)))) return;
  const data = JSON.stringify(value);
  return data.length <= APP_SETTINGS_PAYLOAD_MAX ? data : undefined;
}

export function appSettingsLaunchParameters(values: AppSettingValues | undefined): Array<[string, string]> {
  const data = encodeSettings(values);
  return data ? [[APP_SETTINGS_PARAMETER, data]] : [];
}

export function decodeAppSettings(data: string | null): unknown {
  if (!data || data.length > APP_SETTINGS_PAYLOAD_MAX) return;
  try { const values: unknown = JSON.parse(data); return encodeSettings(values) ? values : undefined; } catch { return undefined; }
}

// Leading HTML may omit either structural tag. Skip only the prologue/comments and the opening html tag,
// never scan inside text or attributes for a head. Preserve the doctype, including in an implicit head.
function settingsStampOffset(html: string): number {
  const prologue = /^(?:\s|<!--[\s\S]*?-->|<!doctype(?=[\s>])(?:"[^"]*"|'[^']*'|[^'">])*>)*/i;
  const htmlTag = /^<html(?=[\s/>])(?:"[^"]*"|'[^']*'|[^'">])*>/i;
  const headTag = /^<head(?=[\s/>])(?:"[^"]*"|'[^']*'|[^'">])*>/i;
  const trivia = (offset: number) => html.slice(offset).match(prologue)?.[0].length ?? 0;
  let offset = trivia(0);
  offset += html.slice(offset).match(htmlTag)?.[0].length ?? 0;
  offset += trivia(offset);
  return offset + (html.slice(offset).match(headTag)?.[0].length ?? 0);
}

export function appSettingsDocument(html: string, values: AppSettingValues | undefined): string {
  const clean = html.replace(/<!--app-settings--><script>[\s\S]*?<\/script><!--\/app-settings-->/g, '');
  const data = encodeSettings(values);
  if (!data) return clean;
  const block = `<!--app-settings--><script>globalThis.__APP_SETTINGS__=${data.replace(/</g, '\\u003c')};</script><!--/app-settings-->`;
  const offset = settingsStampOffset(clean);
  return clean.slice(0, offset) + block + clean.slice(offset);
}
