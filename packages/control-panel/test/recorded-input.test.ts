import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { RecordedInputBroker, InputActivityRegistry, type RecordedInputConsumerRequest, type RecordedInputConsumerAck } from '../src/recorded-input.ts';
import { RecordedDigitalState } from '@app/runtime/recorded-input-source';
import { recordedInputConformanceV1, createRecordedInputConformanceHarness } from '@app/runtime/testing';
import type { RecordedInputState, RecordedInputEvent, RecordedInputTarget, RecordedInputAdopt } from '@app/runtime/recorded-input';
const flush = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };
const defer = () => { let resolve!: () => void; const promise = new Promise<void>(r => { resolve = r; }); return { promise, resolve }; };
const fixture = recordedInputConformanceV1;
const order = fixture.cases.find(c => c.id === 'global-equal-time-order')!;
const events = order.steps.map(s => s.payload as RecordedInputEvent);
function setup(t: any, options: { first?: number | null; duration?: number; supported?: string[]; paused?: boolean; activities?: InputActivityRegistry } = {}) {
  let wall = 1000, resynced = true, epoch = 0;
  const broker = new RecordedInputBroker({ now: () => wall, activities: options.activities });
  const root = resolve(process.env.XRB_TEST_ROOT ?? '.artifacts/recorded-input-tests'); mkdirSync(root, { recursive: true });
  const abort = new AbortController(), scope = { owner: 'fixture-recorder', workspace: mkdtempSync(join(root, 'home-')), signal: abort.signal };
  const digital = new RecordedDigitalState(), delivered: string[] = [], requests: RecordedInputConsumerRequest[] = [], cancellations: string[] = [];
  let barrier: { role: string; gate: ReturnType<typeof defer> } | undefined; let mutateAck: ((a: RecordedInputConsumerAck, r: RecordedInputConsumerRequest) => RecordedInputConsumerAck) | undefined;
  const descriptor: RecordedInputTarget = { targetId: 'target-1', targetEpoch: 'run-1', consumerEpoch: 'document-1', surfaceId: 'app-surface', kind: 'fixture', label: 'Fixture target', running: true, paused: options.paused ?? false,
    supported: fixture.tracks.filter(x => !options.supported || options.supported.includes(x.kind)).map(x => ({ kind: x.kind, schema: x.schema, mode: x.mode, enabled: true, available: true, reason: '' })) };
  const registration = broker.registerTarget(descriptor, { async request(r, signal) {
    requests.push(r); if (barrier?.role === r.role) await barrier.gate.promise;
    if (signal.aborted) throw new Error('retired');
    if (r.role !== 'consume') { epoch = r.timelineEpoch; if (r.action !== 'resume' && r.action !== 'reconstructionComplete') { digital.neutralize(r.action ?? 'adopt'); cancellations.push(r.action ?? 'adopt'); } }
    if (r.role === 'consume') { assert.equal(r.timelineEpoch, epoch); if (r.event!.data.type !== 'hands' && r.event!.data.type !== 'state') digital.apply(r.event!.data, r.silent); delivered.push(`${r.event!.trackId}:${r.event!.clipSequence}`); }
    if (r.checkpoints) for (const c of r.checkpoints) digital.restore(c.state as any);
    const a: RecordedInputConsumerAck = { targetId: r.targetId, targetEpoch: r.targetEpoch, consumerEpoch: r.consumerEpoch, leaseId: r.leaseId, timelineEpoch: r.timelineEpoch, role: r.role, sequence: r.sequence, tracks: [...r.tracks],
      ...(r.event ? { trackId: r.event.trackId, clipSequence: r.event.clipSequence, trackSequence: r.event.trackSequence, trackState: r.event.data.type === 'hands' || digital.snapshot().known ? 'ready' as const : 'awaiting-resync' as const } : {}), ...(r.action === 'release' ? { resynced } : {}), trackStates: r.tracks.map(trackId => ({ trackId, status: trackId === 'hands' || digital.snapshot().known ? 'ready' : 'awaiting-resync' })) };
    return mutateAck ? mutateAck(a, r) : a;
  } });
  t.after(async () => { registration.retire(); await broker.close(); rmSync(scope.workspace, { recursive: true, force: true }); });
  const cap = broker.capability(scope);
  const request: RecordedInputAdopt = { requestId: 'request-1', targetId: descriptor.targetId, targetEpoch: descriptor.targetEpoch, consumerEpoch: descriptor.consumerEpoch, clipId: 'fixture-clip', tracks: fixture.tracks, durationMs: options.duration ?? 1000, inMs: 0, outMs: options.duration ?? 1000, positionMs: 0, firstOffsetMs: options.first === undefined ? 0 : options.first };
  let state: RecordedInputState;
  return { broker, cap, scope, abort, descriptor, registration, digital, delivered, requests, cancellations, request,
    advance(ms: number) { wall += ms; broker.tick(); }, now: () => wall,
    setBarrier(role: string) { const gate = defer(); barrier = { role, gate }; return () => { barrier = undefined; gate.resolve(); }; },
    setAck(fn: typeof mutateAck) { mutateAck = fn; }, setResynced(v: boolean) { resynced = v; },
    async adopt(overrides: Partial<RecordedInputAdopt> = {}) { state = await cap.adopt({ ...request, ...overrides }); return state; },
    async control(action: Parameters<typeof cap.control>[0]['action'], fields: object = {}) { const s = cap.state(state.leaseId); state = await cap.control({ leaseId: s.leaseId, consumerEpoch: s.consumerEpoch, timelineEpoch: s.timelineEpoch, commandId: s.commandId + 1, action, ...fields }); return state; },
    get state() { return cap.state(state.leaseId); },
    send(e: RecordedInputEvent, nextOffsetMs: number | null = null) { const s = cap.state(state.leaseId); return cap.send({ leaseId: s.leaseId, consumerEpoch: s.consumerEpoch, timelineEpoch: s.timelineEpoch, deliverySequence: s.consumedSequence + 1, event: e, phase: 'play', nextOffsetMs }); },
  };
}
test('input-frontier revision is additive and carries first, next and empty-tail offsets only when negotiated', async t => {
  const legacy = setup(t, { supported: ['hands'] }); await legacy.adopt();
  assert.equal(legacy.requests[0].nextInputOffsets, undefined);
  const f = setup(t, { supported: ['hands'] }); f.registration.update({ ...f.descriptor, inputFrontiers: 1 });
  await f.adopt(); assert.deepEqual(f.requests[0].nextInputOffsets, { hands: 0 });
  await f.control('reconstructionComplete'); await f.send(events[2], 16);
  assert.deepEqual(f.requests.at(-1)!.nextInputOffsets, { hands: 16 });
  f.advance(32); const next = { ...events[2], trackSequence: 2, clipSequence: 4, offsetMs: 16 };
  await f.send(next, null); assert.deepEqual(f.requests.at(-1)!.nextInputOffsets, {});
  await f.control('seek', { positionMs: 200, firstOffsetMs: 250 });
  assert.deepEqual(f.requests.at(-1)!.nextInputOffsets, { hands: 250 });
  await f.control('reconstructionComplete'); assert.deepEqual(f.requests.at(-1)!.nextInputOffsets, { hands: 250 });
  await f.control('pause'); assert.deepEqual(f.requests.at(-1)!.nextInputOffsets, { hands: 250 });
  await f.control('resume'); assert.deepEqual(f.requests.at(-1)!.nextInputOffsets, { hands: 250 });
  await f.control('range', { positionMs: 300, inMs: 300, outMs: 800, firstOffsetMs: null });
  assert.deepEqual(f.requests.at(-1)!.nextInputOffsets, {});
});
test('mixed frontiers follow the consumed kind only, including equal times, resets and independent empty tails', async t => {
  const f = setup(t, { supported: ['hands','mouse'] }); f.registration.update({ ...f.descriptor, inputFrontiers: 1 });
  await f.adopt({ firstInputOffsets: { hands: 0, mouse: 2 } });
  assert.deepEqual(f.requests[0].nextInputOffsets, { hands: 0, mouse: 2 });
  await f.control('reconstructionComplete');
  const send = async (event: RecordedInputEvent, nextOffsetMs: number | null, nextInputOffsets: Record<string, number>) => {
    const s = f.state;
    return f.cap.send({ leaseId: s.leaseId, consumerEpoch: s.consumerEpoch, timelineEpoch: s.timelineEpoch, deliverySequence: s.consumedSequence + 1, event, nextOffsetMs, nextInputOffsets, phase: 'play' });
  };
  await send({ ...events[2], clipSequence: 1 }, 2, { hands: 16, mouse: 2 });
  assert.deepEqual(f.requests.at(-1)!.nextInputOffsets, { hands: 16, mouse: 2 });
  f.advance(32); // Global time stops at mouse 2 even though hand sampling has its own 16 frontier.
  assert.equal(f.state.positionMs, 2);
  await send({ ...events[0], offsetMs: 2, clipSequence: 2 }, 2, { hands: 16, mouse: 2 });
  await send({ ...events[0], offsetMs: 2, clipSequence: 3, trackSequence: 2 }, 16, { hands: 16 });
  assert.deepEqual(f.requests.at(-1)!.nextInputOffsets, { hands: 16 });
  f.advance(32); await send({ ...events[2], offsetMs: 16, clipSequence: 4, trackSequence: 2 }, null, {});
  assert.deepEqual(f.requests.at(-1)!.nextInputOffsets, {});
  await f.control('pause'); await f.control('seek', { positionMs: 100, firstOffsetMs: 120, firstInputOffsets: { hands: 120, mouse: 150 } });
  assert.deepEqual(f.requests.at(-1)!.nextInputOffsets, { hands: 120, mouse: 150 });
  await f.control('reconstructionComplete'); assert.equal(f.state.paused, true);
  assert.deepEqual(f.requests.at(-1)!.nextInputOffsets, { hands: 120, mouse: 150 });
  await f.control('range', { positionMs: 200, inMs: 200, outMs: 800, firstOffsetMs: null, firstInputOffsets: {} });
  assert.deepEqual(f.requests.at(-1)!.nextInputOffsets, {});
});
test('malformed mixed first frontiers refuse before activity and successor metadata cannot advance another kind', async t => {
  const f = setup(t, { supported: ['hands','mouse'] }); f.registration.update({ ...f.descriptor, inputFrontiers: 1 });
  for (const firstInputOffsets of [undefined, {}, { hands: 1 }, { hands: 0, mouse: -1 }, { hands: 0, keyboard: 2 }, { hands: 0, mouse: 1000 }]) {
    await assert.rejects(f.adopt(firstInputOffsets === undefined ? {} : { firstInputOffsets }), /input-frontier/); assert.equal(f.requests.length, 0);
  }
  await f.adopt({ firstInputOffsets: { hands: 0, mouse: 2 } }); await f.control('reconstructionComplete');
  const s = f.state;
  await assert.rejects(f.cap.send({ leaseId: s.leaseId, consumerEpoch: s.consumerEpoch, timelineEpoch: s.timelineEpoch, deliverySequence: 1,
    event: { ...events[2], clipSequence: 1 }, phase: 'play', nextOffsetMs: 3, nextInputOffsets: { hands: 16, mouse: 3 } }), /input-frontier/);
  assert.equal(f.delivered.length, 0, 'a successor cannot silently skip another kind\'s promised event');
});
test('current consumer support ACK is required before credit and Playing', async t => {
  const f = setup(t), unblock = f.setBarrier('adopt'); let done = false;
  const adoption = f.adopt().then(s => { done = true; return s; }); await flush(); assert.equal(done, false);
  assert.equal(f.requests.length, 1); assert.equal(f.delivered.length, 0); unblock();
  const state = await adoption; assert.equal(state.phase, 'reconstructing'); assert.equal(state.credit, 1);
  assert.equal((await f.control('reconstructionComplete')).consumedSequence, 0);
});
test('automatic supported projection and refusal of supported disabled/unavailable kind are atomic', async t => {
  const f = setup(t, { supported: ['hands'] }); const s = await f.adopt();
  assert.deepEqual(s.admitted, ['hands']); assert.deepEqual(s.unsupported, ['mouse','keyboard']);
  const g = setup(t, { activities: new InputActivityRegistry() });
  g.registration.update({ ...g.descriptor, supported: g.descriptor.supported.map(s => ({ ...s, enabled: s.kind !== 'keyboard' })) });
  await assert.rejects(g.adopt(), /kind-disabled/); assert.equal(g.requests.length, 0);
  await assert.rejects(g.adopt({ tracks: [{ ...fixture.tracks[0], schema: 'unsupported' }] }), /no-supported-tracks/);
});
test('verified incomplete prefix preserves integrity and rejects invalid metadata before any gate changes', async t => {
  const f = setup(t, { duration: 1000 });
  for (const integrity of [{ complete: false, endMs: 900, reason: 'recovered-prefix' }, { complete: false, endMs: 1000, reason: null }, { complete: false, endMs: 1000, reason: '' }, { complete: true, endMs: 1000, reason: 'hidden-partial' }, { complete: false, endMs: 1000, reason: 'recovered-prefix', journal: true }]) {
    await assert.rejects(f.adopt({ integrity } as any), /invalid-integrity/);
    assert.equal(f.requests.length, 0);
  }
  const integrity = { complete: false, endMs: 1000, reason: 'recovered-prefix' };
  const s = await f.adopt({ integrity }); assert.deepEqual(s.integrity, integrity); assert.ok(Object.isFrozen(s.integrity));
  await f.control('reconstructionComplete'); await f.send(events[0], null);
  assert.deepEqual(f.state.integrity, integrity);
  f.advance(1000); await flush(); assert.equal(f.state.phase, 'realtime'); assert.deepEqual(f.state.integrity, integrity);
  const g = setup(t, { first: 999 }); await g.adopt({ integrity }); await g.control('reconstructionComplete');
  await assert.rejects(g.send({ ...events[0], offsetMs: 1000 }), /event-frontier/);
  assert.equal(g.delivered.length, 0);
  const h = setup(t); assert.deepEqual((await h.adopt()).integrity, { complete: true, endMs: 1000, reason: null });
});
test('state records negotiate before adoption and retain one ordered ACK frontier without fabricated poses', async t => {
  const f = setup(t, { supported: ['hands'] });
  const track = { ...fixture.tracks.find(t => t.kind === 'hands')!, stateRecords: 1 as const };
  await assert.rejects(f.adopt({ tracks: [track] }), /state-records-unavailable/); assert.equal(f.requests.length, 0);
  f.registration.update({ ...f.descriptor, stateRecords: 1 }); await f.adopt({ tracks: [track] }); await f.control('reconstructionComplete');
  const metadata = { ...events[2], clipSequence: 1, trackSequence: 1, origin: 'boundary' as const, data: { type: 'state' as const, action: 'checkpoint' as const, state: { known: false } } };
  await f.send(metadata, 0); await f.send({ ...events[2], clipSequence: 2, trackSequence: 2 }, null);
  assert.deepEqual(f.delivered, ['hands:1','hands:2']); assert.equal(f.state.consumedSequence, 2);
  assert.equal(f.requests.filter(r => r.role === 'consume')[0].event!.data.type, 'state');
  const g = setup(t, { supported: ['hands'] }); g.registration.update({ ...g.descriptor, stateRecords: 1 }); await g.adopt({ tracks: [track] }); await g.control('reconstructionComplete');
  await assert.rejects(g.send({ ...metadata, origin: 'cleanup' }), /origin-refused/);
});
test('common shared oracle runs through actual serialized consumer request/ACK seam', async t => {
  const f = setup(t); await f.adopt(); await f.control('reconstructionComplete'); let index = 0;
  const harness = createRecordedInputConformanceHarness({ async dispatch(_op, value) { await f.send(value as RecordedInputEvent, ++index < 3 ? 0 : null); }, drive() { f.broker.tick(); }, snapshot() { return { delivered: f.delivered }; } });
  await harness.run(order); assert.equal(f.state.consumedSequence, 3); assert.equal(f.state.credit, 1);
});
for (const trace of fixture.cases.filter(c => ['atomic-supported-track-refusal','keyup-under-backpressure','derived-origin-refusal','consumer-retirement'].includes(c.id))) {
  test(`shared broker conformance: ${trace.id}`, async t => {
    const f = setup(t); let error = '', pending: Promise<RecordedInputState> | undefined, unblock: (() => void) | undefined;
    if (trace.id !== 'atomic-supported-track-refusal') { await f.adopt(); await f.control('reconstructionComplete'); }
    const harness = createRecordedInputConformanceHarness({ async dispatch(op, payload: any) {
      error = '';
      if (op === 'make-unavailable') f.registration.update({ ...f.descriptor, supported: f.descriptor.supported.map(s => ({ ...s, available: s.kind !== payload })) });
      else if (op === 'try-adopt') { try { await f.adopt(); } catch (e) { error = (e as Error).message; } }
      else if (op === 'block-consume') unblock = f.setBarrier('consume');
      else if (op === 'stage-event') { pending = f.send(payload, 0); await flush(); }
      else if (op === 'try-event') { try { await f.send(payload, null); } catch (e) { error = (e as Error).message; } }
      else if (op === 'unblock-consume') { unblock!(); await pending; }
      else if (op === 'event') await f.send(payload, null);
      else if (op === 'retire-consumer') f.registration.retire();
      else throw new Error('Unsupported conformance operation');
    }, async drive() { f.broker.tick(); await flush(); }, snapshot() { return { ...(trace.id === 'atomic-supported-track-refusal' ? {} : f.state), error, delivered: f.delivered }; } });
    await harness.run(trace);
  });
}
test('one global slot: key-up cannot overtake pending movement; Stop bypasses credit', async t => {
  const f = setup(t); await f.adopt(); await f.control('reconstructionComplete'); const unblock = f.setBarrier('consume');
  const first = f.send(events[0], 0); const rejection = assert.rejects(first, /source-released|operation-retired/); await flush();
  await assert.rejects(f.send(events[1], null), /credit-exhausted/); assert.equal(f.delivered.length, 0);
  const s = await f.control('release'); assert.equal(s.phase, 'realtime'); await rejection; unblock(); await flush(); assert.equal(f.delivered.length, 0);
});
test('wrong ACK role/identity and a lost consumer fail, never falsely restore live', async t => {
  const f = setup(t); f.setAck((a, r) => r.role === 'adopt' ? { ...a, role: 'consume' } : a);
  await assert.rejects(f.adopt(), /consumer-ack-invalid/); assert.equal(f.delivered.length, 0);
  const g = setup(t, { activities: new InputActivityRegistry() }); g.setAck(a => ({ ...a, consumerEpoch: 'old-document' }));
  await assert.rejects(g.adopt(), /consumer-ack-invalid/);
  await assert.rejects(g.adopt(), /source-busy/); // Unverified cleanup retains ownership.
});
test('five-second wall deadline retires delayed adoption and late completion cannot reopen a gate', async t => {
  const f = setup(t); const unblock = f.setBarrier('adopt'); const work = f.adopt(); const rejected = assert.rejects(work, /adopt-timeout/);
  await flush(); f.advance(5001); await rejected; unblock(); await flush(); assert.equal(f.delivered.length, 0);
  assert.ok(f.cancellations.includes('release'));
});
test('activity exclusion shares the capture owner scope, owner abort does not release before cleanup', async t => {
  const f = setup(t),activity=f.broker.activities.capability(f.scope);assert.equal(activity.available(),true);
  assert.equal(existsSync(join(f.scope.workspace,'.xrb')),false,'passive availability creates no lock directory');
  const capture = activity.reserveCapture();assert.equal(activity.available(),false);
  await assert.rejects(f.adopt(), /activity-busy/); capture.release();assert.equal(activity.available(),true);await f.adopt();assert.equal(activity.available(),false);
  assert.throws(() => f.broker.activities.capability(f.scope).reserveCapture(), /activity-busy/);
  const other = f.broker.capability({ ...f.scope, owner: 'another-owner', signal: new AbortController().signal });
  assert.throws(() => other.state(f.state.leaseId), /source-busy/);
  const unblock = f.setBarrier('control'); f.abort.abort(); await flush();
  assert.throws(() => f.broker.activities.capability({ ...f.scope, signal: new AbortController().signal }).reserveCapture(), /activity-busy/);
  unblock(); await flush();
  const next = f.broker.activities.capability({ ...f.scope, signal: new AbortController().signal }).reserveCapture(); next.release();
});
test('duplicates consume once; conflicting data cannot be acknowledged as identical', async t => {
  const f = setup(t); await f.adopt(); await f.control('reconstructionComplete'); const original = f.state;
  const request = { leaseId: original.leaseId, consumerEpoch: original.consumerEpoch, timelineEpoch: original.timelineEpoch, deliverySequence: 1, event: events[0], nextOffsetMs: null, phase: 'play' as const };
  await f.cap.send(request); await f.cap.send(structuredClone(request)); assert.deepEqual(f.delivered, ['mouse:1']);
  await assert.rejects(f.cap.send({ ...request, event: { ...events[0], data: { ...(events[0].data as any), x: .6 } } }), /conflicting-duplicate/);
});
test('known gaps/empty tail advance, missing due events buffer without catch-up, then fail visibly', async t => {
  const f = setup(t, { first: null }); await f.adopt(); await f.control('reconstructionComplete'); f.advance(500); assert.equal(f.state.positionMs, 500);
  f.advance(500); await flush(); assert.equal(f.state.positionMs, 1000); assert.equal(f.state.phase, 'realtime');
  const g = setup(t, { first: 20, duration: 10000, activities: new InputActivityRegistry() }); await g.adopt(); await g.control('reconstructionComplete');
  g.advance(1000); assert.equal(g.state.positionMs, 20); assert.equal(g.state.phase, 'buffering');
  await g.send({ ...events[0], offsetMs: 20 }, 40); g.advance(10); assert.equal(g.state.positionMs, 30);
  g.advance(1000); assert.equal(g.state.positionMs, 40); g.advance(5001); await flush(); assert.equal(g.state.reason, 'delivery-timeout');
});
test('Pause clears digital state and capture, staged future event is not falsely consumed during 60 seconds', async t => {
  const f = setup(t, { duration: 10000 }); await f.adopt(); await f.control('reconstructionComplete');
  await f.send(events[0], 100); f.digital.capture(1); assert.equal(f.digital.snapshot().buttons, 1);
  const pending = f.send({ ...events[1], offsetMs: 100 }, null); await f.control('pause');
  assert.equal(f.digital.snapshot().buttons, 0); assert.deepEqual(f.digital.snapshot().captures, []);
  f.advance(60000); assert.equal(f.state.positionMs, 0); assert.equal(f.state.consumedSequence, 1);
  await f.control('resume'); f.advance(100); await pending; assert.equal(f.state.consumedSequence, 2);
});
test('seek silently reconstructs long-held state, retires pending epoch and preserves target Pause', async t => {
  const f = setup(t, { duration: 300000, paused: true }); await f.adopt(); await f.control('reconstructionComplete');
  const pending = f.send(events[0], null); const reject = assert.rejects(pending, /timeline-retired/);
  const s = await f.control('seek', { positionMs: 180000, firstOffsetMs: null, checkpoints: [{ trackId: 'keyboard', state: { known: true, keys: ['KeyA'], buttons: 1, captures: [1], modifiers: { shift: false, ctrl: true, alt: false, meta: false, capsLock: false, numLock: false }, focused: true } }] });
  await reject; assert.equal(s.phase, 'reconstructing'); assert.equal(s.paused, true); assert.deepEqual(f.digital.snapshot().heldKeys, []);
  assert.equal((await f.control('reconstructionComplete')).phase, 'paused'); f.advance(60000); assert.equal(f.state.positionMs, 180000);
});
test('range reset, origin/sequence refusal, target retirement and live-resync barrier are fenced', async t => {
  const f = setup(t, { first: null }); await f.adopt(); await f.control('reconstructionComplete');
  const old = f.state; await f.control('range', { inMs: 100, outMs: 500, positionMs: 100, firstOffsetMs: null });
  await assert.rejects(f.cap.send({ leaseId: old.leaseId, consumerEpoch: old.consumerEpoch, timelineEpoch: old.timelineEpoch, deliverySequence: 1, event: events[0], nextOffsetMs: null, phase: 'play' }), /timeline-retired/);
  await f.control('reconstructionComplete'); f.setResynced(false); assert.equal((await f.control('release')).phase, 'awaiting-live-resync');
  assert.throws(() => f.broker.activities.capability(f.scope).reserveCapture(), /activity-busy/);
  assert.throws(() => f.broker.acknowledgeLiveResync(old.targetId, old.consumerEpoch, old.leaseId, old.timelineEpoch), /consumer-ack-invalid/);
  f.broker.acknowledgeLiveResync(old.targetId, old.consumerEpoch, old.leaseId, f.state.timelineEpoch); assert.equal(f.state.phase, 'realtime');
  const g = setup(t, { activities: new InputActivityRegistry() }); await g.adopt(); await g.control('reconstructionComplete');
  await assert.rejects(g.send({ ...events[0], origin: 'derived' }), /origin-refused/);
  const h = setup(t, { activities: new InputActivityRegistry() }); await h.adopt();
  const retirement = h.registration.retire(); assert.equal(h.state.phase, 'releasing'); assert.equal(h.state.credit, 0);
  await retirement; assert.equal(h.state.phase, 'failed');
});
test('target Pause updates use the same acknowledged coordinator and wall deadlines fence late consumption', async t => {
  const f = setup(t, { first: null }); await f.adopt(); await f.control('reconstructionComplete');
  f.registration.update({ ...f.descriptor, paused: true }); await flush(); assert.equal(f.state.paused, true);
  f.advance(60000); assert.equal(f.state.positionMs, 0);
  f.registration.update({ ...f.descriptor, paused: false }); await flush(); assert.equal(f.state.paused, false);
  const g = setup(t, { activities: new InputActivityRegistry() }); await g.adopt(); await g.control('reconstructionComplete'); const unblock = g.setBarrier('consume');
  const send = g.send(events[0], null); const failed = assert.rejects(send, /consume-timeout/); await flush(); g.advance(5001); await failed; unblock(); await flush();
  assert.deepEqual(g.delivered, []); assert.equal(g.state.reason, 'consume-timeout');
});
test('repeated target Pause updates coalesce while the consumer ACK is in flight', async t => {
  const f = setup(t, { first: null }); await f.adopt(); await f.control('reconstructionComplete');
  const unblock = f.setBarrier('control');
  f.registration.update({ ...f.descriptor, paused: true }); await flush();
  f.registration.update({ ...f.descriptor, paused: true }); await flush();
  assert.equal(f.requests.filter(r => r.action === 'pause').length, 1);
  assert.equal(f.requests.some(r => r.action === 'release'), false);
  unblock(); await flush();
  assert.equal(f.state.phase, 'paused'); assert.equal(f.state.reason, '');
  assert.equal(f.requests.some(r => r.action === 'release'), false);
});
test('latest target Pause wins across in-flight adoption and opposite target updates', async t => {
  const f = setup(t, { first: null }), ready = f.setBarrier('adopt'), adoption = f.adopt(); await flush();
  f.registration.update({ ...f.descriptor, paused: true }); f.registration.update({ ...f.descriptor, paused: true });
  ready(); assert.equal((await adoption).paused, true); await f.control('reconstructionComplete');
  const unblock = f.setBarrier('control');
  f.registration.update({ ...f.descriptor, paused: false }); await flush();
  f.registration.update({ ...f.descriptor, paused: true }); await flush();
  unblock(); await flush(); await flush();
  assert.equal(f.state.phase, 'paused'); assert.equal(f.requests.some(r => r.action === 'release'), false);
});
for (const action of ['seek','range','reconstructionComplete','pause'] as const) {
  test(`target Pause reconciliation waits for in-flight ${action}`, async t => {
    const f = setup(t, { first: null }); await f.adopt(); if (action !== 'reconstructionComplete') await f.control('reconstructionComplete');
    const unblock = f.setBarrier('control');
    const fields = action === 'seek' || action === 'range' ? { positionMs: 100, firstOffsetMs: null, ...(action === 'range' ? { inMs: 0, outMs: 500 } : {}) } : {};
    const work = f.control(action, fields); await flush();
    const paused = action !== 'pause';
    f.registration.update({ ...f.descriptor, paused }); f.registration.update({ ...f.descriptor, paused });
    await flush(); assert.equal(f.requests.some(r => r.action === 'release'), false);
    unblock(); await work; await flush();
    assert.equal(f.state.paused, paused); assert.equal(f.state.reason, '');
    assert.equal(f.requests.some(r => r.action === 'release'), false);
  });
}
test('non-release operations require both runtime epochs; state and release remain lease-scoped', async t => {
  const f = setup(t, { first: null }); await f.adopt(); await f.control('reconstructionComplete'); const old = f.state;
  await f.control('seek', { positionMs: 100, firstOffsetMs: null }); await f.control('reconstructionComplete');
  const s = f.state, calls = f.requests.length;
  for (const identity of [{}, { consumerEpoch: s.consumerEpoch }, { timelineEpoch: s.timelineEpoch }, { consumerEpoch: null, timelineEpoch: s.timelineEpoch }, { consumerEpoch: s.consumerEpoch, timelineEpoch: 0 }, { consumerEpoch: s.consumerEpoch, timelineEpoch: String(s.timelineEpoch) }, { consumerEpoch: s.consumerEpoch, timelineEpoch: old.timelineEpoch }, { consumerEpoch: 'old-document', timelineEpoch: s.timelineEpoch }]) {
    await assert.rejects(f.cap.control({ leaseId: s.leaseId, commandId: s.commandId + 1, action: 'pause', ...identity } as any), /timeline-retired|invalid-control/);
    assert.equal(f.requests.length, calls); assert.deepEqual(f.state, s);
  }
  await assert.rejects(f.cap.send({ leaseId: s.leaseId, deliverySequence: 1, event: events[0], nextOffsetMs: null, phase: 'play' } as any), /timeline-retired/);
  assert.equal((await f.cap.control({ leaseId: s.leaseId, action: 'release' } as any)).phase, 'realtime');
  assert.equal(f.cap.state(s.leaseId).phase, 'realtime');
});
test('backwards clocks retire input safely and explicit per-track gaps retain sequence provenance', async t => {
  const f = setup(t); await f.adopt(); await f.control('reconstructionComplete');
  await f.send({ ...events[1], trackSequence: 4, data: { type: 'gap', throughSequence: 6, reason: 'source-gap' } }, 0);
  assert.equal(f.state.tracks.find(p => p.trackId === 'keyboard')?.sequence, 6);
  await f.send({ ...events[1], trackSequence: 7, clipSequence: 3 }, null);
  assert.equal(f.state.consumedSequence, 2); assert.equal(f.state.tracks.find(p => p.trackId === 'keyboard')?.status, 'awaiting-resync');
  f.advance(-1); await flush(); assert.equal(f.state.reason, 'clock-invalid'); assert.equal(f.state.phase, 'failed');
});
test('unknown reconstructed digital state stays explicitly disarmed until consumer resync evidence', async t => {
  const f = setup(t, { duration: 300000 }); await f.adopt(); await f.control('reconstructionComplete');
  await f.control('seek', { positionMs: 180000, firstOffsetMs: null, checkpoints: [{ trackId: 'keyboard', state: { known: false, keys: [], buttons: 0, captures: [], modifiers: { shift: false, ctrl: false, alt: false, meta: false, capsLock: false, numLock: false }, focused: true } }] });
  await f.control('reconstructionComplete'); assert.equal(f.state.tracks.find(p => p.trackId === 'keyboard')?.status, 'awaiting-resync');
});
test('reconstruction has an overall wall allowance independent of render and event progress', async t => {
  const f = setup(t, { paused: true }); await f.adopt(); f.advance(5001); await flush();
  assert.equal(f.state.reason, 'reconstruction-timeout'); assert.equal(f.state.phase, 'failed');
});
test('exclusive home reservation also refuses another process and removes only its owned lock', async t => {
  const f = setup(t); const handle = f.broker.activities.capability(f.scope).reserveCapture();
  const file = join(f.scope.workspace, '.xrb', 'input-activity.lock'); assert.equal(existsSync(file), true);
  const script = `import { InputActivityRegistry } from ${JSON.stringify(new URL('../src/recorded-input.ts', import.meta.url).href)}; try { const release = new InputActivityRegistry().acquire({owner:'child-fixture',workspace:${JSON.stringify(f.scope.workspace)},signal:new AbortController().signal}); release(); process.exit(2); } catch(e) { process.exit(e.code === 'activity-busy' ? 0 : 3); }`;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', script], { timeout: 10000, encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr); handle.release(); handle.release(); assert.equal(existsSync(file), false);
});
for (const verified of [true, false]) {
  test(`retirement during release frees activity only after verified cleanup (verified: ${verified})`, async t => {
    const f = setup(t); await f.adopt(); await f.control('reconstructionComplete'); const unblock = f.setBarrier('control');
    const releasing = f.control('release'); await flush(); f.registration.retire();
    assert.equal(f.cap.targets().targets.length, 0); assert.equal(f.state.phase, 'releasing'); assert.equal(f.state.credit, 0);
    const completion = f.registration.whenCleanupComplete();
    const capture = () => f.broker.activities.capability({ ...f.scope, owner: 'new-capture' }).reserveCapture();
    assert.throws(capture, /activity-busy/);
    if (verified) unblock(); else f.advance(5001);
    const state = await releasing; assert.equal(await completion, verified);
    if (verified) {
      assert.equal(state.phase, 'realtime'); const handle = capture(); handle.release();
    } else {
      assert.equal(state.phase, 'failed'); assert.equal(state.reason, 'cleanup-unverified'); assert.throws(capture, /activity-busy/);
      unblock(); await flush();
      assert.equal(f.state.phase, 'failed'); assert.equal(f.state.reason, 'cleanup-unverified'); assert.throws(capture, /activity-busy/);
    }
  });
}
test('discovery is passive, synchronous subscriptions isolated, no target without core registration', async t => {
  const b = new RecordedInputBroker(); t.after(() => b.close()); const scope = { owner: 'fixture', workspace: 'C:/fixture-home', signal: new AbortController().signal };
  const cap = b.capability(scope); let seen = 0; const stop = cap.subscribe(s => { seen++; assert.deepEqual(s.targets, []); });
  assert.equal(seen, 1); stop(); assert.deepEqual(cap.targets().targets, []);
});
