// Synthetic v3 keyboard clips through the existing writer, sole reader, normalizer and backend scheduler.
// Owner-local evidence of storage projection and silent reconstruction only, not native delivery or typing.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCaptureWriter } from '../capture-writer.mjs';
import { openRecording } from '../input-reader.mjs';
import { playbackNormalizer, KEYBOARD_CODES } from '../playback-normalize.mjs';
import { RecordingPlayback } from '../playback.mjs';
import { RecordingLibrary } from '../library.mjs';
import { track, scratch } from './storage-fixtures.mjs';
const apiFile = process.env.XRB_PLUGIN_API;
const neutral = { known: true, held: [], modifiers: 0, focus: true, capture: null, composition: null };
const keyboardSupport = { kind: 'keyboard', schema: 'app-keyboard-v1', mode: 'default', enabled: true, available: true, reason: '' };
const target = (more = {}) => ({ targetId: 'desktop-1', targetEpoch: 'run-1', consumerEpoch: 'doc-1', kind: 'desktop', stateRecords: 1, paused: true, supported: [keyboardSupport], ...more });
const keyboardTrack = (more = {}) => ({ ...track('keyboard'), capture: { stage: 'accepted-app-input', fidelity: 'app-delivered' }, initialState: neutral, bounds: { eventBytes: 65536, stateItems: 256, textBytes: 65536 }, ...more });
const key = (type, code = 'KeyA', more = {}) => ({ type, code, key: code === 'KeyA' ? 'a' : code, layout: 'en-US', location: 0, repeat: false, modifiers: 0, ...more });
const text = (sequence, phase, more = {}) => ({ type: 'text', transactionId: `tx-${sequence}`, transactionSequence: sequence, phase, route: 'native-default', text: 'a', inputType: 'insertText', isComposing: false, ...more });
const record = (t, offset, sequence, data, origin = 'physical') => ({ trackId: t.trackId, trackSequence: sequence, offsetMs: offset, sourceSequence: sequence, clocks: { captureMs: null, publishMs: 1000 + offset, arrivalMs: 1000 + offset }, uncertaintyMs: 0, origin, data });
async function clip(t, tracks, events, durationMs) {
  const home = await scratch(t), writer = await createCaptureWriter(home, { tracks, maxDurationSeconds: 300 });
  let ordinal = 0, last = -1;
  for (const e of events) { if (ordinal % 200 === 199 && e.offsetMs > last) await writer.advanceWatermark(last); assert.ok(writer.enqueue(e, ++ordinal), `enqueue ${ordinal}`); last = e.offsetMs; }
  await writer.finish(durationMs);
  return { home, file: path.join(home, 'recordings', writer.id + '.json') };
}
function harness(t, api, home, { tgt = target(), wrap = reader => reader, now } = {}) {
  const sends = [], controls = []; let state, adopts = 0, player;
  const library = new RecordingLibrary(home, { active: () => player?.activeId ?? null });
  const capability = {
    async adopt(request) { adopts++; state = { ...request, leaseId: `lease-${adopts}`, timelineEpoch: 1, revision: 1, phase: 'reconstructing', paused: true, consumedSequence: 0, commandId: 0, admitted: [], unsupported: [], integrity: request.integrity }; return state; },
    state() { return state; },
    async send(request) { sends.push({ phase: request.phase, event: request.event }); state = { ...state, revision: state.revision + 1, consumedSequence: request.deliverySequence }; return state; },
    async control(request) { controls.push(request); state = { ...state, revision: state.revision + 1, commandId: request.commandId, ...(request.positionMs !== undefined ? { positionMs: request.positionMs } : {}), phase: request.action === 'release' ? 'realtime' : 'paused' }; return state; },
  };
  player = new RecordingPlayback({ api, library, capability, currentTarget: () => tgt, ...(now ? { now } : {}), async openRecording(file) { return wrap(await openRecording(file)); } });
  t.after(() => player.close());
  return { player, library, sends, controls, adopts: () => adopts };
}
const reconstructed = sends => sends.filter(s => s.phase === 'reconstruct').map(s => s.event);
const shape = e => e.data.type === 'key' ? `${e.data.action}:${e.data.code}@${e.offsetMs}` : e.data.type === 'text' ? `${e.data.phase}:${e.data.inputType}@${e.offsetMs}` : e.data.type === 'state' ? `${e.data.action}@${e.offsetMs}` : `${e.data.type}@${e.offsetMs}`;

test('writer-created keyboard clip projects keys, typing and composition losslessly with one route per transaction', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), k = keyboardTrack(), m = { ...track('mouse'), trackId: 'mouse' };
  let n = 0; const events = [];
  const add = (offset, data, origin) => events.push(record(k, offset, ++n, data, origin));
  add(0, key('down', 'ShiftLeft', { key: 'Shift', location: 1, modifiers: 1 }));
  add(5, key('down', 'KeyA', { key: 'A', modifiers: 1 | 16 }));
  add(5, text(1, 'intent', { text: 'A' })); add(6, text(1, 'commit', { text: 'A' }));
  add(7, key('up', 'KeyA', { key: 'A', modifiers: 1 })); add(8, key('up', 'ShiftLeft', { key: 'Shift', location: 1 }));
  add(9, { type: 'checkpoint', state: { ...neutral, held: ['key:Enter'], modifiers: 2, composition: null } }, 'boundary');
  add(10, text(2, 'composition', { inputType: 'compositionstart', text: '', isComposing: true }));
  add(11, text(2, 'composition', { inputType: 'compositionupdate', text: 'に', isComposing: true }));
  add(11, text(2, 'intent', { inputType: 'insertCompositionText', text: 'に', isComposing: true }));
  add(12, text(2, 'commit', { inputType: 'compositionend', text: '日本' }));
  add(13, text(3, 'intent', { route: 'committed-edit', text: '🙂' }));
  add(20, { type: 'focus', focused: false }, 'boundary'); add(21, { type: 'cancel', reason: 'blur' }, 'cleanup');
  add(30, { type: 'gap', throughSequence: n + 1, reason: 'source-gap' }, 'boundary');
  const { file } = await clip(t, [k, m], events, 100), reader = await openRecording(file); t.after(() => reader.close());
  const bridge = playbackNormalizer(api, reader, target());
  assert.deepEqual(bridge.admitted, ['keyboard']); assert.deepEqual(bridge.unsupported, ['mouse']); assert.equal(bridge.kind, 'keyboard');
  const descriptor = bridge.tracks.find(d => d.trackId === 'keyboard');
  assert.deepEqual([descriptor.mode, descriptor.units, descriptor.stage, descriptor.fidelity, descriptor.stateRecords], ['default', 'utf16', 'accepted-app-input', 'app-delivered', 1]);
  const out = []; for await (const e of reader.events({ trackIds: ['keyboard'] })) out.push(bridge.event(e));
  assert.deepEqual(out.map(e => e.clipSequence), events.map((_, i) => i + 1));
  assert.deepEqual(out.map(shape), ['down:ShiftLeft@0', 'down:KeyA@5', 'start:insertText@5', 'commit:insertText@6', 'up:KeyA@7', 'up:ShiftLeft@8', 'checkpoint@9',
    'start:compositionstart@10', 'update:compositionupdate@11', 'update:insertCompositionText@11', 'commit:compositionend@12', 'start:insertText@13', 'focus@20', 'cancel@21', 'gap@30']);
  assert.deepEqual(out[1].data, { type: 'key', action: 'down', code: 'KeyA', key: 'A', location: 0, repeat: false, modifiers: { shift: true, ctrl: false, alt: false, meta: false, capsLock: true, numLock: false }, transactionId: null, route: 'key' });
  assert.ok(!('layout' in out[1].data), 'layout stays in the immutable file as provenance');
  assert.deepEqual(out[2].data, { type: 'text', phase: 'start', transactionId: 1, text: 'A', inputType: 'insertText', compositionId: null, route: 'key' });
  assert.deepEqual(out.slice(7, 11).map(e => [e.data.transactionId, e.data.compositionId, e.data.route]), Array(4).fill([2, 'ime-2', 'key']));
  assert.deepEqual([out[11].data.route, out[11].data.compositionId, out[11].data.text], ['text', null, '🙂']);
  assert.deepEqual(out.map(e => e.origin).slice(-3), ['boundary', 'cleanup', 'boundary']);
  for (const e of out) assert.ok(new TextEncoder().encode(JSON.stringify(e)).byteLength <= api.RECORDED_INPUT_CODECS.keyboard.maxBytes);
  assert.equal(new Set(KEYBOARD_CODES).size, KEYBOARD_CODES.length); assert.ok(!KEYBOARD_CODES.includes('NumLock'));
});

test('unrepresentable keyboard tracks and records refuse before any gate is acquired', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), k = keyboardTrack();
  const trackRefusals = [
    [target({ supported: [{ ...keyboardSupport, enabled: false }] }), k, /mode is unavailable/],
    [target({ supported: [{ ...keyboardSupport, available: false }] }), k, /mode is unavailable/],
    [target({ stateRecords: undefined }), k, /state\/budget/],
    [target(), keyboardTrack({ bounds: { eventBytes: 131072, stateItems: 256, textBytes: 65536 } }), /state\/budget/],
    [target(), keyboardTrack({ capture: { stage: 'fixture', fidelity: 'synthetic' } }), /accepted app input/],
    [target(), keyboardTrack({ initialState: { ...neutral, held: ['button:0'] } }), /checkpoint state/],
    [target(), keyboardTrack({ initialState: { ...neutral, held: ['key:KeyA'], capture: 'cap-1' } }), /checkpoint state/],
  ];
  for (const [tgt, kt, error] of trackRefusals) assert.throws(() => playbackNormalizer(api, { tracks: [kt] }, tgt), error);
  assert.throws(() => playbackNormalizer(api, { tracks: [k, { ...k, trackId: 'keyboard-2' }] }, target()), /one representable keyboard track/);
  const mouse = { ...track('mouse'), capture: { stage: 'accepted-app-input', fidelity: 'app-delivered' }, initialState: neutral, bounds: { eventBytes: 8192, stateItems: 256, textBytes: 0 } };
  const both = target({ supported: [keyboardSupport, { kind: 'mouse', schema: 'app-mouse-v1', mode: 'default', enabled: true, available: true, reason: '' }] });
  assert.throws(() => playbackNormalizer(api, { tracks: [k, mouse] }, both), /Mixed supported input kinds/, 'a mixed mouse+keyboard clip refuses until the mixed-transport slice');
  const eventRefusals = [
    [text(2, 'intent', { route: 'committed-edit', inputType: 'insertFromPaste', text: 'secret' }), /text edit is not replayable/],
    [text(2, 'intent', { route: 'committed-edit', inputType: 'insertFromDrop', text: 'x' }), /text edit is not replayable/],
    [text(2, 'intent', { route: 'committed-edit', inputType: 'insertReplacementText', text: 'x' }), /text edit is not replayable/],
    [key('down', 'KeyC', { modifiers: 2 }), /clipboard shortcut/],
    [key('down', 'KeyV', { modifiers: 8 }), /clipboard shortcut/],
    [key('down', 'KeyX', { modifiers: 2 }), /clipboard shortcut/],
    [key('down', 'Insert', { modifiers: 1 }), /clipboard shortcut/],
    [key('down', 'Insert', { modifiers: 2 }), /clipboard shortcut/],
    [key('down', 'Delete', { modifiers: 1 }), /clipboard shortcut/],
    [key('down', 'Lang1'), /code is not representable/],
    [key('down', 'NumLock'), /code is not representable/],
    [text(2, 'intent', { text: '\u0007' }), /character text is not representable/],
    [text(2, 'intent', { text: 'x'.repeat(33) }), /character text is not representable/],
    [text(2, 'intent', { text: '' }), /character text is not representable/],
    [{ type: 'checkpoint', state: { ...neutral, held: ['KeyA'] } }, /checkpoint state/],
  ];
  for (const [data, error] of eventRefusals) {
    const { home } = await clip(t, [k], [record(k, 0, 1, key('down')), record(k, 10, 2, data, data.type === 'checkpoint' ? 'boundary' : 'physical')], 100);
    const { player, library, adopts, controls } = harness(t, api, home), entry = (await library.list())[0];
    await player.dispatch('select', entry);
    await assert.rejects(player.dispatch('play', entry), error);
    assert.equal(adopts(), 0, 'no adoption/gate'); assert.equal(controls.length, 0); assert.equal(player.state().metrics.readerOpen, false);
  }
});

test('seek inside a 180-second Shift hold and an open composition reconstructs from the checkpoint strictly before P, silently', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), k = keyboardTrack(), events = [];
  let n = 0; const add = (offset, data, origin) => events.push(record(k, offset, ++n, data, origin));
  add(10, key('down', 'ShiftLeft', { key: 'Shift', location: 1, modifiers: 1 }));
  for (let s = 1; s < 100; s++) add(s * 1000, key('down', 'ShiftLeft', { key: 'Shift', location: 1, modifiers: 1, repeat: true }));
  add(100000, key('down', 'ShiftLeft', { key: 'Shift', location: 1, modifiers: 1, repeat: true }));
  add(100000, { type: 'checkpoint', state: { ...neutral, held: ['key:ShiftLeft'], modifiers: 1, composition: 'に' } }, 'boundary');
  add(100000, text(1, 'composition', { inputType: 'compositionupdate', text: 'にほ', isComposing: true }));
  for (let s = 101; s <= 180; s++) add(s * 1000, key('down', 'ShiftLeft', { key: 'Shift', location: 1, modifiers: 1, repeat: true }));
  add(185000, text(1, 'commit', { inputType: 'compositionend', text: '日本' }));
  add(190000, key('up', 'ShiftLeft', { key: 'Shift', location: 1 }));
  add(191000, key('down')); add(191000, text(2, 'intent')); add(191001, text(2, 'commit')); add(191002, key('up'));
  const { home } = await clip(t, [k], events, 200000);
  const { player, library, sends, controls } = harness(t, api, home), entry = (await library.list())[0];
  await player.dispatch('select', entry); await player.dispatch('play', entry);
  assert.equal(reconstructed(sends).length, 0, 'P=0 has no history');
  const seek = async positionMs => { sends.length = 0; controls.length = 0; await player.dispatch('seek', { ...entry, positionMs }); return { history: reconstructed(sends), control: controls.find(c => c.action === 'seek') }; };
  let { history, control } = await seek(186000);
  assert.deepEqual(control.checkpoints, [{ trackId: 'keyboard', state: { ...neutral, held: ['key:ShiftLeft'], modifiers: 1, composition: 'に' } }]);
  assert.deepEqual(history.slice(0, 3).map(shape), ['down:ShiftLeft@100000', 'checkpoint@100000', 'update:compositionupdate@100000'], 'whole equal-offset group, recorded tie order');
  assert.equal(history.at(-1).offsetMs, 185000, 'strictly before P'); assert.equal(history.length, 3 + 80 + 1);
  for (let i = 1; i < history.length; i++) assert.ok(history[i].clipSequence > history[i - 1].clipSequence);
  // Silent application on the shared digital helper: reconstruction never yields a key, character or commit.
  const digital = new api.RecordedDigitalState(); digital.restore({ known: true, keys: ['ShiftLeft'], buttons: 0, captures: [], modifiers: { shift: true, ctrl: false, alt: false, meta: false, capsLock: false, numLock: false }, focused: true });
  for (const e of history) if (['key', 'text'].includes(e.data.type)) assert.deepEqual(digital.apply(e.data, true), []);
  // A checkpoint at exactly P belongs to ordinary playback.
  ({ history, control } = await seek(100000));
  assert.deepEqual(control.checkpoints[0].state, neutral, 'initial state: no checkpoint strictly before P');
  assert.equal(history[0].offsetMs, 10); assert.equal(history.at(-1).offsetMs, 99000); assert.equal(history.length, 100); assert.ok(!history.some(e => e.data.type === 'state'));
  await player.pump;
  const play = sends.filter(s => s.phase === 'play').map(s => s.event);
  assert.deepEqual(play.slice(0, 3).map(shape), ['down:ShiftLeft@100000', 'checkpoint@100000', 'update:compositionupdate@100000']);
  assert.deepEqual(play.slice(-4).map(shape), ['down:KeyA@191000', 'start:insertText@191000', 'commit:insertText@191001', 'up:KeyA@191002']);
});

test('unknown keyboard checkpoints are carried, not guessed, and over-budget history fails before playing', { skip: !apiFile }, async t => {
  const api = await import(pathToFileURL(apiFile).href), k = keyboardTrack({ initialState: { known: false } });
  const events = [record(k, 10, 1, key('down')), record(k, 20, 2, { type: 'checkpoint', state: { known: false } }, 'boundary'), record(k, 30, 3, key('up'))];
  const { home } = await clip(t, [k], events, 100);
  const first = harness(t, api, home), entry = (await first.library.list())[0];
  await first.player.dispatch('select', entry); await first.player.dispatch('play', entry);
  first.controls.length = 0; first.sends.length = 0; await first.player.dispatch('seek', { ...entry, positionMs: 25 });
  assert.deepEqual(first.controls.find(c => c.action === 'seek').checkpoints[0].state, { known: false });
  assert.deepEqual(reconstructed(first.sends).map(shape), ['checkpoint@20']);
  await first.player.dispatch('stop');
  let flood = 0;
  const wrap = reader => ({ ...reader, events(options) {
    if (options.toMs !== 25 || options.fromMs >= options.toMs) return reader.events(options);
    const source = reader.events({ trackIds: options.trackIds, fromMs: 0, toMs: 11 })[Symbol.asyncIterator](); let base;
    return { [Symbol.asyncIterator]() { return this; }, async next() { if (!base) { base = (await source.next()).value; await source.return(); } return flood++ <= 65536 ? { done: false, value: base } : { done: true }; }, async return() { return { done: true }; } };
  } });
  const second = harness(t, api, home, { wrap });
  await second.player.dispatch('select', entry); await second.player.dispatch('play', entry);
  await assert.rejects(second.player.dispatch('seek', { ...entry, positionMs: 25 }), /Keyboard reconstruction exceeds its bounded history/);
  assert.equal(flood, 65537, 'stops at the first record over the allowance'); assert.equal(second.controls.at(-1).action, 'release');
  let wall = 0; const third = harness(t, api, home, { now: () => (wall += 6000) });
  await third.player.dispatch('select', entry); await third.player.dispatch('play', entry);
  await assert.rejects(third.player.dispatch('seek', { ...entry, positionMs: 35 }), /exceeds its bounded history/);
});
