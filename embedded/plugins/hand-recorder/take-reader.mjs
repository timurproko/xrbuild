// Reads a binary take (`.xrtake`) through the interface `openRecording` gives every format. One forward pass reads each byte
// once: it hashes the file, checks every chunk's checksum, decodes and validates every event, and hands each to `observe`.
// Only chunk positions and the few checkpoint states are kept; `events()` decodes the chunks it needs again, which is
// milliseconds per second of take, so playback holds no more than two chunks' events at a time.
import { createHash } from 'node:crypto';
import { UUID } from './format.mjs';
import { INPUT_LIMITS, demand, label, progress, validateEvent, validateFrameEvent, validateInputHeader, validateTrack, owned } from './input-format.mjs';
import { regular, same, parseJSON } from './input-json.mjs';
import { MAGIC, CHUNK_TAG, INDEX_TAG, TIME_TAG, TIME_BYTES, SEAL_BYTES, CHUNK_HEADER, MAX_CHUNK_BYTES, MAX_CHUNK_EVENTS, MAX_CHUNK_PAYLOAD, HEAD_LIMIT, crc32, isSeal, decodeRecords, inflateChunk, freezeDeep } from './take-codec.mjs';

/** Forward reader of a file in blocks of at least 1 MB, each byte hashed once in order. It starts from the bytes already read. */
class Scanner {
  constructor(handle, size, hash, lead) { this.handle = handle; this.size = size; this.hash = hash; this.buf = lead; this.off = 0; this.filePos = lead.length; this.at = 0; this.last = lead.subarray(-SEAL_BYTES); hash.update(lead); }
  #seen(block) { this.hash.update(block); this.last = Buffer.concat([this.last, block]).subarray(-SEAL_BYTES); }
  async take(n) {
    if (this.at + n > this.size) return null;
    if (this.buf.length - this.off < n) {
      const want = Math.min(this.size - this.filePos, Math.max(n - (this.buf.length - this.off), 1 << 20)), block = Buffer.allocUnsafe(want);
      let got = 0; while (got < want) { const { bytesRead } = await this.handle.read(block, got, want - got, this.filePos + got); demand(bytesRead > 0, 'Recording changed during hash'); got += bytesRead; }
      this.#seen(block); this.filePos += want; this.buf = Buffer.concat([this.buf.subarray(this.off), block]); this.off = 0;
    }
    const out = this.buf.subarray(this.off, this.off + n); this.off += n; this.at += n; return out;
  }
  /** Reads and hashes whatever follows, so the digest always covers the whole file. */
  async finish() { while (this.filePos < this.size) { const block = Buffer.allocUnsafe(Math.min(1 << 20, this.size - this.filePos)), { bytesRead } = await this.handle.read(block, 0, block.length, this.filePos); demand(bytesRead > 0, 'Recording changed during hash'); this.#seen(block.subarray(0, bytesRead)); this.filePos += bytesRead; } }
}

/**
 * Whether a file that did not read as finished still ends with a finished file's footer: its seal, or, when the seal's own
 * bytes are damaged, the index its length points at. A cut-short file has neither, so only real damage is refused as damage.
 */
async function footerPresent(handle, size, last, chunkCount) {
  if (isSeal(last)) return true;
  const length = last.readUInt32LE(4), start = size - SEAL_BYTES - length - 12;
  if (length > INPUT_LIMITS.descriptorBytes + chunkCount * 512 + 65536 || start < MAGIC.length) return false;
  const frame = Buffer.alloc(12 + length); let got = 0;
  while (got < frame.length) { const { bytesRead } = await handle.read(frame, got, frame.length - got, start + got); if (bytesRead === 0) return false; got += bytesRead; }
  return frame.toString('latin1', 0, 4) === INDEX_TAG && frame.readUInt32LE(4) === length && crc32(frame.subarray(12)) === frame.readUInt32LE(8);
}

const MAX_CLIP_MS = 600 * 1000;
function checkedHead(head) {
  demand(head && Object.getPrototypeOf(head) === Object.prototype && head.format === 'xrbuild-input-take' && head.version === 4 && typeof head.id === 'string' && UUID.test(head.id) && label(head.createdUtc), 'Unsupported take header');
  demand(head.timeline && head.timeline.clock === 'active-monotonic' && head.timeline.pausedTime === 'excluded' && Number.isFinite(head.timeline.latenessMs) && head.timeline.latenessMs >= 0 && head.timeline.latenessMs <= 1000, 'Unsupported take header');
  demand(Array.isArray(head.tracks) && head.tracks.length > 0 && head.tracks.length <= INPUT_LIMITS.tracks, 'No typed tracks');
  const owner = head.owner; demand(owner && Number.isSafeInteger(owner.pid) && owner.pid > 0 && label(owner.startedAt) && label(owner.host), 'Unsupported take header');
  head.tracks.forEach(validateTrack); demand(new Set(head.tracks.map(t => t.trackId)).size === head.tracks.length, 'Duplicate track ID');
  return head;
}

export async function openBinaryTake({ absolute, stat, handle, observe, lead }) {
  demand(same(stat, await handle.stat()), 'Recording changed during open');
  const hasher = createHash('sha256'), scan = new Scanner(handle, stat.size, hasher, lead);
  demand((await scan.take(MAGIC.length))?.equals(MAGIC), 'Unsupported take file');
  const headLength = (await scan.take(4))?.readUInt32LE(0); demand(headLength > 0 && headLength <= HEAD_LIMIT, 'Take header exceeds its bound');
  const headBytes = await scan.take(headLength), headCrc = (await scan.take(4))?.readUInt32LE(0); demand(headBytes && crc32(headBytes) === headCrc, 'Take header checksum failure');
  const head = checkedHead(parseJSON(headBytes)), tracks = head.tracks.map(owned);
  const streams = tracks.map(track => ({ track, watch: undefined, p: progress(), checkpoints: [] })), chunks = [];
  let total = 0, lastOffset = -1, lastClip = 0, index = null, torn = false, indexCount = 0, frontier = 0, timeCount = 0;
  for (;;) {
    const tagBytes = await scan.take(4); if (!tagBytes) { torn = scan.at < stat.size; break; }
    const tag = tagBytes.toString('latin1');
    if (tag === INDEX_TAG) {
      const header = await scan.take(8); if (!header) { torn = true; break; }
      const length = header.readUInt32LE(0), crc = header.readUInt32LE(4); demand(length <= INPUT_LIMITS.descriptorBytes + chunks.length * 512 + 65536, 'Take index exceeds its bound');
      // A footer that is all there and ends the file is the finished file's; any damage in it is damage, never a shorter take.
      const frameEnd = scan.at + length + SEAL_BYTES; if (frameEnd > stat.size) { torn = true; break; }
      const json = await scan.take(length), seal = await scan.take(SEAL_BYTES);
      if (crc32(json) !== crc || !isSeal(seal) || seal.readUInt32LE(4) !== length) { demand(frameEnd !== stat.size, 'Sealed take is damaged'); torn = true; break; }
      demand(frameEnd === stat.size, 'Trailing recording bytes'); index = parseJSON(json); break;
    }
    if (tag === TIME_TAG) {
      const body = await scan.take(TIME_BYTES - 4); if (!body) { torn = true; break; }
      const ms = body.readDoubleLE(0); if (crc32(body.subarray(0, 8)) !== body.readUInt32LE(8) || !Number.isFinite(ms) || ms <= frontier || ms > MAX_CLIP_MS) { torn = true; break; }
      demand(++timeCount <= INPUT_LIMITS.indexEntries, 'Take timeline frames exceed their bound'); frontier = ms; continue;
    }
    if (tag !== CHUNK_TAG) { torn = true; break; }
    const header = await scan.take(CHUNK_HEADER - 4); if (!header) { torn = true; break; }
    const meta = { compressed: header.readUInt32LE(0), raw: header.readUInt32LE(4), events: header.readUInt32LE(8), crc: header.readUInt32LE(12) };
    demand(meta.raw > 0 && meta.raw <= MAX_CHUNK_BYTES && meta.compressed <= MAX_CHUNK_PAYLOAD && meta.events > 0 && meta.events <= MAX_CHUNK_EVENTS && meta.events <= meta.raw / 2 && meta.events <= INPUT_LIMITS.events - total, 'Take chunk exceeds its bound');
    demand(++indexCount <= INPUT_LIMITS.indexEntries, 'Sparse index exceeds bound');
    const payload = await scan.take(meta.compressed); if (!payload) { torn = true; break; }
    let inflated; try { inflated = inflateChunk(payload, meta); } catch { torn = true; break; }
    const { events, trackAt, kindAt } = decodeRecords(inflated, tracks, meta.events);
    const entry = { at: scan.at - CHUNK_HEADER - meta.compressed, ...meta, firstMs: events[0].offsetMs, lastMs: events.at(-1).offsetMs, firstClip: events[0].clipSequence, lastClip: events.at(-1).clipSequence, trackFirst: tracks.map(() => null) };
    for (let i = 0; i < events.length; i++) {
      const event = events[i], stream = streams[trackAt[i]];
      demand(event.trackId === stream.track.trackId, 'Malformed take record');
      if (kindAt[i] !== 0) validateFrameEvent(stream.track, event, stream.p); else validateEvent(stream.track, event, stream.p, Infinity);
      demand(event.offsetMs >= lastOffset && event.clipSequence > lastClip, 'Invalid global clip order'); lastOffset = event.offsetMs; lastClip = event.clipSequence;
      if (stream.watch === undefined) stream.watch = observe?.(stream.track) ?? null; stream.watch?.(event);
      if (event.data.type === 'checkpoint') { demand(++indexCount <= INPUT_LIMITS.indexEntries, 'Sparse index exceeds bound'); stream.checkpoints.push({ offsetMs: event.offsetMs, chunk: chunks.length, ordinal: i }); }
      if (entry.trackFirst[trackAt[i]] === null) entry.trackFirst[trackAt[i]] = event.offsetMs;
    }
    total += meta.events; chunks.push(entry);
  }
  await scan.finish(); demand(scan.filePos === stat.size, 'Recording changed during hash'); const hash = hasher.digest('hex');
  // Only a file that lacks the seal was cut short; damage in a sealed file is never read as a shorter take.
  if (!index) { demand(!await footerPresent(handle, stat.size, scan.last, chunks.length), 'Sealed take is damaged'); demand(torn || scan.at === stat.size, 'Malformed take'); demand(chunks.length > 0 && total > 0 || frontier > 0, 'No usable recording prefix'); }
  else demand(!torn, 'Take is cut short');
  let final;
  if (index) {
    demand(index && Array.isArray(index.chunks) && index.chunks.length === chunks.length && index.events === total && index.final && typeof index.final === 'object', 'Take index does not match its chunks');
    index.chunks.forEach((entry, i) => demand(['at', 'compressed', 'raw', 'events', 'firstMs', 'lastMs', 'firstClip', 'lastClip'].every(k => entry[k] === chunks[i][k]), 'Take index does not match its chunks'));
    final = index.final;
  } else { const end = Math.max(lastOffset + 0.001, frontier); final = { durationMs: end, complete: false, stopReason: 'interrupted', integrity: { endMs: end, reason: 'recovered-prefix' } }; }
  const header = { kind: 'xrbuild-input-session', version: 3, id: head.id, createdUtc: head.createdUtc, durationMs: final.durationMs, complete: final.complete, stopReason: final.stopReason, integrity: final.integrity, timeline: head.timeline };
  validateInputHeader(header); demand(lastOffset < header.durationMs, 'Events exceed the recording duration');

  // For a track and a chunk, the next later chunk that holds the track's events, so a sparse track never scans the chunks ahead.
  const after = tracks.length > 1 ? tracks.map((_, k) => { const next = new Int32Array(chunks.length).fill(-1); let running = -1; for (let c = chunks.length - 1; c >= 0; c--) { next[c] = running; if (chunks[c].trackFirst[k] !== null) running = c; } return next; }) : null;
  const assertOpen = async () => demand(same(stat, await handle.stat()), 'Recording changed while pinned');
  const assertPinned = async () => { await assertOpen(); demand(same(stat, await regular(absolute)), 'Recording changed while pinned'); };
  let closed = false, iterating = false, timing = Object.freeze({}), pinnedAt = 0;
  const assertPinnedSoon = async () => { await assertOpen(); const now = performance.now(); if (now - pinnedAt < 50) return; demand(same(stat, await regular(absolute)), 'Recording changed while pinned'); pinnedAt = performance.now(); };
  const cache = new Map();
  const load = async number => {
    const hit = cache.get(number); if (hit) { cache.delete(number); cache.set(number, hit); return hit; }
    const entry = chunks[number], payload = Buffer.allocUnsafe(entry.compressed); let got = 0;
    while (got < payload.length) { const { bytesRead } = await handle.read(payload, got, payload.length - got, entry.at + CHUNK_HEADER + got); demand(bytesRead > 0, 'Truncated recording'); got += bytesRead; }
    const { events, trackAt } = decodeRecords(inflateChunk(payload, entry), tracks, entry.events), next = tracks.map(() => null);
    if (tracks.length > 1) { for (let t = 0; t < tracks.length; t++) { next[t] = new Int32Array(events.length); } const running = new Int32Array(tracks.length).fill(-1); for (let i = events.length - 1; i >= 0; i--) { for (let t = 0; t < tracks.length; t++) next[t][i] = running[t]; running[trackAt[i]] = i; } }
    const decoded = { events, trackAt, next }; cache.set(number, decoded); while (cache.size > 2) cache.delete(cache.keys().next().value); return decoded;
  };
  const merged = async function* ({ trackIds = tracks.map(t => t.trackId), fromMs = 0, toMs = header.durationMs } = {}) {
    demand(!closed && !iterating, 'Reader is closed or already iterating'); demand(Array.isArray(trackIds) && new Set(trackIds).size === trackIds.length && trackIds.every(id => tracks.some(t => t.trackId === id))); demand(Number.isFinite(fromMs) && Number.isFinite(toMs) && fromMs >= 0 && toMs >= fromMs);
    iterating = true; let finished = false;
    try {
      await assertPinned();
      const wanted = tracks.map(t => trackIds.includes(t.trackId));
      let low = 0, high = chunks.length; while (low < high) { const mid = (low + high) >>> 1; if (chunks[mid].lastMs < fromMs) low = mid + 1; else high = mid; }
      for (let number = low; number < chunks.length; number++) {
        if (chunks[number].firstMs >= toMs) break;
        const { events, trackAt, next } = await load(number);
        for (let i = 0; i < events.length; i++) {
          const event = events[i], t = trackAt[i];
          if (event.offsetMs >= toMs) { finished = true; await assertPinned(); return; }
          if (!wanted[t] || event.offsetMs < fromMs) continue;
          await assertPinnedSoon();
          const heads = {};
          for (let k = 0; k < tracks.length; k++) {
            if (!wanted[k]) continue;
            let head = null;
            if (k === t) head = event.offsetMs; else if (next[k] && next[k][i] >= 0) head = events[next[k][i]].offsetMs; else if (after[k][number] >= 0) head = chunks[after[k][number]].trackFirst[k];
            if (head !== null && head < toMs) heads[tracks[k].trackId] = head;
          }
          timing = Object.freeze(heads);
          yield freezeDeep(event);
        }
      }
      await assertPinned(); finished = true;
    } catch (error) { finished = true; throw error; }
    finally { iterating = false; timing = Object.freeze({}); if (!finished) await assertPinned(); }
  };
  await assertPinned();
  return {
    origin: owned({ owner: head.owner, platform: head.platform ?? null, name: index?.final?.name ?? null }), header: owned(header), tracks: Object.freeze(tracks), hash, identity: Object.freeze({ dev: stat.dev, ino: stat.ino, size: stat.size, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs }),
    stats: Object.freeze({ events: total, indexEntries: chunks.length, maxDecodedPayloads: 2, frontierCount: tracks.length, sealed: index !== null }), events: merged, frontiers: () => timing,
    async checkpoint(trackId, positionMs) {
      demand(!closed && !iterating && Number.isFinite(positionMs) && positionMs >= 0); await assertPinned(); const s = streams.find(s => s.track.trackId === trackId); demand(s, 'Unknown track');
      const hit = s.checkpoints.filter(i => i.offsetMs <= positionMs).at(-1);
      if (!hit) return { offsetMs: 0, state: s.track.initialState };
      const state = (await load(hit.chunk)).events[hit.ordinal].data.state; await assertPinned();
      return owned({ offsetMs: hit.offsetMs, state });
    },
    async close() { if (!closed) { demand(!iterating, 'Finish reader iteration before closing'); closed = true; cache.clear(); await handle.close(); } },
  };
}
