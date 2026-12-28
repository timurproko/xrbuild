// Debug presets: the document stored in the workspace (config/plugins/debug/presets.json), its validation, the
// built-in defaults and the pure edits the presets menu and the board make. Shared by the panel-side store and
// the browser; no dependencies.

// Versions 1 and 2 presented the saved default first. Version 3 keeps menu order and default selection separate.
export const PRESETS_VERSION = 3;
export const MAX_PRESETS = 64;
export const MAX_CARDS = 64;
export const NONE = 'none';
/** The board's custom values: edits land here, never in a saved preset, until Save preset. Not a valid preset id. */
export const CUSTOM = '~custom';
const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const TOPIC = /^(core|app|plugin)\.[a-z0-9][a-z0-9_-]*(\.[a-z0-9][a-z0-9_-]*)*$/;

export const validTopic = (value) => typeof value === 'string' && value.length <= 64 && TOPIC.test(value);
export const validPresetId = (value) => typeof value === 'string' && ID.test(value) && value !== NONE;
const validName = (value) => typeof value === 'string' && value.trim().length > 0 && value.length <= 60 && !/[\x00-\x1f\x7f]/.test(value);

/** The built-in presets; Reset to defaults restores these and keeps user presets. Their ids name the template, not a stored preset. */
const PERFORMANCE_OVERLAY = Object.freeze({ position: 'bottom', opacity: 0.35, size: 'medium' });
export const BUILTIN_PRESETS = Object.freeze([
  Object.freeze({ id: 'performance', name: 'Performance', cards: Object.freeze(['core.frame', 'core.renderer', 'core.session', 'core.machine']), overlay: PERFORMANCE_OVERLAY }),
  Object.freeze({ id: 'cameras', name: 'Cameras', cards: Object.freeze(['core.cameras', Object.freeze({ id: 'cameras.ir', topic: 'core.cameras', camera: Object.freeze({ device: null, mode: 'ir' }) })]) }),
  // The id stays 'everything' so saved workspaces keep their selection; it now shows the system details at full width.
  Object.freeze({ id: 'everything', name: 'System', cards: Object.freeze([Object.freeze({ id: 'core.system', topic: 'core.system', width: 'fill' })]) }),
]);
export const BUILTIN_IDS = new Set(BUILTIN_PRESETS.map(p => p.id));
export const DEFAULT_OVERLAY = Object.freeze({ position: 'top', opacity: 0.7, size: 'medium' });
/** The display edge an app's overlay toolbar sits at (overlay.toolbar). Documents saved before it was chosen leave it out: Top. */
export const TOOLBAR_EDGES = Object.freeze(['top', 'bottom']);
export const cardKey = card => typeof card === 'string' ? card : card.id;
export const cardTopic = card => typeof card === 'string' ? card : card.topic;
const copyCards = cards => cards.map(card => typeof card === 'string' ? card : { ...card, ...(card.camera ? { camera: { ...card.camera } } : {}) });
/** An item a widget can leave out (`hidden`), named by the key its card gives it, such as `history` or `pageCap`. */
const ITEM = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
/**
 * `hidden`: per widget topic, the items its cards leave out, chosen with the gear on a Widgets row. A topic with every item
 * shown has no entry, and a preset with none has no `hidden`, so documents saved before it read the same.
 */
const validHidden = h => !!h && typeof h === 'object' && !Array.isArray(h) && Object.keys(h).length <= MAX_CARDS &&
  Object.entries(h).every(([topic, keys]) => validTopic(topic) && Array.isArray(keys) && keys.length > 0 && keys.length <= 64 && keys.every(key => typeof key === 'string' && ITEM.test(key)) && new Set(keys).size === keys.length);
const copyHidden = h => Object.fromEntries(Object.entries(h).map(([topic, keys]) => [topic, [...keys]]));
const withHidden = h => h && Object.keys(h).length ? { hidden: copyHidden(h) } : {};
const validCamera = c => !!c && typeof c === 'object' && !Array.isArray(c) && Object.keys(c).every(key => ['device', 'mode'].includes(key)) && ['ir', 'rgb'].includes(c.mode) && (c.device === null || typeof c.device === 'string' && c.device.length > 0 && c.device.length <= 128 && !/[\x00-\x1f\x7f]/.test(c.device));
const validCard = card => typeof card === 'string' ? validTopic(card) : !!card && typeof card === 'object' && !Array.isArray(card) && Object.keys(card).every(key => ['id', 'topic', 'camera', 'width'].includes(key)) && typeof card.id === 'string' && /^[a-z0-9][a-z0-9._-]{0,95}$/.test(card.id) && validTopic(card.topic) && (card.camera === undefined || validCamera(card.camera)) && (card.width === undefined || ['block', 'fill'].includes(card.width));
const copy = (preset) => ({ id: preset.id, name: preset.name, cards: copyCards(preset.cards), overlay: { ...(preset.overlay ?? DEFAULT_OVERLAY), position: preset.overlay?.position === 'fill' ? 'center' : preset.overlay?.position ?? DEFAULT_OVERLAY.position }, ...(preset.camera ? { camera: { ...preset.camera } } : {}), ...withHidden(preset.hidden) });

export function defaultPresets() {
  return { version: PRESETS_VERSION, defaultPreset: 'performance', presets: BUILTIN_PRESETS.map(copy), layoutOrder: BUILTIN_PRESETS.map(p => p.id), overlay: { ...PERFORMANCE_OVERLAY } };
}

/** Throws with a reason when `value` is not a valid presets document; returns a normalised copy. */
export function validatePresets(value) {
  const fail = (reason) => { throw Object.assign(new Error(`Invalid debug presets: ${reason}`), { code: 'invalid-presets' }); };
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('not an object');
  if (![1, 2, PRESETS_VERSION].includes(value.version)) fail('unsupported version');
  if (Object.keys(value).some(key => !['version', 'defaultPreset', 'presets', 'layoutOrder', 'overlay', 'custom'].includes(key))) fail('unknown field');
  let custom;
  if (value.custom !== undefined) {
    const c = value.custom;
    if (!c || typeof c !== 'object' || Array.isArray(c) || Object.keys(c).some(key => !['cards', 'camera', 'hidden'].includes(key))) fail('invalid custom values');
    if (!Array.isArray(c.cards) || c.cards.length > MAX_CARDS || !c.cards.every(validCard) || new Set(c.cards.map(cardKey)).size !== c.cards.length) fail('custom cards must have valid topics and distinct instance ids');
    if (c.camera !== undefined && !validCamera(c.camera)) fail('invalid custom camera options');
    if (c.hidden !== undefined && !validHidden(c.hidden)) fail('invalid custom item choices');
    custom = { cards: copyCards(c.cards), ...(c.camera ? { camera: { ...c.camera } } : {}), ...withHidden(c.hidden) };
  }
  // No saved preset is valid: the board and every app then use the custom values.
  if (!Array.isArray(value.presets) || value.presets.length > MAX_PRESETS) fail('presets must be a list of up to 64');
  const ids = new Set(), presets = [];
  for (const preset of value.presets) {
    if (!preset || typeof preset !== 'object' || Array.isArray(preset)) fail('a preset is not an object');
    if (Object.keys(preset).some(key => !['id', 'name', 'cards', 'overlay', 'camera', 'hidden'].includes(key))) fail('unknown preset field');
    if (!validPresetId(preset.id) || ids.has(preset.id)) fail('preset ids must be distinct lower-case names');
    if (!validName(preset.name)) fail('a preset name is empty or too long');
    if (!Array.isArray(preset.cards) || preset.cards.length > MAX_CARDS || !preset.cards.every(validCard) || new Set(preset.cards.map(cardKey)).size !== preset.cards.length) fail('cards must have valid topics and distinct instance ids');
    if (preset.camera !== undefined) {
      const c = preset.camera;
      if (!validCamera(c)) fail('invalid camera options');
    }
    if (preset.hidden !== undefined && !validHidden(preset.hidden)) fail('invalid item choices');
    ids.add(preset.id);
    const overlay = preset.overlay ?? DEFAULT_OVERLAY;
    if (!overlay || typeof overlay !== 'object' || Array.isArray(overlay) || Object.keys(overlay).some(key => !['position', 'align', 'toolbar', 'opacity', 'size'].includes(key)) ||
      overlay.align !== undefined && !['center','left','right'].includes(overlay.align) || overlay.toolbar !== undefined && !TOOLBAR_EDGES.includes(overlay.toolbar) || !['top', 'bottom', 'left', 'right', 'center', 'fill'].includes(overlay.position) || !['small', 'medium', 'large'].includes(overlay.size) ||
      typeof overlay.opacity !== 'number' || !Number.isFinite(overlay.opacity) || overlay.opacity < 0 || overlay.opacity > 1) fail('invalid overlay options');
    presets.push({ ...copy(preset), name: preset.name.trim() });
  }
  if (presets.length && (!validPresetId(value.defaultPreset) || !ids.has(value.defaultPreset))) fail('the default preset does not exist');
  const selected = presets.find(p => p.id === value.defaultPreset);
  const overlay = value.overlay ?? selected?.overlay ?? DEFAULT_OVERLAY;
  if (!overlay || typeof overlay !== 'object' || Array.isArray(overlay) || Object.keys(overlay).some(key => !['position', 'align', 'toolbar', 'opacity', 'size'].includes(key)) ||
    overlay.align !== undefined && !['center','left','right'].includes(overlay.align) || overlay.toolbar !== undefined && !TOOLBAR_EDGES.includes(overlay.toolbar) || !['top', 'bottom', 'left', 'right', 'center', 'fill'].includes(overlay.position) || !['small', 'medium', 'large'].includes(overlay.size) || typeof overlay.opacity !== 'number' || !Number.isFinite(overlay.opacity) || overlay.opacity < 0 || overlay.opacity > 1) fail('invalid shared overlay options');
  // Preserve the effective selection and the order people already saw. Old readers put the saved default first;
  // capture that one-time projection when reading an old file, never when reading a newly ordered list.
  if (value.version < PRESETS_VERSION && selected && presets[0] !== selected) presets.unshift(...presets.splice(presets.indexOf(selected), 1));
  const savedOrder = value.version === PRESETS_VERSION ? value.layoutOrder ?? [] : [];
  if (!Array.isArray(savedOrder) || savedOrder.length > MAX_PRESETS || !savedOrder.every(validPresetId) || new Set(savedOrder).size !== savedOrder.length) fail('invalid layout composition order');
  // An app combining several layouts keeps the same widget composition after a menu-only reorder.
  const layoutOrder = [...savedOrder.filter(id => ids.has(id)), ...presets.map(preset => preset.id).filter(id => !savedOrder.includes(id))];
  return { version: PRESETS_VERSION, defaultPreset: selected?.id ?? null, presets, layoutOrder, overlay: { ...overlay, position: overlay.position === 'fill' ? 'center' : overlay.position }, ...(custom ? { custom } : {}) };
}

/**
 * Restores the built-in presets and keeps every user preset. `templates` says which preset is which built-in (by its key):
 * one that is still there is restored in place, a deleted one comes back as a new preset with an id from `issue`.
 */
export function resetPresets(document, templates, issue) {
  const current = validatePresets(document), keys = new Map(Object.entries(templates).map(([key, id]) => [id, key])), next = { ...templates };
  const restored = (key, id) => ({ ...copy(BUILTIN_PRESETS.find(p => p.id === key)), id });
  const presets = current.presets.map(p => keys.has(p.id) ? restored(keys.get(p.id), p.id) : copy(p));
  const missing = BUILTIN_PRESETS.filter(p => !presets.some(existing => existing.id === next[p.id]));
  if (presets.length + missing.length > MAX_PRESETS) throw Object.assign(new Error(`The built-in presets do not fit: at most ${MAX_PRESETS} presets. Delete ${presets.length + missing.length - MAX_PRESETS} and reset again.`), { code: 'preset-limit' });
  for (const { id: key } of missing) presets.push(restored(key, next[key] = issue()));
  return { templates: next, document: withPresets(current, presets, current.defaultPreset ?? next.performance) };
}
/** The same document with other preset ids (a preview of the built-in presets that becomes a stored library). */
export function renumberPresets(document, ids) {
  const id = value => ids[value] ?? value;
  return validatePresets({ ...document, defaultPreset: id(document.defaultPreset), layoutOrder: document.layoutOrder?.map(id), presets: document.presets.map(p => ({ ...p, id: id(p.id) })) });
}

export function uniqueName(name, presets) {
  const taken = new Set(presets.map(p => p.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let i = 2; ; i++) if (!taken.has(`${name} ${i}`.toLowerCase())) return `${name} ${i}`;
}

// ---- edits: each returns a new valid document

const withPresets = (doc, presets, defaultPreset = doc.defaultPreset ?? presets[0]?.id) => {
  const existing = new Set(presets.map(preset => preset.id));
  const layoutOrder = (doc.layoutOrder ?? doc.presets.map(preset => preset.id)).filter(id => existing.has(id));
  return validatePresets({ ...doc, version: PRESETS_VERSION, defaultPreset, presets, layoutOrder });
};
/** The presets in the order apps compose layouts, which the preset menu may rearrange independently. */
export function compositionPresets(doc) {
  if (!doc.layoutOrder) return doc.presets;
  const byId = new Map(doc.presets.map(preset => [preset.id, preset]));
  return doc.layoutOrder.flatMap(id => byId.has(id) ? [byId.get(id)] : []);
}
const editCustom = (doc, fn) => validatePresets({ ...doc, custom: fn(doc.custom ?? { cards: [] }) });
const mapCard = (cards, instanceId, patch) => cards.map(card => cardKey(card) === instanceId ? { ...(typeof card === 'string' ? { id: card, topic: card } : card), ...patch } : card);
/** The first edit of a saved preset copies it into the custom values; the preset itself stays as saved. */
export function forkCustom(doc, id) {
  const source = doc.presets.find(p => p.id === id);
  if (!source) throw new Error('No such preset.');
  return validatePresets({ ...doc, custom: { cards: copyCards(source.cards), ...(source.camera ? { camera: { ...source.camera } } : {}), ...withHidden(source.hidden) } });
}
/** Save preset: the shown values (custom, or a preset's) replace preset `target.id`, or become the new preset `target.newId` named `target.name`. */
export function savePresetFrom(doc, sourceId, target) {
  const source = sourceId === CUSTOM ? doc.custom ?? { cards: [] } : doc.presets.find(p => p.id === sourceId);
  if (!source) throw new Error('Nothing to save.');
  if (target.id) {
    if (!doc.presets.some(p => p.id === target.id)) throw new Error('No such preset.');
    // The preset takes the shown item choices whole: a topic it hid items of that now shows everything keeps no entry.
    const replace = ({ hidden: _hidden, ...p }) => ({ ...p, cards: copyCards(source.cards), ...(source.camera ? { camera: { ...source.camera } } : {}), ...withHidden(source.hidden) });
    return { document: withPresets(doc, doc.presets.map(p => p.id === target.id ? replace(p) : p), doc.defaultPreset), id: target.id };
  }
  const existing = doc.presets.find(p => p.id === doc.defaultPreset)?.overlay;
  return addPreset(doc, target.newId, target.name, copyCards(source.cards), existing ?? DEFAULT_OVERLAY, source.camera, source.hidden);
}
/** `id` comes from the store: a preset's id is never used again, also not after it was deleted. */
export function addPreset(doc, id, name, cards = [], overlay = DEFAULT_OVERLAY, camera, hidden) {
  if (doc.presets.length >= MAX_PRESETS) throw new Error('At most 64 presets.');
  const label = uniqueName(String(name).trim() || 'Preset', doc.presets);
  return { document: withPresets(doc, [...doc.presets, { id, name: label, cards: [...cards], overlay: { ...overlay }, ...(camera ? { camera: { ...camera } } : {}), ...withHidden(hidden) }]), id };
}
export function duplicatePreset(doc, id, newId, name) {
  const source = doc.presets.find(p => p.id === id);
  if (!source) throw new Error('No such preset.');
  return addPreset(doc, newId, name ?? `${source.name} copy`, source.cards, source.overlay, source.camera, source.hidden);
}
export function renamePreset(doc, id, name) {
  if (!validName(name)) throw new Error('Enter a name of up to 60 characters.');
  return withPresets(doc, doc.presets.map(p => p.id === id ? { ...p, name: name.trim() } : p));
}
/** Any preset can be deleted, the last one too; the board keeps the deleted preset's values as Custom (forkCustom). */
export function deletePreset(doc, id) {
  const presets = doc.presets.filter(p => p.id !== id);
  return withPresets(doc, presets, doc.defaultPreset === id ? presets[0]?.id : doc.defaultPreset);
}
export function reorderPreset(doc, id, index) {
  const from = doc.presets.findIndex(p => p.id === id);
  if (from < 0 || !Number.isInteger(index) || index < 0 || index >= doc.presets.length) throw new Error('Invalid preset position.');
  const presets = [...doc.presets], [moved] = presets.splice(from, 1); presets.splice(index, 0, moved);
  return withPresets(doc, presets);
}
export function setDefaultPreset(doc, id) { return withPresets(doc, doc.presets, id); }
export function setCards(doc, id, cards) { if (id === CUSTOM) return editCustom(doc, c => ({ ...c, cards: [...cards] })); return withPresets(doc, doc.presets.map(p => p.id === id ? { ...p, cards: [...cards] } : p)); }

export function setCamera(doc, id, instanceId, camera) { if (id === CUSTOM) return editCustom(doc, c => ({ ...c, cards: mapCard(c.cards, instanceId, { camera: { ...camera } }) })); return withPresets(doc, doc.presets.map(p => p.id === id ? { ...p, cards: p.cards.map(card => cardKey(card) === instanceId ? { ...(typeof card === 'string' ? { id: card, topic: card } : card), camera: { ...camera } } : card) } : p)); }

export function setWidth(doc, id, instanceId, width) { if (id === CUSTOM) return editCustom(doc, c => ({ ...c, cards: mapCard(c.cards, instanceId, { width }) })); return withPresets(doc, doc.presets.map(p => p.id === id ? { ...p, cards: p.cards.map(card => cardKey(card) === instanceId ? { ...(typeof card === 'string' ? { id: card, topic: card } : card), width } : card) } : p)); }

/** The items `topic`'s cards leave out in preset `id` (or the custom values): `keys`; empty shows every item again. */
export function setHidden(doc, id, topic, keys) {
  if (!validTopic(topic)) throw new Error('Invalid widget topic.');
  const next = values => {
    const { hidden: current = {}, ...rest } = values, chosen = { ...current };
    if (keys.length) chosen[topic] = [...new Set(keys)]; else delete chosen[topic];
    return { ...rest, ...withHidden(chosen) };
  };
  if (id === CUSTOM) return editCustom(doc, next);
  if (!doc.presets.some(p => p.id === id)) throw new Error('No such preset.');
  return withPresets(doc, doc.presets.map(p => p.id === id ? next(p) : p), doc.defaultPreset);
}
/**
 * A preset as apps and read-only views draw it: `hidden` moves onto its cards as each card's `hide`, so cards of several
 * presets shown together keep their own preset's choices.
 */
export function shownPreset(value) {
  const { hidden = {}, ...preset } = structuredClone(value);
  const cards = (preset.cards ?? []).map(card => {
    const keys = hidden[cardTopic(card)];
    return keys?.length ? { ...(typeof card === 'string' ? { id: card, topic: card } : card), hide: [...keys] } : card;
  });
  return { ...preset, cards };
}

export const overlayDefaults = doc => doc.overlay ?? doc.presets.find(p => p.id === doc.defaultPreset)?.overlay ?? DEFAULT_OVERLAY;
export function setOverlay(doc, id, overlay) { return validatePresets({ ...doc, overlay: { ...overlay } }); }

// ---- board order

/** Appends `topic` to the end of the card list (no duplicate). */
export function addCard(cards, topic) { return cards.includes(topic) || cards.length >= MAX_CARDS ? [...cards] : [...cards, topic]; }
export function addWidget(cards, topic, index = cards.length) {
  if (!validTopic(topic) || cards.length >= MAX_CARDS) return [...cards];
  const id = `widget-${globalThis.crypto.randomUUID()}`;
  const next = [...cards]; next.splice(Math.max(0, Math.min(index, cards.length)), 0, { id, topic }); return next;
}
export function removeCard(cards, topic) { return cards.filter(card => cardKey(card) !== topic); }
/** Dragging `topic` onto `target` gives it the target's position. */
export function moveCard(cards, topic, target, placement = null) {
  const keys = cards.map(cardKey), from = keys.indexOf(topic), to = keys.indexOf(target);
  if (from < 0 || to < 0 || from === to) return [...cards];
  const next = [...cards];
  const [moved] = next.splice(from, 1);
  const index = placement === 'before' || placement === 'after' ? next.findIndex(card => cardKey(card) === target) + (placement === 'after' ? 1 : 0) : to;
  next.splice(index, 0, moved);
  return next;
}

// ---- per-app selection

/**
 * The preset an app uses: its own choice, `none`, or the global default when it chose nothing or its choice
 * was deleted; with no saved preset, the custom values (id CUSTOM). `fallback` tells the settings UI that a stale
 * choice was replaced.
 */
export function resolveAppPreset(doc, choice) {
  if (choice === NONE) return { id: NONE, preset: null, fallback: false };
  const own = typeof choice === 'string' && choice ? doc.presets.find(p => p.id === choice) : null;
  if (own) return { id: own.id, preset: { ...own, overlay: { ...overlayDefaults(doc) } }, fallback: false };
  const preset = doc.presets.find(p => p.id === doc.defaultPreset) ?? { id: CUSTOM, name: 'Custom', cards: copyCards(doc.custom?.cards ?? []), ...(doc.custom?.camera ? { camera: { ...doc.custom.camera } } : {}), ...withHidden(doc.custom?.hidden) };
  return { id: preset.id, preset: { ...preset, overlay: { ...overlayDefaults(doc) } }, fallback: typeof choice === 'string' && !!choice };
}
