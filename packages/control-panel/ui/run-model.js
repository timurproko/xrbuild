// Run parameter values, read and written through checked declarations: the one generic codec every Run consumer uses
// (fields, presets on both sides, Custom comparison, reset, chips). Pure: inputs are supplied data, outputs are new data;
// no DOM, storage, network, filesystem, clock or random identity. Platform knowledge lives only in declarations; the
// few compound stored shapes are core-registered projections below.
import { logicalInputNames } from './provider-choice.js';

const PROVIDER = /^[a-z0-9][a-z0-9-]{0,63}$/, VALUE = /^[A-Za-z0-9][A-Za-z0-9:._-]{0,63}$/;
const object = v => !!v && typeof v === 'object' && !Array.isArray(v);
const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
export class RunValueError extends Error { constructor(message) { super(message); this.name = 'RunValueError'; } }

/** A value at a dotted path, or undefined. Paths were checked by the declaration validator (no prototype keys). */
export function getPath(target, path) {
  let at = target;
  for (const key of path.split('.')) { if (!object(at) || !Object.hasOwn(at, key)) return undefined; at = at[key]; }
  return at;
}
/** A copy of `target` with the path set (undefined deletes it and prunes parents left empty). */
export function setPath(target, path, value) {
  const keys = path.split('.'), root = { ...target };
  const parents = [root];
  let at = root;
  for (const key of keys.slice(0, -1)) { at[key] = object(at[key]) ? { ...at[key] } : {}; at = at[key]; parents.push(at); }
  const last = keys[keys.length - 1];
  if (value === undefined) {
    delete at[last];
    for (let i = keys.length - 1; i > 0 && !Object.keys(parents[i]).length; i--) delete parents[i - 1][keys[i - 1]];
  } else at[last] = clone(value);
  return root;
}
const monitorOf = value => Math.max(0, Number(value) || 0);
const definedFields = fields => {
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
  return entries.length ? Object.fromEntries(entries) : undefined;
};
const sameSet = (a, b) => Array.isArray(a) && Array.isArray(b) && [...a].sort().join(',') === [...b].sort().join(',');

/**
 * Core-registered compound projections. A projection's value is what its stored fields mean together: one Display
 * choice is a display provider with a monitor; Input keeps historical names readable.
 */
const PROJECTIONS = {
  'display-monitor': {
    read: m => {
      const display = m.display, monitor = m.plugins?.desktop?.monitor;
      return { saved: definedFields({ display, monitor }), value: { display: typeof display === 'string' && display ? display : 'desktop', monitor: monitorOf(monitor) } };
    },
    write: (m, v) => ({ ...setPath(m, 'plugins.desktop.monitor', v.monitor), display: v.display }),
    // One field choice writes only what it chose: a monitor sets the desktop and its monitor, a provider only the display.
    edit: (m, v) => v.display === 'desktop' ? setPath({ ...m, display: 'desktop' }, 'plugins.desktop.monitor', v.monitor) : { ...m, display: v.display },
    readRecord: r => ({ display: r.display, monitor: r.monitor }),
    writeRecord: (r, v) => ({ ...r, display: v.display, monitor: v.monitor }),
    recordFields: ['display', 'monitor'],
    check: v => !object(v) || typeof v.display !== 'string' || !PROVIDER.test(v.display) ? 'display is invalid'
      : !Number.isInteger(v.monitor) || v.monitor < 0 || v.monitor > 255 ? 'monitor is invalid' : null,
    same: (a, b) => a.display === b.display && Number(a.monitor) === Number(b.monitor),
    // A display provider (not the desktop monitor) is an external, e.g. 3D, display.
    facts: v => ({ externalDisplay: !!v && v.display !== 'desktop' }),
    optionOf: v => v.display === 'desktop' ? `desktop:${v.monitor}` : v.display,
    fromOption: (option, previous) => /^desktop:\d+$/.test(option) ? { display: 'desktop', monitor: Number(option.slice(8)) } : { display: option, monitor: previous?.monitor ?? 0 },
  },
  monitor: {
    read: m => {
      const monitor = m.plugins?.desktop?.monitor;
      return { saved: definedFields({ monitor }), value: { display: 'desktop', monitor: monitorOf(monitor) } };
    },
    write: (m, v) => setPath(m, 'plugins.desktop.monitor', v.monitor),
    // A monitor chosen in the field puts the app on the desktop with that monitor, as the shared Display field always has.
    edit: (m, v) => setPath({ ...m, display: 'desktop' }, 'plugins.desktop.monitor', v.monitor),
    readRecord: r => ({ display: 'desktop', monitor: r.monitor }),
    writeRecord: (r, v) => ({ ...r, monitor: v.monitor }),
    recordFields: ['monitor'],
    check: v => !object(v) || v.display !== 'desktop' ? 'display is invalid' : !Number.isInteger(v.monitor) || v.monitor < 0 || v.monitor > 255 ? 'monitor is invalid' : null,
    same: (a, b) => Number(a.monitor) === Number(b.monitor),
    optionOf: v => `desktop:${v.monitor}`,
    fromOption: option => ({ display: 'desktop', monitor: /^desktop:\d+$/.test(option) ? Number(option.slice(8)) : 0 }),
  },
  inputs: {
    read: m => {
      const saved = Array.isArray(m.inputs) ? m.inputs : m.input;
      return { saved, value: logicalInputNames(Array.isArray(saved) ? saved : ['mouse', 'keyboard', ...(saved && saved !== 'none' ? [saved] : [])]) };
    },
    write: (m, v) => { const next = { ...m, inputs: [...v] }; delete next.input; return next; },
    readRecord: r => r.inputs,
    writeRecord: (r, v) => ({ ...r, inputs: [...v] }),
    recordFields: ['inputs'],
    // Saved presets may hold historical provider names: any provider-shaped name except none, each once.
    check: v => !Array.isArray(v) || v.length > 16 || !v.every(x => typeof x === 'string' && PROVIDER.test(x) && x !== 'none') || new Set(v).size !== v.length ? 'inputs are invalid' : null,
    same: sameSet,
    optionOf: v => v,
    fromOption: option => option,
  },
};
export const runProjection = name => {
  const projection = PROJECTIONS[name];
  return { ...projection, read: manifest => projection.read(manifest).value };
};

/** A parameter's declared default as a value, with the supplied project run defaults for `defaultSource`. */
export function defaultValue(param, { runDefaults } = {}) {
  if (param.defaultSource === 'runDefaults') return runDefaults?.[param.id] === true;
  const projection = param.binding?.projection ?? param.record?.projection;
  if (projection && typeof param.default === 'string') return PROJECTIONS[projection].fromOption(param.default, null);
  return clone(param.default);
}

/** Why a value does not suit its parameter, or null. Options from a core source are checked by shape, not availability. */
export function parameterProblem(param, value) {
  const projection = param.binding?.projection ?? param.record?.projection;
  if (projection) return PROJECTIONS[projection].check(value);
  const options = param.options ? new Set(param.options.map(o => o.value)) : null;
  if (param.control === 'switch') return typeof value === 'boolean' ? null : `${param.label} must be true or false`;
  if (param.control === 'dropdown') return typeof value === 'string' && (options ? options.has(value) : VALUE.test(value)) ? null : `${param.label} is invalid`;
  return Array.isArray(value) && new Set(value).size === value.length && value.every(v => typeof v === 'string' && (options ? options.has(v) : VALUE.test(v))) ? null : `${param.label} is invalid`;
}
/** Whether two values start the app the same way (multi-select compares as a set; projections by their meaning). */
export function sameParameterValue(param, a, b) {
  const projection = param.binding?.projection ?? param.record?.projection;
  if (projection) return !!a && !!b && PROJECTIONS[projection].same(a, b);
  if (param.control === 'multi-select') return sameSet(a, b);
  return a === b;
}

/** Where an owner's own value lives in an app manifest: its logical manifest key, never chosen by a request. */
const ownedPath = (param, ownerKey) => `plugins.${ownerKey}.run.${param.id}`;
const membershipDefaults = (param, runDefaults) => new Set(defaultValue(param, { runDefaults }));

/**
 * A parameter's stored value for an app: from its manifest, or from the supplied browser preferences (already resolved
 * by the caller), else the declared default. Invalid stored data reads as the default; nothing is rewritten.
 * @param {{ manifest?: object, preferences?: Record<string, boolean|undefined>, runDefaults?: Record<string, boolean>, ownerKey?: string }} source
 */
export function readParameter(param, source = {}) {
  return readParameterState(param, source).value;
}

/** Resolve a binding once, retaining explicit settings separately from their interpreted defaults. */
function readParameterState(param, { manifest = {}, preferences = {}, runDefaults, ownerKey }) {
  const b = param.binding, fallback = () => defaultValue(param, { runDefaults });
  if (b && 'preference' in b) {
    const preference = preferences[b.preference];
    if (typeof preference === 'boolean') return { saved: preference, value: preference };
    const saved = b.manifestDefault ? getPath(manifest, b.manifestDefault) : undefined;
    return { saved: typeof saved === 'boolean' ? saved : undefined, value: fallback() === true || saved === true };
  }
  if (b && 'projection' in b) return PROJECTIONS[b.projection].read(manifest);
  if (b && 'membership' in b) {
    const defaults = membershipDefaults(param, runDefaults);
    const flags = Object.fromEntries(Object.entries(b.membership).map(([option, path]) => [option, getPath(manifest, path)]));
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
 * @returns {{ manifest: object, preference: { name: string, value: boolean } | null }}
 */
export function writeParameter(param, value, manifest, { ownerKey, runDefaults, elide = true, edit = false } = {}) {
  const problem = parameterProblem(param, value);
  if (problem) throw new RunValueError(`Run value ${problem}`);
  const b = param.binding;
  if (b && 'preference' in b) return { manifest, preference: { name: b.preference, value } };
  if (b && 'projection' in b) { const p = PROJECTIONS[b.projection]; return { manifest: (edit && p.edit ? p.edit : p.write)(manifest, value), preference: null }; }
  if (b && 'membership' in b) {
    const defaults = membershipDefaults(param, runDefaults);
    let next = manifest;
    for (const [option, path] of Object.entries(b.membership)) {
      const on = value.includes(option);
      next = setPath(next, path, elide && b.elideDefault && on === defaults.has(option) ? undefined : on);
    }
    return { manifest: next, preference: null };
  }
  const elided = elide && b?.elideDefault && sameParameterValue(param, value, defaultValue(param, { runDefaults }));
  return { manifest: setPath(manifest, b ? b.path : ownedPath(param, ownerKey), elided ? undefined : value), preference: null };
}

// ---- Preset records ----

/** Nested fields declared under each top-level legacy field (e.g. headset -> hands, controllers, handRay, ...). */
function legacyNested(declaration) {
  const nested = new Map();
  const add = path => { const [top, ...rest] = path.split('.'); if (rest.length) { if (!nested.has(top)) nested.set(top, new Set()); nested.get(top).add(rest[0]); } };
  for (const p of declaration.parameters) {
    const r = p.record;
    if (r && 'path' in r) add(r.path);
    if (r && 'membership' in r) for (const path of Object.values(r.membership)) add(path);
  }
  return nested;
}

/**
 * A registry of checked declarations with their owners: `runPlatform` is the origin-qualified owner identity kept in new
 * records, `ownerKey` the owner's logical manifest key (its platform name). `reservedMarkers` are the legacy record
 * markers of reviewed owners, known even while that owner is unavailable so its records are never taken for another's.
 * @param {Array<{ declaration: object, runPlatform: string, ownerKey: string }>} entries
 * @param {{ reservedMarkers?: string[] }} [options]
 */
export function runRegistry(entries, { reservedMarkers = [] } = {}) {
  const list = entries.map(entry => Object.freeze({ ...entry }));
  return Object.freeze({
    entries: list,
    reservedMarkers: Object.freeze([...reservedMarkers]),
    byPlatform: platform => list.find(entry => entry.declaration.platform === platform) ?? null,
    byKind: kind => list.find(entry => entry.declaration.presets.kind === kind) ?? null,
  });
}

const PROVIDER_NAME = PROVIDER;
/**
 * The version-one record envelope every legacy (core-reviewed) record shares, with its original refusals in their
 * original order: a stored record that met it keeps loading. A record with `platform` is the Browser list's (the only
 * value the format had); a Browser record shows the app on a monitor.
 */
export function legacyEnvelopeProblem(record) {
  const { display, monitor, inputs, fullscreen, flat, platform } = record;
  if (platform !== undefined && platform !== 'browser') return 'Run preset platform is invalid';
  if (platform === 'browser' && (display !== 'desktop' || record.headset !== undefined)) return 'A Browser run preset shows the app on a monitor';
  if (typeof display !== 'string' || !PROVIDER_NAME.test(display)) return 'Run preset display is invalid';
  if (!Number.isInteger(monitor) || monitor < 0 || monitor > 255) return 'Run preset monitor is invalid';
  if (PROJECTIONS.inputs.check(inputs)) return 'Run preset inputs are invalid';
  if (typeof fullscreen !== 'boolean' || typeof flat !== 'boolean') return 'Run preset fullscreen and 2D must be true or false';
  return null;
}

/**
 * Which registered declaration a stored record belongs to: an owner-qualified record by its `runPlatform`; a legacy one
 * by its marker field, else by its match fields, else the fallback kind. A record whose owner is unavailable is kept as
 * stored and never applied; one that claims two kinds is invalid (`problem`).
 * @returns {{ entry: object, problem?: string } | { unavailable: true, reason: string }}
 */
export function classifyRecord(registry, record) {
  if (!object(record)) return { unavailable: true, reason: 'not an object' };
  if (record.runPlatform !== undefined) {
    const entry = registry.entries.find(e => e.runPlatform === record.runPlatform && !e.declaration.presets.legacy);
    return entry ? { entry } : { unavailable: true, reason: `platform ${String(record.runPlatform).slice(0, 80)} is unavailable` };
  }
  const legacy = registry.entries.filter(e => e.declaration.presets.legacy);
  const markers = new Set([...registry.reservedMarkers, ...legacy.map(e => e.declaration.presets.legacy.marker).filter(Boolean)]);
  const envelope = legacyEnvelopeProblem(record);
  const withEnvelope = found => envelope && 'entry' in found ? { entry: found.entry, problem: envelope } : found;
  const marker = [...markers].find(key => Object.hasOwn(record, key));
  const matchKeys = new Set(legacy.flatMap(e => Object.keys(e.declaration.presets.legacy.match ?? {})));
  const claimed = [...matchKeys].find(key => Object.hasOwn(record, key));
  if (marker !== undefined) {
    const entry = legacy.find(e => e.declaration.presets.legacy.marker === marker);
    if (!entry) return { unavailable: true, reason: `platform of ${marker} settings is unavailable` };
    return withEnvelope(claimed === undefined ? { entry } : { entry, problem: `Run preset ${claimed} is invalid` });
  }
  const matched = legacy.find(e => { const match = e.declaration.presets.legacy.match; return match && Object.entries(match).every(([k, v]) => record[k] === v); });
  if (matched) return withEnvelope({ entry: matched });
  const fallback = legacy.find(e => e.declaration.presets.legacy.fallback);
  if (!fallback) return { unavailable: true, reason: 'no platform claims it' };
  return withEnvelope(claimed === undefined ? { entry: fallback } : { entry: fallback, problem: `Run preset ${claimed} is invalid` });
}

/** The preset parameters of a declaration: development-only ones (`preset: false`) never enter a record. */
export const presetParameters = declaration => declaration.parameters.filter(p => p.preset);

/**
 * A record's parameter values, checked against its declaration. Absent fields read as defaults (no rewrite). Throws
 * RunValueError naming the first invalid field. `lenient` reads without checking (for comparison only: fixed fields and
 * value shapes are not judged, so equal meanings compare equal).
 */
export function valuesOfRecord(entry, record, { lenient = false } = {}) {
  const d = entry.declaration, legacy = d.presets.legacy, kind = d.presets.kind;
  const parameters = record.parameters === undefined ? {} : record.parameters;
  if (!object(parameters)) throw new RunValueError('Run preset parameters are invalid');
  if (lenient) { /* not judged */ } else if (legacy) {
    // Other top-level fields are not this kind's: ignored here. Its fixed fields (`constants`) are what it writes, not
    // a stricter read: the version-one envelope (legacyEnvelopeProblem) is what a stored record had to satisfy.
    for (const [top, allowed] of legacyNested(d)) if (record[top] !== undefined && (!object(record[top]) || Object.keys(record[top]).some(key => !allowed.has(key)))) throw new RunValueError(`Run preset ${top} settings are invalid`);
  } else if (record.runPlatform !== entry.runPlatform) throw new RunValueError('Run preset platform is invalid');
  const declared = new Set(presetParameters(d).map(p => p.id));
  const unknown = Object.keys(parameters).find(id => !declared.has(id));
  if (unknown !== undefined && !lenient) throw new RunValueError(`Run preset parameter ${unknown.slice(0, 40)} is not declared`);
  const values = {};
  for (const p of presetParameters(d)) {
    const r = legacy ? p.record : undefined;
    let value;
    if (!r) value = parameters[p.id];
    else if ('projection' in r) {
      const projection = PROJECTIONS[r.projection];
      value = projection.recordFields.every(f => record[f] === undefined) ? undefined : projection.readRecord(record);
      if (value && r.projection !== 'inputs') for (const f of projection.recordFields) if (value[f] === undefined) value[f] = defaultValue(p)[f];
    } else if ('membership' in r) {
      const defaults = membershipDefaults(p);
      const flags = Object.entries(r.membership).map(([option, path]) => { const v = getPath(record, path); if (v !== undefined && typeof v !== 'boolean' && !lenient) throw new RunValueError(`Run preset ${path.split('.')[0]} settings are invalid`); return [option, typeof v === 'boolean' ? v : defaults.has(option)]; });
      value = flags.filter(([, on]) => on).map(([option]) => option);
      const list = r.list ? getPath(record, r.list) : undefined;
      if (list !== undefined && !lenient && !sameSet(list, value)) throw new RunValueError(`Run preset ${kind} ${r.list} do not match its settings`);
    } else value = getPath(record, r.path);
    if (value === undefined) value = defaultValue(p);
    const problem = lenient ? null : parameterProblem(p, value);
    if (problem) throw new RunValueError(r && 'path' in r && r.path.includes('.') ? `Run preset ${r.path.split('.')[0]} settings are invalid` : `Run preset ${problem}`);
    values[p.id] = value;
  }
  return values;
}

/**
 * The stored record for parameter values: a legacy kind keeps its shape (constants first), others are owner-qualified.
 * `keep` is the stored record being re-read: its fixed fields keep their stored values (a Headset record's host fields
 * were never this kind's to change), so reading never rewrites them.
 */
export function recordOf(entry, values, { keep } = {}) {
  const d = entry.declaration, legacy = d.presets.legacy;
  const constants = Object.fromEntries(Object.entries(legacy?.constants ?? {}).map(([key, v]) => [key, keep && Object.hasOwn(keep, key) ? keep[key] : v]));
  let record = legacy ? constants : { runPlatform: entry.runPlatform };
  const parameters = {};
  for (const p of presetParameters(d)) {
    const value = values[p.id] === undefined ? defaultValue(p) : values[p.id];
    const problem = parameterProblem(p, value);
    if (problem) throw new RunValueError(`Run preset ${problem}`);
    const r = legacy ? p.record : undefined;
    if (!r) parameters[p.id] = clone(value);
    else if ('projection' in r) record = PROJECTIONS[r.projection].writeRecord(record, value);
    else if ('membership' in r) {
      for (const [option, path] of Object.entries(r.membership)) record = setPath(record, path, value.includes(option));
      if (r.list) record = setPath(record, r.list, Object.keys(r.membership).filter(option => value.includes(option)));
    } else record = setPath(record, r.path, value);
  }
  if (Object.keys(parameters).length || !legacy) record.parameters = parameters;
  return record;
}

// ---- Conditions and effective values ----

/** An operand's value: a parameter's value, a supplied fact or a declared capability. */
function operand(o, { values, facts, capabilities }) {
  if ('param' in o) return values[o.param];
  if ('fact' in o) return facts[o.fact];
  return capabilities[o.capability] === true;
}
/** Evaluate a checked condition over values, supplied facts and the declaration's capabilities. Unknown facts are false. */
export function evaluateCondition(condition, context) {
  const ctx = { values: context.values ?? {}, facts: context.facts ?? {}, capabilities: context.capabilities ?? {} };
  const [op, arg] = Object.entries(condition)[0];
  if (op === 'equals') return (operand(arg[0], ctx) ?? null) === arg[1];
  if (op === 'includes') { const v = operand(arg[0], ctx); return Array.isArray(v) && v.includes(arg[1]); }
  if (op === 'all') return arg.every(c => evaluateCondition(c, ctx));
  if (op === 'any') return arg.some(c => evaluateCondition(c, ctx));
  if (op === 'not') return !evaluateCondition(arg, ctx);
  return false;
}
/** Facts implied by the values themselves (core projections), merged over the supplied ones. */
export function valueFacts(declaration, values, facts = {}) {
  const derived = {};
  for (const p of declaration.parameters) {
    const projection = PROJECTIONS[p.binding?.projection ?? p.record?.projection];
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
export function effectiveValues(declaration, values, facts = {}) {
  const forced = declaration.parameters.filter(p => p.forced);
  let out = { ...values };
  for (let pass = 0; pass <= forced.length; pass++) {
    const context = { values: out, facts: valueFacts(declaration, out, facts), capabilities: declaration.capabilities };
    const next = { ...values };
    for (const p of forced) if (evaluateCondition(p.forced.when, context)) next[p.id] = clone(p.forced.value);
    const stable = forced.every(p => JSON.stringify(next[p.id]) === JSON.stringify(out[p.id]));
    out = next;
    if (stable) break;
  }
  return out;
}
/** Whether two value sets start the app the same way, by their declaration (Custom comparison): effective preset values only. */
export function sameValues(declaration, a, b, facts = {}) {
  const ea = effectiveValues(declaration, a, facts), eb = effectiveValues(declaration, b, facts);
  return presetParameters(declaration).every(p => sameParameterValue(p, ea[p.id], eb[p.id]));
}

// ---- Which declaration runs an app ----

/**
 * The registered declaration an app's manifest runs with: a WebXR app with a platform runs as that platform (null when it
 * declares nothing: no Run values), one without as the local Browser preview; a host app as its own declared platform,
 * else the Desktop host. Decided by target and declarations, never by a platform name.
 */
export function runEntryFor(registry, manifest) {
  const platform = typeof manifest?.platform === 'string' && manifest.platform ? manifest.platform : null;
  const builtin = name => registry.entries.find(e => e.runPlatform === `core:${name}`) ?? null;
  if (manifest?.target === 'webxr') return platform ? registry.entries.find(e => !e.runPlatform.startsWith('core:') && e.declaration.platform === platform) ?? null : builtin('browser');
  const own = platform && registry.entries.find(e => !e.runPlatform.startsWith('core:') && e.declaration.platform === platform && e.builds?.target === 'host');
  return own || builtin('desktop');
}

// ---- Current values, fields, chips and feature tabs ----

/** Whether a declared option is offered now (its availability condition, if any, holds). */
const offered = (option, context) => !option.availableWhen || evaluateCondition(option.availableWhen, context);

/**
 * An app's Run values: `stored` as saved (manifest, preferences, defaults), `values` as the platform runs them (a saved
 * choice of an option it does not offer now stays saved but is not run, shown or put in presets), and `effective` with
 * forced values applied (a 3D display runs fullscreen). Facts are supplied; nothing is read from the page.
 * @param {object} declaration
 * @param {{ manifest?: object, preferences?: Record<string, boolean|undefined>, runDefaults?: Record<string, boolean>|null, ownerKey?: string, facts?: Record<string, unknown> }} source
 */
export function runSnapshot(declaration, source = {}) {
  return resolveRunSnapshot(declaration, source).snapshot;
}

/** Saved intent, compatibility snapshot, and differences introduced by availability and force rules. */
export function resolveRunSnapshot(declaration, source = {}) {
  // A plugin's own values live under its logical key, which admission bound to the declaration's platform name.
  const facts = source.facts ?? {}, saved = {}, stored = {}, forced = {}, read = { ...source, ownerKey: source.ownerKey ?? declaration.platform };
  for (const p of declaration.parameters) {
    const state = readParameterState(p, read);
    if (state.saved !== undefined) saved[p.id] = clone(state.saved);
    const preference = p.binding?.preference;
    const override = preference ? source.preferenceOverrides?.[preference] : undefined;
    stored[p.id] = override ?? state.value;
    if (override !== undefined && override !== state.value) forced[p.id] = override;
  }
  const context = { values: stored, facts: valueFacts(declaration, stored, facts), capabilities: declaration.capabilities };
  const values = { ...stored }, unavailable = {};
  for (const p of declaration.parameters) {
    if (p.control !== 'multi-select' || !p.options?.some(o => o.availableWhen)) continue;
    const hidden = new Set(p.options.filter(o => !offered(o, context)).map(o => o.value));
    const removed = stored[p.id].filter(v => hidden.has(v));
    if (removed.length) unavailable[p.id] = removed;
    values[p.id] = stored[p.id].filter(v => !hidden.has(v));
  }
  const effective = effectiveValues(declaration, values, facts);
  const fieldFacts = source.fieldFacts ?? facts;
  const fieldValues = source.fieldFacts ? effectiveValues(declaration, values, fieldFacts) : effective;
  const fieldContext = { values: fieldValues, facts: valueFacts(declaration, fieldValues, fieldFacts), capabilities: declaration.capabilities };
  for (const p of declaration.parameters) {
    if (p.forced && !sameParameterValue(p, values[p.id], effective[p.id])) forced[p.id] = effective[p.id];
    if (p.control !== 'dropdown' || !p.options?.some(o => o.availableWhen)) continue;
    const projection = PROJECTIONS[p.binding?.projection ?? p.record?.projection];
    const selected = projection ? projection.optionOf(stored[p.id]) : stored[p.id];
    if (p.options.some(o => o.value === selected && !offered(o, fieldContext))) unavailable[p.id] = [selected];
  }
  return { saved, snapshot: { stored, values, effective }, unavailable, forced };
}

const firstHolding = (rules, context, key) => rules?.find(rule => evaluateCondition(rule.when, context))?.[key] ?? null;

/**
 * The Run fields as data, in declaration order: each with its layout group (`dropdowns` in half columns, `switches` on
 * the line below them, `platform-row` beside the platform choice and never in the Run dialog), its options (declared and
 * offered, or from a supplied option source), shown value, tooltip and why it is disabled. Hidden fields are left out.
 * `live` holds values the running app reports, shown by `live` switches while it runs.
 * @param {object} declaration
 * @param {{ values: Record<string, unknown>, facts?: Record<string, unknown>, sources?: Record<string, { options: Array<{ value: string, label: string }>, value?: string, refreshing?: boolean }>, live?: Record<string, unknown>, dialog?: boolean, factsPending?: boolean }} context
 */
export function runFields(declaration, { values, facts = {}, sources = {}, live = {}, dialog = false, factsPending = false }) {
  const effective = effectiveValues(declaration, values, facts);
  const context = { values: effective, facts: valueFacts(declaration, effective, facts), capabilities: declaration.capabilities };
  const fields = [];
  for (const p of declaration.parameters) {
    if (dialog && p.placement === 'platform-row') continue;
    if (p.visibleWhen && !evaluateCondition(p.visibleWhen, context)) continue;
    const forced = p.forced && evaluateCondition(p.forced.when, context) ? p.forced : null;
    const reason = forced ? forced.reason : firstHolding(p.disabledWhen, context, 'reason');
    const field = {
      id: p.id, label: p.label, control: p.control,
      group: p.placement === 'platform-row' ? 'platform-row' : p.control === 'switch' ? 'switches' : 'dropdowns',
      value: null, options: null, tooltip: forced ? forced.reason : firstHolding(p.tooltipWhen, context, 'text') ?? p.tooltip ?? null,
      disabled: !!reason, reason, forced: !!forced, refreshing: false,
    };
    if (p.control === 'switch' && p.sides) Object.assign(field, { sides: p.sides, onLabel: p.onLabel, offLabel: p.offLabel });
    if (p.control === 'switch' && p.inverted) field.inverted = true;
    if (p.control === 'switch') field.value = forced ? forced.value : p.live && facts.running === true && typeof live[p.id] === 'boolean' ? live[p.id] : values[p.id] === true;
    else {
      const source = p.optionSource ? sources[p.optionSource] : null;
      const projection = PROJECTIONS[p.binding?.projection ?? p.record?.projection];
      field.options = source ? source.options.map(o => ({ value: o.value, label: o.label })) : (p.options ?? []).filter(o => offered(o, context)).map(o => ({ value: o.value, label: o.label }));
      field.value = forced ? clone(forced.value) : source?.value ?? (projection && p.control === 'dropdown' ? projection.optionOf(values[p.id]) : clone(values[p.id]));
      field.refreshing = source ? !!source.refreshing : factsPending && !!p.options?.some(o => o.availableWhen);
      // A selected value no offered option carries (a missing display provider) keeps its own label, outside the menu.
      if (source?.valueLabel !== undefined) field.valueLabel = source.valueLabel;
    }
    fields.push(field);
  }
  return fields;
}

/**
 * The summary chips of Run values, in declaration order: a visible true switch is its label, a false one its
 * `offLabel` (else nothing), a hidden one nothing; choices show their selected option labels, an empty multi-select
 * nothing (`labels` supplies those of option sources, by parameter id). Parameters with `summary: false` never show.
 * @param {object} declaration
 * @param {Record<string, unknown>} values effective values
 * @param {{ facts?: Record<string, unknown>, labels?: Record<string, (value: unknown) => string> }} [options]
 */
export function runChipObservations(declaration, values, { facts = {}, labels = {} } = {}) {
  const context = { values, facts: valueFacts(declaration, values, facts), capabilities: declaration.capabilities };
  return declaration.parameters.filter(p => p.summary).map(p => {
    const visible = !p.visibleWhen || evaluateCondition(p.visibleWhen, context);
    if (p.control === 'switch') return { control: 'switch', label: p.onLabel ?? p.label, ...(p.offLabel !== undefined ? { offLabel: p.offLabel } : {}), value: values[p.id], visible };
    const optionLabels = Object.fromEntries((p.options ?? []).map(o => [o.value, o.label]));
    if (labels[p.id]) return { control: 'select', value: labels[p.id](values[p.id]), visible };
    return p.control === 'multi-select'
      ? { control: 'multi', value: values[p.id] ?? [], optionLabels, visible }
      : { control: 'select', value: values[p.id], optionLabels, visible };
  });
}

/**
 * The feature-owned settings sections the app shows, in declaration order, judged on its stored values (a saved choice
 * the platform does not run now still owns its section where the declaration says so) and the supplied facts.
 */
export function runFeatureTabs(declaration, { values, facts = {} }) {
  const context = { values, facts: valueFacts(declaration, values, facts), capabilities: declaration.capabilities };
  return declaration.tabs.filter(tab => !tab.visibleWhen || evaluateCondition(tab.visibleWhen, context)).map(tab => tab.feature);
}

/**
 * The settings tab to show from the tabs present (RUN leads them) and the remembered one: the remembered tab while it
 * is present, else the first; a remembered tab that disappeared is replaced in memory too (`remember`), so it does not
 * return on a later redraw.
 * @returns {{ active: string|null, remember: string|null }}
 */
export function settingsTabSelection(tabs, remembered) {
  const active = tabs.includes(remembered) ? remembered : tabs[0] ?? null;
  return { active, remember: remembered && active && active !== remembered ? active : null };
}

// ---- Display option source ----

/**
 * The Display choices: each monitor, and next to the screen an enabled display provider names (or the one secondary
 * screen, when there is one provider and one such screen), named as the system names it; providers no screen claims
 * follow. A saved choice that is not offered stays selected and readable as not available. `monitorsOnly` (Browser) offers
 * monitors only. `monitor` is the app's saved screen by its picker option (`option`, with the label it was chosen with);
 * a monitor's own `option` is what choosing it sends.
 * @param {{ value: { display: string, monitor: number }, monitors?: Array<{ index: number, name: string, primary?: boolean }>, providers?: Array<{ name: string, role?: string, builtin?: boolean, screenName?: string, displayMode?: string }>, disabled?: string[], monitorsOnly?: boolean, loaded?: boolean }} input
 * @returns {{ options: Array<{ value: string, label: string }>, value: string, refreshing: boolean, valueLabel?: string }}
 */
export function displayOptions({ value, monitor: picked, monitors = [], providers = [], disabled = [], monitorsOnly = false, loaded = true }) {
  const screens = monitors.length ? monitors : [{ index: 0, name: 'Primary monitor', primary: true, ...(picked ? { option: 'primary' } : {}) }];
  const optionOf = screen => `desktop:${screen.option ?? screen.index}`;
  const secondary = screens.filter(screen => !screen.primary), off = new Set(disabled);
  const usable = monitorsOnly ? [] : providers.filter(p => p.role === 'display' && !p.builtin && !off.has(p.name));
  const matches = (provider, screen) => provider.screenName
    ? screen.name.toLowerCase().startsWith(provider.screenName.toLowerCase())
    : usable.length === 1 && secondary.length === 1 && secondary[0].index === screen.index;
  const monitor = `desktop:${picked?.option ?? monitorOf(value?.monitor)}`;
  const current = monitorsOnly || !value?.display || value.display === 'desktop' ? monitor : value.display;
  const values = [], labels = {};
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
  if (!values.includes(current)) {
    const missing = providers.find(p => p.role === 'display' && p.name === current);
    labels[current] = `${current.startsWith('desktop:') ? picked?.label ?? 'Selected monitor' : missing?.screenName ?? current}${loaded ? ' (not available)' : ''}`;
  }
  const options = values.map(v => ({ value: v, label: labels[v] }));
  // A missing screen or provider is shown by its label but never offered: `valueLabel` carries it beside the options.
  return { options, value: current, refreshing: !loaded, ...(values.includes(current) ? {} : { valueLabel: labels[current] }) };
}

/**
 * A Display value's chip: the monitor's name (else Primary monitor / Monitor N), or the provider's screen name. The
 * provider's mode is left out: it is only the display's default, and the 2D switch's own chip names the mode it runs
 * in. While providers are not loaded, the last known name (`known`) stands in, never the bare id once seen; `remember`
 * is the name to keep for that.
 * @returns {{ label: string, remember: { display: string, label: string } | null }}
 */
export function displayChipLabel(value, { monitor: picked, monitors = [], providers = [], known = {} } = {}) {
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
