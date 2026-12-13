import test from 'node:test';
import assert from 'node:assert/strict';
import { createNativeHandsAdapter } from '../src/recorded-hands-native.ts';
import { connectNativeRecordedInput } from '../src/recorded-input-native.ts';
import { HandFrameIngress } from '../src/hand-source.ts';
import { HandInput } from '../src/hands.ts';
import { decodeMessage, type HandsMessage } from '../src/protocol.ts';
import { handsMessage } from './fixtures.ts';
import { recordedInputConformanceV1 } from './recorded-input-conformance.ts';
import type { RecordedInputConsumerRequest, RecordedInputEvent } from '../src/recorded-input.ts';
const track = { ...recordedInputConformanceV1.tracks.find(t => t.kind === 'hands')!, mode: 'raw', stage: 'provider-publication', stateRecords: 1 as const };
const permit = { targetId: 'target', targetEpoch: 'run', consumerEpoch: 'document', surfaceId: 'main', enabledKinds: ['hands'] };
const identity = { targetId: 'target', targetEpoch: 'run', consumerEpoch: 'document', leaseId: 'lease', timelineEpoch: 1 };
const flush = async () => { for (let n = 0; n < 80; n++) await Promise.resolve(); };
function fixture(policy: 'native' | 'off' | 'webxr' = 'native') {
  let wall = 1000, receive!: (s: string) => void, reset = 0, paused = false, cleanup: (() => void) | null = null;
  let holdRelease = false, nativeReceipt: object | null = null;
  const input = new HandInput(), ingress = new HandFrameIngress(input, policy, () => wall), sent: any[] = [];
  let adapter!: ReturnType<typeof createNativeHandsAdapter>;
  const driver = connectNativeRecordedInput({ recordedInputListen(cb) { receive = cb; return true; }, recordedInputSend(text) {
    const p = JSON.parse(text); sent.push(p);
    if (p.type === 'hands' && p.release) {
      const receipt = { version: 1, type: 'hands', seq: p.seq, slot: 'cancel', ok: true, resynced: false };
      if (holdRelease) nativeReceipt = receipt; else queueMicrotask(() => receive(JSON.stringify(receipt)));
    }
    return true;
  } }, (_mouse, lane) => [adapter = createNativeHandsAdapter(lane, ingress, { wallNow: () => wall, paused: () => paused, resetInteraction() { reset++; }, scheduleCleanup(fn) { cleanup = fn; return () => { cleanup = null; }; } })])!;
  const deliver = (p: object) => receive(JSON.stringify({ version: 1, ...p })); deliver({ type: 'bind', permit });
  let id = 0, seq = 0, command = 0, timeline = 1;
  const request = async (role: RecordedInputConsumerRequest['role'], fields: Partial<RecordedInputConsumerRequest> = {}) => {
    const n = ++id;
    deliver({ type: 'request', id: n, request: { ...identity, timelineEpoch: timeline, role, sequence: role === 'adopt' ? 0 : role === 'consume' ? ++seq : ++command,
      tracks: [track.trackId], positionMs: 0, inMs: 0, outMs: 10000, ...fields } });
    await flush(); return sent.find(p => p.type === 'reply' && p.id === n);
  };
  const event = (offsetMs: number, pinch = false): RecordedInputEvent => ({ trackId: track.trackId, trackSequence: seq + 1, clipSequence: seq + 1, offsetMs,
    sourceSequence: seq + 1, originalCaptureMs: offsetMs, originalPublishMs: offsetMs + 5, arrivalMs: null, uncertaintyMs: 0, origin: 'source',
    data: { type: 'hands', frame: decodeMessage(handsMessage([{ id: 1, pinch }], offsetMs, seq + 1)) as HandsMessage } });
  return { adapter, driver, input, ingress, sent, deliver, request, event,
    holdRelease() { holdRelease = true; }, receipt() { assert.ok(nativeReceipt); receive(JSON.stringify(nativeReceipt)); nativeReceipt = null; },
    expireCleanup() { assert.ok(cleanup); cleanup(); }, get reset() { return reset; }, now: () => wall, advance(ms: number) { wall += ms; },
    pause(v: boolean) { paused = v; adapter.setPaused(v); }, timeline() { timeline++; seq = 0; },
    async adopt(positionMs = 0) { const result = await request('adopt', { positionMs, trackDescriptors: [track], nextInputOffsets: { hands: positionMs } }); assert.ok(result.ack, JSON.stringify(result)); },
    async complete(positionMs = 0, next: number | undefined = positionMs) { const result = await request('control', { action: 'reconstructionComplete', positionMs, nextInputOffsets: next === undefined ? {} : { hands: next } }); assert.ok(result.ack, JSON.stringify(result)); },
  };
}
test('native policy only; adoption reuses ingress and gates live synchronously before ACK', async () => {
  for (const policy of ['off','webxr'] as const) {
    const f = fixture(policy); assert.equal(f.driver.supported()[0].available, false);
    const refused = await f.request('adopt', { trackDescriptors: [track] }); assert.equal(refused.error, 'kind-unavailable');
    assert.equal(f.adapter.active, false); assert.equal(f.reset, 0, 'preflight refusal cannot acquire/reset'); f.driver.dispose(); f.adapter.dispose();
  }
  const f = fixture(); await f.adopt(); assert.ok(f.adapter.active); assert.ok(f.reset > 0);
  assert.equal(f.adapter.live(1,1000,0), false); assert.deepEqual(f.adapter.sample(), []); f.driver.dispose(); f.adapter.dispose();
});
test('delayed next observation: 0 → wall/sample 32 → next at 16 clamps at negotiated frontier, then consumes once', async () => {
  const f = fixture(); await f.adopt(); await f.complete();
  assert.ok((await f.request('consume', { event: f.event(0), nextInputOffsets: { hands: 16 } })).ack);
  f.advance(32); assert.ok(f.adapter.sample().length); assert.equal(f.adapter.source.inputTime, 1016);
  const r = await f.request('consume', { positionMs: 16, event: f.event(16), nextInputOffsets: {} }); assert.ok(r.ack, JSON.stringify(r));
  assert.equal(r.ack.sequence, 2); f.advance(1000); assert.deepEqual(f.adapter.sample(), [], 'no known successor: ordinary hand support expires');
  f.driver.dispose(); f.adapter.dispose();
});
test('a missing other-kind event clamps hand input time on the shared clock, not the later hand frontier', async () => {
  const f = fixture(); await f.adopt(); await f.complete();
  await f.request('consume', { event: f.event(0), nextInputOffsets: { mouse: 2, hands: 16 } });
  f.advance(32); f.adapter.sample(); assert.equal(f.adapter.source.inputTime, 1002, 'missing mouse 2 cannot let hands advance to 16');
  const request = { ...identity, role: 'consume' as const, sequence: 2, tracks: [track.trackId], positionMs: 2, inMs: 0, outMs: 10000, nextInputOffsets: { mouse: 4, hands: 16 } };
  f.adapter.advanceClock!({ request, tracks: [track], signal: new AbortController().signal, assertCurrent() {} });
  f.advance(32); f.adapter.sample(); assert.equal(f.adapter.source.inputTime, 1004);
  f.driver.dispose(); f.adapter.dispose();
});
test('Pause freezes the source/hold; seek warm-up emits no history; release awaits post-Resume fresh live', async () => {
  const f = fixture(); await f.adopt(); await f.complete();
  await f.request('consume', { event: f.event(0), nextInputOffsets: { hands: 16 } }); const before = f.adapter.sample();
  f.pause(true); await f.request('control', { action: 'pause', nextInputOffsets: { hands: 16 } }); f.advance(60000);
  assert.equal(f.adapter.sample(), before);
  const history: string[] = []; f.input.on(e => history.push(e.type)); f.timeline();
  await f.request('control', { action: 'seek', positionMs: 500, nextInputOffsets: { hands: 500 } }); history.length = 0;
  await f.request('consume', { positionMs: 500, event: f.event(400, true), silent: true, nextInputOffsets: { hands: 500 } }); await f.complete(500);
  assert.deepEqual(history, []); assert.equal(f.adapter.source.visibleCapture, null);
  f.timeline(); const released = await f.request('control', { action: 'release', positionMs: 500 }); assert.equal(released.ack.resynced, false); assert.equal(f.adapter.active, false);
  f.advance(1); assert.equal(f.adapter.live(2,f.now(),0), false); f.pause(false); f.advance(1);
  assert.equal(f.adapter.live(2,f.now(),0), false); assert.equal(f.adapter.live(3,f.now(),0), true);
  assert.equal(f.sent.at(-1).type, 'resync'); f.driver.dispose(); f.adapter.dispose();
});
test('native cleanup of a tentative kind cancels live ingress even before the deferred mixed adopt reaches Runtime', () => {
  const f = fixture();
  const frame = decodeMessage(handsMessage([{ id: 9, pinch: true, grabbing: true }], f.now())) as HandsMessage;
  assert.ok(f.ingress.push('native', frame, f.now(), f.ingress.generation));
  assert.equal(f.input.sample(f.now()).length, 1); assert.equal(f.adapter.active, false);
  f.deliver({ type: 'hands-lost', token: 42 });
  assert.equal(f.adapter.active, false, 'no fabricated replay adoption'); assert.ok(f.reset > 0);
  assert.deepEqual(f.input.sample(f.now()), []);
  assert.deepEqual(f.sent.at(-1), { version: 1, type: 'hands', slot: 'cancel', token: 42, done: true });
  f.driver.dispose(); f.adapter.dispose();
});
test('native-owned lane loss releases the runtime and answers its exact token without render/control ACK', async () => {
  const f = fixture(); await f.adopt(); await f.complete(); await f.request('consume', { event: f.event(0), nextInputOffsets: {} });
  f.deliver({ type: 'hands-lost', token: 42 }); assert.equal(f.adapter.active, false);
  assert.deepEqual(f.sent.at(-1), { version: 1, type: 'hands', slot: 'cancel', token: 42, done: true });
  f.deliver({ type: 'retire' }); assert.equal(f.adapter.live(1,999,0), false); f.driver.dispose(); f.adapter.dispose();
});
for (const ending of ['cleanup-unverified', 'retire-without-receipt']) test(`unverified ${ending} ends runtime muting without a renderer tick or another caller`, async () => {
  const f = fixture(); await f.adopt(); await f.complete();
  await f.request('consume', { event: f.event(0, true), nextInputOffsets: {} }); assert.ok(f.adapter.sample().length);
  assert.equal(f.adapter.live(10, f.now(), 0), false);
  if (ending === 'cleanup-unverified') f.deliver({ type: 'hands-cancelled', reason: ending });
  else { f.deliver({ type: 'retire' }); assert.equal(f.adapter.active, true); f.advance(5000); f.expireCleanup(); }
  assert.equal(f.adapter.active, false); assert.deepEqual(f.input.sample(f.now()), []);
  assert.equal(f.adapter.live(11, f.now(), 0), true, 'no replay-owned barrier survives fail-open');
  f.driver.dispose(); f.adapter.dispose();
});
// Runtime binding of the shared lane table's live-up/receipt ordering: proof must survive
// both the native cancellation wait and the consumer's cleanup continuation, never only its last frame.
for (const timing of ['before-native-receipt', 'after-receipt-before-cleanup', 'after-release-ack']) test(`hands lane release/live receipt table: ${timing}`, async () => {
  const f = fixture(); await f.adopt(); await f.complete();
  f.holdRelease(); f.timeline();
  await f.request('control', { action: 'release' }); // still waiting on the delayed native receipt
  assert.equal(f.adapter.active, false);
  const live = () => { f.advance(1); assert.equal(f.adapter.live(1, f.now(), 0), true); };
  if (timing === 'before-native-receipt') live();
  f.receipt();
  if (timing === 'after-receipt-before-cleanup') live();
  await flush();
  const ack = f.sent.filter(p => p.type === 'reply').at(-1).ack;
  assert.equal(ack.resynced, timing !== 'after-release-ack');
  if (timing === 'after-release-ack') { live(); assert.equal(f.sent.at(-1).type, 'resync'); }
  f.timeline(); await f.adopt(); // cleanup returned ownership; another replay is admitted
  assert.equal(f.adapter.active, true); f.driver.dispose(); f.adapter.dispose();
});
for (const offset of [999, 2000]) test(`managed seek rejects history outside its half-open causal prefix: ${offset}`, async () => {
  const f = fixture(); await f.adopt(2000);
  const result = await f.request('consume', { positionMs: 2000, event: f.event(offset), silent: true });
  assert.equal(result.error, 'event-frontier'); assert.equal(f.adapter.source.visibleCapture, null); f.driver.dispose(); f.adapter.dispose();
});
test('managed seek enforces the shared observation count and wall deadline without rendering', async () => {
  const f = fixture(); await f.adopt(1000);
  for (let n = 0; n < 2000; n++) {
    const e = f.event(n / 4); (e.data as any).frame.hands = [];
    assert.ok((await f.request('consume', { positionMs: 1000, event: e, silent: true })).ack);
  }
  assert.equal((await f.request('consume', { positionMs: 1000, event: f.event(501), silent: true })).error, 'reconstruction-bound');
  assert.equal(f.adapter.source.visibleCapture, null); f.driver.dispose(); f.adapter.dispose();
  const g = fixture(); await g.adopt(2000); g.advance(5001);
  assert.equal((await g.request('control', { action: 'reconstructionComplete', positionMs: 2000 })).error, 'reconstruction-timeout');
  g.driver.dispose(); g.adapter.dispose();
});
test('Pause can freeze the acknowledged position ahead of the last render sample', async () => {
  const f = fixture(); await f.adopt(); await f.complete();
  await f.request('consume', { event: f.event(0), nextInputOffsets: { hands: 100 } }); f.adapter.sample();
  const reply = await f.request('control', { action: 'pause', positionMs: 16, nextInputOffsets: { hands: 100 } });
  assert.ok(reply.ack, JSON.stringify(reply)); f.advance(60000); assert.ok(f.adapter.sample().length); assert.equal(f.adapter.source.inputTime, 1016);
  f.driver.dispose(); f.adapter.dispose();
});
