// Synthetic v3 mouse clips through the existing writer, sole reader, normalizer and backend scheduler.
// Owner-local evidence of storage projection and silent reconstruction only, not native delivery.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCaptureWriter } from '../capture-writer.mjs';
import { openRecording } from '../input-reader.mjs';
import { playbackNormalizer } from '../playback-normalize.mjs';
import { RecordingPlayback } from '../playback.mjs';
import { RecordingLibrary } from '../library.mjs';
import { track, scratch } from './storage-fixtures.mjs';
const apiFile = process.env.XRB_PLUGIN_API;
const neutral = { known: true, held: [], modifiers: 0, focus: true, capture: null, composition: null };
const target = (more = {}) => ({ targetId: 'desktop-1', targetEpoch: 'run-1', consumerEpoch: 'doc-1', kind: 'desktop', stateRecords: 1, paused: true,
  supported: [{ kind: 'mouse', schema: 'app-mouse-v1', mode: 'default', enabled: true, available: true, reason: '' }], ...more });
const mouseTrack = (more = {}) => ({ ...track('mouse'), capture: { stage: 'accepted-app-input', fidelity: 'app-delivered' }, initialState: neutral, bounds: { eventBytes: 8192, stateItems: 256, textBytes: 0 }, ...more });
const pointer = (type, more = {}) => ({ type, pointerId: 1, button: ['down','up'].includes(type) ? 0 : -1, buttons: type === 'down' ? 1 : 0, modifiers: 0, mode: 'absolute', x: .5, y: .25, viewport: { width: 1600, height: 900, scale: 1.25, generation: 3 }, ...more });
/** Candidate envelope without clipSequence; the writer assigns global order. */
const record = (t, offset, sequence, data, origin = 'physical') => ({ trackId: t.trackId, trackSequence: sequence, offsetMs: offset, sourceSequence: sequence, clocks: { captureMs: null, publishMs: 1000 + offset, arrivalMs: 1000 + offset }, uncertaintyMs: 0, origin, data });
async function clip(t, tracks, events, durationMs, writerOptions = {}) {
  const home = await scratch(t), writer = await createCaptureWriter(home, { tracks, maxDurationSeconds: 300, ...writerOptions });
  let ordinal = 0, last = -1;
  for (const e of events) {
    if (ordinal % 200 === 199 && e.offsetMs > last) await writer.advanceWatermark(last);
    assert.ok(writer.enqueue(e, ++ordinal), `enqueue ${ordinal}`); last = e.offsetMs;
  }
  const entry = await writer.finish(durationMs);
  return { home, writer, entry, file: path.join(home, 'recordings', writer.id + '.xrtake') };
}
function harness(t, api, home, { tgt = target(), wrap = reader => reader, now, refuse = 0 } = {}) {
  const sends = [], controls = []; let state, adopts = 0, player;
  const library = new RecordingLibrary(home, { active: () => player?.activeId ?? null });
  const capability = {
    async adopt(request) { adopts++; state = { ...request, leaseId: `lease-${adopts}`, timelineEpoch: 1, revision: 1, phase: 'reconstructing', paused: true, consumedSequence: 0, commandId: 0, admitted: [], unsupported: [], integrity: request.integrity }; return state; },
    state() { return state; },
    async send(request) {
      // A target control owning the slot refuses before delivery (the broker's first check).
      if (request.phase === 'play' && refuse > 0) { refuse--; throw Object.assign(Error('source-unavailable'), { code: 'source-unavailable' }); }
      sends.push({ phase: request.phase, event: request.event, position: state.positionMs }); state = { ...state, revision: state.revision + 1, consumedSequence: request.deliverySequence }; return state; },
    async control(request) {
      controls.push(request);
      state = { ...state, revision: state.revision + 1, commandId: request.commandId, ...(request.positionMs !== undefined ? { positionMs: request.positionMs } : {}), phase: request.action === 'release' ? 'realtime' : 'paused' }; return state;
    },
  };
  player = new RecordingPlayback({ api, library, capability, currentTarget: () => tgt, ...(now ? { now } : {}), async openRecording(file) { return wrap(await openRecording(file)); } });
  t.after(() => player.close());
  return { player, library, sends, controls, adopts: () => adopts };
}
const reconstructed = sends => sends.filter(s => s.phase === 'reconstruct').map(s => s.event);
const shape = e => e.data.type === 'pointer' ? `${e.data.action}@${e.offsetMs}` : e.data.type === 'state' ? `${e.data.action}@${e.offsetMs}` : `${e.data.type}@${e.offsetMs}`;

test('writer-created mouse clip normalizes losslessly with ordered state records through the sole reader', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), m = mouseTrack(), h = { ...track('hands'), trackId: 'hands' };
  const events = [
    record(m, 0, 1, pointer('move', { x: -0, modifiers: 16 })),
    record(m, 5, 2, pointer('down', { button: 3, buttons: 8, modifiers: 2 | 1 })),
    record(m, 5, 3, { type: 'checkpoint', state: { ...neutral, held: ['button:3'], modifiers: 3, capture: 'cap-1' } }, 'boundary'),
    record(m, 9, 4, pointer('wheel', { buttons: 8, wheel: { x: -3, y: 120, z: 0, unit: 'pixel' } })),
    record(m, 12, 5, pointer('up', { button: 3, buttons: 0 })),
    record(m, 13, 6, pointer('lost-capture')),
    record(m, 20, 7, { type: 'focus', focused: false }, 'boundary'),
    record(m, 21, 8, { type: 'cancel', reason: 'blur' }, 'cleanup'),
    record(m, 30, 9, { type: 'gap', throughSequence: 10, reason: 'source-gap' }, 'boundary'),
  ];
  const { file } = await clip(t, [m, h], events, 100), reader = await openRecording(file); t.after(() => reader.close());
  const bridge = playbackNormalizer(api, reader, target());
  assert.deepEqual(bridge.admitted, ['mouse']); assert.deepEqual(bridge.unsupported, ['hands']); assert.equal(bridge.kind, 'mouse');
  const descriptor = bridge.tracks.find(d => d.trackId === 'mouse');
  assert.equal(descriptor.mode, 'default'); assert.equal(descriptor.units, 'normalized-surface'); assert.equal(descriptor.stage, 'accepted-app-input'); assert.equal(descriptor.fidelity, 'app-delivered'); assert.equal(descriptor.stateRecords, 1); assert.deepEqual(descriptor.initialState, neutral);
  const out = []; for await (const e of reader.events({ trackIds: ['mouse'] })) out.push(bridge.event(e));
  assert.deepEqual(out.map(e => e.clipSequence), [1,2,3,4,5,6,7,8,9]);
  assert.deepEqual(out.map(shape), ['move@0','down@5','checkpoint@5','wheel@9','up@12','lost-capture@13','focus@20','cancel@21','gap@30']);
  assert.ok(Object.is(out[0].data.x, -0)); assert.equal(out[0].data.modifiers.capsLock, true, 'CapsLock is carried on the CEF route'); assert.equal(out[0].data.mapping, 'app-surface/3'); assert.equal(out[0].data.width, 1600); assert.equal(out[0].data.scale, 1.25);
  assert.deepEqual(out[1].data.modifiers, { shift: true, ctrl: true, alt: false, meta: false, capsLock: false, numLock: false }); assert.equal(out[1].data.buttons, 8);
  assert.deepEqual([out[3].data.wheelX, out[3].data.wheelY, out[3].data.wheelZ, out[3].data.wheelUnit], [-3, 120, 0, 'pixel']);
  assert.deepEqual(out.map(e => e.origin), ['source','source','boundary','source','source','source','boundary','cleanup','boundary']);
  assert.equal(out[1].originalPublishMs, 1005); assert.equal(out[1].sourceSequence, 2); assert.equal(out[2].data.state.held[0], 'button:3');
  for (const e of out) assert.ok(new TextEncoder().encode(JSON.stringify(e)).byteLength <= api.RECORDED_INPUT_CODECS.mouse.maxBytes);
});

test('incompatible mouse tracks and events refuse before any gate is acquired', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), m = mouseTrack();
  const trackRefusals = [
    [target({ supported: [{ ...target().supported[0], enabled: false }] }), m, /mode is unavailable/],
    [target({ supported: [{ ...target().supported[0], available: false }] }), m, /mode is unavailable/],
    [target({ supported: [{ ...target().supported[0], mode: 'relative' }] }), m, /mode is unavailable/],
    [target({ stateRecords: undefined }), m, /state\/budget/],
    [target(), mouseTrack({ bounds: { eventBytes: 16384, stateItems: 256, textBytes: 0 } }), /state\/budget/],
    [target(), mouseTrack({ capture: { stage: 'fixture', fidelity: 'synthetic' } }), /accepted app input/],
    [target(), mouseTrack({ initialState: { ...neutral, held: ['KeyA'] } }), /checkpoint state/],
  ];
  for (const [tgt, mt, error] of trackRefusals) assert.throws(() => playbackNormalizer(api, { tracks: [mt] }, tgt), error);
  assert.throws(() => playbackNormalizer(api, { tracks: [m, { ...m, trackId: 'mouse-2' }] }, target()), /one representable pointer/);
  const both = target({ supported: [...target().supported, { kind: 'hands', schema: 'provider-hands-v1', mode: 'raw', enabled: true, available: true, reason: '' }] });
  const hands = { ...track('hands'), capture: { stage: 'provider-publication', fidelity: 'provider-published' } };
  assert.throws(() => playbackNormalizer(api, { tracks: [m, hands] }, both), /Mixed supported input kinds/);
  const eventRefusals = [
    [pointer('wheel', { wheel: { x: 0, y: 1, z: 0, unit: 'line' } }), /wheel unit/],
    [pointer('wheel', { wheel: { x: 0, y: 1, z: 0, unit: 'page' } }), /wheel unit/],
    [pointer('wheel', { wheel: { x: 0, y: 0, z: 1, unit: 'pixel' } }), /wheel Z/],
    [pointer('move', { pointerId: 2 }), /pointer identity/],
    [pointer('down', { buttons: 0 }), /button snapshot/],
    // CapsLock cannot cross the five-button/fractional-wheel (DevTools) route: refused, never dropped.
    [pointer('down', { button: 3, buttons: 8, modifiers: 16 }), /CapsLock is not representable/],
    [pointer('move', { buttons: 16, modifiers: 16 }), /CapsLock is not representable/],
    [pointer('wheel', { modifiers: 16, wheel: { x: 0, y: 0.5, z: 0, unit: 'pixel' } }), /CapsLock is not representable/],
    [{ type: 'checkpoint', state: { ...neutral, held: ['button:7'] } }, /checkpoint state/],
  ];
  for (const [data, error] of eventRefusals) {
    const { home } = await clip(t, [m], [record(m, 0, 1, pointer('move')), record(m, 10, 2, data, data.type === 'checkpoint' ? 'boundary' : 'physical')], 100);
    const { player, library, adopts, controls } = harness(t, api, home), entry = (await library.list())[0];
    await player.dispatch('select', entry);
    await assert.rejects(player.dispatch('play', entry), error);
    assert.equal(adopts(), 0, 'no adoption/gate'); assert.equal(controls.length, 0); assert.equal(player.state().metrics.readerOpen, false);
  }
  const { home } = await clip(t, [m], [record(m, 0, 1, pointer('move'), 'cleanup')], 100);
  const { player, library, adopts } = harness(t, api, home), entry = (await library.list())[0];
  await player.dispatch('select', entry); await assert.rejects(player.dispatch('play', entry), /origin is not replayable/); assert.equal(adopts(), 0);
});

test('seek inside a 180-second hold reconstructs from the checkpoint strictly before P, silently and in order', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), m = mouseTrack(), events = [];
  let n = 0; const add = (offset, data, origin) => events.push(record(m, offset, ++n, data, origin));
  add(10, pointer('down', { modifiers: 1 }));
  for (let s = 1; s < 100; s++) add(s * 1000, pointer('move', { buttons: 1, modifiers: 1, x: s / 200 }));
  add(100000, pointer('move', { buttons: 1, modifiers: 1 }));
  add(100000, { type: 'checkpoint', state: { ...neutral, held: ['button:0'], modifiers: 1 } }, 'boundary');
  add(100000, pointer('move', { buttons: 1, modifiers: 1, x: .9 }));
  for (let s = 101; s <= 180; s++) add(s * 1000, pointer('move', { buttons: 1, modifiers: 1, x: s / 200 }));
  add(190000, pointer('up', { modifiers: 1 }));
  add(191000, pointer('down'));
  const { home } = await clip(t, [m], events, 200000);
  const { player, library, sends, controls } = harness(t, api, home), entry = (await library.list())[0];
  await player.dispatch('select', entry); await player.dispatch('play', entry);
  assert.equal(reconstructed(sends).length, 0, 'P=0 has no history');
  const seek = async positionMs => { sends.length = 0; controls.length = 0; await player.dispatch('seek', { ...entry, positionMs }); return { history: reconstructed(sends), control: controls.find(c => c.action === 'seek') }; };
  let { history, control } = await seek(180000);
  assert.deepEqual(control.checkpoints, [{ trackId: 'mouse', state: { ...neutral, held: ['button:0'], modifiers: 1 } }]);
  assert.equal(history[0].offsetMs, 100000); assert.deepEqual(history.slice(0, 3).map(shape), ['move@100000','checkpoint@100000','move@100000'], 'whole equal-offset group, recorded tie order');
  assert.equal(history.at(-1).offsetMs, 179000, 'strictly before P'); assert.equal(history.length, 3 + 79);
  assert.ok(history.every(e => e.data.type !== 'pointer' || ['move'].includes(e.data.action)), 'no historical down/up/wheel actions inside the window');
  for (let i = 1; i < history.length; i++) assert.ok(history[i].clipSequence > history[i - 1].clipSequence);
  // Silent application on the shared digital helper: reconstruction never yields an action.
  const digital = new api.RecordedDigitalState(); digital.restore({ known: true, keys: [], buttons: 1, captures: [], modifiers: { shift: true, ctrl: false, alt: false, meta: false, capsLock: false, numLock: false }, focused: true });
  for (const e of history) if (e.data.type === 'pointer') assert.deepEqual(digital.apply(e.data, true), []);
  assert.equal(digital.snapshot().buttons, 0);
  // A checkpoint at exactly P belongs to ordinary playback, never to seek history.
  ({ history, control } = await seek(100000));
  assert.deepEqual(control.checkpoints[0].state, neutral, 'initial state: no checkpoint strictly before P');
  assert.equal(history[0].offsetMs, 10); assert.equal(history.at(-1).offsetMs, 99000); assert.equal(history.length, 100);
  assert.ok(!history.some(e => e.data.type === 'state'));
  await player.pump;
  const play = sends.filter(s => s.phase === 'play').map(s => s.event); assert.deepEqual(play.slice(0, 3).map(shape), ['move@100000','checkpoint@100000','move@100000']);
  // Before the first event and in an empty tail.
  ({ history, control } = await seek(5)); assert.equal(history.length, 0); assert.deepEqual(control.checkpoints[0].state, neutral); assert.equal(control.firstOffsetMs, 10);
  ({ history, control } = await seek(195000)); assert.equal(control.firstOffsetMs, null); assert.equal(history.at(-1).offsetMs, 191000); assert.equal(history[0].offsetMs, 100000);
  await player.pump; assert.ok(sends.every(s => s.phase !== 'play'), 'empty tail plays nothing');
});

test('unknown checkpoint state is carried, not guessed, and history over budget fails safely before playing', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), m = mouseTrack({ initialState: { known: false } });
  const events = [record(m, 10, 1, pointer('move', { buttons: 1 })), record(m, 20, 2, { type: 'checkpoint', state: { known: false } }, 'boundary'), record(m, 30, 3, pointer('move'))];
  const { home } = await clip(t, [m], events, 100);
  const first = harness(t, api, home), entry = (await first.library.list())[0];
  await first.player.dispatch('select', entry); await first.player.dispatch('play', entry);
  first.controls.length = 0; first.sends.length = 0; await first.player.dispatch('seek', { ...entry, positionMs: 25 });
  assert.deepEqual(first.controls.find(c => c.action === 'seek').checkpoints[0].state, { known: false });
  assert.deepEqual(reconstructed(first.sends).map(shape), ['checkpoint@20']);
  await first.player.dispatch('stop');
  // Over-budget history: the sole reader returns more than the finite record allowance before P.
  let flood = 0;
  const wrap = reader => ({ ...reader, events(options) {
    if (options.toMs !== 25 || options.fromMs >= options.toMs) return reader.events(options);
    // Flood with a record inside the requested history window; the scheduler
    // now correctly excludes other tracks' older causal history in mixed clips.
    const source = reader.events({ trackIds: options.trackIds, fromMs: 20, toMs: 21 })[Symbol.asyncIterator](); let base;
    return { [Symbol.asyncIterator]() { return this; }, async next() { if (!base) { base = (await source.next()).value; await source.return(); } return flood++ <= 65536 ? { done: false, value: base } : { done: true }; }, async return() { return { done: true }; } };
  } });
  const second = harness(t, api, home, { wrap });
  await second.player.dispatch('select', entry); await second.player.dispatch('play', entry);
  await assert.rejects(second.player.dispatch('seek', { ...entry, positionMs: 25 }), /exceeds its bounded history/);
  assert.equal(flood, 65537, 'stops at the first record over the allowance'); assert.ok(second.sends.every(s => s.phase !== 'play' || s.event.offsetMs < 25));
  assert.equal(second.controls.at(-1).action, 'release'); assert.ok(!second.controls.some(c => c.action === 'reconstructionComplete' && c.commandId > 2));
  // Wall-clock allowance is finite too.
  let wall = 0; const third = harness(t, api, home, { now: () => (wall += 6000) });
  await third.player.dispatch('select', entry); await third.player.dispatch('play', entry);
  await assert.rejects(third.player.dispatch('seek', { ...entry, positionMs: 35 }), /exceeds its bounded history/);
});

test('verified-incomplete mouse prefix keeps its integrity frontier and plays only stored events', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), m = mouseTrack();
  const home = await scratch(t), writer = await createCaptureWriter(home, { tracks: [m] });
  assert.ok(writer.enqueue(record(m, 0, 1, pointer('move')), 1)); await writer.advanceWatermark(100); assert.equal(writer.enqueue(record(m, 50, 2, pointer('down')), 2), false); await writer.finish(1000);
  const { player, library, sends } = harness(t, api, home), entry = (await library.list())[0];
  await player.dispatch('select', entry); await player.dispatch('play', entry); await player.pump;
  const state = player.state(); assert.equal(state.integrity.complete, false); assert.equal(state.integrity.reason, 'late-event');
  assert.deepEqual(sends.map(s => shape(s.event)), ['move@0']);
});

test('a pre-application refusal while a control owns the slot retries the identical send, never skips or stops', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), m = mouseTrack();
  const { home } = await clip(t, [m], [record(m, 0, 1, pointer('move')), record(m, 10, 2, pointer('down')), record(m, 20, 3, pointer('up'))], 1000);
  const { player, library, sends } = harness(t, api, home, { refuse: 2 }), entry = (await library.list())[0];
  await player.dispatch('select', entry); await player.dispatch('play', entry); await player.pump;
  assert.deepEqual(sends.filter(s => s.phase === 'play').map(s => shape(s.event)), ['move@0', 'down@10', 'up@20']);
  assert.equal(player.state().reason ?? '', '');
});
