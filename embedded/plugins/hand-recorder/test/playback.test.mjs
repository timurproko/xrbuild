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
test('released playback stays busy until its range metadata has committed', async t => {
  const entered = defer(), commit = defer(), selected = { id: 'fixture', revision: 'before', in: 0, out: .1 };
  const released = { phase: 'realtime', revision: 1, positionMs: 40 };
  const player = new RecordingPlayback({
    library: { async edit(action, value) { assert.equal(action, 'range'); entered.resolve(); await commit.promise; return { ...selected, ...value, revision: 'after' }; } },
    capability: { state: () => released }, currentTarget: () => ({ paused: true }),
  });
  t.after(async () => { commit.resolve(); await player.close(); });
  player.selected = selected; player.rangeDraft = { in: .02, out: .04 }; player.lease = released;
  player.observe(); await entered.promise;
  assert.equal(player.activeId, null, 'the input/file pin clears before the metadata edit');
  assert.equal(player.state().busy, true, 'the outstanding metadata edit still owns the operation');
  commit.resolve(); await player.commands;
  assert.equal(player.state().busy, false);
  assert.deepEqual([player.state().selected.in, player.state().selected.out], [.02, .04]);
});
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
// Intent: XR2-1121 part player-reader, the captain's "Play starts replay within 0.5 s": the first Play judges its events during the
// one pass that opens the take, and a take already judged for the same file and target is not judged again.
test('the first Play of a take judges its events in the open\'s own pass, and a repeat Play on the same file does not judge them again', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), home = await scratch(t), h = rawTrack();
  const writer = await createCaptureWriter(home, { tracks: [h] });
  for (let i = 0; i < 20; i++) writer.enqueue(candidate(event(h, i * 5, i + 1, i + 1)), i + 1);
  await writer.finish(100);
  let state, player, adopts = 0, passes = 0, observed = 0, passesAtAdopt = [];
  const library = new RecordingLibrary(home, { active: () => player?.activeId ?? null }), entry = (await library.list())[0];
  const capability = {
    async adopt(request) { passesAtAdopt.push(passes); state = { ...request, leaseId: `lease-${++adopts}`, timelineEpoch: 1, revision: 1, phase: 'reconstructing', paused: true, consumedSequence: 0, commandId: 0 }; return state; },
    state() { return state; },
    async send(request) { state = { ...state, revision: state.revision + 1, consumedSequence: request.deliverySequence }; return state; },
    async control(request) { state = { ...state, revision: state.revision + 1, commandId: request.commandId, phase: request.action === 'release' ? 'realtime' : 'paused' }; return state; },
  };
  player = new RecordingPlayback({ api, library, capability, currentTarget: () => ({ ...target, paused: true }),
    async openRecording(file, options) {
      const reader = await openRecording(file, options && { observe: track => { const watch = options.observe?.(track); return watch && (record => { observed++; watch(record); }); } });
      return { ...reader, events(...args) { passes++; return reader.events(...args); }, close: () => reader.close() };
    } });
  t.after(() => player.close());
  await player.dispatch('select', entry);
  await player.dispatch('play', entry);
  assert.equal(observed, 20, 'every event was judged while the take was opened');
  assert.equal(passesAtAdopt[0], 1, 'only the start-position read ran before adoption, no separate verification scan of the whole take');
  const firstPlayPasses = passes;
  await player.dispatch('stop');
  const again = observed;
  await player.dispatch('play', player.state().selected ?? entry);
  assert.equal(observed, again, 'a repeat Play of the same file judges nothing again');
  assert.ok(passes > firstPlayPasses, 'playback still reads the events it sends');
  assert.equal(adopts, 2);
});
test('actual capture writer and sole reader bridge full 255-hand signed-zero publication and ordered state without rewriting', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), home = await scratch(t), h = rawTrack(), writer = await createCaptureWriter(home, { tracks: [h] });
  const first = event(h), vector = [-0,.125,-.25];
  first.data.sample.frame.hands = Array.from({ length: 255 }, (_, id) => ({ id, handedness: 0, grabbing: false, pinch: [false,false,false,false], keypoints: Array.from({ length: 21 }, () => vector), scores: Array(21).fill(.5), pinchPositions: Array.from({ length: 4 }, () => vector), grabPosition: vector, palm: Array.from({ length: 4 }, () => vector) }));
  assert.ok(writer.enqueue(candidate(first), 1));
  const metadata = event(h, 0, 2, 2, { type: 'checkpoint', state: { known: false } }); metadata.origin = 'boundary'; assert.ok(writer.enqueue(candidate(metadata), 2));
  const entry = await writer.finish(100), reader = await openRecording(path.join(home, 'recordings', writer.id + '.xrtake')); t.after(() => reader.close());
  assert.equal(entry.duration * 1000, reader.header.durationMs); const bridge = playbackNormalizer(api, reader, target), normalized = [];
  for await (const record of reader.events()) normalized.push(bridge.event(record));
  assert.deepEqual(normalized.map(e => e.clipSequence), [1,2]); assert.equal(normalized[0].data.frame.hands.length, 255);
  assert.ok(Object.is(normalized[0].data.frame.hands[254].keypoints[20][0], -0)); assert.equal(normalized[1].data.type, 'state'); assert.equal(normalized[1].origin, 'boundary');
  assert.equal(bridge.tracks[0].source.epoch, 'source-1'); assert.equal(bridge.tracks[0].source.trackEpoch, 'track-1'); assert.deepEqual(bridge.tracks[0].clock.mappings, h.clock.mappings); assert.equal(reader.stats.maxDecodedPayloads, 2);
});
test('XR2-207: a supported Hands track still rejects processed stages and unknown fidelities', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), home = await scratch(t);
  for (const capture of [{ stage: 'processed-skeleton', fidelity: 'original-provider-published' }, { stage: 'provider-publication', fidelity: 'unknown-raw-format' }]) {
    const writer = await createCaptureWriter(home, { tracks: [{ ...rawTrack(), capture }] });
    await writer.finish(100);
    const reader = await openRecording(path.join(home, 'recordings', writer.id + '.xrtake'));
    try { assert.throws(() => playbackNormalizer(api, reader, target), /not raw provider input/); }
    finally { await reader.close(); }
  }
});
test('managed and standalone targets require one hands provider; unsupported projection is not a silent supported-track drop', { skip: !apiFile }, async () => {
  const api = await import(pathToFileURL(apiFile).href), h = rawTrack(), other = { ...h, trackId: 'other-hands' };
  for (const kind of ['hands', 'desktop', 'managed-app']) {
    const tgt = { ...target, kind };
    assert.throws(() => playbackNormalizer(api, { tracks: [h, other] }, tgt), /one representable provider/);
    const unsupported = track('keyboard');
    const projected = playbackNormalizer(api, { tracks: [h, unsupported] }, tgt);
    assert.deepEqual(projected.admitted, ['hands']); assert.deepEqual(projected.unsupported, ['keyboard']);
    const mouse = { ...track('mouse'), capture: { stage: 'accepted-app-input', fidelity: 'app-delivered' }, bounds: { eventBytes: 8192, stateItems: 256, textBytes: 0 } };
    assert.throws(() => playbackNormalizer(api, { tracks: [h, mouse] }, { ...tgt, supported: [...tgt.supported, { kind: 'mouse', schema: 'app-mouse-v1', mode: 'default', enabled: true, available: true }] }), /Mixed supported input kinds/);
    for (const flag of ['enabled', 'available']) assert.throws(() => playbackNormalizer(api, { tracks: [h] }, { ...tgt, supported: [{ ...tgt.supported[0], [flag]: false }] }), /mode is unavailable/);
  }
});
test('writer-finalized incomplete prefix retains verified frontier and larger supported state/budgets fail before adoption', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), home = await scratch(t), h = rawTrack(), writer = await createCaptureWriter(home, { tracks: [h] });
  writer.enqueue(candidate(event(h)), 1); await writer.advanceWatermark(100); assert.equal(writer.enqueue(candidate(event(h,50,2)),2), false); await writer.finish(1000);
  const reader = await openRecording(path.join(home, 'recordings', writer.id + '.xrtake')); t.after(() => reader.close());
  const bridge = playbackNormalizer(api, reader, target); assert.equal(reader.header.complete, false); assert.equal(reader.header.durationMs, 50); assert.equal(reader.header.integrity.reason, 'late-event');
  for await (const e of reader.events()) assert.ok(bridge.event(e).offsetMs < reader.header.integrity.endMs);
  assert.throws(() => playbackNormalizer(api, reader, { ...target, stateRecords: undefined }), /state\/budget/);
  assert.throws(() => playbackNormalizer(api, { tracks: [{ ...h, clock: { ...h.clock, mappings: Array.from({ length: 128 }, (_, segment) => ({ ...h.clock.mappings[0], segment })) } }] }, target), /input-bound/);
});

// Intent: XR2-1127 extras, Play's preflight keeps the shared codec's checks but no longer copies an event whose result it discards.
test('the preflight judges a parsed event in place with the codec\'s checks, refusing exactly what delivery refuses', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), h = rawTrack(), reader = { tracks: [h] };
  const normalizer = playbackNormalizer(api, reader, { ...target, supported: target.supported });
  const good = event(h, 5, 1, 1), bad = event(h, 5, 2, 2), broken = JSON.parse(JSON.stringify(bad)); broken.data.sample.frame.hands = [{ id: 1 }];
  assert.equal(normalizer.judge(good), undefined, 'the verdict is all it gives: no copy is built for it');
  assert.ok(Object.isFrozen(normalizer.event(good).data) && normalizer.event(good).data !== good.data, 'delivery still hands out its own frozen, owned copy');
  assert.throws(() => normalizer.judge(broken)); assert.throws(() => normalizer.event(broken));
  assert.throws(() => normalizer.judge({ ...good, trackId: 'other' }), /Unadmitted/);
});
