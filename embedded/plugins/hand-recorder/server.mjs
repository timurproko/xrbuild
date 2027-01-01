import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { LibraryError, handsPlace } from './library.mjs';
import { RecordingLibraries } from './library-set.mjs';
import { clipLimit } from './format.mjs';
import { INPUT_LIMITS } from './input-format.mjs';
import { RecordingPlayback } from './playback.mjs';
import { createRecorderCapture } from './recorder-capture.mjs';
import { describeTable, encodeFrameTable, frameTableBuilder, tableBytes, tablePart, tableParts } from './frame-table.mjs';
import { boundIdentity, readStill, removeVerifiedJournal, stillAnswer, stillCollector, writeStill } from './take-still.mjs';

export async function createPanelExtension(context) {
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
  const MAX_ENTRIES = context.maxTableEntries ?? Math.floor(INPUT_LIMITS.bytes / 128), FRAME_CHARS = 64 * 1024 * 1024, tablesPending = new Map(), tablesDone = new Map();
  // A table of at most BATCH_BYTES goes out whole in one answer. A larger one is described by its first answer and then sent in parts
  // of at most PART_BYTES each, cut from the one build that answer named and held for a short while, so no answer is larger than a part.
  const BATCH_BYTES = context.batchBytes ?? 4 * 1024 * 1024, PART_BYTES = Math.min(BATCH_BYTES, 1024 * 1024), HOLD_MS = context.batchHoldMs ?? 120000, MAX_HOLDS = 2, holds = new Map();
  let tableChars = 0, tableQueue = Promise.resolve();
  const identityKey = (id, s) => `${id}:${s.dev}:${s.ino}:${s.size}:${s.mtimeMs}:${s.ctimeMs}`;
  const makeRoom = need => {
    for (const [key, kept] of tablesDone) { if (tableChars + need <= FRAME_CHARS) break; tableChars -= kept.chars; tablesDone.delete(key); }
    return tableChars + need <= FRAME_CHARS;
  };
  // One open of a take makes whatever it lacks: its still, and its table when a viewer has asked for it. A tile's job waits its
  // turn in `stillQueue`; a viewer that wants the same take starts that job at once instead, so it never waits behind the
  // tiles of other takes, and the take is read once for both.
  const stillJobs = new Map(), tidied = new Set(); let stillQueue = Promise.resolve();
  async function finishStill(id, raw, reader, collected) {
    const value = await writeStill(raw, collected.result(reader.header.durationMs), reader.identity, work => library.locked(work, false, id));
    // A tile is never refused for a journal that will not go; it is tried again the next time the tile is shown.
    const cleaned = capture.activeId === id ? false : await removeVerifiedJournal(path.dirname(raw), id, { raw, hash: reader.hash, identity: reader.identity }).then(() => true, () => false);
    // The pose is answered only while the take is still the one it was read from, also after the awaits above.
    const now = await fs.lstat(raw).catch(() => null);
    if (!now || !boundIdentity(reader.identity, now)) throw new LibraryError('Recording changed; reload', 409);
    return { value, cleaned };
  }
  async function readCold(job) {
    const { id, raw, key } = job, saved = await readStill(raw);
    const builder = job.wantTable ? frameTableBuilder({ maxEntries: MAX_ENTRIES, refuse: () => new LibraryError('This recording holds more hands than can be shown', 413) }) : null, collected = saved ? null : stillCollector();
    if (!builder && !collected) return { value: saved, body: null };
    const observers = [builder?.observe, collected?.observe].filter(Boolean);
    const reader = await openRecording(raw, { observe: track => { const each = observers.map(observe => observe(track)).filter(Boolean); return each.length ? event => each.forEach(watch => watch(event)) : undefined; } });
    try {
      if (identityKey(id, reader.identity) !== key) throw new LibraryError('Recording changed; reload', 409);
      if (job.sha256 && reader.hash !== job.sha256) throw new LibraryError('Recording changed since it was saved', 409);
      let body = null, chars = 0, holds = false;
      if (builder) {
        // Reserved by file size for the kept set before anything is encoded.
        holds = makeRoom(Math.ceil(reader.identity.size / 3));
        body = builder.result(reader.header.durationMs); chars = Math.ceil(tableBytes(body) / 3) * 4;
      }
      const finished = collected ? await finishStill(id, raw, reader, collected) : null, value = finished ? finished.value : saved;
      if (finished?.cleaned) tidied.add(key);
      if (body && holds && makeRoom(chars)) { tablesDone.set(key, { chars, body }); tableChars += chars; }
      return { value, body };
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
    const entry = await library.entry(id), raw = library.rawFile(entry), key = identityKey(entry.id, await fs.lstat(raw));
    const kept = tablesDone.get(key);
    if (kept) { tablesDone.delete(key); tablesDone.set(key, kept); return deliver(entry.id, key, kept.body); }
    if (!tablesPending.has(key)) {
      const work = tableQueue.then(async () => {
        let job = coldJob(entry.id, raw, key, entry.sha256);
        // A tile's read already under way cannot feed a table; its still is then found saved and only the table is built.
        if (job.started) { await job.result.catch(() => {}); job = coldJob(entry.id, raw, key, entry.sha256); }
        job.wantTable = true;
        return (await job.begin()).body;
      });
      tableQueue = work.catch(() => {});
      tablesPending.set(key, work);
      work.then(() => {}, () => {}).then(() => tablesPending.delete(key));
    }
    return deliver(entry.id, key, await tablesPending.get(key));
  }
  function release(build) { const hold = holds.get(build); if (hold) { clearTimeout(hold.timer); holds.delete(build); } }
  function deliver(id, key, table) {
    if (tableBytes(table) <= BATCH_BYTES) return { id, ...encodeFrameTable(table) };
    while (holds.size >= MAX_HOLDS) release(holds.keys().next().value);
    const build = randomUUID(), hold = { id, key, table, timer: null };
    hold.timer = setTimeout(() => holds.delete(build), HOLD_MS); hold.timer.unref();
    holds.set(build, hold);
    return { id, batched: { build, parts: tableParts(table, PART_BYTES), partBytes: PART_BYTES }, ...describeTable(table) };
  }
  // One part of a table a first answer described. It is cut from that answer's own build, and only while the take is still the file it was built from.
  async function skeletonPart(id, build, part) {
    const entry = await library.entry(id), hold = holds.get(build);
    if (!hold || hold.id !== entry.id || hold.key !== identityKey(entry.id, await fs.lstat(library.rawFile(entry)))) throw new LibraryError('Recording changed; reload', 409);
    const parts = tableParts(hold.table, PART_BYTES);
    if (!Number.isInteger(part) || part < 0 || part >= parts) throw new LibraryError('Unknown part of the recording', 400);
    hold.timer.refresh();
    const data = tablePart(hold.table, part, PART_BYTES);
    if (part === parts - 1) release(build);
    return { id: entry.id, build, part, data };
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
      const { raw, meta } = id ? library.current.paths(id) : {};
      if (id && capture.activeId !== id && !await fs.lstat(raw).catch(() => null) && !await fs.lstat(meta).catch(() => null)) { await removeVerifiedJournal(root, id, { raw, meta }).catch(() => {}); }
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
        if (action === 'skeleton' && method === 'POST') return body?.build === undefined ? await skeleton(body?.id) : await skeletonPart(body?.id, body.build, body.part);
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
    async close() { closed = true; for (const build of [...holds.keys()]) release(build); await Promise.all([capture.close(), playback?.close()]); },
  };
}
