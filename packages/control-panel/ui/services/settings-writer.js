import { acknowledge, emptySaveState, enqueueEdits, failure, overlayManifest, prepareWrite, retryBase, shouldRetry, withBase, withError, writeBatch } from '../shared/models/settings-save-state.js';

/** One queue per logical project. Only explicit field intent is replayed, never a stale whole form. */
// The decisions live in settings-save-state.js; this adapter reads, writes, keeps one running writer per project and
// reports to its callbacks. An entry is { base, edits, error, running }, updated in place so callers holding it see it.
export class SettingsWriter {
  constructor({ read, write, saved = () => {}, changed = () => {}, rolledBack = () => {} }) {
    this.read = read; this.write = write; this.saved = saved; this.changed = changed; this.rolledBack = rolledBack; this.entries = new Map();
  }
  entry(id) { return this.entries.get(id); }
  overlay(id, manifest) { return overlayManifest(this.entry(id), manifest); }
  enqueue(id, before, after, { rollbackOnError = false } = {}) {
    let entry = this.entry(id);
    if (!entry) { entry = { ...emptySaveState(before), running: null }; this.entries.set(id, entry); }
    settle(entry, enqueueEdits(entry, before, after, { rollbackOnError }));
    return this.drain(id, entry);
  }
  drain(id, entry) {
    if (entry.running) return entry.running;
    // Defer work until running is assigned, so simultaneous controls share exactly one writer.
    entry.running = Promise.resolve().then(async () => {
      try {
        while (entry.edits.size) {
          const batch = writeBatch(entry);
          let result;
          for (let attempt = 0; ; attempt++) {
            const latest = await this.read(id);
            settle(entry, withBase(entry, latest.manifest));
            const prepared = prepareWrite(batch, latest.manifest);
            if (prepared.conflict) throw Object.assign(new Error(prepared.conflict.message), { field: prepared.conflict.field });
            try { result = await this.write(id, prepared.manifest, latest); break; }
            catch (error) { if (!shouldRetry(error, attempt)) throw error; }
          }
          settle(entry, acknowledge(entry, batch, result.manifest));
          this.saved(id, result);
        }
      } catch (error) {
        const { state, rolledBack } = failure(entry, error);
        settle(entry, state);
        if (rolledBack) this.rolledBack(id, rolledBack, error);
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
      settle(entry, retryBase(entry, latest.manifest));
      return this.drain(id, entry);
    } catch (error) { settle(entry, withError(entry, error)); this.changed(id); }
  }
  discard(id) { const entry = this.entry(id); if (entry && !entry.running) { this.entries.delete(id); this.changed(id); } }
}

/** Applies a pure transition's state to the live entry; running stays the adapter's own. */
function settle(entry, { base, edits, error }) { entry.base = base; entry.edits = edits; entry.error = error; }
