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
const sameSet = (a, b) => Array.isArray(a) && Array.isArray(b) && [...a].sort().join(',') === [...b].sort().join(',');

/**
 * Core-registered compound projections. A projection's value is what its stored fields mean together: one Display
 * choice is a display provider with a monitor; Input keeps historical names readable.
 */
const PROJECTIONS = {
  'display-monitor': {
    read: m => ({ display: typeof m.display === 'string' && m.display ? m.display : 'desktop', monitor: monitorOf(m.plugins?.desktop?.monitor) }),
    write: (m, v) => ({ ...setPath(m, 'plugins.desktop.monitor', v.monitor), display: v.display }),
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
    read: m => ({ display: 'desktop', monitor: monitorOf(m.plugins?.desktop?.monitor) }),
    write: (m, v) => setPath(m, 'plugins.desktop.monitor', v.monitor),
    readRecord: r => ({ display: 'desktop', monitor: r.monitor }),
    writeRecord: (r, v) => ({ ...r, monitor: v.monitor }),
    recordFields: ['monitor'],
    check: v => !object(v) || v.display !== 'desktop' ? 'display is invalid' : !Number.isInteger(v.monitor) || v.monitor < 0 || v.monitor > 255 ? 'monitor is invalid' : null,
    same: (a, b) => Number(a.monitor) === Number(b.monitor),
    optionOf: v => `desktop:${v.monitor}`,
    fromOption: option => ({ display: 'desktop', monitor: /^desktop:\d+$/.test(option) ? Number(option.slice(8)) : 0 }),
  },
  inputs: {
    read: m => logicalInputNames(Array.isArray(m.inputs) ? m.inputs : ['mouse', 'keyboard', ...(m.input && m.input !== 'none' ? [m.input] : [])]),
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
export const runProjection = name => PROJECTIONS[name];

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
export function readParameter(param, { manifest = {}, preferences = {}, runDefaults, ownerKey } = {}) {
  const b = param.binding, fallback = () => defaultValue(param, { runDefaults });
  if (b && 'preference' in b) return typeof preferences[b.preference] === 'boolean' ? preferences[b.preference] : fallback();
  if (b && 'projection' in b) return PROJECTIONS[b.projection].read(manifest);
  if (b && 'membership' in b) {
    const defaults = membershipDefaults(param, runDefaults);
    return Object.entries(b.membership).filter(([option, path]) => { const v = getPath(manifest, path); return typeof v === 'boolean' ? v : defaults.has(option); }).map(([option]) => option);
  }
  const stored = getPath(manifest, b ? b.path : ownedPath(param, ownerKey));
  return stored !== undefined && !parameterProblem(param, stored) ? clone(stored) : fallback();
}
/**
 * Write one parameter's value: a new manifest, or the browser preference to set. Declared defaults are elided where the
 * binding says so, removing objects they leave empty; `elide: false` writes every value (a whole preset applied at once).
 * @returns {{ manifest: object, preference: { name: string, value: boolean } | null }}
 */
export function writeParameter(param, value, manifest, { ownerKey, runDefaults, elide = true } = {}) {
  const problem = parameterProblem(param, value);
  if (problem) throw new RunValueError(`Run value ${problem}`);
  const b = param.binding;
  if (b && 'preference' in b) return { manifest, preference: { name: b.preference, value } };
  if (b && 'projection' in b) return { manifest: PROJECTIONS[b.projection].write(manifest, value), preference: null };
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
  const marker = [...markers].find(key => Object.hasOwn(record, key));
  const matchKeys = new Set(legacy.flatMap(e => Object.keys(e.declaration.presets.legacy.match ?? {})));
  const claimed = [...matchKeys].find(key => Object.hasOwn(record, key));
  if (marker !== undefined) {
    const entry = legacy.find(e => e.declaration.presets.legacy.marker === marker);
    if (!entry) return { unavailable: true, reason: `platform of ${marker} settings is unavailable` };
    return claimed === undefined ? { entry } : { entry, problem: `Run preset ${claimed} is invalid` };
  }
  const matched = legacy.find(e => { const match = e.declaration.presets.legacy.match; return match && Object.entries(match).every(([k, v]) => record[k] === v); });
  if (matched) return { entry: matched };
  const fallback = legacy.find(e => e.declaration.presets.legacy.fallback);
  if (!fallback) return { unavailable: true, reason: 'no platform claims it' };
  return claimed === undefined ? { entry: fallback } : { entry: fallback, problem: `Run preset ${claimed} is invalid` };
}

/** The preset parameters of a declaration: development-only ones (`preset: false`) never enter a record. */
export const presetParameters = declaration => declaration.parameters.filter(p => p.preset);

/**
 * A record's parameter values, checked against its declaration. Absent fields read as defaults (no rewrite). Throws
 * RunValueError naming the first invalid field.
 */
export function valuesOfRecord(entry, record) {
  const d = entry.declaration, legacy = d.presets.legacy, kind = d.presets.kind;
  const parameters = record.parameters === undefined ? {} : record.parameters;
  if (!object(parameters)) throw new RunValueError('Run preset parameters are invalid');
  if (legacy) {
    // Other top-level fields are not this kind's: ignored here and dropped when the record is next written.
    for (const [key, v] of Object.entries(legacy.constants ?? {})) if (Object.hasOwn(record, key) && record[key] !== v) throw new RunValueError(`Run preset ${key} is invalid`);
    for (const [top, allowed] of legacyNested(d)) if (record[top] !== undefined && (!object(record[top]) || Object.keys(record[top]).some(key => !allowed.has(key)))) throw new RunValueError(`Run preset ${top} settings are invalid`);
  } else if (record.runPlatform !== entry.runPlatform) throw new RunValueError('Run preset platform is invalid');
  const declared = new Set(presetParameters(d).map(p => p.id));
  const unknown = Object.keys(parameters).find(id => !declared.has(id));
  if (unknown !== undefined) throw new RunValueError(`Run preset parameter ${unknown.slice(0, 40)} is not declared`);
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
      const flags = Object.entries(r.membership).map(([option, path]) => { const v = getPath(record, path); if (v !== undefined && typeof v !== 'boolean') throw new RunValueError(`Run preset ${path.split('.')[0]} settings are invalid`); return [option, typeof v === 'boolean' ? v : defaults.has(option)]; });
      value = flags.filter(([, on]) => on).map(([option]) => option);
      const list = r.list ? getPath(record, r.list) : undefined;
      if (list !== undefined && !sameSet(list, value)) throw new RunValueError(`Run preset ${kind} ${r.list} do not match its settings`);
    } else value = getPath(record, r.path);
    if (value === undefined) value = defaultValue(p);
    const problem = parameterProblem(p, value);
    if (problem) throw new RunValueError(r && 'path' in r && r.path.includes('.') ? `Run preset ${r.path.split('.')[0]} settings are invalid` : `Run preset ${problem}`);
    values[p.id] = value;
  }
  return values;
}

/** The stored record for parameter values: a legacy kind keeps its shape (constants first), others are owner-qualified. */
export function recordOf(entry, values) {
  const d = entry.declaration, legacy = d.presets.legacy;
  let record = legacy ? { ...(legacy.constants ?? {}) } : { runPlatform: entry.runPlatform };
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
/** Values as they take effect: a parameter forced by its condition has its forced value (a 3D display is fullscreen). */
export function effectiveValues(declaration, values, facts = {}) {
  const context = { values, facts: valueFacts(declaration, values, facts), capabilities: declaration.capabilities };
  const out = { ...values };
  for (const p of declaration.parameters) if (p.forced && evaluateCondition(p.forced.when, context)) out[p.id] = clone(p.forced.value);
  return out;
}
/** Whether two value sets start the app the same way, by their declaration (Custom comparison): effective preset values only. */
export function sameValues(declaration, a, b, facts = {}) {
  const ea = effectiveValues(declaration, a, facts), eb = effectiveValues(declaration, b, facts);
  return presetParameters(declaration).every(p => sameParameterValue(p, ea[p.id], eb[p.id]));
}
