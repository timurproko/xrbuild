// Run presets as data: which presets a platform lists, which one (or Custom) an app's values match, what Reset, Save,
// Duplicate and applying a preset produce, and the preset menu's pure decisions. Pure: preset ids, names, revisions and
// read sequences are supplied by the caller; no DOM, storage, network, clock or random identity.
import { RunValueError, classifyRecord, defaultValue, evaluateCondition, presetParameters, readParameter, recordOf, sameValues, valueFacts, valuesOfRecord, writeParameter } from './run-model.js';

/** Not a preset id: the app's Run values match no saved preset of its platform. */
export const CUSTOM_RUN = '~custom';

/**
 * Where this browser remembers an app's chosen Run preset: one key per platform list. The historical default list (the
 * declaration whose legacy records are the fallback, Desktop) keeps the unsuffixed key; every other list adds its kind.
 */
export function selectedPresetKey(preferenceId, entry) {
  const presets = entry.declaration.presets;
  return `panel.runPreset.${preferenceId}${presets.legacy?.fallback ? '' : `.${presets.kind}`}`;
}

/** The registered owner of a stored preset, or null (unavailable or invalid records belong to no list). */
const ownerOf = (registry, record) => { const c = classifyRecord(registry, record); return 'entry' in c && !c.problem ? c.entry : null; };
/** The presets one platform lists, in stored order. */
export const platformPresets = (registry, entry, presets) => presets.filter(record => ownerOf(registry, record) === entry);

/**
 * Whether two stored value sets start the app the same way: the same platform list, and equal effective preset values
 * (multi-select as sets, a 3D display's ignored fullscreen flag, absent values as their defaults).
 */
export function sameRunRecords(registry, a, b, facts = {}) {
  // Comparison judges meaning, not admission: a record's kind is enough (stored shapes were checked when saved).
  const kindOf = record => { const c = classifyRecord(registry, record); return 'entry' in c ? c.entry : null; };
  const entry = a && b ? kindOf(a) : null;
  if (!entry || kindOf(b) !== entry) return false;
  return sameValues(entry.declaration, valuesOfRecord(entry, a, { lenient: true }), valuesOfRecord(entry, b, { lenient: true }), facts);
}

/** The stored form of an app's current values (what Save writes and what a preset is compared with). */
export const presetRecord = (entry, values) => recordOf(entry, values);

/**
 * The preset the app uses: the one chosen last while the app's current values still match it, else null (Custom).
 * @param {{ registry: object, entry: object, presets: object[], chosen: string, values: Record<string, unknown>, facts?: Record<string, unknown> }} input
 */
export function selectedRunPreset({ registry, entry, presets, chosen, values, facts = {} }) {
  const preset = chosen ? platformPresets(registry, entry, presets).find(record => record.id === chosen) ?? null : null;
  return preset && sameRunRecords(registry, preset, recordOf(entry, values), facts) ? preset : null;
}

/** The preset menu's view of a store: this platform's presets, the store revision and the selected id or Custom. */
export function presetMenuView({ registry, entry, store, chosen, values, facts = {} }) {
  const presets = platformPresets(registry, entry, store.presets), selected = selectedRunPreset({ registry, entry, presets, chosen, values, facts });
  return { presets, revision: store.revision, selected: selected ? selected.id : CUSTOM_RUN };
}

/** What Reset puts back: every preset parameter's declared default (switches from the app's run defaults). */
export function resetValues(entry, { runDefaults } = {}) {
  return Object.fromEntries(presetParameters(entry.declaration).map(p => [p.id, defaultValue(p, { runDefaults })]));
}

/** A preset's values for the app's platform; a preset of another platform is refused. */
export function presetValues(registry, entry, record) {
  if (ownerOf(registry, record) !== entry) throw new RunValueError('Choose a Run preset for the selected platform');
  return valuesOfRecord(entry, record);
}
/** A copy of a preset's values for Duplicate; ignored legacy constants stay exactly as stored. */
export const duplicateRecord = (registry, entry, record) => recordOf(entry, presetValues(registry, entry, record), { keep: record });

/** A record's list identity, including an unavailable owner-qualified record's identity (never another list). */
export function runRecordKind(registry, record) {
  const classified = classifyRecord(registry, record);
  return 'entry' in classified ? (classified.entry.declaration.presets.legacy ? classified.entry.declaration.presets.kind : classified.entry.runPlatform)
    : record?.runPlatform ?? null;
}

/** Compatibility callers supply records; declaration consumers supply this same entry/values context directly. */
export function presetRecordContext(registry, record) {
  const classified = classifyRecord(registry, record);
  if (!('entry' in classified)) throw new RunValueError('Choose a Run preset for the selected platform');
  return { registry, entry: classified.entry, values: valuesOfRecord(classified.entry, record, { lenient: true }) };
}

/** Strip record identity without a second platform codec; preserve ignored legacy host constants. */
export function runRecordValues(registry, record) {
  const { entry, values } = presetRecordContext(registry, record);
  return recordOf(entry, values, { keep: record });
}

/**
 * One menu operation as ordered effects. Request revision is the menu's captured revision, not the cached store's.
 * Choosing before applying, but only after a successful save request, is the existing menu's failure behavior.
 * Values crossing the page adapter are records for compatibility with its apply boundary; codecs stay model-owned.
 */
export function runPresetOperation({ registry, entry, store, values, runDefaults }, operation, args = {}, revision = store.revision) {
  const current = () => presetRecord(entry, values);
  const request = (method, suffix, body, selection = null) => [{ type: 'request', method, suffix, body: { ...body, revision }, selection }];
  if (operation === 'reset') return [{ type: 'choose', id: '' }, { type: 'apply', values: presetRecord(entry, resetValues(entry, { runDefaults })) }];
  if (operation === 'select') {
    const preset = store.presets.find(p => p.id === args.id);
    if (!preset) throw new Error('Run preset is missing');
    // A menu opened before a platform change can select an older list's record. Keep the existing choose-before-apply
    // timing; the page's application boundary still refuses values for a different selected owner.
    return [{ type: 'choose', id: preset.id }, { type: 'apply', values: runRecordValues(registry, preset) }];
  }
  if (operation === 'reorder') return request('PUT', '/order', { order: reorderedPresetIds(store.presets, platformPresets(registry, entry, store.presets).map(p => p.id), args.id, args.index) });
  if (operation === 'rename') return request('PATCH', `/${args.id}`, { name: args.name });
  if (operation === 'delete') return request('DELETE', `/${args.id}`, {});
  if (operation === 'save' && args.id) return request('PUT', `/${args.id}/values`, { values: current() }, { id: args.id });
  const source = operation === 'duplicate' ? store.presets.find(p => p.id === args.id) : null;
  return request('POST', '', { name: args.name, values: source ? runRecordValues(registry, source) : current() }, operation === 'save' ? { created: true } : null);
}

/** Successful request completion: save chooses its record before caching; other mutations only update the store. */
export function runPresetCompletion(effect, next) {
  const id = effect.selection?.created ? next.id : effect.selection?.id;
  return [...(id ? [{ type: 'choose', id }] : []), { type: 'store', store: next }];
}

/**
 * Apply preset values to an app: a new manifest (every value written, defaults included) and the browser preferences to
 * set. A saved choice of an option the platform does not offer now (a saved Hands with no hand provider) stays saved for
 * the platform that runs it. Development-only parameters (`preset: false`) are untouched.
 * @param {object} entry
 * @param {Record<string, unknown>} values
 * @param {{ manifest: object, facts?: Record<string, unknown>, runDefaults?: Record<string, boolean>|null }} target
 * @returns {{ manifest: object, preferences: Record<string, boolean> }}
 */
export function applyPresetValues(entry, values, { manifest, facts = {}, runDefaults } = {}) {
  // The owner is the checked registry entry's: a caller never chooses (or forgets) where a plugin's values live.
  const d = entry.declaration, ownerKey = entry.ownerKey, preferences = {};
  const stored = Object.fromEntries(d.parameters.map(p => [p.id, readParameter(p, { manifest, runDefaults, ownerKey })]));
  const context = { values: stored, facts: valueFacts(d, stored, facts), capabilities: d.capabilities };
  let next = manifest;
  for (const p of presetParameters(d)) {
    let value = values[p.id] === undefined ? defaultValue(p, { runDefaults }) : values[p.id];
    if (p.control === 'multi-select' && p.options) {
      const unoffered = new Set(p.options.filter(o => o.availableWhen && !evaluateCondition(o.availableWhen, context)).map(o => o.value));
      const kept = (Array.isArray(stored[p.id]) ? stored[p.id] : []).filter(v => unoffered.has(v) && !value.includes(v));
      value = [...value, ...kept];
    }
    const written = writeParameter(p, value, next, { ownerKey, runDefaults, elide: false });
    next = written.manifest;
    if (written.preference) preferences[written.preference.name] = written.preference.value;
  }
  return { manifest: next, preferences };
}

// ---- Preset menu decisions ----

/** The stored order after moving one of this platform's presets to `index` among them; other platforms' keep their places. */
export function reorderedPresetIds(presets, listed, id, index) {
  const shown = new Set(listed), visible = presets.filter(p => shown.has(p.id)).map(p => p.id);
  visible.splice(index, 0, ...visible.splice(visible.indexOf(id), 1));
  return presets.map(p => shown.has(p.id) ? visible.shift() : p.id);
}
/** A name no listed preset has: the base, else the base with ` 2`, ` 3`, ..., within `max` characters. */
export function uniquePresetName(base, presets, max) {
  let name = base.slice(0, max), n = 2;
  while (presets.some(p => p.name === name)) { const suffix = ` ${n++}`; name = base.slice(0, max - suffix.length) + suffix; }
  return name;
}
/**
 * Save preset's decision: overwrite the chosen preset, or a new one with a trimmed nonempty unique name. `canSave` is
 * whether Save is enabled now (it is not until a name is typed for a new preset).
 * @returns {{ canSave: boolean, args?: { id: string } | { name: string }, error?: string }}
 */
export function saveDecision({ target, name, presets, max }) {
  const label = String(name ?? '').trim();
  if (target) return { canSave: true, args: { id: target } };
  if (!label) return { canSave: false, error: 'Enter a name.' };
  if (presets.some(p => p.name === label)) return { canSave: true, error: 'A preset with this name already exists.' };
  return { canSave: true, args: { name: label.slice(0, max) } };
}
/** Where Save preset starts: the preset in use, or with Custom values the one they came from while it exists. */
export function saveStart({ custom, origin, selected }) { return custom ? origin : selected; }
/** The preset Custom values came from: kept while they are Custom and it exists, replaced when a preset is in use. */
export function presetOrigin({ custom, origin, selected, presets }) {
  if (!custom) return selected;
  return origin && !presets.some(p => p.id === origin) ? null : origin;
}
/**
 * Whether a finished background read applies: only the latest read of a live menu, and it redraws an open menu only when
 * the data changed and nothing (an edit, a drag, an operation) is in progress there.
 */
export function readOutcome({ sequence, latest, disposed = false, current, next, open = false, interacting = false }) {
  if (disposed || sequence !== latest) return { apply: false, redraw: false };
  const changed = JSON.stringify(current) !== JSON.stringify(next);
  return { apply: true, redraw: open && !interacting && changed };
}
