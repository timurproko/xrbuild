// Live UI Kit (component library) settings of a running app, edited from Settings while it runs. Each edit is shown at
// once and sent to the run. Requests can overlap and finish in any order, so every field keeps its own sequence:
// - an answer shows what the run now holds, except fields that still have a newer edit on the way (those keep it);
// - a refusal puts back only its own fields, and only those no newer edit has touched since, to the value the run
//   last accepted. A refused older edit never erases a newer accepted one.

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
    this.shown = new Map(this.accepted);
    this.seq = 0;
    /** field -> { seq, value, done } of the newest edit sent for it */
    this.latest = new Map();
  }

  /** The settings to show now. */
  settings() { return settingsOf(this.shown); }

  /**
   * Starts an edit: `next` is the whole set of settings to send. Returns the request to send and its ticket.
   * Only the fields that differ from what is shown count as this edit's own.
   */
  begin(next) {
    const seq = ++this.seq, fields = fieldsOf(next), own = [];
    for (const [key, value] of fields) if (this.shown.get(key) !== value) own.push(key);
    for (const key of own) this.latest.set(key, { seq, value: fields.get(key), done: false });
    for (const [key, value] of fields) this.shown.set(key, value);
    return { seq, own, send: settingsOf(fields) };
  }

  /** The run answered `ticket`'s request with what it now holds. */
  accept(ticket, held) {
    this.accepted = fieldsOf(held);
    for (const key of ticket.own) { const latest = this.latest.get(key); if (latest?.seq === ticket.seq) latest.done = true; }
    this.shown = new Map(this.accepted);
    this.#keepPending();
  }

  /** The run refused `ticket`'s request: puts back only its own fields that no newer edit has touched. */
  refuse(ticket) {
    for (const key of ticket.own) {
      const latest = this.latest.get(key);
      if (latest?.seq !== ticket.seq) continue;
      this.latest.delete(key);
      if (this.accepted.has(key)) this.shown.set(key, this.accepted.get(key)); else this.shown.delete(key);
    }
    this.#keepPending();
  }

  /** Fields whose newest edit is still on the way keep showing it. */
  #keepPending() {
    for (const [key, latest] of this.latest) if (!latest.done) this.shown.set(key, latest.value);
  }
}
