import test from 'node:test';
import assert from 'node:assert/strict';
import { connectNativeRecordedInput, type ManagedInputKindAdapter, type ManagedInputBoundary } from '../src/core.ts';
import { recordedInputConformanceV1 } from './recorded-input-conformance.ts';
import type { RecordedInputConsumerRequest, RecordedInputEvent } from '../src/recorded-input.ts';

// These sinks prove consumer/transport mechanics only, not native kind/default-action fidelity.
const tracks = recordedInputConformanceV1.tracks;
const permit = { targetId: 'target', targetEpoch: 'run', consumerEpoch: 'document', surfaceId: 'main', enabledKinds: tracks.map(t => t.kind) };
const identity = { targetId: permit.targetId, targetEpoch: permit.targetEpoch, consumerEpoch: permit.consumerEpoch, leaseId: 'lease', timelineEpoch: 1 };
const flush = async () => { for (let i = 0; i < 80; i++) await Promise.resolve(); };
const defer = () => { let resolve!: () => void; const promise = new Promise<void>(r => { resolve = r; }); return { promise, resolve }; };
function fixture(kinds = tracks.map(t => t.kind)) {
  let receive!: (value: string) => void; const sent: any[] = [], effects: string[] = [], gates = new Set<string>(), unready = new Set<string>();
  const hooks = new Map<string, (boundary: ManagedInputBoundary) => void | Promise<void>>();
  const adapters: ManagedInputKindAdapter[] = kinds.map(kind => ({ kind,
    support: () => tracks.filter(t => t.kind === kind).map(t => ({ schema: t.schema, mode: t.mode, available: true, reason: '' })),
    prepare(b) { b.assertCurrent(); }, gate(b) { b.assertCurrent(); gates.add(kind); },
    async adopt(b) { await hooks.get(`${kind}:adopt`)?.(b); b.assertCurrent(); effects.push(`adopt:${kind}`); },
    async consume(b) { await hooks.get(`${kind}:consume`)?.(b); b.assertCurrent(); effects.push(`consume:${kind}`); return 'ready'; },
    async control(b) { await hooks.get(`${kind}:control`)?.(b); b.assertCurrent(); effects.push(`${b.request.action}:${kind}`); return 'ready'; },
    async release(b) { await hooks.get(`${kind}:release`)?.(b); b.assertCurrent(); if (!unready.has(kind)) gates.delete(kind); effects.push(`release:${kind}`); return { resynced: !unready.has(kind) }; },
  }));
  const transport: { failure?: 'refuse' | 'throw' } = {};
  const driver = connectNativeRecordedInput({ recordedInputListen(callback) { receive = callback; return true; }, recordedInputSend(value) {
    if (transport.failure === 'throw') throw new Error('disconnected');
    if (transport.failure === 'refuse') return false;
    sent.push(JSON.parse(value)); return true;
  } }, adapters)!;
  const deliver = (packet: object) => receive(JSON.stringify({ version: 1, ...packet }));
  deliver({ type: 'bind', permit });
  const request = (id: number, role: RecordedInputConsumerRequest['role'], fields: Partial<RecordedInputConsumerRequest> = {}) => {
    const r: RecordedInputConsumerRequest = { ...identity, role, sequence: 0, tracks: tracks.map(t => t.trackId), positionMs: 0, inMs: 0, outMs: 1000, ...fields };
    deliver({ type: 'request', id, request: r }); return r;
  };
  return { driver, deliver, request, sent, effects, hooks, gates, unready, transport, replies: () => sent.filter(p => p.type === 'reply') };
}

test('native binding has no default sinks and old/unbound host APIs remain unavailable', () => {
  assert.equal(connectNativeRecordedInput(null), null); assert.equal(connectNativeRecordedInput({}), null);
  const f = fixture([]); assert.deepEqual(f.driver.supported(), []); assert.deepEqual(f.sent, [{ version: 1, type: 'ready', inputFrontiers: 1, kindResultProtocol: 1, supported: [] }]);
});
for (const newHost of [false, true]) test(`native kind results require an explicit old-compatible handshake (new host: ${newHost})`, async () => {
  const f = fixture();
  assert.equal(f.sent[0].kindResultProtocol, 1, 'ready requests support without extending old bind');
  assert.equal(f.sent[0].kindResults, undefined, 'an old host forwarding ready cannot advertise confirmed support');
  if (newHost) f.deliver({ type: 'features', kindResults: 1 });
  f.request(1, 'adopt', { trackDescriptors: tracks }); await flush();
  f.request(2, 'control', { sequence: 1, action: 'reconstructionComplete' }); await flush();
  assert.equal(f.replies().length, 2, 'single-kind/old-host control still works without independent progress');
  assert.equal(f.sent.filter(p => p.type === 'kind-result').length, newHost ? tracks.length : 0);
  f.driver.dispose();
});
test('native binding returns actual adoption only after the whole admitted kind set reset, without rendering', async () => {
  const f = fixture(), blocked = defer(); f.hooks.set('keyboard:adopt', () => blocked.promise);
  f.request(1, 'adopt', { trackDescriptors: tracks }); await flush();
  assert.equal(f.replies().length, 0); assert.equal(f.gates.size, 3);
  blocked.resolve(); await flush();
  assert.equal(f.replies()[0].ack.role, 'adopt'); assert.deepEqual(f.replies()[0].ack.tracks, tracks.map(t => t.trackId));
  assert.equal(f.effects.filter(e => e.startsWith('adopt')).length, 3);
});
test('native binding cancellation and reserved release fence a blocked first kind before any late effect', async () => {
  const f = fixture(); f.request(1, 'adopt', { trackDescriptors: tracks }); await flush();
  const blocked = defer(); f.hooks.set('mouse:consume', () => blocked.promise);
  const event = recordedInputConformanceV1.cases.find(c => c.id === 'global-equal-time-order')!.steps[0].payload as RecordedInputEvent;
  f.request(2, 'consume', { sequence: 1, event, mappedTimeMs: 2000 }); await flush();
  f.deliver({ type: 'cancel', id: 2 });
  f.request(3, 'control', { timelineEpoch: 2, sequence: 1, action: 'release' }); await flush();
  assert.equal(f.replies().length, 1);
  blocked.resolve(); await flush();
  assert.equal(f.effects.filter(e => e.startsWith('consume')).length, 0); assert.equal(f.gates.size, 0);
  assert.deepEqual(f.replies().map(p => [p.id, p.ack.role]), [[1, 'adopt'], [3, 'control']]);
});
test('retired native binding retains exact pending cleanup and eventual live-resync proof, not data authority', async () => {
  const f = fixture(); f.request(1, 'adopt', { trackDescriptors: tracks }); await flush();
  const blocked = defer(); f.hooks.set('mouse:release', () => blocked.promise); for (const t of tracks) f.unready.add(t.kind);
  f.request(2, 'control', { timelineEpoch: 2, sequence: 1, action: 'release' }); await flush();
  f.deliver({ type: 'retire' }); blocked.resolve(); await flush();
  assert.equal(f.replies()[1].ack.resynced, false);
  for (const t of tracks) f.driver.acknowledgeLiveResync({ ...identity, timelineEpoch: 2 }, t.kind);
  assert.equal(f.sent.filter(p => p.type === 'resync').length, 1);
  f.driver.refreshSupport(); assert.equal(f.sent.filter(p => p.type === 'support').length, 0);
});
for (const loss of ['retire', 'dispose', 'protocol', 'refuse', 'throw'] as const) test(`completed data boundaries are synchronously revoked on ${loss}`, async () => {
  const f = fixture(), retained: ManagedInputBoundary[] = [];
  for (const role of ['adopt', 'control', 'consume']) f.hooks.set(`mouse:${role}`, b => { retained.push(b); });
  f.request(1, 'adopt', { trackDescriptors: tracks }); await flush();
  f.request(2, 'control', { sequence: 1, action: 'reconstructionComplete' }); await flush();
  const event = recordedInputConformanceV1.cases.find(c => c.id === 'global-equal-time-order')!.steps[0].payload as RecordedInputEvent;
  f.request(3, 'consume', { sequence: 1, event, mappedTimeMs: 2000 }); await flush();
  assert.equal(f.replies().length, 3); assert.equal(retained.length, 3);
  retained.at(-1)!.assertCurrent(); // The completed consume was authorized before the lifetime ended.
  const effects = [...f.effects];
  if (loss === 'retire') f.deliver({ type: 'retire' });
  else if (loss === 'dispose') f.driver.dispose();
  else if (loss === 'protocol') f.request(3, 'consume', { sequence: 1, event, mappedTimeMs: 2000 });
  else { f.transport.failure = loss; assert.throws(() => f.driver.refreshSupport()); }
  // No await: a completed callback checks the required fence immediately before its delayed effect.
  for (const boundary of retained) assert.throws(() => { boundary.assertCurrent(); f.effects.push('late'); }, /operation-retired|consumer-retired/);
  assert.deepEqual(f.effects, effects);
  if (loss === 'retire' || loss === 'protocol') {
    f.request(4, 'control', { timelineEpoch: 2, sequence: 2, action: 'release' }); await flush();
    assert.equal(f.replies().at(-1).ack.resynced, true); assert.equal(f.gates.size, 0, 'exact owned cleanup remains possible');
  }
  f.driver.dispose();
});

test('native binding rejects duplicate operation IDs and disposal retires the actual consumer', async () => {
  const f = fixture(); f.request(1, 'adopt', { trackDescriptors: tracks }); await flush();
  f.request(1, 'adopt', { trackDescriptors: tracks }); await flush();
  assert.equal(f.replies().length, 1); assert.equal(f.sent.at(-1).type, 'fault');
  f.driver.dispose(); assert.equal(f.sent.at(-1).error, 'consumer-disposed');
});
