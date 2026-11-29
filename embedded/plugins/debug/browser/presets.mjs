// Debug presets: the document stored in the workspace (config/plugins/debug/presets.json), its validation, the
// built-in defaults and the pure edits the presets menu and the board make. Shared by the panel-side store and
// the browser; no dependencies.

export const PRESETS_VERSION = 1;
export const MAX_PRESETS = 64;
export const MAX_CARDS = 64;
export const NONE = 'none';
const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const TOPIC = /^(core|app|plugin)\.[a-z0-9][a-z0-9_-]*(\.[a-z0-9][a-z0-9_-]*)*$/;

export const validTopic = (value) => typeof value === 'string' && value.length <= 64 && TOPIC.test(value);
export const validPresetId = (value) => typeof value === 'string' && ID.test(value) && value !== NONE;
const validName = (value) => typeof value === 'string' && value.trim().length > 0 && value.length <= 60 && !/[\x00-\x1f\x7f]/.test(value);

/** The built-in presets; Reset to defaults restores these and keeps user presets. */
export const BUILTIN_PRESETS = Object.freeze([
  Object.freeze({ id: 'performance', name: 'Performance', cards: Object.freeze(['core.frame', 'core.session', 'core.machine', 'core.renderer', 'core.system']) }),
  Object.freeze({ id: 'cameras', name: 'Cameras', cards: Object.freeze(['core.frame', 'core.cameras']) }),
  Object.freeze({ id: 'everything', name: 'Everything', cards: Object.freeze(['core.frame', 'core.session', 'core.machine', 'core.renderer', 'core.system', 'core.cameras']) }),
]);
export const BUILTIN_IDS = new Set(BUILTIN_PRESETS.map(p => p.id));
export const DEFAULT_OVERLAY = Object.freeze({ position: 'top', opacity: 0.7, size: 'medium' });
const copy = (preset) => ({ id: preset.id, name: preset.name, cards: [...preset.cards], overlay: { ...(preset.overlay ?? DEFAULT_OVERLAY) } });

export function defaultPresets() {
  return { version: PRESETS_VERSION, defaultPreset: 'performance', presets: BUILTIN_PRESETS.map(copy) };
}

/** Throws with a reason when `value` is not a valid presets document; returns a normalised copy. */
export function validatePresets(value) {
  const fail = (reason) => { throw Object.assign(new Error(`Invalid debug presets: ${reason}`), { code: 'invalid-presets' }); };
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('not an object');
  if (value.version !== PRESETS_VERSION) fail('unsupported version');
  if (Object.keys(value).some(key => !['version', 'defaultPreset', 'presets'].includes(key))) fail('unknown field');
  if (!Array.isArray(value.presets) || !value.presets.length || value.presets.length > MAX_PRESETS) fail('presets must be a list of 1 to 64');
  const ids = new Set(), presets = [];
  for (const preset of value.presets) {
    if (!preset || typeof preset !== 'object' || Array.isArray(preset)) fail('a preset is not an object');
    if (Object.keys(preset).some(key => !['id', 'name', 'cards', 'overlay'].includes(key))) fail('unknown preset field');
    if (!validPresetId(preset.id) || ids.has(preset.id)) fail('preset ids must be distinct lower-case names');
    if (!validName(preset.name)) fail('a preset name is empty or too long');
    if (!Array.isArray(preset.cards) || preset.cards.length > MAX_CARDS || !preset.cards.every(validTopic) || new Set(preset.cards).size !== preset.cards.length) fail('cards must be distinct topic names');
    ids.add(preset.id);
    const overlay = preset.overlay ?? DEFAULT_OVERLAY;
    if (!overlay || typeof overlay !== 'object' || Array.isArray(overlay) || Object.keys(overlay).some(key => !['position', 'opacity', 'size'].includes(key)) ||
      !['top', 'bottom', 'left', 'right', 'fill'].includes(overlay.position) || !['small', 'medium', 'large'].includes(overlay.size) ||
      typeof overlay.opacity !== 'number' || !Number.isFinite(overlay.opacity) || overlay.opacity < 0 || overlay.opacity > 1) fail('invalid overlay options');
    presets.push({ ...copy(preset), name: preset.name.trim() });
  }
  if (!validPresetId(value.defaultPreset) || !ids.has(value.defaultPreset)) fail('the default preset does not exist');
  return { version: PRESETS_VERSION, defaultPreset: value.defaultPreset, presets };
}

/** Restores the built-in presets' names and cards, keeps every user preset, and keeps a valid default. */
export function resetPresets(document) {
  const current = document ? validatePresets(document) : defaultPresets();
  const user = current.presets.filter(p => !BUILTIN_IDS.has(p.id));
  const presets = [...BUILTIN_PRESETS.map(copy), ...user].slice(0, MAX_PRESETS);
  const defaultPreset = presets.some(p => p.id === current.defaultPreset) ? current.defaultPreset : 'performance';
  return { version: PRESETS_VERSION, defaultPreset, presets };
}

/** A new preset id from a name, distinct from the existing ones. */
export function presetId(name, existing) {
  const base = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'preset';
  const taken = new Set(existing), start = base === NONE ? 'preset' : base;
  if (!taken.has(start)) return start;
  for (let i = 2; ; i++) if (!taken.has(`${start}-${i}`)) return `${start}-${i}`;
}
export function uniqueName(name, presets) {
  const taken = new Set(presets.map(p => p.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let i = 2; ; i++) if (!taken.has(`${name} ${i}`.toLowerCase())) return `${name} ${i}`;
}

// ---- edits: each returns a new valid document

const withPresets = (doc, presets, defaultPreset = doc.defaultPreset) => validatePresets({ version: PRESETS_VERSION, defaultPreset, presets });
export function addPreset(doc, name, cards = [], overlay = DEFAULT_OVERLAY) {
  if (doc.presets.length >= MAX_PRESETS) throw new Error('At most 64 presets.');
  const label = uniqueName(String(name).trim() || 'Preset', doc.presets);
  const id = presetId(label, doc.presets.map(p => p.id));
  return { document: withPresets(doc, [...doc.presets, { id, name: label, cards: [...cards], overlay: { ...overlay } }]), id };
}
export function duplicatePreset(doc, id) {
  const source = doc.presets.find(p => p.id === id);
  if (!source) throw new Error('No such preset.');
  return addPreset(doc, `${source.name} copy`, source.cards, source.overlay);
}
export function renamePreset(doc, id, name) {
  if (!validName(name)) throw new Error('Enter a name of up to 60 characters.');
  return withPresets(doc, doc.presets.map(p => p.id === id ? { ...p, name: name.trim() } : p));
}
export function deletePreset(doc, id) {
  if (doc.presets.length <= 1) throw new Error('Keep at least one preset.');
  const presets = doc.presets.filter(p => p.id !== id);
  return withPresets(doc, presets, doc.defaultPreset === id ? presets[0].id : doc.defaultPreset);
}
export function setDefaultPreset(doc, id) { return withPresets(doc, doc.presets, id); }
export function setCards(doc, id, cards) { return withPresets(doc, doc.presets.map(p => p.id === id ? { ...p, cards: [...cards] } : p)); }

export function setOverlay(doc, id, overlay) { return withPresets(doc, doc.presets.map(p => p.id === id ? { ...p, overlay: { ...overlay } } : p)); }

// ---- board order

/** Appends `topic` to the end of the card list (no duplicate). */
export function addCard(cards, topic) { return cards.includes(topic) || cards.length >= MAX_CARDS ? [...cards] : [...cards, topic]; }
export function removeCard(cards, topic) { return cards.filter(t => t !== topic); }
/** Dragging `topic` onto `target` gives it the target's position. */
export function moveCard(cards, topic, target, placement = null) {
  const from = cards.indexOf(topic), to = cards.indexOf(target);
  if (from < 0 || to < 0 || from === to) return [...cards];
  const next = [...cards];
  next.splice(from, 1);
  const index = placement === 'before' || placement === 'after' ? next.indexOf(target) + (placement === 'after' ? 1 : 0) : to;
  next.splice(index, 0, topic);
  return next;
}

// ---- per-app selection

/**
 * The preset an app uses: its own choice, `none`, or the global default when it chose nothing or its choice
 * was deleted. `fallback` tells the settings UI that a stale choice was replaced.
 */
export function resolveAppPreset(doc, choice) {
  if (choice === NONE) return { id: NONE, preset: null, fallback: false };
  const own = typeof choice === 'string' && choice ? doc.presets.find(p => p.id === choice) : null;
  if (own) return { id: own.id, preset: own, fallback: false };
  const preset = doc.presets.find(p => p.id === doc.defaultPreset) ?? doc.presets[0];
  return { id: preset.id, preset, fallback: typeof choice === 'string' && !!choice };
}
