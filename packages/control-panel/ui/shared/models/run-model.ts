// Run parameter values, read and written through checked declarations: the one generic codec every Run consumer uses
// (fields, presets on both sides, Custom comparison, reset, chips). Pure: inputs are supplied data, outputs are new data;
// no DOM, storage, network, filesystem, clock or random identity. Platform knowledge lives only in declarations; the
// few compound stored shapes are core-registered projections below.
import { logicalInputNames } from './provider-choice.ts';
import type { CheckedRunDeclarationV1, CheckedRunParameterV1, RunConditionV1, RunProjectionV1 } from './run-declaration.js';

export type RunValue = unknown;
export type RunValues = Record<string, RunValue>;
export type RunRecord = Record<string, unknown>;
/** Manifests and their parts are read by dotted path, so their shape is checked by the declaration, not by this file. */
type Manifest = Record<string, any>;
/** `builds`: which package builds its values apply to (a target, and a platform when it is one); null: preview only. */
export interface RunRegistryEntry { declaration: Readonly<CheckedRunDeclarationV1>; runPlatform: string; ownerKey: string; builds?: { target: string; platform?: string } | null }
export interface RunRegistry {
  entries: readonly Readonly<RunRegistryEntry>[];
  reservedMarkers: readonly string[];
  byPlatform(platform: string): Readonly<RunRegistryEntry> | null;
  byKind(kind: string): Readonly<RunRegistryEntry> | null;
}
export interface RunValueSource { manifest?: object; preferences?: Record<string, boolean | undefined>; runDefaults?: Record<string, boolean> | null; ownerKey?: string }
export interface RunConditionContext { values?: RunValues; facts?: Record<string, unknown>; capabilities?: Record<string, boolean | undefined> }
export interface RunSnapshotSource extends RunValueSource {
  facts?: Record<string, unknown>;
  fieldFacts?: Record<string, unknown>;
  /** Runtime preference overrides are not saved intent. */
  preferenceOverrides?: Record<string, boolean>;
}
/** `stored` includes defaults; `values` leaves out unoffered choices; `effective` also applies force rules. */
export interface RunSnapshot { stored: RunValues; values: RunValues; effective: RunValues }
export interface ResolvedRunSnapshot {
  /** Sparse, explicit intent per parameter, before interpreting defaults or compound values. */
  saved: RunValues;
  snapshot: RunSnapshot;
  unavailable: Record<string, string[]>;
  forced: RunValues;
}
export interface RunOptionSource { options: Array<{ value: string; label: string }>; value?: string; refreshing?: boolean; valueLabel?: string }
export interface RunFieldDescriptor {
  id: string; label: string; control: 'dropdown' | 'multi-select' | 'switch';
  group: 'dropdowns' | 'switches' | 'platform-row' | 'render';
  value: unknown; options: Array<{ value: string; label: string }> | null; tooltip: string | null;
  disabled: boolean; reason: string | null; forced: boolean; refreshing: boolean;
  /** The selected value's label when no offered option carries it (shown, never offered). */
  valueLabel?: string;
  /** A switch declaring side labels: where its on position sits, and both positions' labels. */
  sides?: 'on-left' | 'on-right'; onLabel?: string; offLabel?: string; inverted?: true;
}
export type RunChipObservation =
  | { control: 'switch'; label: string; offLabel?: string; value: unknown; visible: boolean }
  | { control: 'select'; value: unknown; optionLabels?: Record<string, string>; visible: boolean }
  | { control: 'multi'; value: unknown; optionLabels: Record<string, string>; visible: boolean };
export interface DisplayScreen { index: number; name: string; primary?: boolean; option?: string }
export interface DisplayProvider { name: string; role?: string; builtin?: boolean; screenName?: string; displayMode?: string }
/** The app's saved screen by its picker option; `label` names it while it is not connected. */
export interface PickedMonitor { option: string; label?: string }

export class RunValueError extends Error { constructor(message: string) { super(message); this.name = 'RunValueError'; } }

const PROVIDER = /^[a-z0-9][a-z0-9-]{0,63}$/, VALUE = /^[A-Za-z0-9][A-Za-z0-9:._-]{0,63}$/;
const object = (v: unknown): v is Manifest => !!v && typeof v === 'object' && !Array.isArray(v);
const clone = <T>(v: T): T => v === undefined ? undefined as T : JSON.parse(JSON.stringify(v));

/** A value at a dotted path, or undefined. Paths were checked by the declaration validator (no prototype keys). */
export function getPath(target: unknown, path: string): unknown {
  let at: unknown = target;
  for (const key of path.split('.')) { if (!object(at) || !Object.hasOwn(at, key)) return undefined; at = at[key]; }
  return at;
}
/** A copy of `target` with the path set (undefined deletes it and prunes parents left empty). */
export function setPath<T extends object>(target: T, path: string, value: unknown): T {
  const keys = path.split('.'), root: Manifest = { ...target };
  const parents: Manifest[] = [root];
  let at: Manifest = root;
  for (const key of keys.slice(0, -1)) { at[key] = object(at[key]) ? { ...at[key] } : {}; at = at[key]; parents.push(at); }
  const last = keys[keys.length - 1]!;
  if (value === undefined) {
    delete at[last];
    for (let i = keys.length - 1; i > 0 && !Object.keys(parents[i]!).length; i--) delete parents[i - 1]![keys[i - 1]!];
  } else at[last] = clone(value);
  return root as T;
}
const monitorOf = (value: unknown): number => Math.max(0, Number(value) || 0);
const definedFields = (fields: Record<string, unknown>): Record<string, unknown> | undefined => {
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
  return entries.length ? Object.fromEntries(entries) : undefined;
};
const sameSet = (a: unknown, b: unknown): boolean => Array.isArray(a) && Array.isArray(b) && [...a].sort().join(',') === [...b].sort().join(',');

interface Projection {
  read(m: Manifest): { saved?: unknown; value: any };
  write(m: Manifest, v: any): Manifest;
  edit?(m: Manifest, v: any): Manifest;
  check(v: any): string | null;
  same(a: any, b: any): boolean;
  facts?(v: any): Record<string, unknown>;
  optionOf(v: any): any;
  fromOption(option: any, previous?: any): any;
}

/**
 * Core-registered compound projections. A projection's value is what its stored fields mean together: one Display
 * choice is a display provider with a monitor; Input keeps historical names readable.
 */
const PROJECTIONS: Record<string, Projection> = {
  'display-monitor': {
    read: m => {
      const display = m.display, monitor = m.plugins?.desktop?.monitor;
      return { saved: definedFields({ display, monitor }), value: { display: typeof display === 'string' && display ? display : 'desktop', monitor: monitorOf(monitor) } };
    },
    write: (m, v) => ({ ...setPath(m, 'plugins.desktop.monitor', v.monitor), display: v.display }),
    // One field choice writes only what it chose: a monitor sets the desktop and its monitor, a provider only the display.
    edit: (m, v) => v.display === 'desktop' ? setPath({ ...m, display: 'desktop' }, 'plugins.desktop.monitor', v.monitor) : { ...m, display: v.display },
    check: v => !object(v) || typeof v.display !== 'string' || !PROVIDER.test(v.display) ? 'display is invalid'
      : !Number.isInteger(v.monitor) || v.monitor < 0 || v.monitor > 255 ? 'monitor is invalid' : null,
    same: (a, b) => a.display === b.display && Number(a.monitor) === Number(b.monitor),
    // A display provider (not the desktop monitor) is an external, e.g. 3D, display.
    facts: v => ({ externalDisplay: !!v && v.display !== 'desktop' }),
    optionOf: v => v.display === 'desktop' ? `desktop:${v.monitor}` : v.display,
    fromOption: (option: string, previous?: any) => option.startsWith('desktop:') ? { display: 'desktop', monitor: monitorOf(option.slice(8)) } : { display: option, monitor: previous?.monitor ?? 0 },
  },
  monitor: {
    read: m => {
      const monitor = m.plugins?.desktop?.monitor;
      return { saved: definedFields({ monitor }), value: { display: 'desktop', monitor: monitorOf(monitor) } };
    },
    write: (m, v) => setPath(m, 'plugins.desktop.monitor', v.monitor),
    // A monitor chosen in the field puts the app on the desktop with that monitor, as the shared Display field always has.
    edit: (m, v) => setPath({ ...m, display: 'desktop' }, 'plugins.desktop.monitor', v.monitor),
    check: v => !object(v) || v.display !== 'desktop' ? 'display is invalid' : !Number.isInteger(v.monitor) || v.monitor < 0 || v.monitor > 255 ? 'monitor is invalid' : null,
    same: (a, b) => Number(a.monitor) === Number(b.monitor),
    optionOf: v => `desktop:${v.monitor}`,
    fromOption: (option: string) => ({ display: 'desktop', monitor: monitorOf(option.slice(8)) }),
  },
  inputs: {
    read: m => {
      const saved = Array.isArray(m.inputs) ? m.inputs : m.input;
      return { saved, value: logicalInputNames(Array.isArray(saved) ? saved : ['mouse', 'keyboard', ...(saved && saved !== 'none' ? [saved] : [])]) };
    },
    write: (m, v) => { const next: Manifest = { ...m, inputs: [...v] }; delete next.input; return next; },
    // Saved presets may hold historical provider names: any provider-shaped name except none, each once.
    check: v => !Array.isArray(v) || v.length > 16 || !v.every(x => typeof x === 'string' && PROVIDER.test(x) && x !== 'none') || new Set(v).size !== v.length ? 'inputs are invalid' : null,
    same: sameSet,
    optionOf: v => v,
    fromOption: (option: any) => option,
  },
};
export const runProjection = (name: RunProjectionV1 | string) => {
  const projection = PROJECTIONS[name]!;
  return { ...projection, read: (manifest: Manifest) => projection.read(manifest).value };
};

/** A parameter's declared default as a value, with the supplied project run defaults for `defaultSource`. */
export function defaultValue(param: CheckedRunParameterV1, { runDefaults }: { runDefaults?: Record<string, boolean> | null } = {}): RunValue {
  if (param.defaultSource === 'runDefaults') return runDefaults?.[param.id] === true;
  const projection = (param.binding as Manifest | undefined)?.projection ?? (param.record as Manifest | undefined)?.projection;
  if (projection && typeof param.default === 'string') return PROJECTIONS[projection]!.fromOption(param.default, null);
  return clone(param.default);
}

/** Why a value does not suit its parameter, or null. Options from a core source are checked by shape, not availability. */
export function parameterProblem(param: CheckedRunParameterV1, value: RunValue): string | null {
  const projection = paramProjection(param);
  if (projection) return PROJECTIONS[projection]!.check(value);
  const options = 'options' in param && param.options ? new Set(param.options.map(o => o.value)) : null;
  if (param.control === 'switch') return typeof value === 'boolean' ? null : `${param.label} must be true or false`;
  if (param.control === 'dropdown') return typeof value === 'string' && (options ? options.has(value) : VALUE.test(value)) ? null : `${param.label} is invalid`;
  return Array.isArray(value) && new Set(value).size === value.length && value.every(v => typeof v === 'string' && (options ? options.has(v) : VALUE.test(v))) ? null : `${param.label} is invalid`;
}

const paramProjection = (param: CheckedRunParameterV1): string | undefined =>
  (param.binding as Manifest | undefined)?.projection ?? (param.record as Manifest | undefined)?.projection;

/** Whether two values start the app the same way (multi-select compares as a set; projections by their meaning). */
export function sameParameterValue(param: CheckedRunParameterV1, a: RunValue, b: RunValue): boolean {
  const projection = paramProjection(param);
  if (projection) return !!a && !!b && PROJECTIONS[projection]!.same(a, b);
  if (param.control === 'multi-select') return sameSet(a, b);
  return a === b;
}

/** Where an owner's own value lives in an app manifest: its logical manifest key, never chosen by a request. */
const ownedPath = (param: CheckedRunParameterV1, ownerKey: string | undefined): string => `plugins.${ownerKey}.run.${param.id}`;
const membershipDefaults = (param: CheckedRunParameterV1, runDefaults: Record<string, boolean> | null | undefined): Set<string> => new Set(defaultValue(param, { runDefaults }) as string[]);

/**
 * A parameter's stored value for an app: from its manifest, or from the supplied browser preferences (already resolved
 * by the caller), else the declared default. Invalid stored data reads as the default; nothing is rewritten.
 */
export function readParameter(param: CheckedRunParameterV1, source: RunValueSource = {}): RunValue {
  return readParameterState(param, source).value;
}

/** Resolve a binding once, retaining explicit settings separately from their interpreted defaults. */
function readParameterState(param: CheckedRunParameterV1, { manifest = {}, preferences = {}, runDefaults, ownerKey }: RunValueSource): { saved?: unknown; value: any } {
  const b = param.binding as Manifest | undefined, fallback = () => defaultValue(param, { runDefaults });
  if (b && 'preference' in b) {
    const preference = preferences[b.preference];
    if (typeof preference === 'boolean') return { saved: preference, value: preference };
    const saved = b.manifestDefault ? getPath(manifest, b.manifestDefault) : undefined;
    return { saved: typeof saved === 'boolean' ? saved : undefined, value: fallback() === true || saved === true };
  }
  if (b && 'projection' in b) return PROJECTIONS[b.projection]!.read(manifest as Manifest);
  if (b && 'membership' in b) {
    const defaults = membershipDefaults(param, runDefaults);
    const flags: Record<string, unknown> = Object.fromEntries(Object.entries(b.membership as Record<string, string>).map(([option, path]) => [option, getPath(manifest, path)]));
    const saved = definedFields(Object.fromEntries(Object.entries(flags).filter(([, flag]) => typeof flag === 'boolean')));
    const value = Object.keys(flags).filter(option => typeof flags[option] === 'boolean' ? flags[option] : defaults.has(option));
    return { saved, value };
  }
  const saved = getPath(manifest, b ? b.path : ownedPath(param, ownerKey));
  return saved !== undefined && !parameterProblem(param, saved) ? { saved, value: clone(saved) } : { value: fallback() };
}

/**
 * Write one parameter's value: a new manifest, or the browser preference to set. Declared defaults are elided where the
 * binding says so, removing objects they leave empty; `elide: false` writes every value (a whole preset applied at once).
 * `edit: true` is one field choice: a compound projection writes only the stored fields that choice sets.
 */
export function writeParameter<T extends object>(param: CheckedRunParameterV1, value: RunValue, manifest: T, { ownerKey, runDefaults, elide = true, edit = false }: { ownerKey?: string; runDefaults?: Record<string, boolean> | null; elide?: boolean; edit?: boolean } = {}):
  { manifest: T; preference: { name: string; value: boolean } | null } {
  const problem = parameterProblem(param, value);
  if (problem) throw new RunValueError(`Run value ${problem}`);
  const b = param.binding as Manifest | undefined;
  if (b && 'preference' in b) return { manifest, preference: { name: b.preference, value: value as boolean } };
  if (b && 'projection' in b) { const p = PROJECTIONS[b.projection]!; return { manifest: (edit && p.edit ? p.edit : p.write)(manifest as Manifest, value) as T, preference: null }; }
  if (b && 'membership' in b) {
    const defaults = membershipDefaults(param, runDefaults);
    let next: Manifest = manifest;
    for (const [option, path] of Object.entries(b.membership as Record<string, string>)) {
      const on = (value as string[]).includes(option);
      next = setPath(next, path, elide && b.elideDefault && on === defaults.has(option) ? undefined : on);
    }
    return { manifest: next as T, preference: null };
  }
  const elided = elide && b?.elideDefault && sameParameterValue(param, value, defaultValue(param, { runDefaults }));
  return { manifest: setPath(manifest, b ? b.path : ownedPath(param, ownerKey), elided ? undefined : value), preference: null };
}

// ---- Preset records ----

/**
 * A registry of checked declarations with their owners: `runPlatform` is the origin-qualified owner identity kept in new
 * records, `ownerKey` the owner's logical manifest key (its platform name). `reservedMarkers` are the legacy record
 * markers of reviewed owners, known even while that owner is unavailable so its records are never taken for another's.
 */
export function runRegistry(entries: RunRegistryEntry[], { reservedMarkers = [] }: { reservedMarkers?: string[] } = {}): RunRegistry {
  const list = entries.map(entry => Object.freeze({ ...entry }));
  return Object.freeze({
    entries: list,
    reservedMarkers: Object.freeze([...reservedMarkers]),
    byPlatform: (platform: string) => list.find(entry => entry.declaration.platform === platform) ?? null,
    byKind: (kind: string) => list.find(entry => entry.declaration.presets.kind === kind) ?? null,
  });
}

/** The preset parameters of a declaration: development-only ones (`preset: false`) never enter a record. */
export const presetParameters = (declaration: Readonly<CheckedRunDeclarationV1>): CheckedRunParameterV1[] => declaration.parameters.filter(p => p.preset) as CheckedRunParameterV1[];

// ---- Conditions and effective values ----

/** An operand's value: a parameter's value, a supplied fact or a declared capability. */
function operand(o: Manifest, { values, facts, capabilities }: Required<RunConditionContext>): unknown {
  if ('param' in o) return values[o.param];
  if ('fact' in o) return facts[o.fact];
  return capabilities[o.capability] === true;
}
/** Evaluate a checked condition over values, supplied facts and the declaration's capabilities. Unknown facts are false. */
export function evaluateCondition(condition: RunConditionV1 | Manifest, context: RunConditionContext): boolean {
  const ctx = { values: context.values ?? {}, facts: context.facts ?? {}, capabilities: context.capabilities ?? {} } as Required<RunConditionContext>;
  const [op, arg] = Object.entries(condition)[0]!;
  if (op === 'equals') return (operand(arg[0], ctx) ?? null) === arg[1];
  if (op === 'includes') { const v = operand(arg[0], ctx); return Array.isArray(v) && v.includes(arg[1]); }
  if (op === 'all') return arg.every((c: RunConditionV1) => evaluateCondition(c, ctx));
  if (op === 'any') return arg.some((c: RunConditionV1) => evaluateCondition(c, ctx));
  if (op === 'not') return !evaluateCondition(arg, ctx);
  return false;
}
/** Facts implied by the values themselves (core projections), merged over the supplied ones. */
export function valueFacts(declaration: Readonly<CheckedRunDeclarationV1>, values: RunValues, facts: Record<string, unknown> = {}): Record<string, unknown> {
  const derived: Record<string, unknown> = {};
  for (const p of declaration.parameters) {
    const projection = PROJECTIONS[paramProjection(p as CheckedRunParameterV1) ?? ''];
    if (projection?.facts && values[p.id] !== undefined) Object.assign(derived, projection.facts(values[p.id]));
  }
  return { ...facts, ...derived };
}
/**
 * Values as they take effect: a parameter forced by its condition has its forced value (a 3D display is fullscreen).
 * Conditions read effective values, so a forced parameter that depends on another forced one sees its forced value,
 * whatever the declaration order: re-evaluated from the stored values until stable (at most one pass per dependency
 * level of the checked, acyclic declaration).
 */
export function effectiveValues(declaration: Readonly<CheckedRunDeclarationV1>, values: RunValues, facts: Record<string, unknown> = {}): RunValues {
  const forced = declaration.parameters.filter(p => p.forced) as Array<CheckedRunParameterV1 & { forced: { when: RunConditionV1; value: unknown } }>;
  let out: RunValues = { ...values };
  for (let pass = 0; pass <= forced.length; pass++) {
    const context = { values: out, facts: valueFacts(declaration, out, facts), capabilities: declaration.capabilities };
    const next: RunValues = { ...values };
    for (const p of forced) if (evaluateCondition(p.forced.when, context)) next[p.id] = clone(p.forced.value);
    const stable = forced.every(p => JSON.stringify(next[p.id]) === JSON.stringify(out[p.id]));
    out = next;
    if (stable) break;
  }
  return out;
}
/** Whether two value sets start the app the same way, by their declaration (Custom comparison): effective preset values only. */
export function sameValues(declaration: Readonly<CheckedRunDeclarationV1>, a: RunValues, b: RunValues, facts: Record<string, unknown> = {}): boolean {
  const ea = effectiveValues(declaration, a, facts), eb = effectiveValues(declaration, b, facts);
  return presetParameters(declaration).every(p => sameParameterValue(p, ea[p.id], eb[p.id]));
}

// ---- Which declaration runs an app ----

/**
 * The registered declaration an app's manifest runs with: a WebXR app with a platform runs as that platform (null when it
 * declares nothing: no Run values), one without as the local Browser preview; a host app as its own declared platform,
 * else the Desktop host. Decided by target and declarations, never by a platform name.
 */
export function runEntryFor(registry: RunRegistry, manifest: { target?: string; platform?: string } | null | undefined): Readonly<RunRegistryEntry> | null {
  const platform = typeof manifest?.platform === 'string' && manifest.platform ? manifest.platform : null;
  const builtin = (name: string) => registry.entries.find(e => e.runPlatform === `core:${name}`) ?? null;
  if (manifest?.target === 'webxr') return platform ? registry.entries.find(e => !e.runPlatform.startsWith('core:') && e.declaration.platform === platform) ?? null : builtin('browser');
  const own = platform && registry.entries.find(e => !e.runPlatform.startsWith('core:') && e.declaration.platform === platform && e.builds?.target === 'host');
  return own || builtin('desktop');
}

// ---- Current values, fields, chips and feature tabs ----

/** Whether a declared option is offered now (its availability condition, if any, holds). */
const offered = (option: Manifest, context: RunConditionContext): boolean => !option.availableWhen || evaluateCondition(option.availableWhen, context);

/**
 * An app's Run values: `stored` as saved (manifest, preferences, defaults), `values` as the platform runs them (a saved
 * choice of an option it does not offer now stays saved but is not run, shown or put in presets), and `effective` with
 * forced values applied (a 3D display runs fullscreen). Facts are supplied; nothing is read from the page.
 */
export function runSnapshot(declaration: Readonly<CheckedRunDeclarationV1>, source: RunSnapshotSource = {}): RunSnapshot {
  return resolveRunSnapshot(declaration, source).snapshot;
}

/** Saved intent, compatibility snapshot, and differences introduced by availability and force rules. */
export function resolveRunSnapshot(declaration: Readonly<CheckedRunDeclarationV1>, source: RunSnapshotSource = {}): ResolvedRunSnapshot {
  // A plugin's own values live under its logical key, which admission bound to the declaration's platform name.
  const facts = source.facts ?? {}, saved: RunValues = {}, stored: RunValues = {}, forced: RunValues = {}, read = { ...source, ownerKey: source.ownerKey ?? declaration.platform };
  for (const p of declaration.parameters) {
    const state = readParameterState(p as CheckedRunParameterV1, read);
    if (state.saved !== undefined) saved[p.id] = clone(state.saved);
    const preference = (p.binding as Manifest | undefined)?.preference as string | undefined;
    const override = preference ? source.preferenceOverrides?.[preference] : undefined;
    stored[p.id] = override ?? state.value;
    if (override !== undefined && override !== state.value) forced[p.id] = override;
  }
  const context = { values: stored, facts: valueFacts(declaration, stored, facts), capabilities: declaration.capabilities };
  const values: RunValues = { ...stored }, unavailable: Record<string, string[]> = {};
  for (const p of declaration.parameters) {
    if (p.control !== 'multi-select' || !p.options?.some(o => o.availableWhen)) continue;
    const hidden = new Set(p.options.filter(o => !offered(o, context)).map(o => o.value));
    const removed = (stored[p.id] as string[]).filter(v => hidden.has(v));
    if (removed.length) unavailable[p.id] = removed;
    values[p.id] = (stored[p.id] as string[]).filter(v => !hidden.has(v));
  }
  const effective = effectiveValues(declaration, values, facts);
  const fieldFacts = source.fieldFacts ?? facts;
  const fieldValues = source.fieldFacts ? effectiveValues(declaration, values, fieldFacts) : effective;
  const fieldContext = { values: fieldValues, facts: valueFacts(declaration, fieldValues, fieldFacts), capabilities: declaration.capabilities };
  for (const p of declaration.parameters) {
    if (p.forced && !sameParameterValue(p as CheckedRunParameterV1, values[p.id], effective[p.id])) forced[p.id] = effective[p.id];
    if (p.control !== 'dropdown' || !p.options?.some(o => o.availableWhen)) continue;
    const projection = PROJECTIONS[paramProjection(p as CheckedRunParameterV1) ?? ''];
    const selected = projection ? projection.optionOf(stored[p.id]) : stored[p.id];
    if (p.options.some(o => o.value === selected && !offered(o, fieldContext))) unavailable[p.id] = [selected as string];
  }
  return { saved, snapshot: { stored, values, effective }, unavailable, forced };
}

const firstHolding = (rules: Manifest[] | undefined, context: RunConditionContext, key: string): any => rules?.find(rule => evaluateCondition(rule.when, context))?.[key] ?? null;

/**
 * The Run fields as data, in declaration order: each with its layout group (`dropdowns` in half columns, `switches` on
 * the line below them, `platform-row` beside the platform choice and never in the Run dialog, `render` in the Render
 * section), its options (declared and offered, or from a supplied option source), shown value, tooltip and why it is
 * disabled. Hidden fields are left out. `live` holds values the running app reports, shown by `live` switches while it
 * runs. `stored` (the saved values before availability) keeps a saved multi-select choice that is not offered now in the
 * field while `factsPending`; once the facts are known such a choice is not listed.
 */
export function runFields(declaration: Readonly<CheckedRunDeclarationV1>, { values, stored = null, facts = {}, sources = {}, live = {}, dialog = false, factsPending = false }: {
  values: RunValues; stored?: RunValues | null; facts?: Record<string, unknown>; sources?: Record<string, RunOptionSource>; live?: Record<string, unknown>; dialog?: boolean; factsPending?: boolean;
}): RunFieldDescriptor[] {
  const effective = effectiveValues(declaration, values, facts);
  const context = { values: effective, facts: valueFacts(declaration, effective, facts), capabilities: declaration.capabilities };
  const fields: Manifest[] = [];
  for (const p of declaration.parameters as Manifest[]) {
    if (dialog && p.placement === 'platform-row') continue;
    if (p.visibleWhen && !evaluateCondition(p.visibleWhen, context)) continue;
    const forced = p.forced && evaluateCondition(p.forced.when, context) ? p.forced : null;
    const reason = forced ? forced.reason : firstHolding(p.disabledWhen, context, 'reason');
    const field: Manifest = {
      id: p.id, label: p.label, control: p.control,
      group: p.placement === 'platform-row' || p.placement === 'render' || p.placement === 'pointer' ? p.placement : p.control === 'switch' ? 'switches' : 'dropdowns',
      value: null, options: null, tooltip: forced ? forced.reason : firstHolding(p.tooltipWhen, context, 'text') ?? p.tooltip ?? null,
      disabled: !!reason, reason, forced: !!forced, refreshing: false,
    };
    if (p.control === 'switch' && p.sides) Object.assign(field, { sides: p.sides, onLabel: p.onLabel, offLabel: p.offLabel });
    if (p.control === 'switch' && p.inverted) field.inverted = true;
    if (p.control === 'switch') field.value = forced ? forced.value : p.live && facts.running === true && typeof live[p.id] === 'boolean' ? live[p.id] : values[p.id] === true;
    else {
      const source: RunOptionSource | null = p.optionSource ? sources[p.optionSource] ?? null : null;
      const projection = PROJECTIONS[(p.binding?.projection ?? p.record?.projection) ?? ''];
      field.options = source ? source.options.map(o => ({ value: o.value, label: o.label })) : (p.options ?? []).filter((o: Manifest) => offered(o, context)).map((o: Manifest) => ({ value: o.value, label: o.label }));
      field.value = forced ? clone(forced.value) : source?.value ?? (projection && p.control === 'dropdown' ? projection.optionOf(values[p.id]) : clone(values[p.id]));
      field.refreshing = source ? !!source.refreshing : factsPending && !!p.options?.some((o: Manifest) => o.availableWhen);
      // A saved multi-select choice that is not offered here is hidden: it stays saved for a platform that runs it,
      // and the run leaves it out. Until the facts are known it still shows checked, so a choice that turns out to be
      // offered does not blink out and back.
      if (p.control === 'multi-select' && !source && factsPending && Array.isArray(stored?.[p.id])) {
        const kept = (stored[p.id] as string[]).filter(v => !field.options.some((o: Manifest) => o.value === v) && p.options?.some((o: Manifest) => o.value === v));
        if (kept.length) {
          field.options = p.options.filter((o: Manifest) => field.options.some((shown: Manifest) => shown.value === o.value) || kept.includes(o.value)).map((o: Manifest) => ({ value: o.value, label: o.label }));
          field.value = field.options.map((o: Manifest) => o.value).filter((v: string) => field.value.includes(v) || kept.includes(v));
        }
      }
      // A selected value no offered option carries (a missing display provider) keeps its own label, outside the menu.
      if (source?.valueLabel !== undefined) field.valueLabel = source.valueLabel;
    }
    fields.push(field);
  }
  return fields as unknown as RunFieldDescriptor[];
}

/**
 * The summary chips of Run values, in declaration order: a visible true switch is its label, a false one its
 * `offLabel` (else nothing), a hidden one nothing; choices show their selected option labels, an empty multi-select
 * nothing (`labels` supplies those of option sources, by parameter id). Parameters with `summary: false` never show.
 */
export function runChipObservations(declaration: Readonly<CheckedRunDeclarationV1>, values: RunValues, { facts = {}, labels = {} }: { facts?: Record<string, unknown>; labels?: Record<string, (value: unknown) => string> } = {}): RunChipObservation[] {
  const context = { values, facts: valueFacts(declaration, values, facts), capabilities: declaration.capabilities };
  return (declaration.parameters as Manifest[]).filter(p => p.summary).map((p): RunChipObservation => {
    const visible = !p.visibleWhen || evaluateCondition(p.visibleWhen, context);
    if (p.control === 'switch') return { control: 'switch', label: p.onLabel ?? p.label, ...(p.offLabel !== undefined ? { offLabel: p.offLabel } : {}), value: values[p.id], visible };
    const optionLabels = Object.fromEntries((p.options ?? []).map((o: Manifest) => [o.value, o.label]));
    if (labels[p.id]) return { control: 'select', value: labels[p.id]!(values[p.id]), visible };
    return p.control === 'multi-select'
      ? { control: 'multi', value: values[p.id] ?? [], optionLabels, visible }
      : { control: 'select', value: values[p.id], optionLabels, visible };
  });
}

/**
 * The feature-owned settings sections the app shows, in declaration order, judged on its stored values (a saved choice
 * the platform does not run now still owns its section where the declaration says so) and the supplied facts.
 */
export function runFeatureTabs(declaration: Readonly<CheckedRunDeclarationV1>, { values, facts = {} }: { values: RunValues; facts?: Record<string, unknown> }): string[] {
  const context = { values, facts: valueFacts(declaration, values, facts), capabilities: declaration.capabilities };
  return (declaration.tabs as Manifest[]).filter(tab => !tab.visibleWhen || evaluateCondition(tab.visibleWhen, context)).map(tab => tab.feature);
}

/**
 * The settings tab to show from the tabs present (RUN leads them) and the remembered one: the remembered tab while it
 * is present, else the first; a remembered tab that disappeared is replaced in memory too (`remember`), so it does not
 * return on a later redraw.
 */
export function settingsTabSelection(tabs: readonly string[], remembered: string | null | undefined): { active: string | null; remember: string | null } {
  const active = remembered != null && tabs.includes(remembered) ? remembered : tabs[0] ?? null;
  return { active, remember: remembered && active && active !== remembered ? active : null };
}

/**
 * A saved Settings order in today's sections: RUN became GENERAL, library and controller tabs moved into APP, anything else
 * unknown or repeated is dropped, and a section not saved yet joins at the end, except Main, which leads: an order saved before
 * Main existed would otherwise bury it after tabs the person has used for longer. `sections` are the movable sections the card
 * registers, in their default order (the registry's keys).
 */
export function settingsOrder(saved: unknown, sections: readonly string[]): string[] {
  const order: string[] = [];
  for (const key of Array.isArray(saved) ? saved : []) {
    const section = key === 'run' ? 'general' : key;
    if (sections.includes(section) && !order.includes(section)) order.push(section);
  }
  const unsaved = sections.filter(section => !order.includes(section));
  return [...unsaved.filter(section => section === 'main'), ...order, ...unsaved.filter(section => section !== 'main')];
}

// ---- Display option source ----

/**
 * The Display choices: each monitor, and next to the screen an enabled display provider names (or the one secondary
 * screen, when there is one provider and one such screen), named as the system names it; providers no screen claims
 * follow. A saved choice that is not offered stays selected and readable as not available. `monitorsOnly` (Browser) offers
 * monitors only. `monitor` is the app's saved screen by its picker option (`option`, with the label it was chosen with);
 * a monitor's own `option` is what choosing it sends. While plugins rebuild (`rebuilding`), a saved provider that is not
 * listed may only be being rebuilt: it reads Refreshing instead of not available.
 */
export function displayOptions({ value, monitor: picked, monitors = [], providers = [], disabled = [], monitorsOnly = false, loaded = true, rebuilding = false }: {
  value: { display?: string; monitor?: number } | null; monitor?: PickedMonitor; monitors?: DisplayScreen[]; providers?: DisplayProvider[]; disabled?: string[]; monitorsOnly?: boolean; loaded?: boolean; rebuilding?: boolean;
}): { options: Array<{ value: string; label: string }>; value: string; refreshing: boolean; valueLabel?: string } {
  const screens: DisplayScreen[] = monitors.length ? monitors : [{ index: 0, name: 'Primary monitor', primary: true, ...(picked ? { option: 'primary' } : {}) }];
  const optionOf = (screen: DisplayScreen) => `desktop:${screen.option ?? screen.index}`;
  const secondary = screens.filter(screen => !screen.primary), off = new Set(disabled);
  const usable = monitorsOnly ? [] : providers.filter(p => p.role === 'display' && !p.builtin && !off.has(p.name));
  const matches = (provider: DisplayProvider, screen: DisplayScreen) => provider.screenName
    ? screen.name.toLowerCase().startsWith(provider.screenName.toLowerCase())
    : usable.length === 1 && secondary.length === 1 && secondary[0]!.index === screen.index;
  const monitor = `desktop:${picked?.option ?? monitorOf(value?.monitor)}`;
  const current = monitorsOnly || !value?.display || value.display === 'desktop' ? monitor : value.display;
  const values: string[] = [], labels: Record<string, string> = {};
  for (const screen of screens) {
    const paired = usable.filter(provider => matches(provider, screen)), option = optionOf(screen);
    values.push(option);
    labels[option] = paired.some(provider => provider.displayMode === '3D') ? `${screen.name} (2D)` : screen.name;
    for (const provider of paired) {
      if (values.includes(provider.name)) continue;
      values.push(provider.name);
      labels[provider.name] = `${screen.name}${provider.displayMode ? ` (${provider.displayMode})` : ` (${provider.name})`}`;
    }
  }
  for (const provider of usable) {
    if (values.includes(provider.name)) continue;
    values.push(provider.name);
    labels[provider.name] = `${provider.screenName ?? provider.name}${provider.displayMode ? ` (${provider.displayMode})` : ''}`;
  }
  const rebuilt = rebuilding && !values.includes(current) && !current.startsWith('desktop:') && !off.has(current);
  if (!values.includes(current)) {
    const missing = providers.find(p => p.role === 'display' && p.name === current);
    labels[current] = `${current.startsWith('desktop:') ? picked?.label ?? 'Selected monitor' : missing?.screenName ?? current}${loaded && !rebuilt ? ' (not available)' : ''}`;
  }
  const options = values.map(v => ({ value: v, label: labels[v]! }));
  // A missing screen or provider is shown by its label but never offered: `valueLabel` carries it beside the options.
  return { options, value: current, refreshing: !loaded || rebuilt, ...(values.includes(current) ? {} : { valueLabel: labels[current] }) };
}

/**
 * A Display value's chip: the monitor's name (else Primary monitor / Monitor N), or the provider's screen name. The
 * provider's mode is left out: it is only the display's default, and the 2D switch's own chip names the mode it runs
 * in. While providers are not loaded, the last known name (`known`) stands in, never the bare id once seen; `remember`
 * is the name to keep for that.
 */
export function displayChipLabel(value: { display: string; monitor?: number }, { monitor: picked, monitors = [], providers = [], known = {} }: { monitor?: PickedMonitor; monitors?: DisplayScreen[]; providers?: DisplayProvider[]; known?: Record<string, string> } = {}):
  { label: string; remember: { display: string; label: string } | null } {
  if (value.display === 'desktop' && picked) {
    const screen = monitors.find(candidate => candidate.option === picked.option);
    return { label: screen?.name ?? (picked.option === 'primary' ? 'Primary monitor' : `${picked.label ?? 'Selected monitor'}${monitors.length ? ' (not available)' : ''}`), remember: null };
  }
  if (value.display === 'desktop') {
    const monitor = Number(value.monitor) || 0;
    return { label: monitors.find(screen => screen.index === monitor)?.name ?? (monitor ? `Monitor ${monitor + 1}` : 'Primary monitor'), remember: null };
  }
  const provider = providers.find(candidate => candidate.role === 'display' && candidate.name === value.display);
  if (provider) {
    const label = provider.screenName ?? provider.name;
    return { label, remember: { display: value.display, label } };
  }
  return { label: (Object.hasOwn(known, value.display) ? known[value.display] : undefined) ?? value.display, remember: null };
}
