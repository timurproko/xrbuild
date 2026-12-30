// @ts-check
// Version-one platform Run declarations: what a platform's Run parameters are, as passive JSON data. Every Run consumer
// (fields, Save preset, the preset store, Custom comparison, reset, chips and feature tabs) reads a declaration checked
// here. This module is a browser-safe leaf: no imports, no DOM, storage, network or filesystem access.

export const RUN_DECLARATION_VERSION = 1;
export const RUN_DECLARATION_LIMITS = Object.freeze({ parameters: 64, options: 200, tabs: 16, depth: 8, bytes: 64 * 1024 });
export const RUN_PARAMETER_CONTROLS = Object.freeze(['dropdown', 'multi-select', 'switch']);
/** Feature-owned settings sections a declaration may show; core registers their content. */
export const RUN_FEATURE_TABS = Object.freeze(['main', 'mouse', 'pointer', 'hands', 'controller-left', 'controller-right', 'debug']);
/** Facts core observes and supplies to conditions; a declaration cannot invent one. */
export const RUN_CONTEXT_FACTS = Object.freeze(['surface', 'running', 'busy', 'runReady', 'viewSwitchable', 'governorSwitchable', 'handsAvailable', 'handsRun', 'externalDisplay', 'displayUnavailable', 'handsPresetMissing', 'devAvailable', 'debugAvailable', 'buildsForHeadset', 'testProject']);
/** Core-registered dynamic option lists and default sources. */
export const RUN_OPTION_SOURCES = Object.freeze(['displays', 'monitors']);
export const RUN_DEFAULT_SOURCES = Object.freeze(['runDefaults']);
/** Core-registered compound projections, e.g. one Display choice stored as a display provider and a monitor. */
export const RUN_PROJECTIONS = Object.freeze(['display-monitor', 'monitor', 'inputs']);
export const RUN_CAPABILITIES = Object.freeze(['debugOverlay']);

const ID = /^[a-z][A-Za-z0-9-]{0,31}$/, VALUE = /^[A-Za-z0-9][A-Za-z0-9:._-]{0,63}$/, SEGMENT = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const UNSAFE_SEGMENTS = new Set(['constructor', 'prototype']);
/** @param {unknown} v @returns {v is Record<string, any>} */
const object = v => !!v && typeof v === 'object' && !Array.isArray(v);
/** @param {unknown} v */
const label = v => typeof v === 'string' && !!v.trim() && v.length <= 80 && !/[\x00-\x1f\x7f]/.test(v);
/** @param {unknown} v */
const text = v => typeof v === 'string' && v.length <= 500 && !/[\x00-\x08\x0b-\x1f\x7f]/.test(v);
/** @param {unknown} v @returns {v is string | number | boolean | null} */
const scalar = v => v === null || typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v));

/**
 * A dotted path of plain identifiers; never a prototype key.
 * @param {unknown} path
 * @returns {boolean}
 */
export function safeRunPath(path) {
  if (typeof path !== 'string' || path.length > 200) return false;
  const segments = path.split('.');
  return segments.length <= 8 && segments.every(segment => SEGMENT.test(segment) && !UNSAFE_SEGMENTS.has(segment));
}

/** Only plain JSON is a declaration: functions, symbols, class instances, cycles and non-finite numbers are refused. */
/**
 * @param {unknown} value
 * @param {number} [depth]
 * @param {Set<object>} [seen]
 * @returns {string | null}
 */
function plainJson(value, depth = 0, seen = new Set()) {
  if (depth > 32) return 'is nested too deeply';
  if (scalar(value)) return null;
  if (typeof value !== 'object') return `contains a ${typeof value}`;
  if (seen.has(value)) return 'contains a cycle';
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) return 'contains a non-plain object';
  seen.add(value);
  for (const key of Object.keys(value)) {
    if (key === '__proto__') return 'contains a prototype key';
    const problem = plainJson(/** @type {Record<string, unknown>} */ (value)[key], depth + 1, seen);
    if (problem) return problem;
  }
  seen.delete(value);
  return null;
}
/** @param {object} value @param {readonly string[]} allowed @returns {string[]} */
const unknownKeys = (value, allowed) => Object.keys(value).filter(key => !allowed.includes(key));
/** @param {any} value @returns {any} */
const deepFreeze = value => { if (value && typeof value === 'object') { for (const key of Object.keys(value)) deepFreeze(value[key]); Object.freeze(value); } return value; };

/**
 * Check a version-one Run declaration. Pure: it reads only its arguments. `admitted` lists what this owner may bind
 * beyond its own namespace (reviewed compatibility only): manifest `paths` prefixes, browser `preferences`, core
 * `projections` and `legacyRecords` (existing preset record shapes). Returns the normalized, deeply frozen declaration
 * or the problems; never a partial declaration.
 * @param {unknown} value
 * @param {{ admitted?: { paths?: string[]; preferences?: string[]; projections?: string[]; legacyRecords?: boolean } }} [options]
 * @returns {import('./run-declaration.d.ts').RunDeclarationResult} the declaration type this file is checked against
 */
export function validateRunDeclaration(value, { admitted = {} } = {}) {
  /** @type {string[]} */
  const problems = [];
  /** @param {string} message */
  const fail = message => { if (problems.length < 20) problems.push(message); };
  const shape = plainJson(value);
  if (shape) return { ok: false, problems: [`Run declaration ${shape}`] };
  let bytes;
  try { bytes = new TextEncoder().encode(JSON.stringify(value)).length; } catch { return { ok: false, problems: ['Run declaration is not JSON'] }; }
  if (bytes > RUN_DECLARATION_LIMITS.bytes) return { ok: false, problems: [`Run declaration is larger than ${RUN_DECLARATION_LIMITS.bytes} bytes`] };
  if (!object(value)) return { ok: false, problems: ['Run declaration must be an object'] };
  if (value.version !== RUN_DECLARATION_VERSION) return { ok: false, problems: [`Run declaration version ${JSON.stringify(value.version ?? null)} is not supported (expected ${RUN_DECLARATION_VERSION})`] };
  // The parsed copy is untrusted JSON: every field below is checked before it is read as a declaration.
  /** @type {any} */
  const d = JSON.parse(JSON.stringify(value));
  for (const key of unknownKeys(d, ['version', 'platform', 'presets', 'parameters', 'capabilities', 'tabs'])) fail(`unknown field ${key}`);
  if (typeof d.platform !== 'string' || !ID.test(d.platform)) fail('platform must be an identifier');

  // Presets: the platform's preset identity, and for reviewed owners the existing record shape it keeps.
  if (!object(d.presets) || typeof d.presets.kind !== 'string' || !ID.test(d.presets.kind)) fail('presets.kind must be an identifier');
  else {
    for (const key of unknownKeys(d.presets, ['kind', 'legacy'])) fail(`unknown field presets.${key}`);
    const legacy = d.presets.legacy;
    if (legacy !== undefined) {
      if (!admitted.legacyRecords) fail('presets.legacy is reserved for reviewed compatibility owners');
      else if (!object(legacy)) fail('presets.legacy must be an object');
      else {
        for (const key of unknownKeys(legacy, ['constants', 'match', 'marker', 'fallback'])) fail(`unknown field presets.legacy.${key}`);
        for (const name of ['constants', 'match']) if (legacy[name] !== undefined && (!object(legacy[name]) || Object.entries(legacy[name]).some(([key, v]) => !SEGMENT.test(key) || !scalar(v)))) fail(`presets.legacy.${name} must map field names to plain values`);
        if (legacy.marker !== undefined && (typeof legacy.marker !== 'string' || !SEGMENT.test(legacy.marker))) fail('presets.legacy.marker must be a field name');
        if (legacy.fallback !== undefined && typeof legacy.fallback !== 'boolean') fail('presets.legacy.fallback must be true or false');
      }
    }
  }

  // Capabilities: only the registered booleans.
  const capabilities = d.capabilities ?? {};
  if (!object(capabilities)) fail('capabilities must be an object');
  else for (const [key, v] of Object.entries(capabilities)) {
    if (!RUN_CAPABILITIES.includes(key)) fail(`unknown capability ${key}`);
    else if (typeof v !== 'boolean') fail(`capability ${key} must be true or false`);
  }

  if (!Array.isArray(d.parameters)) { fail('parameters must be a list'); return { ok: false, problems }; }
  if (d.parameters.length > RUN_DECLARATION_LIMITS.parameters) return { ok: false, problems: [`at most ${RUN_DECLARATION_LIMITS.parameters} parameters`] };
  const ids = new Set();
  for (const p of d.parameters) {
    if (!object(p) || typeof p.id !== 'string' || !ID.test(p.id)) { fail('every parameter needs an identifier id'); continue; }
    if (ids.has(p.id)) fail(`duplicate parameter ${p.id}`);
    ids.add(p.id);
  }
  if (problems.length) return { ok: false, problems };
  /** @type {Map<string, any>} */
  const byId = new Map(d.parameters.map(/** @param {any} p */ p => [p.id, p]));
  /** @type {Map<string, Set<string>>} */
  const dependsOn = new Map(d.parameters.map(/** @param {any} p */ p => [p.id, new Set()]));

  // Conditions: bounded data over declared parameters, registered facts and declared capabilities.
  /** @param {any} c @param {string} where @param {string | null} owner @param {number} [depth] */
  const condition = (c, where, owner, depth = 1) => {
    if (depth > RUN_DECLARATION_LIMITS.depth) { fail(`${where} nests more than ${RUN_DECLARATION_LIMITS.depth} levels`); return; }
    if (!object(c) || Object.keys(c).length !== 1) { fail(`${where} must be one of equals, includes, all, any, not`); return; }
    const [op, arg] = Object.entries(c)[0];
    /** @param {any} o @param {string} at */
    const operand = (o, at) => {
      if (!object(o) || Object.keys(o).length !== 1) { fail(`${at} must name a param, fact or capability`); return; }
      if (typeof o.param === 'string') {
        if (!byId.has(o.param)) fail(`${at} refers to unknown parameter ${o.param}`);
        else if (owner) /** @type {Set<string>} */ (dependsOn.get(owner)).add(o.param);
      } else if (typeof o.fact === 'string') { if (!RUN_CONTEXT_FACTS.includes(o.fact)) fail(`${at} refers to unknown fact ${o.fact}`); }
      else if (typeof o.capability === 'string') { if (!RUN_CAPABILITIES.includes(o.capability)) fail(`${at} refers to unknown capability ${o.capability}`); }
      else fail(`${at} must name a param, fact or capability`);
    };
    if (op === 'equals' || op === 'includes') {
      if (!Array.isArray(arg) || arg.length !== 2) { fail(`${where}.${op} must be [operand, value]`); return; }
      operand(arg[0], `${where}.${op}`);
      if (op === 'equals' ? !scalar(arg[1]) : typeof arg[1] !== 'string') fail(`${where}.${op} compares with an invalid value`);
    } else if (op === 'all' || op === 'any') {
      if (!Array.isArray(arg) || !arg.length || arg.length > 16) { fail(`${where}.${op} must list 1 to 16 conditions`); return; }
      arg.forEach((child, i) => condition(child, `${where}.${op}[${i}]`, owner, depth + 1));
    } else if (op === 'not') condition(arg, `${where}.not`, owner, depth + 1);
    else fail(`${where} has unknown operator ${op}`);
  };
  /** @param {any} s @param {string} where @param {boolean} record */
  const storage = (s, where, record) => {
    if (s === undefined) return;
    if (!object(s) || Object.keys(s).length < 1) { fail(`${where} must be an object`); return; }
    /** @param {any} path */
    const pathAdmitted = path => safeRunPath(path) && (admitted.paths ?? []).some(prefix => path === prefix || path.startsWith(`${prefix}.`));
    // Preset records are core-owned files, not manifests: their legacy field names are admitted with legacyRecords.
    /** @param {any} path */
    const admittedPath = path => record ? safeRunPath(path) && !!admitted.legacyRecords : pathAdmitted(path);
    if ('path' in s) {
      for (const key of unknownKeys(s, ['path', 'elideDefault'])) fail(`unknown field ${where}.${key}`);
      if (!admittedPath(s.path)) fail(`${where}.path ${JSON.stringify(s.path)} is outside this owner's admitted bindings`);
      if (s.elideDefault !== undefined && typeof s.elideDefault !== 'boolean') fail(`${where}.elideDefault must be true or false`);
    } else if ('membership' in s) {
      for (const key of unknownKeys(s, ['membership', 'elideDefault', 'list'])) fail(`unknown field ${where}.${key}`);
      if (!object(s.membership) || !Object.keys(s.membership).length) fail(`${where}.membership must map option values to paths`);
      else for (const [option, path] of Object.entries(s.membership)) {
        if (!VALUE.test(option)) fail(`${where}.membership has an invalid option ${option}`);
        if (!admittedPath(path)) fail(`${where}.membership.${option} is outside this owner's admitted bindings`);
      }
      if (s.list !== undefined && !admittedPath(s.list)) fail(`${where}.list is outside this owner's admitted bindings`);
      if (s.elideDefault !== undefined && typeof s.elideDefault !== 'boolean') fail(`${where}.elideDefault must be true or false`);
    } else if ('preference' in s) {
      for (const key of unknownKeys(s, ['preference', 'manifestDefault'])) fail(`unknown field ${where}.${key}`);
      if (record || !(admitted.preferences ?? []).includes(s.preference)) fail(`${where}.preference is outside this owner's admitted bindings`);
      // Without a saved preference, true at this manifest path also turns the switch on (an older manifest setting).
      if (s.manifestDefault !== undefined && !pathAdmitted(s.manifestDefault)) fail(`${where}.manifestDefault is outside this owner's admitted bindings`);
    } else if ('projection' in s) {
      for (const key of unknownKeys(s, ['projection'])) fail(`unknown field ${where}.${key}`);
      if (!RUN_PROJECTIONS.includes(s.projection) || !(admitted.projections ?? []).includes(s.projection)) fail(`${where}.projection is outside this owner's admitted bindings`);
    } else fail(`${where} must be a path, membership, preference or projection`);
  };

  const parameters = d.parameters.map(/** @param {any} p */ p => {
    const at = `parameter ${p.id}`;
    for (const key of unknownKeys(p, ['id', 'label', 'control', 'options', 'optionSource', 'default', 'defaultSource', 'emptyLabel', 'offLabel', 'onLabel', 'sides', 'inverted', 'tooltip', 'tooltipWhen', 'live', 'visibleWhen', 'disabledWhen', 'forced', 'preset', 'summary', 'placement', 'binding', 'record'])) fail(`unknown field ${at}.${key}`);
    if (!label(p.label)) fail(`${at} needs a label of 1 to 80 printable characters`);
    if (!RUN_PARAMETER_CONTROLS.includes(p.control)) fail(`${at} control must be ${RUN_PARAMETER_CONTROLS.join(', ')}`);
    const choice = p.control === 'dropdown' || p.control === 'multi-select';
    /** @type {Set<string> | null} */
    let values = null;
    if (p.options !== undefined) {
      if (!choice) fail(`${at}: a switch has no options`);
      else if (!Array.isArray(p.options) || !p.options.length || p.options.length > RUN_DECLARATION_LIMITS.options) fail(`${at} options must list at most ${RUN_DECLARATION_LIMITS.options} choices`);
      else {
        const optionValues = new Set();
        values = optionValues;
        p.options.forEach(/** @param {any} o @param {number} i */ (o, i) => {
          if (!object(o) || typeof o.value !== 'string' || !VALUE.test(o.value)) { fail(`${at} option ${i} needs a value`); return; }
          for (const key of unknownKeys(o, ['value', 'label', 'availableWhen'])) fail(`unknown field ${at}.options.${o.value}.${key}`);
          if (optionValues.has(o.value)) fail(`${at} repeats option ${o.value}`);
          optionValues.add(o.value);
          if (!label(o.label)) fail(`${at} option ${o.value} needs a label`);
          if (o.availableWhen !== undefined) condition(o.availableWhen, `${at}.options.${o.value}.availableWhen`, p.id);
        });
      }
    }
    if (p.optionSource !== undefined && (!choice || !RUN_OPTION_SOURCES.includes(p.optionSource))) fail(`${at} optionSource must be one of ${RUN_OPTION_SOURCES.join(', ')}`);
    if (choice && p.options === undefined && p.optionSource === undefined) fail(`${at} needs options or an optionSource`);
    if (p.options !== undefined && p.optionSource !== undefined) fail(`${at} has both options and an optionSource`);
    if (p.defaultSource !== undefined && !RUN_DEFAULT_SOURCES.includes(p.defaultSource)) fail(`${at} defaultSource must be one of ${RUN_DEFAULT_SOURCES.join(', ')}`);
    // The run defaults are true/false switches: only a switch takes its default from them.
    if (p.defaultSource !== undefined && p.control !== 'switch') fail(`${at} defaultSource ${p.defaultSource} is only a switch's`);
    let fallback;
    if (p.control === 'switch') {
      if (p.default !== undefined && typeof p.default !== 'boolean') fail(`${at} default must be true or false`);
      fallback = p.default ?? false;
    } else if (p.control === 'dropdown') {
      if (p.default !== undefined && (typeof p.default !== 'string' || (values && !values.has(p.default)))) fail(`${at} default must be one of its options`);
      fallback = p.default ?? (values ? [...values][0] ?? null : null);
    } else if (p.control === 'multi-select') {
      if (p.default !== undefined && (!Array.isArray(p.default) || new Set(p.default).size !== p.default.length
        || !p.default.every(/** @param {unknown} v */ v => typeof v === 'string' && (values ? values.has(v) : VALUE.test(v))))) fail(`${at} default must list distinct options`);
      fallback = p.default ?? [];
    }
    // Still accepted from earlier declarations, never shown: an empty choice has no chip.
    if (p.emptyLabel !== undefined && (p.control !== 'multi-select' || !label(p.emptyLabel))) fail(`${at} emptyLabel is only a multi-select's label`);
    if (p.offLabel !== undefined && (p.control !== 'switch' || !label(p.offLabel))) fail(`${at} offLabel is only a switch's label`);
    if (p.onLabel !== undefined && (p.control !== 'switch' || !label(p.onLabel))) fail(`${at} onLabel is only a switch's label`);
    if (p.sides !== undefined && (p.control !== 'switch' || !['on-left', 'on-right'].includes(p.sides) || p.onLabel === undefined || p.offLabel === undefined)) fail(`${at} sides needs a switch with onLabel and offLabel, and is on-left or on-right`);
    if (p.inverted !== undefined && (p.control !== 'switch' || p.inverted !== true)) fail(`${at} inverted is true, on a switch`);
    if (p.tooltip !== undefined && !text(p.tooltip)) fail(`${at} tooltip must be printable text`);
    if (p.tooltipWhen !== undefined) {
      if (!Array.isArray(p.tooltipWhen) || p.tooltipWhen.length > 8) fail(`${at} tooltipWhen must list at most 8 rules`);
      else p.tooltipWhen.forEach(/** @param {any} rule @param {number} i */ (rule, i) => {
        if (!object(rule) || !text(rule.text) || unknownKeys(rule, ['when', 'text']).length) { fail(`${at}.tooltipWhen[${i}] needs when and text`); return; }
        condition(rule.when, `${at}.tooltipWhen[${i}].when`, p.id);
      });
    }
    if (p.live !== undefined && (typeof p.live !== 'boolean' || p.control !== 'switch')) fail(`${at} live is only a switch's true or false`);
    if (p.visibleWhen !== undefined) condition(p.visibleWhen, `${at}.visibleWhen`, p.id);
    if (p.disabledWhen !== undefined) {
      if (!Array.isArray(p.disabledWhen) || p.disabledWhen.length > 8) fail(`${at} disabledWhen must list at most 8 rules`);
      else p.disabledWhen.forEach(/** @param {any} rule @param {number} i */ (rule, i) => {
        if (!object(rule) || !text(rule.reason) || unknownKeys(rule, ['when', 'reason']).length) { fail(`${at}.disabledWhen[${i}] needs when and reason`); return; }
        condition(rule.when, `${at}.disabledWhen[${i}].when`, p.id);
      });
    }
    if (p.forced !== undefined) {
      if (!object(p.forced) || !text(p.forced.reason) || unknownKeys(p.forced, ['when', 'value', 'reason']).length) fail(`${at}.forced needs when, value and reason`);
      else {
        condition(p.forced.when, `${at}.forced.when`, p.id);
        // A forced value must be a value the parameter's own codec accepts: one of its options, distinct, of its type.
        const v = p.forced.value, member = (/** @type {unknown} */ x) => typeof x === 'string' && (values ? values.has(x) : VALUE.test(x));
        if (p.control === 'switch' ? typeof v !== 'boolean' : p.control === 'dropdown' ? !member(v)
          : !Array.isArray(v) || new Set(v).size !== v.length || !v.every(member)) fail(`${at}.forced.value does not suit its control and options`);
      }
    }
    if (p.preset !== undefined && typeof p.preset !== 'boolean') fail(`${at} preset must be true or false`);
    if (p.summary !== undefined && typeof p.summary !== 'boolean') fail(`${at} summary must be true or false`);
    if (p.placement !== undefined && !['fields', 'platform-row', 'render', 'pointer'].includes(p.placement)) fail(`${at} placement must be fields, platform-row, render or pointer`);
    if (p.placement === 'render' && p.control !== 'switch') fail(`${at} placement render is only a switch's`);
    storage(p.binding, `${at}.binding`, false);
    if (p.record !== undefined && !(object(d.presets) && d.presets.legacy !== undefined)) fail(`${at}.record needs a legacy preset record`);
    else storage(p.record, `${at}.record`, true);
    if (p.preset === false && p.record !== undefined) fail(`${at} is not in presets, so it has no record`);
    return {
      id: p.id, label: p.label, control: p.control,
      ...(p.options !== undefined ? { options: p.options } : {}), ...(p.optionSource !== undefined ? { optionSource: p.optionSource } : {}),
      default: fallback, ...(p.defaultSource !== undefined ? { defaultSource: p.defaultSource } : {}),
      ...(p.offLabel !== undefined ? { offLabel: p.offLabel } : {}), ...(p.onLabel !== undefined ? { onLabel: p.onLabel } : {}), ...(p.sides !== undefined ? { sides: p.sides } : {}), ...(p.inverted ? { inverted: true } : {}), ...(p.tooltip !== undefined ? { tooltip: p.tooltip } : {}),
      ...(p.tooltipWhen !== undefined ? { tooltipWhen: p.tooltipWhen } : {}), ...(p.live ? { live: true } : {}),
      ...(p.visibleWhen !== undefined ? { visibleWhen: p.visibleWhen } : {}), disabledWhen: p.disabledWhen ?? [],
      ...(p.forced !== undefined ? { forced: p.forced } : {}),
      preset: p.preset ?? true, summary: p.summary ?? true, placement: p.placement ?? 'fields',
      ...(p.binding !== undefined ? { binding: p.binding } : {}), ...(p.record !== undefined ? { record: p.record } : {}),
    };
  });

  // A parameter's conditions must not depend on itself, directly or through others.
  const state = new Map();
  /** @param {string} id @param {string[]} trail */
  const visit = (id, trail) => {
    if (state.get(id) === 'done') return;
    if (state.get(id) === 'open') { fail(`conditions form a cycle: ${[...trail, id].join(' -> ')}`); return; }
    state.set(id, 'open');
    for (const next of /** @type {Set<string>} */ (dependsOn.get(id))) visit(next, [...trail, id]);
    state.set(id, 'done');
  };
  for (const id of ids) visit(id, []);

  const tabs = d.tabs ?? [];
  if (!Array.isArray(tabs) || tabs.length > RUN_DECLARATION_LIMITS.tabs) fail(`tabs must list at most ${RUN_DECLARATION_LIMITS.tabs} feature tabs`);
  else {
    const seen = new Set();
    tabs.forEach((tab, i) => {
      if (!object(tab) || !RUN_FEATURE_TABS.includes(tab.feature)) { fail(`tab ${i} must name a feature: ${RUN_FEATURE_TABS.join(', ')}`); return; }
      for (const key of unknownKeys(tab, ['feature', 'visibleWhen'])) fail(`unknown field tab ${tab.feature}.${key}`);
      if (seen.has(tab.feature)) fail(`duplicate tab ${tab.feature}`);
      seen.add(tab.feature);
      if (tab.visibleWhen !== undefined) condition(tab.visibleWhen, `tab ${tab.feature}.visibleWhen`, null);
    });
  }
  if (problems.length) return { ok: false, problems };
  return { ok: true, declaration: deepFreeze({ version: 1, platform: d.platform, presets: d.presets, parameters, capabilities: { ...capabilities }, tabs }) };
}
