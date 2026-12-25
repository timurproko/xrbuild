// Controller mapping schemas: what each controller input does in a headset app, shared by every app of the workspace
// in config/controllers/mappings.json. Shipped defaults seed editable presets; app-owned Custom mappings are hidden
// from the shared list, like app-owned Hands values. Revisioned, locked, atomic writes preserve existing schema ids.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { assertWritablePath } from './project-access.ts';
import { HttpError } from './http.ts';
import { controllerInputInfo, isCoreControllerAction, type ControllerInput, type ControllerMapping } from '@app/runtime';
import {
  BUILT_IN_SCHEMAS, CONTROLLER_SLOTS, DEFAULT_SCHEMA_ID, USER_SCHEMA_ID, builtInSchema, controllerLabelError, isBuiltInSchemaId,
  schemaBindingsErrors, toControllerMapping, type AppControllerAction, type ControllerSchema, type SchemaBindings,
} from '@app/runtime';

export interface StoredControllerSchema { id: string; name: string; basedOn?: string; bindings: SchemaBindings; owner?: string }
export interface ControllerMappingsStore { version: 2; schemas: StoredControllerSchema[] }
export interface ControllerMappingsState extends ControllerMappingsStore { revision: string }
export const CONTROLLER_MAPPINGS_FILE = 'config/controllers/mappings.json';
const MAX_BYTES = 512 * 1024, MAX_SCHEMAS = 64 + BUILT_IN_SCHEMAS.length, MAX_CUSTOM = 1000;
const defaults = (): StoredControllerSchema[] => structuredClone([...BUILT_IN_SCHEMAS]);
const validSchemaId = (id: unknown): id is string => typeof id === 'string' && (isBuiltInSchemaId(id) || validUserSchemaId(id));
const validOwner = (owner: unknown): owner is string => typeof owner === 'string' && owner.length > 0 && owner.length <= 200 && !/[\x00-\x1f\x7f]/.test(owner);
const hash = (bytes: Buffer | null) => createHash('sha256').update(bytes ?? 'missing').digest('hex');
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const validUserSchemaId = (value: unknown): value is string => typeof value === 'string' && USER_SCHEMA_ID.test(value);

function nameOf(value: unknown): string {
  const problem = controllerLabelError(typeof value === 'string' ? value.trim() : value);
  if (problem) throw new HttpError(400, `Schema name: ${problem}`);
  return (value as string).trim();
}
function bindingsOf(value: unknown): SchemaBindings {
  if (!object(value)) throw new HttpError(400, 'Schema bindings must be an object with left and right');
  const errors = schemaBindingsErrors(value);
  if (errors.length) throw new HttpError(400, `Schema bindings: ${errors[0]}`);
  const side = (v: unknown) => (object(v) ? { ...v } : {}) as SchemaBindings['left'];
  return { left: side(value.left), right: side(value.right) };
}
function validate(raw: unknown): ControllerMappingsStore {
  if (!object(raw) || ![1, 2].includes(raw.version as number) || !Array.isArray(raw.schemas)) throw new Error('Invalid controller mapping store');
  const legacy = raw.version === 1;
  if (legacy && (raw.schemas.length > 64 || raw.schemas.some(value => !object(value) || !validUserSchemaId(value.id) || value.owner !== undefined))) throw new Error('Invalid legacy controller mapping store');
  const values = legacy ? [...defaults(), ...raw.schemas] : raw.schemas;
  if (values.filter(value => !object(value) || value.owner === undefined).length > MAX_SCHEMAS || values.filter(value => object(value) && value.owner !== undefined).length > MAX_CUSTOM) throw new Error('Too many controller mappings');
  const ids = new Set<string>(), names = new Set<string>(), owners = new Set<string>();
  const schemas = values.map((value): StoredControllerSchema => {
    if (!object(value) || !validSchemaId(value.id) || ids.has(value.id)) throw new Error('Invalid controller mapping schema id');
    const name = nameOf(value.name);
    if (value.owner !== undefined && (!validOwner(value.owner) || owners.has(value.owner) || !validUserSchemaId(value.id))) throw new Error('Invalid controller Custom owner');
    if (value.owner === undefined && names.has(name.toLowerCase())) throw new Error(`Duplicate controller mapping schema name ${name}`);
    if (value.basedOn !== undefined && !validSchemaId(value.basedOn)) throw new Error('Invalid controller mapping schema basedOn');
    ids.add(value.id);
    if (value.owner === undefined) names.add(name.toLowerCase()); else owners.add(value.owner as string);
    return { id: value.id, name, ...(value.basedOn !== undefined ? { basedOn: value.basedOn as string } : {}), bindings: bindingsOf(value.bindings), ...(value.owner !== undefined ? { owner: value.owner as string } : {}) };
  });
  return { version: 2, schemas };
}

export async function readControllerMappings(core: string, workspace: string): Promise<ControllerMappingsState> {
  const file = path.join(workspace, CONTROLLER_MAPPINGS_FILE);
  try { assertWritablePath(core, workspace, file); } catch (e) { throw new HttpError(409, `Controller mapping store is unsafe: ${(e as Error).message}`); }
  const stat = await fs.lstat(file).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
  if (!stat) return { version: 2, schemas: defaults(), revision: hash(null) };
  if (!stat.isFile() || stat.size > MAX_BYTES) throw new HttpError(409, `Controller mapping store is unsafe or oversized; review ${CONTROLLER_MAPPINGS_FILE}`);
  const bytes = await fs.readFile(file);
  try { return { ...validate(JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''))), revision: hash(bytes) }; }
  catch { throw new HttpError(409, `Controller mapping store is invalid; review ${CONTROLLER_MAPPINGS_FILE}`); }
}

async function writeControllerMappings(core: string, workspace: string, revision: unknown, update: (state: ControllerMappingsState) => void): Promise<ControllerMappingsState> {
  if (typeof revision !== 'string') throw new HttpError(400, 'Controller mapping revision required');
  const file = path.join(workspace, CONTROLLER_MAPPINGS_FILE), lock = `${file}.lock`, temp = `${file}.${randomUUID()}.tmp`;
  assertWritablePath(core, workspace, file); await fs.mkdir(path.dirname(file), { recursive: true });
  const lease = await fs.open(lock, 'wx', 0o600).catch((e: NodeJS.ErrnoException) => { if (e.code === 'EEXIST') throw new HttpError(409, 'Controller mapping lock exists; verify its writer stopped before recovery'); throw e; });
  try {
    const state = await readControllerMappings(core, workspace);
    if (state.revision !== revision) throw new HttpError(409, 'Controller mappings changed; reload before saving');
    update(state);
    let validated; try { validated = validate(state); } catch (e) { throw new HttpError(400, (e as Error).message); }
    const content = JSON.stringify(validated, null, 2) + '\n';
    if (Buffer.byteLength(content) > MAX_BYTES) throw new HttpError(400, 'Controller mapping store is oversized');
    assertWritablePath(core, workspace, temp); await fs.writeFile(temp, content, { flag: 'wx', mode: 0o600 });
    assertWritablePath(core, workspace, file); await fs.rename(temp, file);
    return await readControllerMappings(core, workspace);
  } finally { await fs.rm(temp, { force: true }); await lease.close(); await fs.unlink(lock); }
}

/** "Default copy", "Default copy 2", … not used by any schema. */
function uniqueName(wanted: string, taken: Set<string>): string {
  const base = [...wanted].slice(0, 40).join('').trim();
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`, name = [...base].slice(0, 40 - suffix.length).join('').trimEnd() + suffix;
    if (!taken.has(name.toLowerCase())) return name;
  }
}

export type ControllerMappingAction = 'duplicate' | 'rename' | 'bindings' | 'reorder' | 'delete' | 'custom' | 'save' | 'reset';
/**
 * duplicate {from, name?}; rename {name}; bindings {bindings}; reorder {order}; delete. Each needs the current
 * revision. Custom values are app-owned and never overwrite a named preset; Save is the only overwrite operation.
 */
export async function mutateControllerMappings(core: string, workspace: string, action: ControllerMappingAction, id: string | undefined, body: Record<string, unknown>): Promise<ControllerMappingsState & { id?: string }> {
  if (id !== undefined && !validSchemaId(id)) throw new HttpError(400, 'Invalid controller mapping schema id');
  if (body.owner !== undefined && !validOwner(body.owner)) throw new HttpError(400, 'Invalid controller Custom owner');
  let created: string | undefined;
  const saved = await writeControllerMappings(core, workspace, body.revision, state => {
    const listed = state.schemas.filter(s => s.owner === undefined);
    const taken = new Set(listed.map(s => s.name.toLowerCase()));
    const ownCustom = (bindings: SchemaBindings) => {
      if (!validOwner(body.owner)) throw new HttpError(400, 'Controller Custom owner required');
      let custom = state.schemas.find(s => s.owner === body.owner);
      if (!custom) {
        if (state.schemas.filter(s => s.owner !== undefined).length >= MAX_CUSTOM) throw new HttpError(400, 'Too many app Custom mappings');
        custom = { id: `c-${randomUUID()}`, name: 'Custom', owner: body.owner, bindings: structuredClone(bindings) };
        state.schemas.push(custom);
      } else custom.bindings = structuredClone(bindings);
      created = custom.id;
    };
    if (action === 'custom') { ownCustom(bindingsOf(body.bindings)); return; }
    if (action === 'reset') {
      const shipped = defaults(), kept = listed.filter(s => !isBuiltInSchemaId(s.id));
      if (kept.some(s => shipped.some(d => d.name.toLowerCase() === s.name.toLowerCase()))) throw new HttpError(409, 'Rename the preset using a shipped default name before restoring defaults');
      state.schemas = [...shipped, ...kept, ...state.schemas.filter(s => s.owner !== undefined)];
      return;
    }
    if (action === 'save') {
      const bindings = bindingsOf(body.bindings);
      if (body.id !== undefined) {
        const target = listed.find(s => s.id === body.id);
        if (!target) throw new HttpError(404, 'Preset to save is missing');
        target.bindings = bindings; created = target.id;
      } else {
        if (listed.length >= MAX_SCHEMAS) throw new HttpError(400, 'Too many controller presets');
        const name = nameOf(body.name);
        if (taken.has(name.toLowerCase())) throw new HttpError(400, 'Schema name is already used');
        created = `c-${randomUUID()}`; state.schemas.push({ id: created, name, bindings });
      }
      return;
    }
    if (action === 'duplicate') {
      if (listed.length >= MAX_SCHEMAS) throw new HttpError(400, `At most ${MAX_SCHEMAS} controller mapping schemas`);
      const from = typeof body.from === 'string' ? state.schemas.find(s => s.id === body.from && s.owner === undefined) : undefined;
      if (!from) throw new HttpError(404, 'The schema to duplicate is missing');
      let name: string;
      if (body.name !== undefined) {
        name = nameOf(body.name);
        if (taken.has(name.toLowerCase())) throw new HttpError(400, 'Schema name is already used');
      } else name = uniqueName(`${from.name} copy`, taken);
      created = `c-${randomUUID()}`;
      state.schemas.push({ id: created, name, basedOn: from.id, bindings: { left: { ...from.bindings.left }, right: { ...from.bindings.right } } });
      return;
    }
    if (action === 'reorder') {
      const ids = listed.map(s => s.id);
      if (!Array.isArray(body.order) || body.order.length !== ids.length || new Set(body.order).size !== ids.length || !body.order.every(entry => typeof entry === 'string' && ids.includes(entry))) throw new HttpError(400, 'Order must contain every schema exactly once');
      state.schemas = [...(body.order as string[]).map(entry => listed.find(s => s.id === entry)!), ...state.schemas.filter(s => s.owner !== undefined)];
      return;
    }
    const schema = listed.find(s => s.id === id);
    if (!schema) throw new HttpError(404, 'Controller mapping schema is missing');
    if (action === 'rename') {
      const name = nameOf(body.name);
      taken.delete(schema.name.toLowerCase());
      if (taken.has(name.toLowerCase())) throw new HttpError(400, 'Schema name is already used');
      schema.name = name;
    } else if (action === 'bindings') schema.bindings = bindingsOf(body.bindings);
    else {
      if (body.keepValues === true) ownCustom(schema.bindings);
      state.schemas = state.schemas.filter(s => s.id !== id);
    }
  });
  return { ...saved, ...(created ? { id: created } : {}) };
}

/** What the panel's GET answers: the store (or its problem), the built-ins and the editor slots. */
export async function controllerMappingsPayload(core: string, workspace: string, usedBy: Record<string, number>) {
  let state: ControllerMappingsState | null = null, problem: string | null = null;
  try { state = await readControllerMappings(core, workspace); } catch (e) { problem = (e as Error).message; }
  return {
    revision: state?.revision ?? null, problem, schemas: state?.schemas ?? defaults(),
    builtIns: [], slots: CONTROLLER_SLOTS, defaultId: DEFAULT_SCHEMA_ID, defaultBindings: builtInSchema(DEFAULT_SCHEMA_ID)!.bindings, usedBy,
  };
}

/** The first 16 hex characters of SHA-256 over the bindings with sorted keys. */
export function schemaRevision(bindings: SchemaBindings): string {
  const sorted = (b: Record<string, string | undefined>) => Object.fromEntries(Object.entries(b).sort(([a], [z]) => a.localeCompare(z)));
  return createHash('sha256').update(JSON.stringify({ left: sorted(bindings.left), right: sorted(bindings.right) })).digest('hex').slice(0, 16);
}

export interface ResolvedControllerMapping {
  id: string;
  name: string;
  revision: string;
  mapping: ControllerMapping;
  notices: string[];
  appActions: number;
}

/** Bindings to app actions the app does not declare, or declares with the other kind. They stay; the app ignores them. */
export function undeclaredActionNotices(bindings: SchemaBindings, actions: readonly AppControllerAction[]): string[] {
  const notices: string[] = [];
  for (const hand of ['left', 'right'] as const) {
    for (const [input, action] of Object.entries(bindings[hand]) as [ControllerInput, string][]) {
      if (!action || isCoreControllerAction(action)) continue;
      const declared = actions.find(a => a.id === action), kind = controllerInputInfo(input)?.kind;
      if (!declared) notices.push(`${hand} ${input} is bound to ${action}, which this app does not declare`);
      else if (declared.kind !== kind) notices.push(`${hand} ${input} is bound to ${action}, which this app declares as ${declared.kind === 'axis' ? 'an axis' : 'a button'} action`);
    }
  }
  return notices;
}

function resolved({ id, name, bindings }: Pick<ControllerSchema, 'id' | 'name' | 'bindings'>, manifest: { controllerActions?: AppControllerAction[] }, notices: string[]): ResolvedControllerMapping {
  const actions = Array.isArray(manifest.controllerActions) ? manifest.controllerActions : [];
  return { id, name, revision: schemaRevision(bindings), mapping: toControllerMapping({ name, bindings }), notices: [...notices, ...undeclaredActionNotices(bindings, actions)], appActions: actions.length };
}

/** The schema an app's `controllerMapping` names, resolved for a build: a missing one falls back to Default. */
export async function resolveAppControllerMapping(core: string, workspace: string, manifest: { controllerMapping?: string; controllerActions?: AppControllerAction[] }): Promise<ResolvedControllerMapping> {
  const wanted = manifest.controllerMapping ?? DEFAULT_SCHEMA_ID, notices: string[] = [];
  const store = await readControllerMappings(core, workspace).catch((e: Error) => { notices.push(e.message); return null; });
  let schema: ControllerSchema | undefined = store?.schemas.find(s => s.id === wanted);
  if (!schema) { notices.push(`Controller mapping ${wanted} is missing; using Default`); schema = builtInSchema(DEFAULT_SCHEMA_ID)!; }
  return resolved(schema, manifest, notices);
}

/**
 * The bindings a Headset's Run settings carry, resolved for a build like a schema. They are named after the Run preset they
 * equal, or Custom (`custom`), so the build log and the page's stamp say which choice they came from.
 */
export function resolveRunControllerMapping(bindings: SchemaBindings, source: { id: string; name: string }, manifest: { controllerActions?: AppControllerAction[] }): ResolvedControllerMapping {
  return resolved({ ...source, bindings }, manifest, []);
}
