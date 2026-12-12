const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const get = (object, path) => path.reduce((value, key) => value?.[key], object);
function put(object, path, value) {
  let at = object;
  for (const key of path.slice(0, -1)) at = at[key] ??= {};
  if (value === undefined) delete at[path.at(-1)]; else at[path.at(-1)] = structuredClone(value);
}
function changes(before, after, path = [], out = []) {
  if (equal(before, after)) return out;
  if (after && typeof after === 'object' && !Array.isArray(after) && (before === undefined || before && typeof before === 'object' && !Array.isArray(before))) {
    for (const key of new Set([...Object.keys(before ?? {}), ...Object.keys(after)])) changes(before?.[key], after[key], [...path, key], out);
  } else out.push({ path, before: structuredClone(before), after: structuredClone(after) });
  return out;
}

const overlaps = (a, b) => a.length !== b.length && (a.length < b.length ? a : b).every((key, index) => key === (a.length < b.length ? b : a)[index]);
/** One queue per logical project. Only explicit field intent is replayed, never a stale whole form. */
export class SettingsWriter {
  constructor({ read, write, saved = () => {}, changed = () => {}, rolledBack = () => {} }) {
    this.read = read; this.write = write; this.saved = saved; this.changed = changed; this.rolledBack = rolledBack; this.entries = new Map();
  }
  entry(id) { return this.entries.get(id); }
  overlay(id, manifest) {
    const next = structuredClone(manifest);
    for (const edit of this.entry(id)?.edits.values() ?? []) put(next, edit.path, edit.after);
    return next;
  }
  enqueue(id, before, after, { rollbackOnError = false } = {}) {
    let entry = this.entry(id);
    if (!entry) { entry = { edits: new Map(), error: null, running: null, base: structuredClone(before) }; this.entries.set(id, entry); }
    for (const edit of changes(before, after)) {
      const key = JSON.stringify(edit.path), pending = entry.edits.get(key);
      // The latest intent for a part of the manifest replaces queued edits of its parent or child paths (turning the last
      // default off removes a whole object, turning it on again sets one key in it); replayed in order they would undo it.
      let replaced = false;
      for (const [other, queued] of entry.edits) if (other !== key && overlaps(queued.path, edit.path)) { entry.edits.delete(other); replaced = true; }
      entry.edits.delete(key);
      entry.edits.set(key, { ...edit, before: pending ? pending.before : replaced ? structuredClone(get(entry.base, edit.path)) : edit.before, rollbackOnError });
    }
    entry.error = null;
    return this.drain(id, entry);
  }
  drain(id, entry) {
    if (entry.running) return entry.running;
    // Defer work until running is assigned, so simultaneous controls share exactly one writer.
    entry.running = Promise.resolve().then(async () => {
      try {
        while (entry.edits.size) {
          const batch = [...entry.edits.entries()].map(([key, edit]) => [key, structuredClone(edit)]);
          let result;
          for (let attempt = 0; attempt < 3; attempt++) {
            const latest = await this.read(id), next = structuredClone(latest.manifest);
            entry.base = structuredClone(latest.manifest);
            for (const [, edit] of batch) {
              const current = get(next, edit.path);
              if (!equal(current, edit.before) && !equal(current, edit.after)) {
                const error = new Error(`Not saved: ${edit.path.join('.')} changed in another editor. Retry to apply your choice, or Reload to use saved settings.`);
                error.field = edit.path.join('.'); throw error;
              }
              put(next, edit.path, edit.after);
            }
            try { result = await this.write(id, next, latest); break; }
            catch (error) { if (error.status !== 409 || error.data?.details?.stale !== 'manifest' || attempt === 2) throw error; }
          }
          for (const [key, edit] of batch) if (equal(entry.edits.get(key)?.after, edit.after)) entry.edits.delete(key);
          // What is still queued for the written paths, or their parents or children, now starts from what was just saved.
          for (const pending of entry.edits.values()) if (batch.some(([, edit]) => equal(edit.path, pending.path) || overlaps(edit.path, pending.path)))
            pending.before = structuredClone(get(result.manifest, pending.path));
          entry.base = structuredClone(result.manifest);
          this.saved(id, result);
        }
      } catch (error) {
        let reverted = false;
        for (const [key, edit] of entry.edits) if (edit.rollbackOnError) { entry.edits.delete(key); reverted = true; }
        entry.error = !reverted || entry.edits.size ? error : null;
        if (reverted) this.rolledBack(id, this.overlay(id, entry.base), error);
      }
      finally { entry.running = null; this.changed(id); }
    });
    this.changed(id);
    return entry.running;
  }
  async retry(id) {
    const entry = this.entry(id); if (!entry || entry.running) return;
    try {
      const latest = await this.read(id);
      for (const edit of entry.edits.values()) edit.before = structuredClone(get(latest.manifest, edit.path));
      entry.error = null;
      return this.drain(id, entry);
    } catch (error) { entry.error = error; this.changed(id); }
  }
  discard(id) { const entry = this.entry(id); if (entry && !entry.running) { this.entries.delete(id); this.changed(id); } }
}
