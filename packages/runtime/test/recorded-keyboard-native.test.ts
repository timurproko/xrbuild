import test from 'node:test';
import assert from 'node:assert/strict';
import { connectNativeRecordedInput, createNativeKeyboardAdapter, createNativeMouseAdapter } from '../src/core.ts';
import { recordedInputConformanceV1 } from './recorded-input-conformance.ts';
import type { RecordedInputConsumerRequest, RecordedInputEvent, RecordedInputTrack, RecordedKeyboard } from '../src/recorded-input.ts';

// The adapter's native sink is simulated here: these tests cover lane/state decisions, not native dispatch fidelity
// (that is the real-CEF fixture's job).
const base = recordedInputConformanceV1.tracks.find(t => t.kind === 'keyboard')!;
const track: RecordedInputTrack = { ...base, units: 'utf16', stateRecords: 1 };
const permit = { targetId: 'target', targetEpoch: 'run', consumerEpoch: 'document', surfaceId: 'main', enabledKinds: ['keyboard'] };
const identity = { targetId: permit.targetId, targetEpoch: permit.targetEpoch, consumerEpoch: permit.consumerEpoch, leaseId: 'lease', timelineEpoch: 1 };
const flush = async () => { for (let i = 0; i < 120; i++) await Promise.resolve(); };
const modifiers = { shift: false, ctrl: false, alt: false, meta: false, capsLock: false, numLock: false };
type Key = Extract<RecordedKeyboard, { type: 'key' }>; type Text = Extract<RecordedKeyboard, { type: 'text' }>;
const key = (action: 'down' | 'up', code = 'KeyA', value = 'a', more: Partial<Key> = {}): Key => ({ type: 'key', action, code, key: value, location: 0, repeat: false, modifiers, transactionId: null, route: 'key', ...more });
const text = (phase: Text['phase'], transactionId: number, inputType = 'insertText', value = 'a', more: Partial<Text> = {}): Text => ({ type: 'text', phase, transactionId, text: value, inputType, compositionId: null, route: 'key', ...more });
let clip = 0;
const event = (data: RecordedInputEvent['data'], origin: RecordedInputEvent['origin'] = 'source'): RecordedInputEvent =>
  ({ trackId: 'keyboard', trackSequence: ++clip, clipSequence: clip, offsetMs: 0, sourceSequence: clip, originalCaptureMs: 0, originalPublishMs: 0, arrivalMs: 0, uncertaintyMs: 0, origin, data });

function fixture(options: { available?: boolean; answer?: 'auto' | 'hold'; liveDown?: boolean; prevent?: boolean } = {}) {
  let receive!: (value: string) => void; const sent: any[] = [], native: any[] = [], cancels: string[] = [];
  let available = options.available ?? true;
  const answer = (p: any, fields: object = {}) => receive(JSON.stringify({ version: 1, type: 'keyboard', seq: p.seq, slot: p.slot, ok: true, dispatched: 1,
    prevented: options.prevent === true && p.effect?.type === 'key' && p.effect.action === 'down', resynced: p.release ? !options.liveDown : false, ...fields }));
  const driver = connectNativeRecordedInput({ recordedInputListen(callback) { receive = callback; return true; }, recordedInputSend(value) {
    const p = JSON.parse(value); if (p.type === 'keyboard') { native.push(p); if (options.answer !== 'hold') queueMicrotask(() => answer(p)); } else sent.push(p);
    return true;
  } }, (_mouse, lanes) => [createNativeKeyboardAdapter(lanes.keyboard, { cancel: reason => cancels.push(reason), available: () => ({ available, reason: available ? '' : 'keyboard-disabled' }) })])!;
  const deliver = (packet: object) => receive(JSON.stringify({ version: 1, ...packet }));
  deliver({ type: 'bind', permit });
  let id = 0, sequence = 0, command = 0;
  const request = (role: RecordedInputConsumerRequest['role'], fields: Partial<RecordedInputConsumerRequest> = {}) => {
    const r: RecordedInputConsumerRequest = { ...identity, role, sequence: role === 'adopt' ? 0 : role === 'consume' ? ++sequence : ++command, tracks: ['keyboard'], positionMs: 0, inMs: 0, outMs: 1000, ...fields };
    deliver({ type: 'request', id: ++id, request: r }); return id;
  };
  const consume = async (data: RecordedInputEvent['data'], origin?: RecordedInputEvent['origin']) => { const n = request('consume', { event: event(data, origin) }); await flush(); return reply(n); };
  const reply = (n: number) => sent.find(p => p.type === 'reply' && p.id === n);
  const effects = () => native.filter(p => p.slot === 'data' && p.effect).map(p => p.effect.type === 'key' ? `${p.effect.action}:${p.effect.code}` : p.effect.type === 'char' ? `char:${p.effect.text}` : `ime-${p.effect.action}:${p.effect.text}`);
  return { driver, deliver, request, consume, reply, sent, native, cancels, answer, effects, setAvailable(v: boolean) { available = v; }, resetSequence() { sequence = 0; } };
}
const adopt = async (f: ReturnType<typeof fixture>, initialState?: object) => {
  const n = f.request('adopt', { trackDescriptors: [{ ...track, ...(initialState ? { initialState } : {}) } as RecordedInputTrack] }); await flush(); return f.reply(n);
};

test('keyboard adapter negotiates state records and reports a disabled sink as unavailable, never omitted', () => {
  const f = fixture({ available: false });
  const ready = f.sent.find(p => p.type === 'ready');
  assert.equal(ready.stateRecords, 1);
  assert.deepEqual(ready.supported, [{ kind: 'keyboard', schema: 'app-keyboard-v1', mode: 'default', enabled: true, available: false, reason: 'keyboard-disabled' }]);
  f.setAvailable(true); f.driver.refreshSupport();
  assert.deepEqual(f.sent.at(-1).supported, [{ kind: 'keyboard', schema: 'app-keyboard-v1', mode: 'default', enabled: true, available: true, reason: '' }]);
});

test('an absent or old peer yields no lane; mouse and keyboard lanes keep separate associations', async () => {
  assert.equal(connectNativeRecordedInput(null, () => []), null);
  assert.equal(connectNativeRecordedInput({ recordedInputListen: () => true } as any, () => []), null, 'a peer without send is old');
  let receive!: (value: string) => void; const native: any[] = [];
  connectNativeRecordedInput({ recordedInputListen(c) { receive = c; return true; }, recordedInputSend(v) {
    const p = JSON.parse(v); if (p.type === 'mouse' || p.type === 'keyboard') { native.push(p); queueMicrotask(() => receive(JSON.stringify({ version: 1, type: p.type, seq: p.seq, slot: p.slot, ok: true, dispatched: 0 }))); } return true; } },
    (mouse, lanes) => { assert.equal(mouse, lanes.mouse, 'NativeMouseLane stays the first argument'); return [createNativeMouseAdapter(lanes.mouse), createNativeKeyboardAdapter(lanes.keyboard)]; });
  receive(JSON.stringify({ version: 1, type: 'bind', permit: { ...permit, enabledKinds: ['mouse', 'keyboard'] } }));
  const mouseTrack = { ...recordedInputConformanceV1.tracks.find(t => t.kind === 'mouse')!, stateRecords: 1 };
  receive(JSON.stringify({ version: 1, type: 'request', id: 1, request: { ...identity, role: 'adopt', sequence: 0, tracks: ['mouse', 'keyboard'], positionMs: 0, inMs: 0, outMs: 1000, trackDescriptors: [mouseTrack, track] } }));
  await flush();
  // Each kind's adoption cancellation uses its own lane: its own packet type, reserved cancel slot and sequence.
  assert.deepEqual(native.map(p => [p.type, p.slot, p.seq]).sort(), [['keyboard', 'cancel', 1], ['mouse', 'cancel', 1]]);
});

test('adoption cancels first; a typed key dispatches key, recorded committed CHAR and key on the data slot after receipts', async () => {
  const f = fixture({ answer: 'hold' });
  const adopted = f.request('adopt', { trackDescriptors: [track] }); await flush();
  assert.deepEqual(f.native.map(p => p.slot), ['cancel']); assert.equal(f.reply(adopted), undefined, 'adoption waits for native cancellation');
  f.answer(f.native[0]); await flush(); assert.ok(f.reply(adopted)?.ack);
  const down = f.request('consume', { event: event(key('down')) }); await flush();
  assert.deepEqual(f.native[1].effect, { type: 'key', action: 'down', code: 'KeyA', key: 'a', location: 0, repeat: false, modifiers });
  assert.equal(f.reply(down), undefined, 'no credit before the native dispatch receipt');
  f.answer(f.native[1]); await flush(); assert.equal(f.reply(down).ack.trackState, 'ready');
  const start = f.request('consume', { event: event(text('start', 1)) }); await flush(); f.answer(f.native[2]); await flush();
  assert.ok(f.reply(start).ack); assert.deepEqual(f.native[2].effect, { type: 'char', text: 'a' });
  const commit = f.request('consume', { event: event(text('commit', 1)) }); await flush();
  assert.ok(f.reply(commit).ack, 'an evidence-only record is acknowledged without native dispatch'); assert.equal(f.native.length, 3);
});

test('exactly one route: typing, Enter fallback, IME commit and committed text each dispatch once', async () => {
  const f = fixture(); await adopt(f);
  for (const d of [key('down'), text('start', 1), text('commit', 1), key('up'),
    key('down', 'Enter', 'Enter'), key('up', 'Enter', 'Enter'),
    text('start', 2, 'compositionstart', '', { compositionId: 'ime-2' }), text('update', 2, 'compositionupdate', 'に', { compositionId: 'ime-2' }),
    text('update', 2, 'insertCompositionText', 'に', { compositionId: 'ime-2' }), text('commit', 2, 'compositionend', '日本', { compositionId: 'ime-2' }),
    text('start', 3, 'insertText', '👍', { route: 'text' }), text('commit', 3, 'insertText', '👍', { route: 'text' })]) assert.ok((await f.consume(d)).ack);
  assert.deepEqual(f.effects(), ['down:KeyA', 'char:a', 'up:KeyA', 'down:Enter', 'char:\r', 'up:Enter', 'ime-set:に', 'ime-commit:日本', 'ime-commit:👍']);
});

test('a prevented keydown suppresses the model CHAR; refusals fail the record before dispatch', async () => {
  const f = fixture({ prevent: true }); await adopt(f);
  await f.consume(key('down', 'Enter', 'Enter')); await f.consume(key('up', 'Enter', 'Enter'));
  // The suppressed CHAR still reaches native (which drops it) so both sides agree the keydown's CHAR is spent.
  assert.deepEqual(f.effects(), ['down:Enter', 'char:\r', 'up:Enter']);
  const g = fixture(); await adopt(g);
  assert.equal((await g.consume(key('down', 'KeyV', 'v', { modifiers: { ...modifiers, ctrl: true } }))).error, 'clipboard-shortcut');
  assert.deepEqual(g.effects(), []);
});

test('controls and state records cancel owned state; seek restores checkpoints as blocked history', async () => {
  const f = fixture(); await adopt(f);
  await f.consume(key('down', 'ShiftLeft', 'Shift', { location: 1, modifiers: { ...modifiers, shift: true } }));
  const paused = f.request('control', { action: 'pause' }); await flush();
  assert.equal(f.native.at(-1).slot, 'cancel'); assert.ok(f.cancels.includes('pause')); assert.ok(f.reply(paused).ack);
  await f.consume(key('down', 'KeyB', 'B', { repeat: false, modifiers: { ...modifiers, shift: true } }));
  assert.equal(f.native.at(-1).effect.modifiers.shift, false, 'the cancelled Shift is masked, never re-pressed');
  await f.consume({ type: 'boundary', action: 'blur' });
  assert.deepEqual([f.native.at(-1).slot, f.native.at(-1).effect], ['cancel', undefined], 'a boundary record is not native data');
  f.resetSequence();
  f.request('control', { action: 'seek', timelineEpoch: 2, positionMs: 0, firstOffsetMs: 0, checkpoints: [] }); await flush();
  const unknown = f.request('consume', { timelineEpoch: 2, event: event(key('down')) }); await flush();
  assert.equal(f.reply(unknown).ack.trackState, 'gap'); assert.equal(f.native.filter(p => p.effect?.code === 'KeyA').length, 0);
});

test('release with a live key held awaits neutral live evidence; native focus loss cancels SDK state; teardown', async () => {
  const f = fixture({ liveDown: true }); await adopt(f);
  const released = f.request('control', { action: 'release', timelineEpoch: 2 }); await flush();
  assert.equal(f.reply(released).ack.resynced, false);
  f.deliver({ type: 'keyboard-live', neutral: true }); await flush();
  assert.deepEqual(f.sent.at(-1), { version: 1, type: 'resync', identity: { ...identity, timelineEpoch: 2 } });
  const g = fixture({ answer: 'hold' });
  g.request('adopt', { trackDescriptors: [track] }); await flush(); g.answer(g.native[0]); await flush();
  g.deliver({ type: 'keyboard-cancelled', reason: 'blur' }); g.deliver({ type: 'mouse-cancelled', reason: 'blur' });
  assert.deepEqual(g.cancels, ['adopt', 'blur'], 'only the keyboard lane event reaches the keyboard adapter');
  g.deliver({ type: 'keyboard', seq: 999, slot: 'data', ok: true, dispatched: 1 }); // nothing pending: ignored
  g.driver.dispose(); g.deliver({ type: 'keyboard-cancelled', reason: 'blur' }); assert.deepEqual(g.cancels, ['adopt', 'blur']);
});

test('prepare refuses several keyboard tracks and foreign units', async () => {
  const f = fixture();
  const two = f.request('adopt', { tracks: ['keyboard', 'k2'], trackDescriptors: [track, { ...track, trackId: 'k2' }] }); await flush();
  assert.match(f.reply(two).error, /keyboard-tracks-unrepresentable|unsupported/);
  const g = fixture();
  const units = g.request('adopt', { trackDescriptors: [{ ...track, units: 'physical-and-text' }] }); await flush();
  assert.equal(g.reply(units).error, 'unsupported-mode');
});
