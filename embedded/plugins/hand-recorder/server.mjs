import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { LibraryError, handsPlace } from './library.mjs';
import { RecordingLibraries } from './library-set.mjs';
import { clipLimit, UUID } from './format.mjs';
import { INPUT_LIMITS } from './input-format.mjs';
import { RecordingPlayback } from './playback.mjs';
import { createRecorderCapture } from './recorder-capture.mjs';
import { describeTable, encodeFrameTable, frameTableBuilder, tableBytes, tablePart, tableParts } from './frame-table.mjs';
import { boundIdentity, readStill, removeVerifiedJournal, stillAnswer, stillCollector, writeStill } from './take-still.mjs';

// Thrown by a table build that is given up; the reader ends its pass at once instead of holding it until the end of the file.
class SlotBusy extends Error { abandon = true; }

export async function createPanelExtension(context) {
  if (!context.userHome && (process.env.NODE_TEST_CONTEXT || process.env.XRB_TEST_RUN)) throw new Error('Test Recorder needs a disposable userHome.');
  const api = await import(pathToFileURL(context.pluginApi).href);
  if (context.version !== 1 || api.PANEL_EXTENSION_VERSION !== 1) throw new Error('Recorder needs panel extension version 1');
  let playback = null, readerModule = null, closed = false, maxDurationSeconds = 120;
  // New takes always go to the person's own user folder, also when the open workspace has a `.xrbuild` of its own.
  const userHome = context.userHome ?? path.join(process.env.USERPROFILE || os.homedir(), '.xrbuild');
  const capture = createRecorderCapture({ ...context, workspace: handsPlace(userHome), settings: () => ({ maxDurationSeconds }) });
  const library = new RecordingLibraries({ workspace: context.workspace, userHome }, { active: () => capture.activeId ?? playback?.activeId ?? null });
  const capability = context.capabilities?.recordedInputV1;
  const currentTarget = () => {
    const targets = capability?.targets().targets.filter(t => t.running && (t.kind === 'hands' || t.kind === 'managed-app')) ?? [];
    return targets.length === 1 ? targets[0] : null;
  };
  async function openRecording(file, options) {
    if (!readerModule) {
      const declaration = context.plugin.meta.exports?.['input-recording-reader'];
      if (!declaration || !context.plugin.sourceRoot) throw Error('Selected recorder reader export is unavailable');
      const readerFile = await api.containedPath(context.plugin.sourceRoot, declaration);
      readerModule = await import(pathToFileURL(readerFile).href);
    }
    return readerModule.openRecording(file, options);
  }
  if (capability?.version === 1) playback = new RecordingPlayback({ api, library, capability, signal: context.signal, currentTarget, openRecording });
  // A saved take's bytes never change; In, Out and its name live in its metadata. Its frame table is therefore kept by the
  // take file's identity (device, file number, size and both change times, never the metadata revision), so an edit does not
  // read the file again. Requests that arrive while a table is being built share that one build, which is not part of the
  // kept set. Builds run one at a time, so memory in flight is one take's. Every frame of a take the reader accepts is served: the
  // table's hands are counted as the open's pass meets them and stop the build before the arrays grow past what the intake bound
  // can hold (a hand takes at least 128 bytes of JSON). Once the open is done, a table that does not fit the kept set's budget is
  // served but not kept.
  const MAX_ENTRIES = context.maxTableEntries ?? Math.floor(INPUT_LIMITS.bytes / 128), FRAME_CHARS = context.frameChars ?? 64 * 1024 * 1024, tablesPending = new Map(), tablesDone = new Map();
  // A table of at most BATCH_BYTES (of array bytes) is encoded once and kept as its whole answer. A larger one is kept as its arrays
  // only, described by its first answer and then sent in parts of at most PART_BYTES decoded bytes each (the JSON response is a third
  // larger, being base64), cut from the build that answer named. One table is held at a time, shared by the viewers of that file, each
  // with a transfer of its own, so the tables alive are the kept set's, within its budget, the one being served and the one the table
  // queue is building. While another table holds the slot, a build that grows past BATCH_BYTES is stopped and dropped, so at most one
  // ordinary table's worth is staged beside the held one, and its take waits for the slot outside the queue, holding nothing; an
  // ordinary take and a new viewer of the held table are never held up by it. The wait ends when the held table has been idle for
  // IDLE_MS or its last transfer is done, and the take is then built again. The bound counts the bytes the arrays are planned to take;
  // the joints' backing buffer can be up to twice that while it grows. A held table that has gone idle is released before a build
  // passes the bound, so it never grows beside one that could still resume.
  const BATCH_BYTES = context.batchBytes ?? 4 * 1024 * 1024, PART_BYTES = Math.min(BATCH_BYTES, 1024 * 1024), HOLD_MS = context.batchHoldMs ?? 120000, IDLE_MS = context.batchIdleMs ?? 15000, now = context.now ?? Date.now, holds = new Map();
  let tableChars = 0, tableQueue = Promise.resolve();
  context.cacheChars?.(() => tableChars);
  const identityKey = (id, s) => `${id}:${s.dev}:${s.ino}:${s.size}:${s.mtimeMs}:${s.ctimeMs}`;
  const makeRoom = need => {
    // A table a hold still serves stays charged, to its hold, until the hold is let go.
    for (const [key, kept] of tablesDone) {
      if (tableChars + need <= FRAME_CHARS) break;
      const pin = kept.table && [...holds.values()].find(hold => hold.table === kept.table);
      if (pin) pin.owed = kept.chars; else tableChars -= kept.chars;
      tablesDone.delete(key);
    }
    return tableChars + need <= FRAME_CHARS;
  };
  // One open of a take makes whatever it lacks: its still, and its table when a viewer has asked for it. A tile's job waits its
  // turn in `stillQueue`; a viewer that wants the same take starts that job at once instead, so it never waits behind the
  // tiles of other takes, and the take is read once for both.
  const stillJobs = new Map(), tidied = new Set(); let stillQueue = Promise.resolve();
  async function finishStill(id, raw, reader, collected) {
    const value = await writeStill(raw, collected.result(reader.header.durationMs), reader.identity, work => library.publishStill(work, id));
    // A tile is never refused for a journal that will not go; it is tried again the next time the tile is shown.
    const cleaned = capture.activeId === id ? false : await removeVerifiedJournal(path.dirname(raw), id, { raw, hash: reader.hash, identity: reader.identity }).then(() => true, () => false);
    // The pose is answered only while the take is still the one it was read from, also after the awaits above.
    const now = await fs.lstat(raw).catch(() => null);
    if (!now || !boundIdentity(reader.identity, now)) throw new LibraryError('Recording changed; reload', 409);
    return { value, cleaned };
  }
  async function readCold(job) {
    const { id, raw, key } = job, saved = await readStill(raw);
    const builder = job.wantTable ? frameTableBuilder({ maxEntries: MAX_ENTRIES, stage: bytes => job.stage?.(bytes), refuse: () => new LibraryError('This recording holds more hands than can be shown', 413) }) : null, collected = saved ? null : stillCollector();
    if (!builder && !collected) return { value: saved, body: null };
    const observers = [builder?.observe, collected?.observe].filter(Boolean);
    const reader = await openRecording(raw, { observe: track => { const each = observers.map(observe => observe(track)).filter(Boolean); return each.length ? event => each.forEach(watch => watch(event)) : undefined; } });
    try {
      if (identityKey(id, reader.identity) !== key) throw new LibraryError('Recording changed; reload', 409);
      if (job.sha256 && reader.hash !== job.sha256) throw new LibraryError('Recording changed since it was saved', 409);
      let body = null, table = null, chars = 0, room = false;
      if (builder) {
        // Reserved by file size for the kept set before anything is encoded.
        room = makeRoom(Math.ceil(reader.identity.size / 3));
        const built = builder.result(reader.header.durationMs); chars = Math.ceil(tableBytes(built) / 3) * 4;
        if (tableBytes(built) <= BATCH_BYTES) body = encodeFrameTable(built); else table = built;
      }
      const finished = collected ? await finishStill(id, raw, reader, collected) : null, value = finished ? finished.value : saved;
      if (finished?.cleaned) tidied.add(key);
      if ((body || table) && room && makeRoom(chars)) { tablesDone.set(key, { chars, body, table }); tableChars += chars; }
      return { value, body, table };
    } finally { await reader.close(); }
  }
  function coldJob(id, raw, key, sha256) {
    let job = stillJobs.get(key); if (job) return job;
    job = { id, raw, key, sha256, started: false, wantTable: false };
    job.result = new Promise((resolve, reject) => { job.settle = { resolve, reject }; });
    job.result.catch(() => {});
    job.begin = () => {
      if (job.started) return job.result; job.started = true;
      readCold(job).then(job.settle.resolve, job.settle.reject).then(() => { if (stillJobs.get(key) === job) stillJobs.delete(key); });
      return job.result;
    };
    stillJobs.set(key, job);
    return job;
  }
  async function skeleton(id) {
    for (let wait = false; ;) {
      const entry = await library.entry(id), raw = library.rawFile(entry), stat = await fs.lstat(raw), key = identityKey(entry.id, stat);
      // Nothing from the kept set is carried across a wait: only whether it holds an arrays-only table, looked up again when used.
      let kept = tablesDone.get(key);
      if (kept?.body) { tablesDone.delete(key); tablesDone.set(key, kept); return { id: entry.id, ...kept.body }; }
      const big = !!kept?.table; kept = undefined;
      const mine = holds.get(key); if (mine && live(mine)) { touch(mine); return manifest(entry.id, mine); }
      // What was read before a wait is read again after it: the kept set may have changed meanwhile.
      if (!tablesPending.has(key) && (big || wait) && await slotFree(key)) continue;
      if (!tablesPending.has(key)) {
        const work = tableQueue.then(async () => {
          if (closed) throw new LibraryError('Recorder is closed', 409);
          if (wait && slotBusy(key)) return {};
          const held = big && tablesDone.get(key)?.table; if (held) return { hold: takeSlot(key, held) };
          let job = coldJob(entry.id, raw, key, entry.sha256);
          // A tile's read already under way cannot feed a table; its still is then found saved and only the table is built.
          if (job.started) { await job.result.catch(() => {}); job = coldJob(entry.id, raw, key, entry.sha256); }
          job.wantTable = true; job.stage = bytes => {
            if (bytes <= BATCH_BYTES) return undefined;
            const busy = slotBusy(key); if (!job.passed) { job.passed = true; context.batchPast?.(holds.size); }
            if (!busy) return undefined; context.batchStopped?.(bytes, key); return new SlotBusy();
          };
          const { body, table } = await job.begin().catch(error => { if (error instanceof SlotBusy) return {}; throw error; });
          return body ? { body } : table ? { hold: takeSlot(key, table) } : {};
        });
        tableQueue = work.then(() => {}, () => {});
        tablesPending.set(key, work);
        work.then(() => {}, () => {}).then(() => tablesPending.delete(key));
      }
      const made = await tablesPending.get(key);
      if (made.body) return { id: entry.id, ...made.body };
      if (made.hold && holds.get(key) === made.hold && live(made.hold)) { touch(made.hold); return manifest(entry.id, made.hold); }
      wait = true;
    }
  }
  function release(hold) { clearTimeout(hold.timer); tableChars -= hold.owed ?? 0; hold.owed = 0; if (holds.get(hold.key) === hold) holds.delete(hold.key); hold.free(); }
  const live = hold => now() < hold.until;
  const touch = hold => { hold.until = now() + HOLD_MS; hold.used = now(); hold.timer.refresh(); };
  const manifest = (id, hold) => { const build = randomUUID(); hold.transfers.add(build); return { id, batched: { build, parts: tableParts(hold.table, PART_BYTES), partBytes: PART_BYTES }, ...describeTable(hold.table) }; };
    // The hold of a table, when no other table is being served; otherwise none, and the table is let go by its caller.
  function takeSlot(key, table) {
    if (closed) throw new LibraryError('Recorder is closed', 409);
    const mine = holds.get(key);
    if (mine && live(mine)) return mine;
    if (mine || holds.size) { const other = mine ?? holds.values().next().value; if (!live(other) || now() - other.used >= IDLE_MS) release(other); else return null; }
    const hold = { key, table, transfers: new Set(), until: 0, used: 0, free: null, owed: 0, timer: setTimeout(() => release(hold), HOLD_MS) };
    hold.timer.unref(); hold.gone = new Promise(resolve => { hold.free = resolve; }); touch(hold); holds.set(key, hold);
    return hold;
  }
  // Whether another table is being served. One that has gone idle, or expired, is let go here, before anything grows beside it.
  const slotBusy = key => {
    const other = holds.values().next().value; if (!other || other.key === key) return false;
    if (live(other) && now() - other.used < IDLE_MS) return true;
    release(other); return false;
  };
  // Waits, holding nothing, until the slot could be taken by `key`.
  async function slotFree(key) {
    for (let waited = false; ;) {
      if (closed) throw new LibraryError('Recorder is closed', 409);
      if (!slotBusy(key)) return waited;
      const other = holds.values().next().value; waited = true;
      context.batchWaiting?.(); await Promise.race([other.gone, new Promise(resolve => setTimeout(resolve, Math.min(IDLE_MS, 1000)).unref())]);
    }
  }
  // One part of a table a first answer described. It is cut from the table of that answer's transfer, only while the take is still the
  // file it was built from; the last part ends this transfer only, and the table is let go with its last transfer.
  async function skeletonPart(id, build, part) {
    const entry = await library.entry(id), current = identityKey(entry.id, await fs.lstat(library.rawFile(entry)));
    const hold = [...holds.values()].find(h => h.transfers.has(build));
    if (!hold || !live(hold) || hold.key !== current) throw new LibraryError('Recording changed; reload', 409);
    const parts = tableParts(hold.table, PART_BYTES);
    if (!Number.isInteger(part) || part < 0 || part >= parts) throw new LibraryError('Unknown part of the recording', 400);
    touch(hold);
    const data = tablePart(hold.table, part, PART_BYTES);
    if (part === parts - 1) endTransfer(hold, build);
    return { id: entry.id, build, part, data };
  }
  const endTransfer = (hold, build) => { hold.transfers.delete(build); if (!hold.transfers.size) release(hold); };
  // A viewer that moved on gives its transfer up; the table is let go with the last one, and other viewers are not touched.
  function skeletonLeave(build) {
    const hold = [...holds.values()].find(h => h.transfers.has(build)); if (hold) endTransfer(hold, build);
    return { build, released: !!hold };
  }
  // A tile reads only the small saved still, at once. A take with none (one saved before stills existed, or whose file has
  // changed) is read once to make it, one take at a time, and that one read also removes its redundant journal folder; a
  // take whose table is being built makes its still in that same read. A journal left beside a take that already has its
  // still is looked at separately, and only once for a given file.
  async function tidy(id, raw, key) {
    if (tidied.has(key) || capture.activeId === id) return;
    if (tidied.size > 2000) tidied.clear();
    tidied.add(key);
    // A removal that failed is tried again the next time the tile is shown.
    await removeVerifiedJournal(path.dirname(raw), id, { raw }).catch(() => { tidied.delete(key); });
  }
  // Once per panel start: journals an older version left beside takes it deleted. Only a released, finished journal whose take and metadata are both gone is removed.
  void (async () => {
    const root = library.current.root;
    for (const item of await fs.readdir(root, { withFileTypes: true }).catch(() => [])) {
      const id = item.isDirectory() && /^\.partial-(.+)$/.exec(item.name)?.[1];
      if (!id || !UUID.test(id) || capture.activeId === id) continue;
      const { raw, meta } = library.current.paths(id);
      if (!await fs.lstat(raw).catch(() => null) && !await fs.lstat(meta).catch(() => null)) { await removeVerifiedJournal(root, id, { raw, meta }).catch(() => {}); }
    }
  })();
  async function still(id) {
    const entry = await library.entry(id), raw = library.rawFile(entry), key = identityKey(entry.id, await fs.lstat(raw));
    const found = await readStill(raw);
    if (found) { void tidy(id, raw, key); return stillAnswer(entry.id, found); }
    if (tablesPending.has(key)) { await tablesPending.get(key).catch(() => {}); const made = await readStill(raw); if (made) return stillAnswer(entry.id, made); }
    const job = coldJob(entry.id, raw, key, entry.sha256);
    if (!job.queued) { job.queued = true; stillQueue = stillQueue.then(() => job.begin()).then(() => {}, () => {}); }
    return stillAnswer(entry.id, (await job.result).value);
  }
  async function settings() {
    const state = await api.readUserPluginConfigState(context.workspace, context.plugin.id, context.plugin.meta.config ?? []);
    try { maxDurationSeconds = clipLimit(state.values.maxClipDurationSeconds); return { maxClipDurationSeconds: maxDurationSeconds }; }
    catch (error) { throw new api.PanelExtensionError(error.message, 400); }
  }
  return {
    version: 1,
    browser: { entry: 'browser.mjs', files: ['browser.mjs'], styles: [] },
    async request(action, method, body) {
      if (closed) throw new api.PanelExtensionError('Recorder is closed', 409);
      try {
        if (action === 'state' && method === 'GET') {
          const config = await settings(), captureState = capture.status(), state = playback?.state() ?? null, entries = await library.list();
          return { version: 1, ...config, available: captureState.targets.some(t => t.eligible), reason: captureState.targets[0]?.reason ?? 'Start an eligible hands target before recording.', capture: captureState,
            playbackAvailable: !capture.busy && !!currentTarget(), playback: state,
            entries: entries.map(entry => state?.selected?.id === entry.id && playback?.rangeDraft ? { ...entry, in: state.selected.in, out: state.selected.out } : entry) };
        }
        if (action === 'skeleton' && method === 'POST') return body?.build === undefined ? await skeleton(body?.id) : body.release === true ? skeletonLeave(body.build) : await skeletonPart(body?.id, body.build, body.part);
        if (action === 'still' && method === 'POST') return await still(body?.id);
        // Only a listed take has a file to show: the library refuses an unknown ID, a linked file or one outside its folders.
        if (action === 'file' && method === 'POST') { const entry = await library.entry(body?.id); return { id: entry.id, file: library.rawFile(entry) }; }
        if (action === 'capture-start' && method === 'POST') {
          await settings();
          if (playback?.busy) throw new api.PanelExtensionError('Finish playback before recording', 409);
          try { return await capture.start(body ?? {}); } catch (error) { throw new api.PanelExtensionError(error.message, 409); }
        }
        if (action === 'capture-stop' && method === 'POST') {
          if (body?.takeId !== capture.status().take?.id) throw new api.PanelExtensionError('This take is no longer active', 409);
          return await capture.finish();
        }
        if (['select','play','stop','seek'].includes(action) && method === 'POST') {
          if (!playback) throw new api.PanelExtensionError('Recorded input playback is unavailable', 409);
          if (action === 'play' && capture.busy) throw new api.PanelExtensionError('Finish recording before playback', 409);
          return await playback.dispatch(action, body);
        }
        if (action === 'range' && method === 'POST' && playback?.selected?.id === body?.id) { const result = await playback.dispatch(action, body); return { ...result.selected, playback: result }; }
        if (['rename', 'range', 'delete'].includes(action) && method === 'POST') { const result = await library.edit(action, body); playback?.metadataChanged(result); return result; }
        throw new api.PanelExtensionError('Recording operation is unavailable', 404);
      } catch (error) {
        if (error instanceof api.PanelExtensionError) throw error;
        if (error instanceof LibraryError) throw new api.PanelExtensionError(error.message, error.status);
        throw new api.PanelExtensionError(error.code === 'ENOENT' ? 'Recording no longer exists; reload the library' : String(error.message || 'Recording storage could not be read or changed').slice(0, 160), 409);
      }
    },
    busy() { return capture.busy || (playback?.busy ?? false); },
    async close() { closed = true; for (const hold of [...holds.values()]) release(hold); await Promise.all([capture.close(), playback?.close()]); },
  };
}
