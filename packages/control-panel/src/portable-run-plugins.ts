// Portable plugin values for the new Run presets: passive declarations, the stored block codec and exact-owner admission.
// Pure: no discovery, no local bindings, no capability checks. A stored block is data; only admission says a schema accepts it.
import type { RunPlatform } from './portable-run-values.ts';

/** A boolean, a bounded finite number, or an enum token; a string is never free text. */
export type PluginScalar = boolean | number | string;
export interface PluginBlock { owner: string; schema: string; schemaVersion: string; values: Record<string, PluginScalar> }
export type PortablePluginField =
  | { type: 'boolean' }
  | { type: 'number'; min: number; max: number; integer?: boolean }
  | { type: 'enum'; options: string[] };
export interface PortablePluginDeclaration {
  version: 1; schema: string; schemaVersion: string;
  platforms: RunPlatform[];
  fields: Record<string, PortablePluginField>;
}
/** A declaration checked for, and bound to, the owner that trusted discovery named. Only `checkPortablePluginDeclaration` makes one. */
export interface CheckedPortablePluginDeclaration extends PortablePluginDeclaration { owner: string }
export type PluginAdmissionReason = 'owner-unavailable' | 'schema-unavailable' | 'platform-mismatch' | 'invalid-values';
export interface UnavailablePluginBlock { owner: string; schema: string; schemaVersion: string; reason: PluginAdmissionReason }

/** Refused portable values. The message names a neutral field, never a supplied value. */
export class PortableRunValueError extends Error {}
export const RUN_PLATFORMS: readonly RunPlatform[] = Object.freeze(['browser', 'desktop', 'headset'] as const);
export const isRunPlatform = (value: unknown): value is RunPlatform => (RUN_PLATFORMS as readonly unknown[]).includes(value);

const MAX_BLOCKS = 16, MAX_FIELDS = 16, MAX_OPTIONS = 16, MAX_NUMBER = 1_000_000;
const MAX_BLOCK_BYTES = 2048, MAX_BLOCKS_BYTES = 8192;
const OWNER = /^(?:bundled|workspace):[a-z0-9][a-z0-9._-]{0,63}$/;
const TOKEN = /^[a-z][a-z0-9-]{0,31}$/;
const SCHEMA_VERSION = /^(?:0|[1-9]\d{0,3})\.(?:0|[1-9]\d{0,3})\.(?:0|[1-9]\d{0,3})$/;
/** Words of a key that name secrets, machine identity, locations or transport. Matched per word, so `finger-curl` or `profile` stay usable. */
const PRIVATE_WORD = /^(?:auth|args?|bind|bindings?|certs?|certificates?|commands?|dirs?|directory|directories|endpoints?|exec|executables?|files?|filenames?|folders?|hosts?|hostnames?|passphrases?|passwd|ports?|scripts?|signing|sockets?|transports?|uris?)$|(?:password|secret|token|credential|path|serial)s?$|(?<!c)urls?$/;
const PRIVATE_PHRASE = /(?:^|-)(?:api|private|access|secret)-?keys?(?:-|$)/;

const refuse = (message: string): never => { throw new PortableRunValueError(message); };
const token = (value: unknown): value is string => typeof value === 'string' && TOKEN.test(value) && value !== 'constructor' && value !== 'prototype';
const fieldKey = (value: string) => token(value) && !PRIVATE_PHRASE.test(value) && !value.split('-').some(word => PRIVATE_WORD.test(word));
const boundedNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_NUMBER;
const byText = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const jsonBytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

/** The own data properties of a plain JSON object. Refuses prototypes, accessors, symbols, undefined and keys outside `allowed`. */
export function plainRecord(value: unknown, field: string, allowed?: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return refuse(`${field} must be an object`);
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return refuse(`${field} must be a plain object`);
  const out: Record<string, unknown> = Object.create(null);
  for (const key of Reflect.ownKeys(value)) {
    const property = Object.getOwnPropertyDescriptor(value, key)!;
    if (typeof key !== 'string' || key === '__proto__' || !property.enumerable || !('value' in property) || property.value === undefined || allowed && !allowed.includes(key))
      return refuse(`${field} contains an unsupported field`);
    out[key] = property.value;
  }
  return out;
}
/** The items of a plain, dense JSON array of at most `limit` entries. */
export function plainList(value: unknown, field: string, limit: number): unknown[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return refuse(`${field} must be a list`);
  if (value.length > limit) return refuse(`${field} has more than ${limit} entries`);
  // Own keys of a dense array are its indexes and `length`.
  if (Reflect.ownKeys(value).length !== value.length + 1) return refuse(`${field} must be a plain list`);
  return Array.from({ length: value.length }, (_, index) => {
    const property = Object.getOwnPropertyDescriptor(value, index);
    return property && 'value' in property ? property.value : refuse(`${field} must be a plain list`);
  });
}

function parseBlock(raw: unknown): PluginBlock {
  const block = plainRecord(raw, 'Plugin block', ['owner', 'schema', 'schemaVersion', 'values']);
  if (typeof block.owner !== 'string' || !OWNER.test(block.owner)) return refuse('Plugin block owner is invalid');
  if (!token(block.schema)) return refuse('Plugin block schema is invalid');
  if (typeof block.schemaVersion !== 'string' || !SCHEMA_VERSION.test(block.schemaVersion)) return refuse('Plugin block schema version is invalid');
  const values = plainRecord(block.values, 'Plugin block values'), keys = Object.keys(values).sort(byText);
  if (!keys.length || keys.length > MAX_FIELDS) return refuse(`Plugin block values must have 1 to ${MAX_FIELDS} fields`);
  const parsed: Record<string, PluginScalar> = {};
  for (const key of keys) {
    const value = values[key];
    if (!fieldKey(key)) return refuse('Plugin block contains an unsupported field name');
    if (typeof value === 'boolean' || token(value)) parsed[key] = value;
    else if (boundedNumber(value)) parsed[key] = value + 0; // -0 has no JSON form
    else return refuse('Plugin block contains an unsupported value');
  }
  const result = { owner: block.owner, schema: block.schema, schemaVersion: block.schemaVersion, values: parsed };
  return jsonBytes(result) > MAX_BLOCK_BYTES ? refuse('Plugin block is oversized') : result;
}
/** The exact identity that admission and unchanged-block checks compare. */
export const pluginBlockId = (block: Pick<PluginBlock, 'owner' | 'schema' | 'schemaVersion'>) => `${block.owner}/${block.schema}@${block.schemaVersion}`;
/** Structural check only: detached blocks in a stable order, whether or not their owner is installed. */
export function parsePluginBlocks(raw: unknown): PluginBlock[] {
  const blocks = plainList(raw, 'Plugin blocks', MAX_BLOCKS).map(parseBlock).sort((a, b) => byText(pluginBlockId(a), pluginBlockId(b)));
  if (new Set(blocks.map(pluginBlockId)).size !== blocks.length) return refuse('Plugin blocks must be distinct');
  return jsonBytes(blocks) > MAX_BLOCKS_BYTES ? refuse('Plugin blocks are oversized') : blocks;
}

function parseField(raw: unknown): PortablePluginField {
  const { type } = plainRecord(raw, 'Plugin field');
  if (type === 'boolean') { plainRecord(raw, 'Plugin field', ['type']); return { type }; }
  if (type === 'number') {
    const { min, max, integer } = plainRecord(raw, 'Plugin field', ['type', 'min', 'max', 'integer']);
    if (!boundedNumber(min) || !boundedNumber(max) || min > max || integer !== undefined && typeof integer !== 'boolean' || integer && Math.ceil(min) > Math.floor(max))
      return refuse('Plugin number field has an invalid range');
    return { type, min, max, ...(integer ? { integer: true } : {}) };
  }
  if (type === 'enum') {
    const options = plainList(plainRecord(raw, 'Plugin field', ['type', 'options']).options, 'Plugin field options', MAX_OPTIONS);
    if (!options.length || !options.every(token) || new Set(options).size !== options.length) return refuse('Plugin enum field has invalid options');
    return { type, options };
  }
  return refuse('Plugin field type is unsupported');
}
const checked = new WeakSet<object>();
/** Check a raw declaration for `owner`, the catalog key of the plugin that trusted discovery read it from; the data cannot name an owner. */
export function checkPortablePluginDeclaration(owner: string, raw: unknown): Readonly<CheckedPortablePluginDeclaration> {
  if (typeof owner !== 'string' || !OWNER.test(owner)) return refuse('Plugin declaration owner is invalid');
  const source = plainRecord(raw, 'Plugin declaration', ['version', 'schema', 'schemaVersion', 'platforms', 'fields']);
  if (source.version !== 1) return refuse('Plugin declaration version is unsupported');
  if (!token(source.schema)) return refuse('Plugin declaration schema is invalid');
  if (typeof source.schemaVersion !== 'string' || !SCHEMA_VERSION.test(source.schemaVersion)) return refuse('Plugin declaration schema version is invalid');
  const platforms = plainList(source.platforms, 'Plugin declaration platforms', RUN_PLATFORMS.length);
  if (!platforms.length || !platforms.every(isRunPlatform) || new Set(platforms).size !== platforms.length) return refuse('Plugin declaration platforms are invalid');
  const entries = Object.entries(plainRecord(source.fields, 'Plugin declaration fields'));
  if (!entries.length || entries.length > MAX_FIELDS) return refuse(`Plugin declaration must have 1 to ${MAX_FIELDS} fields`);
  const fields: Record<string, PortablePluginField> = {};
  for (const [key, field] of entries) {
    if (!fieldKey(key)) return refuse('Plugin declaration contains an unsupported field name');
    const parsed = parseField(field);
    if (parsed.type === 'enum') Object.freeze(parsed.options);
    fields[key] = Object.freeze(parsed);
  }
  Object.freeze(platforms); Object.freeze(fields);
  const result: Readonly<CheckedPortablePluginDeclaration> = Object.freeze({ owner, version: 1, schema: source.schema, schemaVersion: source.schemaVersion, platforms, fields });
  checked.add(result);
  return result;
}

/** The exact checked schemas of one discovery. Opaque: made only from checked declarations, read only by admission. */
export class PortablePluginRegistry {
  readonly #owners = new Set<string>();
  readonly #schemas = new Map<string, CheckedPortablePluginDeclaration>();
  constructor(declarations: readonly CheckedPortablePluginDeclaration[] = []) {
    for (const declaration of declarations) {
      if (!checked.has(declaration)) refuse('Plugin declaration was not checked');
      const id = pluginBlockId(declaration);
      // No winner by discovery order, even if the two declarations agree.
      if (this.#schemas.has(id)) refuse('Plugin schema is declared more than once');
      this.#owners.add(declaration.owner); this.#schemas.set(id, declaration);
    }
  }
  /** Why a structurally valid block is not admitted on this platform, or null when its exact schema accepts it. */
  refusal(platform: RunPlatform, block: PluginBlock): PluginAdmissionReason | null {
    if (!this.#owners.has(block.owner)) return 'owner-unavailable';
    const declaration = this.#schemas.get(pluginBlockId(block));
    if (!declaration) return 'schema-unavailable';
    if (!declaration.platforms.includes(platform)) return 'platform-mismatch';
    return Object.entries(block.values).every(([key, value]) => Object.hasOwn(declaration.fields, key) && accepts(declaration.fields[key], value)) ? null : 'invalid-values';
  }
}
function accepts(field: PortablePluginField, value: PluginScalar): boolean {
  if (field.type === 'boolean') return typeof value === 'boolean';
  if (field.type === 'enum') return typeof value === 'string' && field.options.includes(value);
  return typeof value === 'number' && value >= field.min && value <= field.max && (!field.integer || Number.isInteger(value));
}
export function portablePluginRegistry(declarations: readonly CheckedPortablePluginDeclaration[]): PortablePluginRegistry {
  return new PortablePluginRegistry(declarations);
}
/**
 * Split structurally valid blocks into those their exact installed schema accepts and the rest, with a reason. The input stays as
 * stored. Admission is not permission to execute or ship: callers still check selected owners, local bindings and capabilities.
 */
export function admitPortablePluginBlocks(platform: RunPlatform, blocks: readonly PluginBlock[], registry: PortablePluginRegistry):
  { admitted: PluginBlock[]; unavailable: UnavailablePluginBlock[] } {
  if (!isRunPlatform(platform)) return refuse('Run platform is invalid');
  const admitted: PluginBlock[] = [], unavailable: UnavailablePluginBlock[] = [];
  for (const block of parsePluginBlocks(blocks)) {
    const reason = registry.refusal(platform, block), { owner, schema, schemaVersion } = block;
    if (reason) unavailable.push({ owner, schema, schemaVersion, reason }); else admitted.push(block);
  }
  return { admitted, unavailable };
}
