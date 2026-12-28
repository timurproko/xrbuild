// Live UI Kit (component library) settings of a running app, edited from Settings while it runs. Each edit is shown at
// once and sent to the run. Requests can overlap and finish in any order, so every field keeps its edits that were not
// refused, oldest first, each pending or accepted. A field shows its NEWEST such edit (pending or accepted), else the
// value the run last reported:
// - an older request never masks a newer one, whichever is answered first;
// - a refusal drops only its own edits, so a field falls back to its newest remaining edit (pending or accepted), else
//   to what the run last reported. It never shows the value from before the edits while one is still in flight.

type Settings = Record<string, Record<string, string>>;
/** One field: a component library and one of its settings, keyed as a JSON pair. */
const fieldKey = (group: string, name: string): string => JSON.stringify([group, name]);
const fieldOf = (key: string): [string, string] => JSON.parse(key);

function fieldsOf(settings: Settings | null | undefined): Map<string, string> {
  const fields = new Map<string, string>();
  for (const [group, values] of Object.entries(settings ?? {}))
    for (const [name, value] of Object.entries(values ?? {})) fields.set(fieldKey(group, name), value);
  return fields;
}

function settingsOf(fields: Map<string, string>): Settings {
  const settings: Settings = {};
  for (const [key, value] of fields) {
    const [group, name] = fieldOf(key);
    (settings[group] ??= {})[name] = value;
  }
  return settings;
}

export interface LiveEditTicket { seq: number; own: string[]; send: Settings }
interface LiveEdit { seq: number; value: string; accepted: boolean }

/** The live edits of one run of one app. */
export class LiveComponentEdits {
  accepted: Map<string, string>;
  seq: number;
  /** field -> its edits not refused, oldest first */
  edits: Map<string, LiveEdit[]>;

  /** @param accepted what the run held before any edit */
  constructor(accepted: Settings = {}) {
    this.accepted = fieldsOf(accepted);
    this.seq = 0;
    this.edits = new Map();
  }

  /** The settings to show now: per field, its newest edit not refused, else what the run last reported. */
  settings(): Settings {
    const shown = new Map(this.accepted);
    for (const [key, edits] of this.edits) shown.set(key, edits[edits.length - 1]!.value);
    return settingsOf(shown);
  }

  /**
   * Starts an edit: `next` is the whole set of settings to send. Returns the request to send and its ticket.
   * Only the fields that differ from what is shown count as this edit's own.
   */
  begin(next: Settings): LiveEditTicket {
    const seq = ++this.seq, shown = fieldsOf(this.settings()), own: string[] = [];
    for (const [key, value] of fieldsOf(next)) {
      if (shown.get(key) === value) continue;
      own.push(key);
      const edits = this.edits.get(key) ?? [];
      edits.push({ seq, value, accepted: false });
      this.edits.set(key, edits);
    }
    return { seq, own, send: next };
  }

  /** The run answered `ticket`'s request with what it now holds. */
  accept(ticket: LiveEditTicket, held: Settings): void {
    this.accepted = fieldsOf(held);
    for (const key of ticket.own) {
      const edits = this.edits.get(key);
      const at = edits?.findIndex(edit => edit.seq === ticket.seq) ?? -1;
      if (at < 0) continue;
      // Edits older than an accepted one can no longer show: a refusal of a newer one falls back to this one.
      this.edits.set(key, edits!.slice(at).map((edit, i) => i === 0 ? { ...edit, accepted: true } : edit));
    }
  }

  /** The run refused `ticket`'s request: only its own edits go; each field falls back to its newest remaining edit. */
  refuse(ticket: LiveEditTicket): void {
    for (const key of ticket.own) {
      const edits = (this.edits.get(key) ?? []).filter(edit => edit.seq !== ticket.seq);
      if (edits.length) this.edits.set(key, edits); else this.edits.delete(key);
    }
  }
}
