// The single contained-file reader consumed by capture validation and playback scheduling.
import fs from 'node:fs/promises';
import path from 'node:path';
import { validateHeader, validateSample } from './format.mjs';
import { INPUT_LIMITS, demand, owned, progress, validateInputHeader, validateTrack, validateEvent, v2Track } from './input-format.mjs';
import { createHash } from 'node:crypto';
import { JSONCursor, regular, same } from './input-json.mjs';
import { MAGIC } from './take-codec.mjs';
import { openBinaryTake } from './take-reader.mjs';
/**
 * `observe(track)`, when given, is called once per track and may return a function that then receives each of that
 * track's checked events (the same records `events()` yields) during this one pass, so a consumer can judge every event
 * without reading the file again. It must not throw: an error it throws is an error of the open, as a refused event is.
 */
export async function openRecording(file, { observe } = {}) {
  const absolute = path.resolve(file), stat = await regular(absolute), handle = await fs.open(absolute, 'r');
  try {
    demand(same(stat, await handle.stat()), 'Recording changed during open');
    // A binary take announces itself in its first bytes; every other file is read as JSON.
    const lead = Buffer.allocUnsafe(Math.min(65536, stat.size)), { bytesRead } = await handle.read(lead, 0, lead.length, 0), first = lead.subarray(0, bytesRead);
    if (first.length >= MAGIC.length && first.subarray(0, MAGIC.length).equals(MAGIC)) return await openBinaryTake({ absolute, stat, handle, observe, lead: first });
    // One forward pass reads each 64 KB block once: it parses the structure, validates and indexes each event as it
    // goes, and hashes the same bytes. Only a file whose header or track descriptor comes after its events needs a
    // second read of those events, because they cannot be checked before the header they are checked against is known.
    const hasher = createHash('sha256'), cursor = new JSONCursor(handle, 0, stat.size, { hash: hasher }), header = {}, streams = []; cursor.prime(first); let samples = null, samplesStream = null;
    let total = 0, indexCount = 0, firstCapture = null, lastCapture = null;
    const legacyFile = () => header.kind === 'xrbuild-hand-session';
    const consume = (stream, item) => {
      const legacy = legacyFile(), at = item.start; let event = item.value;
      if (item.end - at > stream.track.bounds.eventBytes) throw new Error('JSON value exceeds bound');
      if (legacy) {
        validateSample(event, stream.p.sample);
        if (firstCapture === null) { firstCapture = event.captureTimeMs; stream.track = owned({ ...stream.track, clock: { ...stream.track.clock, mappings: [{ ...stream.track.clock.mappings[0], sourceOriginMs: firstCapture }] } }); }
        lastCapture = event.captureTimeMs;
        event = { trackId: stream.track.trackId, trackSequence: stream.number + 1, clipSequence: stream.number + 1, offsetMs: event.captureTimeMs - firstCapture, sourceSequence: event.sequence, clocks: { captureMs: event.captureTimeMs, publishMs: event.publishTimeMs, arrivalMs: null }, uncertaintyMs: null, origin: 'physical', data: { type: 'publication', sample: event } };
      }
      validateEvent(stream.track, event, stream.p, legacy ? Infinity : header.durationMs, true);
      if (observe) { if (stream.watch === undefined) stream.watch = observe(stream.track) ?? null; stream.watch?.(event); }
      demand(++total <= INPUT_LIMITS.events, 'Aggregate event count exceeds bound');
      if (stream.number % 128 === 0 || event.data.type === 'checkpoint') { demand(++indexCount <= INPUT_LIMITS.indexEntries, 'Sparse index exceeds bound'); stream.index.push({ at, offsetMs: event.offsetMs, clipSequence: event.clipSequence, ordinal: stream.number }); }
      if (event.data.type === 'checkpoint') stream.checkpoints.push({ at, offsetMs: event.offsetMs });
      stream.order.push(event.offsetMs, event.clipSequence); stream.number++;
    };
    // An error in an event is held until the structure and header are judged, so refusals keep their order.
    const visitEvent = (stream, item) => { if (stream.held) return; try { consume(stream, item); } catch (error) { if (error?.abandon) throw error; stream.held = error; } };
    const events = async (stream, limit) => {
      const start = cursor.at; let n = 0;
      await cursor.array(async () => { demand(++n <= INPUT_LIMITS.events, limit); const item = await cursor.value(); if (stream.inline) visitEvent(stream, item); });
      return { start, end: cursor.at };
    };
    const make = track => ({ track, watch: undefined, start: 0, end: 0, checkpoints: [], index: [], p: progress(), number: 0, order: [], held: null, inline: false });
    await cursor.object(async key => {
      if (key === 'tracks') {
        await cursor.array(async () => {
          demand(streams.length < INPUT_LIMITS.tracks, 'Track count exceeds bound'); const descriptor = {}; let stream = null;
          await cursor.object(async k => {
            if (k === 'events') {
              try { validateInputHeader(header); validateTrack(descriptor); stream = make(owned(descriptor)); stream.inline = true; } catch { stream = make(null); }
              Object.assign(stream, await events(stream, 'Event count exceeds bound'));
            }
            else { demand(Object.keys(descriptor).length < 10, 'Unknown track field'); descriptor[k] = (await cursor.value(INPUT_LIMITS.descriptorBytes)).value; }
          });
          demand(stream); validateTrack(descriptor); demand(!streams.some(s => s.track?.trackId === descriptor.trackId), 'Duplicate track ID');
          if (!stream.inline) stream.track = owned(descriptor);
          streams.push(stream);
        });
      } else if (key === 'samples') {
        samplesStream = make(null);
        try { validateHeader(header); samplesStream.track = owned(v2Track(header)); samplesStream.inline = legacyFile(); } catch { /* judged below, in the original order */ }
        samples = await events(samplesStream, undefined);
        Object.assign(samplesStream, samples);
      } else { demand(Object.keys(header).length < 24); header[key] = (await cursor.value(INPUT_LIMITS.descriptorBytes)).value; }
    });
    await cursor.space(); demand(cursor.at === stat.size, 'Trailing recording bytes');
    const legacy = legacyFile();
    // An inline pass already set this track's clock origin from the first capture; only a deferred pass starts from the header's track.
    if (legacy) { demand(samples && streams.length === 0); validateHeader(header); if (!samplesStream.inline) samplesStream.track = owned(v2Track(header)); streams.push(samplesStream); }
    else { demand(!samples); validateInputHeader(header); demand(streams.length > 0, 'No typed tracks'); }
    const readStream = async function* (stream) {
      const c = new JSONCursor(handle, stream.start, stream.end);
      await c.take('['); await c.space();
      while (await c.peek() !== 93) {
        yield await c.value(stream.track.bounds.eventBytes);
        await c.space(); const delimiter = await c.peek(); if (delimiter === 93) break; await c.take(','); await c.space(); demand(await c.peek() !== 93, 'Trailing array comma');
      }
      await c.take(']');
    };
    for (const stream of streams) {
      if (stream.held) throw stream.held;
      if (!stream.inline) { stream.p = progress(); stream.number = 0; stream.watch = undefined; stream.index = []; stream.checkpoints = []; stream.order = []; for await (const item of readStream(stream)) consume(stream, item); }
    }
    if (legacy) {
      demand(total > 0, 'Recording has no usable samples'); const durationMs = Math.max(0.001, lastCapture - firstCapture + 0.001); demand(durationMs <= 600000);
      Object.assign(header, { normalizedDurationMs: durationMs });
    }
    // The union must be in global clip order as well as each track in its own, before playback is offered any data.
    {
      const heads = streams.map(() => 0); let lastOffset = -1, lastClip = 0;
      for (;;) {
        let pick = -1;
        for (let i = 0; i < streams.length; i++) {
          const order = streams[i].order, at = heads[i] * 2; if (at >= order.length) continue;
          if (pick < 0) { pick = i; continue; }
          const best = streams[pick].order, bestAt = heads[pick] * 2;
          if (order[at] < best[bestAt] || order[at] === best[bestAt] && order[at + 1] < best[bestAt + 1]) pick = i;
        }
        if (pick < 0) break; const order = streams[pick].order, at = heads[pick]++ * 2;
        demand(order[at] >= lastOffset && order[at + 1] > lastClip, 'Invalid global clip order'); lastOffset = order[at]; lastClip = order[at + 1];
      }
    }
    for (const stream of streams) stream.order = null;
    demand(cursor.hashed === stat.size, 'Recording changed during hash'); const hash = hasher.digest('hex');
    const assertOpen = async () => demand(same(stat, await handle.stat()), 'Recording changed while pinned');
    const assertPinned = async () => { await assertOpen(); demand(same(stat, await regular(absolute)), 'Recording changed while pinned'); };
    // Between events the handle is checked every time, so bytes are never yielded from a file edited in place. The path
    // check walks every parent directory and guards only against replacement, which leaves the open handle's bytes
    // untouched, so it runs at most every 50 ms; each iteration still begins and ends with the full check.
    let closed = false, iterating = false, timing = Object.freeze({}), pinnedAt = 0;
    const assertPinnedSoon = async () => { await assertOpen(); const now = performance.now(); if (now - pinnedAt < 50) return; demand(same(stat, await regular(absolute)), 'Recording changed while pinned'); pinnedAt = performance.now(); };
    const merged = async function* ({ trackIds = streams.map(s => s.track.trackId), fromMs = 0, toMs = legacy ? header.normalizedDurationMs : header.durationMs } = {}) {
      demand(!closed && !iterating, 'Reader is closed or already iterating'); demand(Array.isArray(trackIds) && new Set(trackIds).size === trackIds.length && trackIds.every(id => streams.some(s => s.track.trackId === id))); demand(Number.isFinite(fromMs) && Number.isFinite(toMs) && fromMs >= 0 && toMs >= fromMs);
      iterating = true; let finished = false;
      try {
        await assertPinned();
        // Frontiers retain only timing and disk spans, never a payload per track.
        const cursors = streams.filter(s => trackIds.includes(s.track.trackId)).map(s => {
          // Start strictly before the requested offset so an index inside an equal-time
          // group cannot discard its earlier events. Preflight already checked history.
          let low=0, high=s.index.length;
          while(low<high){const mid=(low+high)>>>1;if(s.index[mid].offsetMs<fromMs)low=mid+1;else high=mid;}
          const entry=s.index[Math.max(0,low-1)];
          return { stream: s, cursor: new JSONCursor(handle, entry?.at??s.start, s.end), indexed: !!entry, number: entry?.ordinal??0, first: true, end: false, head: null };
        });
        const advance = async s => {
          if (s.first) { if(!s.indexed)await s.cursor.take('['); s.first = false; } else { await s.cursor.space(); if (await s.cursor.peek() !== 93) await s.cursor.take(','); }
          await s.cursor.space(); if (await s.cursor.peek() === 93) { s.end = true; s.head = null; return; }
          const item = await s.cursor.value(s.stream.track.bounds.eventBytes); const e = item.value;
          const offsetMs = legacy ? e.captureTimeMs - firstCapture : e.offsetMs;
          const clipSequence = legacy ? ++s.number : e.clipSequence;
          s.head = { start: item.start, end: item.end, offsetMs, clipSequence, value: cursors.length === 1 ? e : null };
        };
        for (const s of cursors) await advance(s);
        let lastOffset = -1, lastClip = 0;
        for (;;) {
          cursors.sort((a,b) => !a.head ? 1 : !b.head ? -1 : a.head.offsetMs - b.head.offsetMs || a.head.clipSequence - b.head.clipSequence);
          const s = cursors[0]; if (!s?.head) break; const front = s.head;
          demand(front.offsetMs >= lastOffset && front.clipSequence > lastClip, 'Invalid global clip order'); lastOffset = front.offsetMs; lastClip = front.clipSequence;
          if (front.offsetMs >= toMs) break;
          if (front.offsetMs >= fromMs) {
            let event = front.value ?? (await new JSONCursor(handle, front.start, front.end).value(s.stream.track.bounds.eventBytes)).value;
            // After the last read of this event's bytes and before they are yielded, so an edit in between is never passed on.
            await assertPinnedSoon();
            if (legacy) event = { trackId: s.stream.track.trackId, trackSequence: front.clipSequence, clipSequence: front.clipSequence, offsetMs: front.offsetMs, sourceSequence: event.sequence, clocks: { captureMs: event.captureTimeMs, publishMs: event.publishTimeMs, arrivalMs: null }, uncertaintyMs: null, origin: 'physical', data: { type: 'publication', sample: event } };
            // The current event and every other track's next head are timing only.
            // Consumers snapshot this before asking for the next merged record.
            timing = Object.freeze(Object.fromEntries(cursors.filter(c => c.head && c.head.offsetMs < toMs).map(c => [c.stream.track.trackId, c.head.offsetMs])));
            yield owned(event);
          }
          await advance(s);
        }
        await assertPinned(); finished = true;
      } catch (error) { finished = true; throw error; }
      finally {
        iterating = false; timing = Object.freeze({});
        // A consumer that stops early (playback's first-event peek) must still learn that the file changed under it.
        if (!finished) await assertPinned();
      }
    };
    await assertPinned();
    return {
      header: owned(legacy ? { kind: 'xrbuild-input-session', version: 3, id: header.id, createdUtc: header.createdUtc ?? null, durationMs: header.normalizedDurationMs, complete: header.complete !== false, stopReason: header.stopReason ?? 'legacy-v2', integrity: { endMs: header.normalizedDurationMs, reason: header.complete === false ? 'legacy-partial' : null }, timeline: { clock: 'active-monotonic', pausedTime: 'excluded', latenessMs: 0 } } : header),
      tracks: Object.freeze(streams.map(s => s.track)), hash, identity: Object.freeze({ dev: stat.dev, ino: stat.ino, size: stat.size, mtimeMs: stat.mtimeMs, ctimeMs: stat.ctimeMs }), stats: Object.freeze({ events: total, indexEntries: indexCount, maxDecodedPayloads: 2, frontierCount: streams.length }), events: merged,
      // Additive metadata for the sole active iterator; never payloads or another index.
      frontiers: () => timing,
      async checkpoint(trackId, positionMs) {
        demand(!closed && !iterating && Number.isFinite(positionMs) && positionMs >= 0); await assertPinned(); const s = streams.find(s => s.track.trackId === trackId); demand(s, 'Unknown track');
        const hit = s.checkpoints.filter(i => i.offsetMs <= positionMs).at(-1);
        if (!hit) return { offsetMs: 0, state: s.track.initialState };
        const event = (await new JSONCursor(handle, hit.at, s.end).value(s.track.bounds.eventBytes)).value;
        return owned({ offsetMs: event.offsetMs, state: event.data.state });
      },
      async close() { if (!closed) { demand(!iterating, 'Finish reader iteration before closing'); closed = true; await handle.close(); } },
    };
  } catch (error) { await handle.close(); throw error; }
}
