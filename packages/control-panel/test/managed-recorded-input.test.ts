import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { ManagedRecordedInputConsumer, type ManagedInputKindAdapter, type ManagedInputBoundary } from '@app/runtime/core';
import { recordedInputConformanceV1, createRecordedInputConformanceHarness } from '@app/runtime/testing';
import type { RecordedInputConsumerRequest, RecordedInputEvent, RecordedInputState, RecordedInputAdopt } from '@app/runtime/recorded-input';
import { RecordedInputBroker } from '../src/recorded-input.ts';
import { ManagedRecordedInputAuthority, type ManagedInputPermit } from '../src/managed-recorded-input.ts';

// Synthetic sinks test real authority/consumer transactions, NOT native delivery or default typing.
const fixture = recordedInputConformanceV1;
const order = fixture.cases.find(c => c.id === 'global-equal-time-order')!;
const events = order.steps.map(s => s.payload as RecordedInputEvent);
const flush = async () => { for (let i = 0; i < 80; i++) await Promise.resolve(); };
const defer = () => { let resolve!: () => void; const promise = new Promise<void>(r => { resolve = r; }); return { promise, resolve }; };
const rootRoute = { url: 'http://127.0.0.1:5180/run/fixture', appId: 'fixture', surfaceId: 'fixture-input', label: 'Fixture app', enabledKinds: ['mouse','keyboard','hands'] };
const childRoute = { url: 'http://127.0.0.1:5180/run/child', appId: 'child', surfaceId: 'child-input', label: 'Fixture child', enabledKinds: ['hands'] };
const observation = { runEpoch: 'managed-run-1', browserId: 7, frameId: 'main-frame-1', documentGeneration: 1, url: rootRoute.url, isMainFrame: true };
async function setup(t: any, options: { kinds?: string[]; enabled?: string[]; register?: boolean; paused?: boolean; first?: number | null } = {}) {
  let wall = 1000;
  const broker = new RecordedInputBroker({ now: () => wall });
  const root = resolve(process.env.XRB_TEST_ROOT ?? '.artifacts/managed-recorded-input-tests'); mkdirSync(root, { recursive: true });
  const scope = { owner: 'fixture-recorder', workspace: mkdtempSync(join(root, 'home-')), signal: new AbortController().signal };
  const authority = new ManagedRecordedInputAuthority(broker, 7, { runEpoch: observation.runEpoch, root: { ...rootRoute, enabledKinds: options.enabled ?? rootRoute.enabledKinds }, children: [childRoute], paused: options.paused });
  const permit = authority.observeDocument(observation)!;
  const trace: string[] = [], delivered: string[] = [], gates = new Set<string>(), unavailable = new Set<string>(), unready = new Set<string>();
  const hooks = new Map<string, (ctx: ManagedInputBoundary) => void | Promise<void>>();
  const bind = (p: ManagedInputPermit, kinds = options.kinds ?? fixture.tracks.map(t => t.kind)) => {
    const adapters: ManagedInputKindAdapter[] = kinds.map(kind => ({ kind,
      support() { return fixture.tracks.filter(t => t.kind === kind).map(t => ({ schema: t.schema, mode: t.mode, available: !unavailable.has(kind), reason: unavailable.has(kind) ? 'fixture-unavailable' : '' })); },
      prepare(ctx) { ctx.assertCurrent(); trace.push(`prepare:${kind}`); const result = hooks.get(`${kind}:prepare`)?.(ctx); assert.equal(result, undefined, 'preflight is synchronous and pure'); },
      gate(ctx) { ctx.assertCurrent(); gates.add(kind); trace.push(`gate:${kind}`); const result = hooks.get(`${kind}:gate`)?.(ctx); assert.equal(result, undefined, 'gates acquire in one synchronous boundary'); },
      async adopt(ctx) { ctx.assertCurrent(); trace.push(`adopt:${kind}`); await hooks.get(`${kind}:adopt`)?.(ctx); ctx.assertCurrent(); },
      async consume(ctx) { ctx.assertCurrent(); await hooks.get(`${kind}:consume`)?.(ctx); ctx.assertCurrent(); delivered.push(`${ctx.request.event!.trackId}:${ctx.request.event!.clipSequence}`); return 'ready'; },
      advanceClock(ctx) { ctx.assertCurrent(); trace.push(`clock:${kind}`); assert.equal(hooks.get(`${kind}:clock`)?.(ctx), undefined); },
      async control(ctx) { ctx.assertCurrent(); await hooks.get(`${kind}:control`)?.(ctx); ctx.assertCurrent(); trace.push(`${ctx.request.action}:${kind}`); return 'ready'; },
      async release(ctx) { ctx.assertCurrent(); await hooks.get(`${kind}:release`)?.(ctx); ctx.assertCurrent(); trace.push(`release:${kind}`); if (!unready.has(kind)) gates.delete(kind); return { resynced: !unready.has(kind) }; },
    }));
    return new ManagedRecordedInputConsumer(p, adapters);
  };
  const consumer = bind(permit);
  if (options.register !== false) await authority.registerConsumer(permit, consumer.supported(), consumer);
  const cap = broker.capability(scope);
  const request: RecordedInputAdopt = { requestId: 'fixture-request', targetId: permit.targetId, targetEpoch: permit.targetEpoch, consumerEpoch: permit.consumerEpoch, clipId: 'synthetic-clip', tracks: fixture.tracks,
    durationMs: 1000, inMs: 0, outMs: 1000, positionMs: 0, firstOffsetMs: options.first === undefined ? 0 : options.first };
  t.after(async () => { hooks.clear(); unready.clear(); const retirement = authority.retire(); await broker.close(); await retirement; rmSync(scope.workspace, { recursive: true, force: true }); });
  let state: RecordedInputState;
  return { broker, authority, permit, consumer, cap, request, trace, delivered, gates, hooks, unavailable, unready, bind, scope,
    async adopt(overrides: Partial<RecordedInputAdopt> = {}) { return state = await cap.adopt({ ...request, ...overrides }); },
    async control(action: Parameters<typeof cap.control>[0]['action'], fields: object = {}) { const s = cap.state(state.leaseId); return state = await cap.control({ leaseId: s.leaseId, consumerEpoch: s.consumerEpoch, timelineEpoch: s.timelineEpoch, commandId: s.commandId + 1, action, ...fields }); },
    send(event: RecordedInputEvent, nextOffsetMs: number | null = null) { const s = cap.state(state.leaseId); return cap.send({ leaseId: s.leaseId, consumerEpoch: s.consumerEpoch, timelineEpoch: s.timelineEpoch, deliverySequence: s.consumedSequence + 1, phase: 'play', event, nextOffsetMs }); },
    advance(ms: number) { wall += ms; broker.tick(); }, get state() { return cap.state(state.leaseId); },
  };
}

test('no default adapter, codec or authority construction advertises a production target', async t => {
  const f = await setup(t, { kinds: [], register: false });
  assert.deepEqual(f.consumer.supported(), []); assert.deepEqual(f.cap.targets().targets, []);
  await assert.rejects(f.authority.registerConsumer(f.permit, [], f.consumer), /no-supported-tracks/);
  assert.equal((f.cap as any).registerConsumer, undefined); assert.equal((f.cap as any).observeDocument, undefined);
  assert.equal((f.cap as any).whenCleanupComplete, undefined);
});
test('real main-frame/run identity and exact root route are required; URL claims confer no authority', async t => {
  const f = await setup(t);
  for (const fields of [{ browserId: 8 }, { runEpoch: 'foreign-run' }, { isMainFrame: false }, { frameId: '' }]) {
    assert.throws(() => f.authority.observeDocument({ ...observation, documentGeneration: 2, ...fields }), /unmanaged-document/);
    assert.equal(f.cap.targets().targets.length, 1);
  }
  await assert.rejects(f.authority.registerConsumer({ ...f.permit }, f.consumer.supported(), f.consumer), /consumer-retired/);
  assert.equal(f.authority.observeDocument({ ...observation, documentGeneration: 2, url: `${rootRoute.url}?managed=true` }), null);
  assert.equal(f.cap.targets().targets.length, 0);
  await assert.rejects(f.authority.registerConsumer(f.permit, f.consumer.supported(), f.consumer), /consumer-retired/);
  assert.throws(() => f.authority.observeDocument(observation), /consumer-retired/);
});
test('an approved child retires rather than transfers the lease and uses its own launch policy', async t => {
  const f = await setup(t); const old = await f.adopt();
  const child = f.authority.observeDocument({ ...observation, documentGeneration: 2, url: childRoute.url })!;
  const consumer = f.bind(child); await f.authority.registerConsumer(child, consumer.supported(), consumer);
  assert.notEqual(child.consumerEpoch, old.consumerEpoch); assert.equal(child.targetEpoch, old.targetEpoch);
  assert.deepEqual(child.enabledKinds, ['hands']); assert.equal(f.cap.state(old.leaseId).phase, 'failed');
  assert.equal(f.cap.state(old.leaseId).reason, 'target-retired'); assert.equal(f.gates.size, 0);
  const target = f.cap.targets().targets[0]; assert.equal(target.surfaceId, childRoute.surfaceId);
  assert.deepEqual(target.supported.filter(s => s.enabled).map(s => s.kind), ['hands']);
  await assert.rejects(f.adopt(), /target-unavailable/);
  f.authority.loseDocument(1); assert.equal(f.cap.targets().targets.length, 1);
  f.authority.loseDocument(2); assert.equal(f.cap.targets().targets.length, 0);
});
test('policy is pinned and cannot be enabled by a reported capability or a clip', async t => {
  const f = await setup(t, { enabled: ['hands'] });
  await assert.rejects(f.adopt(), /kind-disabled/); assert.deepEqual(f.trace, []);
  f.authority.updateSupport(f.permit, f.consumer.supported().map(s => ({ ...s, enabled: true })));
  assert.deepEqual(f.cap.targets().targets[0].supported.filter(s => s.enabled).map(s => s.kind), ['hands']);
  await assert.rejects(f.adopt(), /kind-disabled/); assert.equal(f.gates.size, 0);
});
test('automatic supported projection gates only admitted kinds and retains the whole timeline', async t => {
  const f = await setup(t, { kinds: ['hands'] }); const s = await f.adopt();
  assert.deepEqual(s.admitted, ['hands']); assert.deepEqual(s.unsupported, ['mouse','keyboard']);
  assert.equal(s.outMs, 1000); assert.deepEqual([...f.gates], ['hands']);
  await f.control('release'); assert.equal(f.gates.size, 0); assert.ok(!f.trace.some(x => /:(mouse|keyboard)$/.test(x)));
});
test('all admitted track headers and pure sink preflights pass before any gate changes', async t => {
  const f = await setup(t); f.hooks.set('keyboard:prepare', () => { throw new Error('incompatible-mapping'); });
  await assert.rejects(f.adopt(), /incompatible-mapping/); assert.equal(f.gates.size, 0); assert.ok(!f.trace.some(x => x.startsWith('adopt:')));
});
test('multiple tracks of the same kind acquire one adapter gate, never one lease per track', async t => {
  const f = await setup(t, { kinds: ['hands'] });
  const hands = fixture.tracks.find(t => t.kind === 'hands')!;
  const s = await f.adopt({ tracks: [hands, { ...hands, trackId: 'second-hand-track' }] });
  assert.deepEqual(s.admitted, ['hands','second-hand-track']); assert.deepEqual(f.trace, ['prepare:hands','gate:hands','adopt:hands']);
  await f.control('release'); assert.equal(f.trace.filter(x => x === 'release:hands').length, 1);
});
test('adoption ACK waits for every sink reset, not queueing, render or the first acquired kind', async t => {
  const f = await setup(t), gate = defer(); f.hooks.set('keyboard:adopt', () => gate.promise);
  let settled = false; const work = f.adopt().then(s => { settled = true; return s; }); await flush();
  assert.equal(settled, false); assert.deepEqual([...f.gates], ['mouse','keyboard','hands']); assert.deepEqual(f.delivered, []);
  assert.deepEqual(f.trace.slice(0, 6), ['prepare:mouse','prepare:keyboard','prepare:hands','gate:mouse','gate:keyboard','gate:hands']);
  gate.resolve(); const s = await work; assert.equal(s.phase, 'reconstructing'); assert.equal(s.credit, 1);
  assert.deepEqual([...f.gates], ['mouse','keyboard','hands']);
});
test('availability loss during acquisition refuses the complete selected set', async t => {
  const f = await setup(t); f.hooks.set('mouse:adopt', () => { f.unavailable.add('keyboard'); });
  await assert.rejects(f.adopt(), /kind-unavailable/); assert.equal(f.gates.size, 0);
  assert.ok(!f.trace.includes('adopt:keyboard')); assert.ok(f.trace.includes('release:mouse'));
});
test('failed synchronous acquisition rolls back every tentative gate', async t => {
  const f = await setup(t); f.hooks.set('keyboard:gate', () => { throw new Error('gate-refused'); });
  await assert.rejects(f.adopt(), /gate-refused/); assert.equal(f.gates.size, 0);
  assert.deepEqual(f.trace.filter(x => x.startsWith('release:')), ['release:keyboard','release:mouse']);
  assert.ok(!f.trace.some(x => x.startsWith('adopt:')));
});
test('partial reset rolls every acquired kind back before activity can be reused', async t => {
  const f = await setup(t); f.hooks.set('keyboard:adopt', () => { throw new Error('sink-refused'); });
  await assert.rejects(f.adopt(), /sink-refused/); assert.equal(f.gates.size, 0);
  assert.deepEqual(f.trace.filter(x => x.startsWith('release:')), ['release:hands','release:keyboard','release:mouse']);
  assert.ok(!f.trace.includes('adopt:hands'));
  const capture = f.broker.activities.capability(f.scope).reserveCapture(); capture.release();
});
test('unverified rollback retains ownership, fails closed and never claims live restored', async t => {
  const f = await setup(t); f.hooks.set('keyboard:adopt', () => { throw new Error('sink-refused'); });
  f.hooks.set('mouse:release', () => { throw new Error('cleanup-refused'); });
  await assert.rejects(f.adopt(), /cleanup-unverified/); assert.ok(f.gates.has('mouse'));
  assert.throws(() => f.broker.activities.capability(f.scope).reserveCapture(), /activity-busy/);
  await assert.rejects(f.adopt(), /source-busy/);
});
for (const failing of ['mouse','hands']) for (const action of ['pause','release'] as const) {
  test(`mixed ${action} starts both kinds independently and reports the ${failing} failure without losing healthy cleanup`, async t => {
    const f = await setup(t, { kinds: ['mouse','hands'] }); await f.adopt(); await f.control('reconstructionComplete');
    const healthy = failing === 'mouse' ? 'hands' : 'mouse', gate = defer();
    t.after(() => gate.resolve());
    f.hooks.set(`${failing}:${action === 'release' ? 'release' : 'control'}`, async () => { await gate.promise; throw Error('named-kind-failed'); });
    const pending = f.control(action);
    const rejected = action === 'pause' ? assert.rejects(pending, /named-kind-failed/) : undefined;
    await flush();
    assert.ok(f.trace.includes(`${action}:${healthy}`), 'the named operation actually applied to the healthy sink before the other receipt');
    assert.equal(f.state.kindResults!.find(k => k.kind === healthy)!.status, 'applied');
    assert.equal(f.state.kindResults!.find(k => k.kind === failing)!.status, 'pending');
    if (action === 'release') assert.equal(f.gates.has(healthy), false, 'healthy live gate returns independently');
    gate.resolve();
    if (rejected) await rejected; else assert.equal((await pending).reason, 'cleanup-unverified');
    assert.equal(f.state.phase, 'failed'); assert.ok(f.state.failedKinds!.includes(failing));
    assert.equal(f.state.kindResults!.find(k => k.kind === healthy)!.status, 'applied');
    assert.equal(f.gates.has(healthy), false, 'shared failure promptly cleans up the other kind');
    assert.equal(f.state.credit, 0, 'an incomplete clip cannot continue');
  });
}
test('other-kind sampled clocks advance only after the actual consuming sink applies the shared event', async t => {
  const f = await setup(t, { kinds: ['mouse','hands'] }); await f.adopt(); await f.control('reconstructionComplete');
  const gate = defer(); let clocks = 0;
  f.hooks.set('mouse:consume', () => gate.promise);
  f.hooks.set('hands:clock', b => { assert.equal(b.request.event!.trackId, 'mouse'); assert.deepEqual(b.tracks.map(t => t.kind), ['hands']); clocks++; });
  const pending = f.send(events[0], null); await flush(); assert.equal(clocks, 0, 'enqueue is not an applied clock boundary');
  gate.resolve(); await pending; assert.equal(clocks, 1); assert.deepEqual(f.delivered, ['mouse:1']);
});
test('release with unverified producer state remains awaiting live resync', async t => {
  const f = await setup(t); await f.adopt(); f.unready.add('keyboard');
  const s = await f.control('release'); assert.equal(s.phase, 'awaiting-live-resync'); assert.ok(f.gates.has('keyboard'));
  assert.throws(() => f.broker.activities.capability(f.scope).reserveCapture(), /activity-busy/);
  assert.throws(() => f.consumer.acknowledgeLiveResync({ ...s, timelineEpoch: s.timelineEpoch - 1 }, 'keyboard'), /consumer-ack-invalid/);
  f.unready.delete('keyboard'); f.gates.delete('keyboard'); // Actual fixture sink's neutral barrier.
  assert.equal(f.consumer.acknowledgeLiveResync(s, 'keyboard'), true);
  f.broker.acknowledgeLiveResync(s.targetId, s.consumerEpoch, s.leaseId, s.timelineEpoch);
  assert.equal(f.state.phase, 'realtime'); await f.adopt();
});
test('wall deadline aborts adoption, rolls back and fences the late completion', async t => {
  const f = await setup(t), gate = defer(); f.hooks.set('keyboard:adopt', () => gate.promise);
  const work = f.adopt(), rejected = assert.rejects(work, /adopt-timeout/); await flush();
  f.advance(5001); await flush(); assert.deepEqual(f.delivered, []);
  gate.resolve(); await rejected; assert.equal(f.gates.size, 0); assert.ok(!f.trace.includes('adopt:hands'));
});
test('adoption ACK cannot masquerade as consumption', async t => {
  const f = await setup(t, { register: false });
  await f.authority.registerConsumer(f.permit, f.consumer.supported(), { async request(r, signal) {
    const ack = await f.consumer.request(r, signal); return r.role === 'adopt' ? { ...ack, role: 'consume' } : ack;
  } });
  await assert.rejects(f.adopt(), /consumer-ack-invalid/); assert.equal(f.delivered.length, 0); assert.equal(f.gates.size, 0);
});
test('applied control ACK cannot masquerade as consumption', async t => {
  const f = await setup(t, { register: false });
  await f.authority.registerConsumer(f.permit, f.consumer.supported(), { async request(r, signal) {
    const ack = await f.consumer.request(r, signal); return r.action === 'reconstructionComplete' ? { ...ack, role: 'consume' } : ack;
  } });
  await f.adopt(); await assert.rejects(f.control('reconstructionComplete'), /consumer-ack-invalid/); assert.equal(f.gates.size, 0);
});
test('completed operation boundaries are generation-fenced before reset or release', async t => {
  const f = await setup(t); let boundary: ManagedInputBoundary | undefined;
  f.hooks.set('mouse:adopt', ctx => { boundary = ctx; }); await f.adopt(); boundary!.assertCurrent();
  await f.control('reconstructionComplete'); assert.throws(() => boundary!.assertCurrent(), /operation-retired/);
});
test('foreign lease cannot preempt a valid pending consumer operation', async t => {
  const f = await setup(t); await f.adopt(); await f.control('reconstructionComplete');
  const gate = defer(); f.hooks.set('mouse:consume', () => gate.promise); const pending = f.send(events[0], null); await flush();
  const s = f.state;
  const forged: RecordedInputConsumerRequest = { ...s, role: 'control', action: 'release', sequence: s.commandId + 1, tracks: s.admitted, leaseId: 'foreign-lease', timelineEpoch: s.timelineEpoch + 1 };
  await assert.rejects(f.consumer.request(forged, new AbortController().signal), /consumer-retired/);
  gate.resolve(); await pending; assert.deepEqual(f.delivered, ['mouse:1']); assert.equal(f.gates.size, 3);
});
test('release fences in-flight consumption before its late completion and reserves cleanup capacity', async t => {
  const f = await setup(t); await f.adopt(); await f.control('reconstructionComplete');
  const gate = defer(); f.hooks.set('mouse:consume', () => gate.promise);
  const pending = f.send(events[0], null), rejected = assert.rejects(pending, /source-released|operation-retired/); await flush();
  const release = f.control('release'); await flush(); assert.equal(f.state.credit, 0); assert.deepEqual(f.delivered, []);
  gate.resolve(); assert.equal((await release).phase, 'realtime'); await rejected;
  assert.deepEqual(f.delivered, []); assert.equal(f.gates.size, 0);
});
test('new document registration waits for the old consumer applied cleanup receipt', async t => {
  const f = await setup(t); await f.adopt(); const gate = defer(); f.hooks.set('keyboard:release', () => gate.promise);
  const next = f.authority.observeDocument({ ...observation, documentGeneration: 2 })!;
  const consumer = f.bind(next); let settled = false;
  const registration = f.authority.registerConsumer(next, consumer.supported(), consumer).then(() => { settled = true; }); await flush();
  assert.equal(settled, false); assert.equal(f.cap.targets().targets.length, 0); assert.equal(f.state.phase, 'releasing');
  assert.throws(() => f.broker.activities.capability(f.scope).reserveCapture(), /activity-busy/);
  gate.resolve(); await registration; assert.equal(f.state.phase, 'failed'); assert.equal(f.cap.targets().targets.length, 1);
});
for (const registerBeforeResync of [true, false]) {
  test(`retired document cleanup permits replacement after delayed live resync (registration ${registerBeforeResync ? 'before' : 'after'} resync)`, async t => {
    const f = await setup(t, { kinds: ['hands'], first: null }); await f.adopt(); f.unready.add('hands');
    const next = f.authority.observeDocument({ ...observation, documentGeneration: 2 })!;
    const consumer = f.bind(next); let result = 'pending';
    const register = () => f.authority.registerConsumer(next, consumer.supported(), consumer).then(() => { result = 'registered'; }, e => { result = e.message; });
    const registration = registerBeforeResync ? register() : undefined;
    await flush(); const beforeResync = result, released = f.state;
    assert.equal(released.phase, 'awaiting-live-resync'); assert.equal(f.cap.targets().targets.length, 0);
    f.advance(60000); await flush(); assert.equal(f.state.phase, 'awaiting-live-resync');
    assert.throws(() => f.broker.activities.capability(f.scope).reserveCapture(), /activity-busy/);
    f.unready.delete('hands'); f.gates.delete('hands'); // Actual fixture sink's neutral barrier.
    assert.equal(f.consumer.acknowledgeLiveResync(released, 'hands'), true);
    await flush(); const beforeBrokerAck = result;
    assert.throws(() => f.broker.acknowledgeLiveResync(released.targetId, released.consumerEpoch, released.leaseId, released.timelineEpoch - 1), /consumer-ack-invalid/);
    assert.throws(() => f.broker.acknowledgeLiveResync(released.targetId, next.consumerEpoch, released.leaseId, released.timelineEpoch), /consumer-ack-invalid/);
    assert.throws(() => f.broker.activities.capability(f.scope).reserveCapture(), /activity-busy/);
    f.broker.acknowledgeLiveResync(released.targetId, released.consumerEpoch, released.leaseId, released.timelineEpoch);
    assert.equal(f.state.phase, 'failed'); assert.equal(f.state.reason, 'target-retired');
    const capture = f.broker.activities.capability(f.scope).reserveCapture(); capture.release();
    await (registration ?? register());
    assert.equal(beforeResync, 'pending'); assert.equal(beforeBrokerAck, 'pending'); assert.equal(result, 'registered');
    assert.equal(f.cap.targets().targets[0].consumerEpoch, next.consumerEpoch);
    await f.adopt({ targetId: next.targetId, targetEpoch: next.targetEpoch, consumerEpoch: next.consumerEpoch });
  });
}

test('only the current replacement can register after the retired consumer finally resyncs', async t => {
  const f = await setup(t, { kinds: ['hands'], first: null }); await f.adopt(); f.unready.add('hands');
  const stale = f.authority.observeDocument({ ...observation, documentGeneration: 2 })!, staleConsumer = f.bind(stale);
  const staleRegistration = f.authority.registerConsumer(stale, staleConsumer.supported(), staleConsumer);
  const staleRejected = assert.rejects(staleRegistration, /consumer-retired/);
  const current = f.authority.observeDocument({ ...observation, documentGeneration: 3 })!, consumer = f.bind(current);
  let registered = false;
  const registration = f.authority.registerConsumer(current, consumer.supported(), consumer).then(() => { registered = true; });
  await flush(); assert.equal(registered, false); assert.equal(f.cap.targets().targets.length, 0);
  const released = f.state; f.unready.delete('hands'); f.gates.delete('hands');
  assert.equal(f.consumer.acknowledgeLiveResync(released, 'hands'), true);
  f.broker.acknowledgeLiveResync(released.targetId, released.consumerEpoch, released.leaseId, released.timelineEpoch);
  await registration; await staleRejected;
  assert.equal(f.cap.targets().targets[0].consumerEpoch, current.consumerEpoch);
});
test('broker shutdown finishes pending cleanup waiters without claiming activity was freed', async t => {
  const f = await setup(t, { kinds: ['hands'], first: null }); await f.adopt(); f.unready.add('hands');
  const next = f.authority.observeDocument({ ...observation, documentGeneration: 2 })!, consumer = f.bind(next);
  const rejected = assert.rejects(f.authority.registerConsumer(next, consumer.supported(), consumer), /cleanup-unverified/);
  await flush(); assert.equal(f.state.phase, 'awaiting-live-resync');
  const retirement = f.authority.retire(); await f.broker.close();
  assert.equal(await retirement, false); await rejected;
  assert.ok(f.gates.has('hands')); assert.throws(() => f.broker.activities.capability(f.scope).reserveCapture(), /activity-busy/);
});
test('failed activity cleanup cannot turn a late resync into replacement authority', async t => {
  const f = await setup(t, { kinds: ['hands'], first: null }); await f.adopt(); f.unready.add('hands');
  const next = f.authority.observeDocument({ ...observation, documentGeneration: 2 })!, consumer = f.bind(next);
  const rejected = assert.rejects(f.authority.registerConsumer(next, consumer.supported(), consumer), /cleanup-unverified/);
  await flush(); const released = f.state;
  f.unready.delete('hands'); f.gates.delete('hands'); assert.equal(f.consumer.acknowledgeLiveResync(released, 'hands'), true);
  writeFileSync(join(f.scope.workspace, '.xrb/input-activity.lock'), 'replaced-fixture-lock');
  assert.throws(() => f.broker.acknowledgeLiveResync(released.targetId, released.consumerEpoch, released.leaseId, released.timelineEpoch), /activity-cleanup-unverified/);
  await rejected; assert.equal(f.state.phase, 'failed'); assert.equal(f.state.reason, 'cleanup-unverified');
  assert.equal(f.cap.targets().targets.length, 0); assert.throws(() => f.broker.activities.capability(f.scope).reserveCapture(), /activity-busy/);
});

test('Pause/control works with no rendering and preserves an already-paused target', async t => {
  const f = await setup(t, { paused: true, first: null }); assert.equal((await f.adopt()).paused, true);
  await f.control('reconstructionComplete'); f.advance(60000); assert.equal(f.state.positionMs, 0); assert.equal(f.state.phase, 'paused');
  f.authority.setPaused(false); await flush(); assert.equal(f.state.paused, false);
  f.authority.setPaused(true); await flush(); assert.equal(f.state.paused, true);
  for (const kind of rootRoute.enabledKinds) assert.ok(f.trace.includes(`pause:${kind}`));
});
test('seek resets all admitted kinds and rejects old-timeline work without application rewind', async t => {
  const f = await setup(t); await f.adopt(); await f.control('reconstructionComplete'); const old = f.state;
  const next = await f.control('seek', { positionMs: 500, firstOffsetMs: null });
  assert.equal(next.timelineEpoch, old.timelineEpoch + 1);
  for (const kind of rootRoute.enabledKinds) assert.ok(f.trace.includes(`seek:${kind}`));
  await assert.rejects(f.cap.send({ leaseId: old.leaseId, consumerEpoch: old.consumerEpoch, timelineEpoch: old.timelineEpoch, deliverySequence: 1, event: events[0], nextOffsetMs: null, phase: 'play' }), /timeline-retired/);
  assert.deepEqual(f.delivered, []);
});
test('document revocation fences pending work and withholds new registration on unverified cleanup', async t => {
  const f = await setup(t); await f.adopt(); f.hooks.set('keyboard:release', () => { throw new Error('lost-native-cleanup'); });
  const next = f.authority.observeDocument({ ...observation, documentGeneration: 2 })!;
  await assert.rejects(f.authority.registerConsumer(next, f.bind(next).supported(), f.bind(next)), /cleanup-unverified/);
  assert.equal(f.cap.targets().targets.length, 0); assert.equal(f.state.reason, 'cleanup-unverified');
  assert.throws(() => f.broker.activities.capability(f.scope).reserveCapture(), /activity-busy/);
});

test('core approves a bounded exact next route only after retirement and cannot mutate root policy', async t => {
  const f = await setup(t);
  assert.throws(() => f.authority.approveNextDocument(childRoute), /consumer-not-retired/);
  await f.authority.loseDocument(1);
  assert.throws(() => f.authority.approveNextDocument({ ...rootRoute, enabledKinds: ['mouse'] }), /invalid-managed-route/);
  const approved = { ...childRoute, url: `${childRoute.url}?owned-handoff=1` };
  f.authority.approveNextDocument(approved);
  const next = f.authority.observeDocument({ ...observation, documentGeneration: 2, url: approved.url })!;
  const consumer = f.bind(next); await f.authority.registerConsumer(next, consumer.supported(), consumer);
  assert.deepEqual(next.enabledKinds, ['hands']); assert.equal(f.cap.targets().targets[0].surfaceId, childRoute.surfaceId);
});
test('actual consumer loss fails pending resync cleanup and rejects old live proof without freeing activity', async t => {
  const f = await setup(t); await f.adopt(); for (const kind of rootRoute.enabledKinds) f.unready.add(kind);
  const cleanup = f.authority.loseDocument(1)!; await flush(); const old = f.state;
  assert.equal(old.phase, 'awaiting-live-resync');
  f.authority.unreachableConsumer(f.permit.consumerEpoch);
  assert.equal(await cleanup, false); assert.equal(f.state.reason, 'cleanup-unverified'); assert.ok(f.state.timelineEpoch > old.timelineEpoch);
  assert.throws(() => f.broker.acknowledgeLiveResync(old.targetId, old.consumerEpoch, old.leaseId, old.timelineEpoch), /consumer-ack-invalid/);
  assert.throws(() => f.broker.activities.capability(f.scope).reserveCapture(), /activity-busy/);
  const next = f.authority.observeDocument({ ...observation, documentGeneration: 2 })!;
  const consumer = f.bind(next); await assert.rejects(f.authority.registerConsumer(next, consumer.supported(), consumer), /cleanup-unverified/);
});
test('late unreachable notice for a verified old consumer cannot retire its replacement', async t => {
  const f = await setup(t); await f.adopt();
  const next = f.authority.observeDocument({ ...observation, documentGeneration: 2 })!, consumer = f.bind(next);
  await f.authority.registerConsumer(next, consumer.supported(), consumer);
  f.authority.unreachableConsumer(f.permit.consumerEpoch);
  assert.equal(f.cap.targets().targets[0].consumerEpoch, next.consumerEpoch);
});

test('shared global-order oracle drives the real managed consumer boundary', async t => {
  const f = await setup(t); await f.adopt(); await f.control('reconstructionComplete'); let index = 0;
  const harness = createRecordedInputConformanceHarness({ async dispatch(_op, payload) { await f.send(payload as RecordedInputEvent, ++index < 3 ? 0 : null); }, drive() { f.broker.tick(); }, snapshot() { return { delivered: f.delivered }; } });
  await harness.run(order); assert.equal(f.state.consumedSequence, 3);
});
for (const trace of fixture.cases.filter(c => ['atomic-supported-track-refusal','keyup-under-backpressure','derived-origin-refusal','consumer-retirement'].includes(c.id))) {
  test(`shared managed-consumer conformance: ${trace.id}`, async t => {
    const f = await setup(t); let error = '', pending: Promise<RecordedInputState> | undefined, blocked: ReturnType<typeof defer> | undefined;
    if (trace.id !== 'atomic-supported-track-refusal') { await f.adopt(); await f.control('reconstructionComplete'); }
    const harness = createRecordedInputConformanceHarness({ async dispatch(op, payload: any) {
      error = '';
      if (op === 'make-unavailable') { f.unavailable.add(payload); f.authority.updateSupport(f.permit, f.consumer.supported()); }
      else if (op === 'try-adopt') { try { await f.adopt(); } catch (e) { error = (e as Error).message; } }
      else if (op === 'block-consume') { blocked = defer(); f.hooks.set('mouse:consume', () => blocked!.promise); }
      else if (op === 'stage-event') { pending = f.send(payload, 0); await flush(); }
      else if (op === 'try-event') { try { await f.send(payload, null); } catch (e) { error = (e as Error).message; } }
      else if (op === 'unblock-consume') { blocked!.resolve(); await pending; }
      else if (op === 'event') await f.send(payload, null);
      else if (op === 'retire-consumer') { f.authority.loseDocument(1); await flush(); }
      else throw new Error(`Unsupported fixture operation: ${op}`);
    }, async drive() { f.broker.tick(); await flush(); }, snapshot() { return { ...(trace.id === 'atomic-supported-track-refusal' ? {} : f.state), error, delivered: f.delivered }; } });
    await harness.run(trace);
  });
}

test('state-record support is negotiated explicitly into the target and pinned while a lease uses it', async t => {
  const f = await setup(t, { register: false });
  await f.authority.registerConsumer(f.permit, f.consumer.supported(), f.consumer, 1);
  assert.equal(f.cap.targets().targets[0].stateRecords, 1);
  const tracks = f.request.tracks.map(t => t.kind === 'mouse' ? { ...t, stateRecords: 1 as const } : t);
  // A state-record track is admitted only by a target that negotiated state records.
  f.authority.updateSupport(f.permit, f.consumer.supported());
  assert.equal(f.cap.targets().targets[0].stateRecords, undefined);
  await assert.rejects(f.adopt({ tracks }), /state-records-unavailable/);
});
