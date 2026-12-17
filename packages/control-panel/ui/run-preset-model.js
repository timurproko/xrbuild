// The preset menu's pure decisions: its order, names, what Save does and when a finished read shows. Ids, names and read
// sequences are supplied by the caller; no DOM, storage, network, clock or random identity.

/** Not a preset id: the app's Run values match no saved preset of its platform. */
export const CUSTOM_RUN = '~custom';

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
