// The App card's small tabs (SecondaryTabs) inside one of its sections: an app's own sections marked `subtab` in
// `appSettingSections`, and a library's headings marked `subtab` in `componentLibrary.parameters`. Pure: the card draws them.

/** A field of the App card, as far as a small tab's dot reads it. */
export interface AttentionField {
  kind: string;
  error?: string | null;
  /** Something about the field's value that needs a look, such as a chosen microphone that is not connected. */
  warning?: string;
  select?: { error?: string | null };
  /** A dropdown's own colour (Theme's), drawn after it. */
  color?: { error?: string | null };
}

export interface Subtab<F> { key: string; title: string; fields: F[] }
export interface SubtabDot { dot: 'warning'; dotLabel: string }

/** What a field's warning dot says: its error, or its warning; null when it needs nothing. */
export const fieldAttention = (field: AttentionField): string | null => field.error || field.select?.error || field.color?.error || field.warning || null;

/** A small tab's warning dot: what its first field that needs attention says, or nothing. */
export function subtabDot(fields: readonly AttentionField[]): SubtabDot | null {
  for (const field of fields) {
    const label = fieldAttention(field);
    if (label) return { dot: 'warning', dotLabel: label };
  }
  return null;
}

/** The dot of the tab that holds small tabs: shown while any of them shows one, naming the first. */
export function ownerDot<F extends AttentionField>(subtabs: readonly Subtab<F>[]): SubtabDot | null {
  for (const subtab of subtabs) {
    const dot = subtabDot(subtab.fields);
    if (dot) return { dot: 'warning', dotLabel: `${subtab.title}: ${dot.dotLabel}` };
  }
  return null;
}

/**
 * A library's fields split at its headings marked `subtab`: the fields before the first stay above the small tabs, always
 * shown; each such heading is one small tab, keyed by its parameter's name, holding the fields after it up to the next.
 * Other headings stay sub-headings where they are. Without such a heading every field is pinned and there are no small tabs.
 */
export function librarySubtabs<F extends { kind: string; label?: string; name?: string; subtab?: boolean }>(fields: readonly F[]): { pinned: F[]; subtabs: Subtab<F>[] } {
  const pinned: F[] = [], subtabs: Subtab<F>[] = [];
  for (const field of fields) {
    if (field.kind === 'heading' && field.subtab) {
      const name = field.name ?? '';
      subtabs.push({ key: name.slice(name.lastIndexOf('.') + 1), title: field.label ?? '', fields: [] });
    } else (subtabs.at(-1)?.fields ?? pinned).push(field);
  }
  return { pinned, subtabs };
}

/** The small tab a strip shows: the one this browser remembers while it is there, else the first. */
export const shownSubtab = (keys: readonly string[], stored: string | null): string | undefined => keys.find(key => key === stored) ?? keys[0];
