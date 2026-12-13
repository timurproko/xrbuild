// The single contained-file reader consumed by capture validation and playback scheduling.
import fs from 'node:fs/promises';
import path from 'node:path';
import { validateHeader, validateSample } from './format.mjs';
import { INPUT_LIMITS, demand, owned, progress, validateInputHeader, validateTrack, validateEvent, v2Track } from './input-format.mjs';
import { JSONCursor, regular, same, hashHandle } from './input-json.mjs';
export async function openRecording(file) {
  const absolute = path.resolve(file), stat = await regular(absolute), handle = await fs.open(absolute, 'r');
  try {
    demand(same(stat, await handle.stat()), 'Recording changed during open');
    const cursor = new JSONCursor(handle, 0, stat.size), header = {}, streams = []; let samples = null;
    await cursor.object(async key => {
      if (key === 'tracks') {
        await cursor.array(async () => {
          demand(streams.length < INPUT_LIMITS.tracks, 'Track count exceeds bound'); const descriptor = {}; let span = null;
          await cursor.object(async k => {
            if (k === 'events') { const start = cursor.at; let n = 0; await cursor.array(async () => { demand(++n <= INPUT_LIMITS.events, 'Event count exceeds bound'); await cursor.value(); }); span = { start, end: cursor.at }; }
            else { demand(Object.keys(descriptor).length < 10, 'Unknown track field'); descriptor[k] = (await cursor.value(INPUT_LIMITS.descriptorBytes)).value; }
          });
          demand(span); validateTrack(descriptor); demand(!streams.some(s => s.track.trackId === descriptor.trackId), 'Duplicate track ID');
          streams.push({ track: owned(descriptor), ...span, checkpoints: [], index: [] });
        });
      } else if (key === 'samples') {
        const start = cursor.at; let count = 0; await cursor.array(async () => { demand(++count <= INPUT_LIMITS.events); await cursor.value(); }); samples = { start, end: cursor.at };
      } else { demand(Object.keys(header).length < 24); header[key] = (await cursor.value(INPUT_LIMITS.descriptorBytes)).value; }
    });
    await cursor.space(); demand(cursor.at === stat.size, 'Trailing recording bytes');
    const legacy = header.kind === 'xrbuild-hand-session';
    if (legacy) { demand(samples && streams.length === 0); validateHeader(header); streams.push({ track: owned(v2Track(header)), ...samples, checkpoints: [], index: [] }); }
    else { demand(!samples); validateInputHeader(header); demand(streams.length > 0, 'No typed tracks'); }
    let total = 0, indexCount = 0, firstCapture = null, lastCapture = null;
    const readStream = async function* (stream, indexing = false) {
      const c = new JSONCursor(handle, stream.start, stream.end), p = progress(); let number = 0;
      await c.take('['); await c.space();
      while (await c.peek() !== 93) {
        const at = c.at, item = await c.value(stream.track.bounds.eventBytes); let event = item.value;
        if (legacy) {
          validateSample(event, p.sample);
          if (firstCapture === null) { firstCapture = event.captureTimeMs; stream.track = owned({ ...stream.track, clock: { ...stream.track.clock, mappings: [{ ...stream.track.clock.mappings[0], sourceOriginMs: firstCapture }] } }); }
          lastCapture = event.captureTimeMs;
          event = { trackId: stream.track.trackId, trackSequence: number + 1, clipSequence: number + 1, offsetMs: event.captureTimeMs - firstCapture, sourceSequence: event.sequence, clocks: { captureMs: event.captureTimeMs, publishMs: event.publishTimeMs, arrivalMs: null }, uncertaintyMs: null, origin: 'physical', data: { type: 'publication', sample: event } };
        }
        validateEvent(stream.track, event, p, legacy ? Infinity : header.durationMs);
        if (indexing) {
          demand(++total <= INPUT_LIMITS.events, 'Aggregate event count exceeds bound');
          if (number % 128 === 0 || event.data.type === 'checkpoint') { demand(++indexCount <= INPUT_LIMITS.indexEntries, 'Sparse index exceeds bound'); stream.index.push({ at, offsetMs: event.offsetMs, clipSequence: event.clipSequence, ordinal: number }); }
          if (event.data.type === 'checkpoint') stream.checkpoints.push({ at, offsetMs: event.offsetMs });
        }
        number++; yield { at, end: item.end, event };
        await c.space(); const delimiter = await c.peek(); if (delimiter === 93) break; await c.take(','); await c.space(); demand(await c.peek() !== 93, 'Trailing array comma');
      }
      await c.take(']');
    };
    for (const stream of streams) for await (const ignored of readStream(stream, true)) { void ignored; }
    if (legacy) {
      demand(total > 0, 'Recording has no usable samples'); const durationMs = Math.max(0.001, lastCapture - firstCapture + 0.001); demand(durationMs <= 600000);
      Object.assign(header, { normalizedDurationMs: durationMs });
    }
    const assertPinned = async () => { demand(same(stat, await handle.stat()) && same(stat, await regular(absolute)), 'Recording changed while pinned'); };
    let closed = false, iterating = false, timing = Object.freeze({});
    const merged = async function* ({ trackIds = streams.map(s => s.track.trackId), fromMs = 0, toMs = legacy ? header.normalizedDurationMs : header.durationMs } = {}) {
      demand(!closed && !iterating, 'Reader is closed or already iterating'); demand(Array.isArray(trackIds) && new Set(trackIds).size === trackIds.length && trackIds.every(id => streams.some(s => s.track.trackId === id))); demand(Number.isFinite(fromMs) && Number.isFinite(toMs) && fromMs >= 0 && toMs >= fromMs);
      iterating = true;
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
          s.head = { start: item.start, end: item.end, offsetMs, clipSequence };
        };
        for (const s of cursors) await advance(s);
        let lastOffset = -1, lastClip = 0;
        for (;;) {
          cursors.sort((a,b) => !a.head ? 1 : !b.head ? -1 : a.head.offsetMs - b.head.offsetMs || a.head.clipSequence - b.head.clipSequence);
          const s = cursors[0]; if (!s?.head) break; const front = s.head;
          demand(front.offsetMs >= lastOffset && front.clipSequence > lastClip, 'Invalid global clip order'); lastOffset = front.offsetMs; lastClip = front.clipSequence;
          if (front.offsetMs >= toMs) break;
          if (front.offsetMs >= fromMs) {
            await assertPinned(); let event = (await new JSONCursor(handle, front.start, front.end).value(s.stream.track.bounds.eventBytes)).value;
            if (legacy) event = { trackId: s.stream.track.trackId, trackSequence: front.clipSequence, clipSequence: front.clipSequence, offsetMs: front.offsetMs, sourceSequence: event.sequence, clocks: { captureMs: event.captureTimeMs, publishMs: event.publishTimeMs, arrivalMs: null }, uncertaintyMs: null, origin: 'physical', data: { type: 'publication', sample: event } };
            // The current event and every other track's next head are timing only.
            // Consumers snapshot this before asking for the next merged record.
            timing = Object.freeze(Object.fromEntries(cursors.filter(c => c.head && c.head.offsetMs < toMs).map(c => [c.stream.track.trackId, c.head.offsetMs])));
            yield owned(event);
          }
          await advance(s);
        }
        await assertPinned();
      } finally { iterating = false; timing = Object.freeze({}); }
    };
    // Preflight the union as well as each track before offering playback any data.
    for await (const ignored of merged()) { void ignored; }
    const hash = await hashHandle(handle, stat.size); await assertPinned();
    return {
      header: owned(legacy ? { kind: 'xrbuild-input-session', version: 3, id: header.id, createdUtc: header.createdUtc ?? null, durationMs: header.normalizedDurationMs, complete: header.complete !== false, stopReason: header.stopReason ?? 'legacy-v2', integrity: { endMs: header.normalizedDurationMs, reason: header.complete === false ? 'legacy-partial' : null }, timeline: { clock: 'active-monotonic', pausedTime: 'excluded', latenessMs: 0 } } : header),
      tracks: Object.freeze(streams.map(s => s.track)), hash, stats: Object.freeze({ events: total, indexEntries: indexCount, maxDecodedPayloads: 2, frontierCount: streams.length }), events: merged,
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
