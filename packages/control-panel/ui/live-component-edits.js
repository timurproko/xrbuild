// Live UI Kit (component library) settings of a running app, edited from Settings while it runs. Each edit is shown at
// once and sent to the run. Requests can overlap and finish in any order, so every field keeps all its outstanding
// edits, ordered by when they were sent. A field shows its newest outstanding edit, else the value the run last
// accepted:
// - an answer records what the run now holds; fields with an edit still on the way keep showing the newest one;
// - a refusal drops only its own edits, so a field falls back to its newest edit still on the way (an older one), else
//   to the value the run last accepted. It never shows the value from before the edits while one is still in flight,
//   and a refused older edit never erases a newer accepted one.

/** One field: a component library and one of its settings. */
const fieldKey = (group, name) => JSON.stringify([group, name]);
const fieldOf = key => JSON.parse(key);

function fieldsOf(settings) {
  const fields = new Map();
  for (const [group, values] of Object.entries(settings ?? {}))
    for (const [name, value] of Object.entries(values ?? {})) fields.set(fieldKey(group, name), value);
  return fields;
}

function settingsOf(fields) {
  const settings = {};
  for (const [key, value] of fields) {
    const [group, name] = fieldOf(key);
    (settings[group] ??= {})[name] = value;
  }
  return settings;
}

/** The live edits of one run of one app. */
export class LiveComponentEdits {
  /** @param {Record<string, Record<string, string>>} [accepted] what the run held before any edit */
  constructor(accepted = {}) {
    this.accepted = fieldsOf(accepted);
    this.seq = 0;
    /** field -> its outstanding edits [{ seq, value }], oldest first */
    this.outstanding = new Map();
  }

  /** The settings to show now: per field, its newest outstanding edit, else the last accepted value. */
  settings() {
    const shown = new Map(this.accepted);
    for (const [key, edits] of this.outstanding) shown.set(key, edits[edits.length - 1].value);
    return settingsOf(shown);
  }

  /**
   * Starts an edit: `next` is the whole set of settings to send. Returns the request to send and its ticket.
   * Only the fields that differ from what is shown count as this edit's own.
   */
  begin(next) {
    const seq = ++this.seq, shown = fieldsOf(this.settings()), own = [];
    for (const [key, value] of fieldsOf(next)) {
      if (shown.get(key) === value) continue;
      own.push(key);
      const edits = this.outstanding.get(key) ?? [];
      edits.push({ seq, value });
      this.outstanding.set(key, edits);
    }
    return { seq, own, send: next };
  }

  /** The run answered `ticket`'s request with what it now holds. */
  accept(ticket, held) {
    this.accepted = fieldsOf(held);
    this.#settle(ticket);
  }

  /** The run refused `ticket`'s request: only its own edits go; each field falls back to what remains. */
  refuse(ticket) { this.#settle(ticket); }

  #settle(ticket) {
    for (const key of ticket.own) {
      const edits = (this.outstanding.get(key) ?? []).filter(edit => edit.seq !== ticket.seq);
      if (edits.length) this.outstanding.set(key, edits); else this.outstanding.delete(key);
    }
  }
}
