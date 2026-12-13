import test from 'node:test';
import assert from 'node:assert/strict';
import { connectNativeRecordedInput, createNativeMouseAdapter } from '../src/core.ts';
import { recordedInputConformanceV1 } from './recorded-input-conformance.ts';
import type { RecordedInputConsumerRequest, RecordedInputEvent, RecordedInputTrack } from '../src/recorded-input.ts';

// The adapter's native sink is simulated here: these tests cover lane/state decisions, not native dispatch fidelity
// (that is the real-CEF fixture's job).
const base = recordedInputConformanceV1.tracks.find(t => t.kind === 'mouse')!;
const track: RecordedInputTrack = { ...base, stateRecords: 1 };
const permit = { targetId: 'target', targetEpoch: 'run', consumerEpoch: 'document', surfaceId: 'main', enabledKinds: ['mouse'] };
const identity = { targetId: permit.targetId, targetEpoch: permit.targetEpoch, consumerEpoch: permit.consumerEpoch, leaseId: 'lease', timelineEpoch: 1 };
const flush = async () => { for (let i = 0; i < 80; i++) await Promise.resolve(); };
const modifiers = { shift: false, ctrl: false, alt: false, meta: false, capsLock: false, numLock: false };
const pointer = (action: 'down' | 'up' | 'move', button: number, buttons: number) => ({ type: 'pointer' as const, action, pointerId: 1, button, buttons, modifiers,
  x: .5, y: .5, width: 640, height: 480, scale: 1, mapping: 'app-surface/1', mode: 'absolute' as const, wheelX: 0, wheelY: 0, wheelZ: 0, wheelUnit: 'pixel' as const, captureGeneration: 0 });
let clip = 0;
const event = (data: RecordedInputEvent['data'], origin: RecordedInputEvent['origin'] = 'source'): RecordedInputEvent =>
  ({ trackId: 'mouse', trackSequence: ++clip, clipSequence: clip, offsetMs: 0, sourceSequence: clip, originalCaptureMs: 0, originalPublishMs: 0, arrivalMs: 0, uncertaintyMs: 0, origin, data });

function fixture(options: { available?: boolean; answer?: 'auto' | 'hold'; liveDown?: boolean } = {}) {
  let receive!: (value: string) => void; const sent: any[] = [], native: any[] = [], cancels: string[] = [];
  let available = options.available ?? true;
  const answer = (p: any, fields: object = {}) => receive(JSON.stringify({ version: 1, type: 'mouse', seq: p.seq, slot: p.slot, ok: true, dispatched: 1, prevented: false,
    resynced: p.release ? !options.liveDown : false, ...fields }));
  const driver = connectNativeRecordedInput({ recordedInputListen(callback) { receive = callback; return true; }, recordedInputSend(value) {
    const p = JSON.parse(value); if (p.type === 'mouse') { native.push(p); if (options.answer !== 'hold') queueMicrotask(() => answer(p)); } else sent.push(p);
    return true;
  } }, lane => [createNativeMouseAdapter(lane, { cancel: reason => cancels.push(reason), available: () => ({ available, reason: available ? '' : 'mouse-unbound' }) })])!;
  const deliver = (packet: object) => receive(JSON.stringify({ version: 1, ...packet }));
  deliver({ type: 'bind', permit });
  let id = 0, sequence = 0, command = 0;
  const request = (role: RecordedInputConsumerRequest['role'], fields: Partial<RecordedInputConsumerRequest> = {}) => {
    const r: RecordedInputConsumerRequest = { ...identity, role, sequence: role === 'adopt' ? 0 : role === 'consume' ? ++sequence : ++command, tracks: ['mouse'], positionMs: 0, inMs: 0, outMs: 1000, ...fields };
    deliver({ type: 'request', id: ++id, request: r }); return id;
  };
  const reply = (n: number) => sent.find(p => p.type === 'reply' && p.id === n);
  return { driver, deliver, request, reply, sent, native, cancels, answer, setAvailable(v: boolean) { available = v; }, resetSequence() { sequence = 0; } };
}
const adopt = async (f: ReturnType<typeof fixture>, initialState?: object) => {
  const n = f.request('adopt', { trackDescriptors: [{ ...track, ...(initialState ? { initialState } : {}) } as RecordedInputTrack] }); await flush(); return f.reply(n);
};

test('mouse adapter negotiates state records and reports unbound surfaces as unavailable, never omitted', async () => {
  const f = fixture({ available: false });
  const ready = f.sent.find(p => p.type === 'ready');
  assert.equal(ready.stateRecords, 1);
  assert.equal(ready.kindResultProtocol, 1); assert.equal(ready.kindResults, undefined, 'an unconfirmed request is not mixed support');
  assert.deepEqual(ready.supported, [{ kind: 'mouse', schema: 'app-mouse-v1', mode: 'default', enabled: true, available: false, reason: 'mouse-unbound' }]);
  f.setAvailable(true); f.driver.refreshSupport();
  assert.deepEqual(f.sent.at(-1), { version: 1, type: 'support', inputFrontiers: 1, kindResultProtocol: 1, supported: [{ kind: 'mouse', schema: 'app-mouse-v1', mode: 'default', enabled: true, available: true, reason: '' }], stateRecords: 1 });
});

test('adoption cancels first; recorded pointers dispatch on the data slot only after a native receipt', async () => {
  const f = fixture({ answer: 'hold' });
  const adopted = f.request('adopt', { trackDescriptors: [track] }); await flush();
  assert.deepEqual(f.native.map(p => p.slot), ['cancel']); assert.equal(f.reply(adopted), undefined, 'adoption waits for native cancellation');
  f.answer(f.native[0]); await flush(); assert.ok(f.reply(adopted)?.ack);
  const consumed = f.request('consume', { event: event(pointer('down', 0, 1)) }); await flush();
  assert.equal(f.native[1].slot, 'data'); assert.deepEqual(f.native[1].effect, pointer('down', 0, 1));
  assert.equal(f.reply(consumed), undefined, 'no credit before the native dispatch receipt');
  f.answer(f.native[1]); await flush(); assert.equal(f.reply(consumed).ack.trackState, 'ready');
});

test('state records and controls cancel owned state without a recorded up; a fresh down presses again', async () => {
  const f = fixture(); await adopt(f);
  f.request('consume', { event: event(pointer('down', 0, 1)) }); await flush();
  f.request('consume', { event: event({ type: 'state', action: 'cancel', reason: 'blur' } as any, 'boundary') }); await flush();
  assert.deepEqual(f.native.slice(-1).map(p => [p.slot, p.effect]), [['cancel', undefined]]); assert.ok(f.cancels.includes('blur'));
  const up = f.request('consume', { event: event(pointer('up', 0, 0)) }); await flush();
  assert.equal(f.native.filter(p => p.effect?.action === 'up').length, 0, 'the old recorded up activates nothing');
  assert.equal(f.reply(up).ack.trackState, 'ready');
  f.request('consume', { event: event(pointer('down', 0, 1)) }); await flush();
  assert.equal(f.native.filter(p => p.effect?.action === 'down').length, 2);
  const paused = f.request('control', { action: 'pause' }); await flush();
  assert.equal(f.native.at(-1).slot, 'cancel'); assert.ok(f.cancels.includes('pause')); assert.ok(f.reply(paused).ack);
});

test('seek restores checkpoint state as blocked history and unknown state as disarmed', async () => {
  const f = fixture(); await adopt(f, { known: true, held: ['button:0'], modifiers: 0, focus: true, capture: null, composition: null });
  const held = f.request('consume', { event: event(pointer('move', -1, 1)) }); await flush();
  // Blocked history: the pointer may hover, but the checkpoint-held button is masked off, never pressed or dragged.
  assert.deepEqual(f.native.filter(p => p.slot === 'data').map(p => [p.effect.action, p.effect.buttons]), [['move', 0]]);
  assert.equal(f.reply(held).ack.trackState, 'ready');
  f.resetSequence();
  f.request('control', { action: 'seek', timelineEpoch: 2, positionMs: 0, firstOffsetMs: 0, checkpoints: [] }); await flush();
  const unknown = f.request('consume', { timelineEpoch: 2, event: event(pointer('down', 0, 1)) }); await flush();
  assert.equal(f.reply(unknown).ack.trackState, 'gap'); assert.equal(f.native.filter(p => p.effect?.action === 'down').length, 0);
});

test('state-record origins follow the broker whitelist; derived and replay observations are refused', async () => {
  const f = fixture(); await adopt(f);
  const derived = f.request('consume', { event: event(pointer('down', 0, 1), 'derived') }); await flush();
  assert.equal(f.reply(derived).error, 'origin-refused');
  const f2 = fixture(); await adopt(f2);
  const gap = f2.request('consume', { event: event({ type: 'gap', throughSequence: 1000, reason: 'source-gap' } as any, 'boundary') }); await flush();
  assert.ok(f2.reply(gap).ack, JSON.stringify(f2.reply(gap)));
  const replay = f2.request('consume', { event: event({ type: 'state', action: 'focus', focused: true } as any, 'replay') }); await flush();
  assert.equal(f2.reply(replay).error, 'origin-refused');
});

test('release with a live button held awaits neutral live evidence, then acknowledges the resync', async () => {
  const f = fixture({ liveDown: true }); await adopt(f);
  const released = f.request('control', { action: 'release', timelineEpoch: 2 }); await flush();
  assert.equal(f.reply(released).ack.resynced, false);
  f.deliver({ type: 'mouse-live', neutral: true }); await flush();
  assert.deepEqual(f.sent.at(-1), { version: 1, type: 'resync', identity: { ...identity, timelineEpoch: 2 } });
});

test('native focus loss cancels SDK state; a late or superseded native answer is ignored', async () => {
  const f = fixture({ answer: 'hold' });
  f.request('adopt', { trackDescriptors: [track] }); await flush(); f.answer(f.native[0]); await flush();
  f.deliver({ type: 'mouse-cancelled', reason: 'blur' }); assert.deepEqual(f.cancels, ['adopt', 'blur']);
  f.deliver({ type: 'mouse', seq: 999, slot: 'data', ok: true, dispatched: 1 }); // nothing pending: ignored
  f.driver.dispose(); f.deliver({ type: 'mouse-cancelled', reason: 'blur' }); assert.deepEqual(f.cancels, ['adopt', 'blur']);
});

test('a consumer without state-record adapters refuses state-record tracks and source-only origins stay enforced', async () => {
  let receive!: (value: string) => void; const sent: any[] = [];
  const plain = { kind: 'mouse', support: () => [{ schema: 'app-mouse-v1', mode: 'default', available: true, reason: '' }],
    prepare() { return undefined; }, gate() { return undefined; }, async adopt() {}, async consume() { return 'ready' as const; }, async control() { return 'ready' as const; }, async release() { return { resynced: true }; } };
  connectNativeRecordedInput({ recordedInputListen(callback) { receive = callback; return true; }, recordedInputSend(value) { sent.push(JSON.parse(value)); return true; } }, [plain]);
  receive(JSON.stringify({ version: 1, type: 'bind', permit }));
  assert.equal(sent.find(p => p.type === 'ready').stateRecords, undefined);
  receive(JSON.stringify({ version: 1, type: 'request', id: 1, request: { ...identity, role: 'adopt', sequence: 0, tracks: ['mouse'], positionMs: 0, inMs: 0, outMs: 1000, trackDescriptors: [track] } }));
  await flush(); assert.equal(sent.find(p => p.id === 1).error, 'state-records-unavailable');
});
