// The preset menu's pure decisions: names, what Save does and when a finished read shows. Ids, names and read
// sequences are supplied by the caller; no DOM, storage, network, clock or random identity.

/** Not a preset id: the app's Run values match no saved preset of its platform. */
export const CUSTOM_RUN = '~custom';

// ---- Preset menu decisions ----

/** A name no listed preset has: the base, else the base with ` 2`, ` 3`, ..., within `max` characters. */
export function uniquePresetName(base: string, presets: ReadonlyArray<{ name: string }>, max: number): string {
  let name = base.slice(0, max), n = 2;
  while (presets.some(p => p.name === name)) { const suffix = ` ${n++}`; name = base.slice(0, max - suffix.length) + suffix; }
  return name;
}

export interface SaveDecision { canSave: boolean; args?: { id: string } | { name: string }; error?: string }

/**
 * Save preset's decision: overwrite the chosen preset, or a new one with a trimmed nonempty unique name. `canSave` is
 * whether Save is enabled now (it is not until a name is typed for a new preset).
 */
export function saveDecision({ target, name, presets, max }: { target: string; name: string; presets: ReadonlyArray<{ name: string }>; max: number }): SaveDecision {
  const label = String(name ?? '').trim();
  if (target) return { canSave: true, args: { id: target } };
  if (!label) return { canSave: false, error: 'Enter a name.' };
  if (presets.some(p => p.name === label)) return { canSave: true, error: 'A preset with this name already exists.' };
  return { canSave: true, args: { name: label.slice(0, max) } };
}
/** Where Save preset starts: the preset in use, or with Custom values the one they came from while it exists. */
export function saveStart({ custom, origin, selected }: { custom: boolean; origin: string | null; selected: string }): string | null { return custom ? origin : selected; }
/** The preset Custom values came from: kept while they are Custom and it exists, replaced when a preset is in use. */
export function presetOrigin({ custom, origin, selected, presets }: { custom: boolean; origin: string | null; selected: string; presets: ReadonlyArray<{ id: string }> }): string | null {
  if (!custom) return selected;
  return origin && !presets.some(p => p.id === origin) ? null : origin;
}
/**
 * Whether a finished background read applies: only the latest read of a live menu, and it redraws an open menu only when
 * the data changed and nothing (an edit, a drag, an operation) is in progress there.
 */
export function readOutcome({ sequence, latest, disposed = false, current, next, open = false, interacting = false }: { sequence: number; latest: number; disposed?: boolean; current: unknown; next: unknown; open?: boolean; interacting?: boolean }): { apply: boolean; redraw: boolean } {
  if (disposed || sequence !== latest) return { apply: false, redraw: false };
  const changed = JSON.stringify(current) !== JSON.stringify(next);
  return { apply: true, redraw: open && !interacting && changed };
}
