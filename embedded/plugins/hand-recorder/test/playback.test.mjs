import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCaptureWriter } from '../capture-writer.mjs';
import { openRecording } from '../input-reader.mjs';
import { playbackNormalizer } from '../playback-normalize.mjs';
import { RecordingPlayback } from '../playback.mjs';
import { RecordingLibrary } from '../library.mjs';
import { track, event, scratch } from './storage-fixtures.mjs';
const apiFile = process.env.XRB_PLUGIN_API;
const target = { kind: 'hands', stateRecords: 1, supported: [{ kind: 'hands', schema: 'provider-hands-v1', mode: 'raw', enabled: true, available: true }] };
const rawTrack = () => ({ ...track(), capture: { stage: 'provider-publication', fidelity: 'provider-published' } });
const candidate = e => { const { clipSequence, ...record } = e; return record; };
const defer = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
for (const boundary of ['open', 'scan', 'adopt']) for (const action of ['seek', 'range']) {
  test(`superseded Play owns cleanup before ${action} during ${boundary} and a later Play can start`, { skip: !apiFile }, async t => {
    const api = await import(pathToFileURL(apiFile).href), home = await scratch(t), h = rawTrack();
    const writer = await createCaptureWriter(home, { tracks: [h] }); writer.enqueue(candidate(event(h)), 1); await writer.finish(100);
    const entered = defer(), resume = defer(), closing = defer(), closed = defer();
    let player, opens = 0, closes = 0, releases = 0, adopts = 0, state, blocked = false;
    const hold = async at => { if (!blocked && at === boundary) { blocked = true; entered.resolve(); await resume.promise; } };
    const library = new RecordingLibrary(home, { active: () => player?.activeId ?? null }), entry = (await library.list())[0];
    const capability = {
      async adopt(request) {
        state = { ...request, leaseId: `lease-${++adopts}`, timelineEpoch: 1, revision: 1, phase: 'reconstructing', paused: true, consumedSequence: 0, commandId: 0 };
        await hold('adopt'); return state;
      },
      state() { return state; },
      async send(request) { state = { ...state, revision: state.revision + 1, consumedSequence: request.deliverySequence }; return state; },
      async control(request) {
        if (request.action === 'release') releases++;
        state = { ...state, revision: state.revision + 1, commandId: request.commandId, phase: request.action === 'release' ? 'realtime' : 'paused' }; return state;
      },
    };
    player = new RecordingPlayback({ api, library, capability, currentTarget: () => ({ ...target, paused: true }),
      async openRecording(file) {
        const reader = await openRecording(file); opens++; await hold('open');
        return { ...reader,
          events(options) {
            const iterator = reader.events(options)[Symbol.asyncIterator]();
            return { [Symbol.asyncIterator]() { return this; }, async next() { await hold('scan'); return iterator.next(); }, return() { return iterator.return(); } };
          },
          async close() { closes++; if (closes === 1) { closing.resolve(); await closed.promise; } await reader.close(); },
        };
      },
    });
    t.after(async () => { resume.resolve(); closed.resolve(); await player.close(); });
    await player.dispatch('select', entry);
    const playing = player.dispatch('play', entry); await entered.promise;
    let edited = false;
    const edit = player.dispatch(action, { ...entry, ...(action === 'seek' ? { positionMs: 20 } : { in: .02, out: .08 }) }).then(value => { edited = true; return value; });
    resume.resolve(); await closing.promise; assert.equal(edited, false, 'next command must await the canceled preflight close');
    closed.resolve(); await Promise.all([playing, edit]);
    assert.equal(closes, 1); assert.equal(releases, boundary === 'adopt' ? 1 : 0);
    assert.equal(player.state().busy, false); assert.equal(player.state().metrics.readerOpen, false); assert.equal(player.activeId, null);
    assert.equal(player.state().positionMs, 20);
    const selected = player.state().selected;
    await player.dispatch('play', selected); assert.equal(opens, 2); assert.equal(adopts, boundary === 'adopt' ? 2 : 1);
    await player.dispatch('stop'); assert.equal(player.state().busy, false); assert.equal(closes, 2);
  });
}
test('settled playback stays busy until deferred range metadata is committed', async t => {
  const home = await scratch(t), h = rawTrack(), writer = await createCaptureWriter(home, { tracks: [h] });
  writer.enqueue(candidate(event(h)), 1); await writer.finish(100);
  const entered = defer(), resume = defer(); let player;
  const library = new RecordingLibrary(home, { active: () => player?.activeId ?? null }), entry = (await library.list())[0];
  const writeMeta = library.writeMeta.bind(library);
  library.writeMeta = async (...args) => { entered.resolve(); await resume.promise; return writeMeta(...args); };
  const completed = { leaseId: 'settled', revision: 1, phase: 'realtime', positionMs: 40, inMs: 20, outMs: 40, paused: true };
  player = new RecordingPlayback({ library, capability: { state: () => completed }, currentTarget: () => ({ ...target, paused: true }) });
  clearInterval(player.timer);
  t.after(async () => { resume.resolve(); await player.close(); });
  player.selected = { ...entry, in: .02, out: .04 }; player.rangeDraft = { in: .02, out: .04 }; player.lease = completed;
  player.observe(); await entered.promise;
  assert.equal(player.state().metrics.readerOpen, false);
  assert.equal(player.state().busy, true, 'verified input cleanup is not completion of the metadata write');
  assert.equal((await library.entry(entry.id)).in, 0, 'write is deliberately blocked, without a timing assumption');
  resume.resolve(); await player.commands;
  assert.equal(player.state().busy, false); assert.equal(player.state().positionMs, 40);
  const saved = await library.entry(entry.id);
  assert.equal(saved.in, .02); assert.equal(saved.out, .04); assert.equal(player.state().selected.revision, saved.revision);
});
test('actual capture writer and sole reader bridge full 255-hand signed-zero publication and ordered state without rewriting', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), home = await scratch(t), h = rawTrack(), writer = await createCaptureWriter(home, { tracks: [h] });
  const first = event(h), vector = [-0,.125,-.25];
  first.data.sample.frame.hands = Array.from({ length: 255 }, (_, id) => ({ id, handedness: 0, grabbing: false, pinch: [false,false,false,false], keypoints: Array.from({ length: 21 }, () => vector), scores: Array(21).fill(.5), pinchPositions: Array.from({ length: 4 }, () => vector), grabPosition: vector, palm: Array.from({ length: 4 }, () => vector) }));
  assert.ok(writer.enqueue(candidate(first), 1));
  const metadata = event(h, 0, 2, 2, { type: 'checkpoint', state: { known: false } }); metadata.origin = 'boundary'; assert.ok(writer.enqueue(candidate(metadata), 2));
  const entry = await writer.finish(100), reader = await openRecording(path.join(home, 'recordings', writer.id + '.json')); t.after(() => reader.close());
  assert.equal(entry.duration * 1000, reader.header.durationMs); const bridge = playbackNormalizer(api, reader, target), normalized = [];
  for await (const record of reader.events()) normalized.push(bridge.event(record));
  assert.deepEqual(normalized.map(e => e.clipSequence), [1,2]); assert.equal(normalized[0].data.frame.hands.length, 255);
  assert.ok(Object.is(normalized[0].data.frame.hands[254].keypoints[20][0], -0)); assert.equal(normalized[1].data.type, 'state'); assert.equal(normalized[1].origin, 'boundary');
  assert.equal(bridge.tracks[0].source.epoch, 'source-1'); assert.equal(bridge.tracks[0].source.trackEpoch, 'track-1'); assert.deepEqual(bridge.tracks[0].clock.mappings, h.clock.mappings); assert.equal(reader.stats.maxDecodedPayloads, 2);
});
test('writer-finalized incomplete prefix retains verified frontier and larger supported state/budgets fail before adoption', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), home = await scratch(t), h = rawTrack(), writer = await createCaptureWriter(home, { tracks: [h] });
  writer.enqueue(candidate(event(h)), 1); await writer.advanceWatermark(100); assert.equal(writer.enqueue(candidate(event(h,50,2)),2), false); await writer.finish(1000);
  const reader = await openRecording(path.join(home, 'recordings', writer.id + '.json')); t.after(() => reader.close());
  const bridge = playbackNormalizer(api, reader, target); assert.equal(reader.header.complete, false); assert.equal(reader.header.durationMs, 50); assert.equal(reader.header.integrity.reason, 'late-event');
  for await (const e of reader.events()) assert.ok(bridge.event(e).offsetMs < reader.header.integrity.endMs);
  assert.throws(() => playbackNormalizer(api, reader, { ...target, stateRecords: undefined }), /state\/budget/);
  assert.throws(() => playbackNormalizer(api, { tracks: [{ ...h, clock: { ...h.clock, mappings: Array.from({ length: 128 }, (_, segment) => ({ ...h.clock.mappings[0], segment })) } }] }, target), /input-bound/);
});
