import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { RecordedInputBroker } from '../src/recorded-input.ts';
import { HandsRecordedInput } from '../src/hands-recorded-input.ts';
import { createHandsRecordedInput } from '../ui/hands-recorded-input.js';
import { RecordedHandSource } from '@app/runtime/recorded-hand-source';
import { HandInput, HandFrameIngress } from '@app/runtime/core';
import { recordedInputConformanceV1 } from '@app/runtime/testing';
const tick = () => new Promise(r => setTimeout(r, 5));
const hand = { ...recordedInputConformanceV1.tracks.find(t => t.kind === 'hands')!, mode: 'raw' };
const event = recordedInputConformanceV1.cases.find(c => c.id === 'global-equal-time-order')!.steps.find(s => (s.payload as any).trackId === hand.trackId)!.payload as any;
async function until(check: () => boolean) { for (let n = 0; n < 200; n++) { if (check()) return; await tick(); } assert.fail('consumer did not settle'); }
function fixture(t: any) {
  let wall = 1000, paused = false;
  const broker = new RecordedInputBroker({ now: () => wall }), endpoint = new HandsRecordedInput(broker, 'session', 'epoch', false);
  const abort = new AbortController(), root = resolve(process.env.XRB_TEST_ROOT ?? '.artifacts/hands-recorded-tests'); mkdirSync(root, { recursive: true });
  const workspace = mkdtempSync(join(root, 'home-')), cap = broker.capability({ owner: 'recorder', workspace, signal: abort.signal });
  const input = new HandInput(), ingress = new HandFrameIngress(input, 'native'), source = new RecordedHandSource(ingress, { wallNow: () => wall });
  const applied: any[] = [], modes: boolean[] = []; let position = 0, releaseCount = 0;
  const view = { beginRecorded(p: number, epoch: string) { position = p; source.reset(p, epoch); }, consumeRecorded(e: any, track: any, silent: boolean) { source.consume(e, track, silent); applied.push(e); if (!silent) source.sample(e.offsetMs); }, completeRecorded() { source.reconstructionComplete(); source.sample(position); }, recordedPosition(p: number) { position = p; }, recordedPause(v: boolean) { source.setPaused(v); }, releaseRecorded() { if (source.active) releaseCount++; source.release(); } };
  const request = async (action: string, body: any): Promise<any> => {
    if (action === '/recorded/register') return endpoint.target;
    if (action === '/recorded/next') return JSON.parse(endpoint.nextJSON());
    if (action === '/recorded/ack') return endpoint.acknowledge(body.ack);
    if (action === '/recorded/resync') return endpoint.resync(body.ack);
    if (action === '/recorded/pause') return endpoint.setPaused(body.paused);
    if (action === '/recorded/retire') return endpoint.retire();
    assert.fail(action);
  };
  const client = createHandsRecordedInput({ view, request, paused: () => paused, now: () => wall, onMode(v: boolean) { modes.push(v); } });
  t.after(async () => { client.close(); endpoint.retire(); await broker.close(); ingress.close(); rmSync(workspace, { recursive: true, force: true }); });
  return { broker, endpoint, client, cap, source, applied, modes, get releases() { return releaseCount; }, setPaused(v: boolean) { paused = v; return client.setPaused(v); }, advance(ms: number) { wall += ms; broker.tick(); },
    control(state: any, action: any, fields = {}) { state = cap.state(state.leaseId); return cap.control({ leaseId: state.leaseId, consumerEpoch: state.consumerEpoch, timelineEpoch: state.timelineEpoch, commandId: state.commandId + 1, action, ...fields }); },
  };
}
test('real runtime sink adopts, reconstructs, consumes metadata/pose and releases without any renderer', async t => {
  const f = fixture(t); await f.client.start();
  // Use only normalized adoption fields, never broaden the extension contract with a target descriptor.
  const target = f.endpoint.target;
  let s = await f.cap.adopt({ requestId: 'one', targetId: target.targetId, targetEpoch: target.targetEpoch, consumerEpoch: target.consumerEpoch, clipId: 'clip', tracks: [{ ...hand, stateRecords: 1 }], durationMs: 100, inMs: 0, outMs: 100, positionMs: 0, firstOffsetMs: 0 });
  assert.equal(s.phase, 'reconstructing'); assert.equal(f.source.active, true); s = await f.control(s, 'reconstructionComplete');
  await f.setPaused(true); await until(() => f.cap.state(s.leaseId).phase === 'paused');
  const command = f.cap.state(s.leaseId).commandId; f.endpoint.setPaused(true); await tick(); assert.equal(f.cap.state(s.leaseId).commandId, command);
  await f.setPaused(false); await until(() => !f.cap.state(s.leaseId).paused && f.cap.state(s.leaseId).phase === 'buffering');
  s = await f.cap.send({ leaseId: s.leaseId, consumerEpoch: s.consumerEpoch, timelineEpoch: s.timelineEpoch, deliverySequence: 1, event: { ...event, data: { ...event.data, frame: { ...event.data.frame, captureTimeMs: -0, hostTimeMs: -0 } } }, nextOffsetMs: 0, phase: 'play' });
  const stateRecord = { ...event, trackSequence: event.trackSequence + 1, clipSequence: event.clipSequence + 1, origin: 'boundary' as const, data: { type: 'state' as const, action: 'checkpoint' as const, state: { known: false } } };
  s = await f.cap.send({ leaseId: s.leaseId, consumerEpoch: s.consumerEpoch, timelineEpoch: s.timelineEpoch, deliverySequence: 2, event: stateRecord, nextOffsetMs: null, phase: 'play' });
  assert.equal(f.applied.length, 2); assert.ok(Object.is(f.applied[0].data.frame.captureTimeMs, -0), 'HTTP JSON retains raw numeric evidence'); assert.equal(f.applied[0].originalCaptureMs, event.originalCaptureMs);
  s = await f.control(s, 'release'); assert.equal(s.phase, 'awaiting-live-resync'); assert.equal(f.releases, 1); assert.equal(f.source.active, false);
  await f.client.liveResync(); assert.equal(f.cap.state(s.leaseId).phase, 'realtime'); assert.deepEqual(f.modes.slice(0, 2), [true, false]);
});
test('wall deadline cancels queued adoption and late ACK; release waits for actual resync rather than a renderer', async t => {
  const f = fixture(t), d = f.endpoint.target;
  const adopting = f.cap.adopt({ requestId: 'timeout', targetId: d.targetId, targetEpoch: d.targetEpoch, consumerEpoch: d.consumerEpoch, clipId: 'clip', tracks: [hand], durationMs: 100, inMs: 0, outMs: 100, positionMs: 0, firstOffsetMs: 0 });
  const rejected = assert.rejects(adopting, /adopt-timeout/);
  await until(() => f.endpoint.next().requests.length === 1); const old = f.endpoint.next().requests[0];
  f.advance(5001); await until(() => f.endpoint.next().requests.some(tx => tx.action === 'release'));
  assert.throws(() => f.endpoint.acknowledge({ ...old, consumerEpoch: 'wrong' }), /consumer-ack-invalid/);
  assert.throws(() => f.endpoint.acknowledge(old), /operation-retired/); assert.equal(f.endpoint.next().requests.length, 1); await f.client.start(); await rejected;
  assert.equal(f.client.waiting, true); assert.equal(f.broker.consumerClock(d.targetId, d.consumerEpoch)!.phase, 'awaiting-live-resync');
  await f.client.liveResync(); assert.equal(f.broker.consumerClock(d.targetId, d.consumerEpoch), null);
});
test('wrong ACK cannot grant credit and aborted adoption/late ACK remain fenced', async t => {
  const f = fixture(t), d = f.endpoint.target;
  const adopting = f.cap.adopt({ requestId: 'one', targetId: d.targetId, targetEpoch: d.targetEpoch, consumerEpoch: d.consumerEpoch, clipId: 'clip', tracks: [hand], durationMs: 100, inMs: 0, outMs: 100, positionMs: 0, firstOffsetMs: 0 });
  await until(() => f.endpoint.next().requests.length === 1); const tx = f.endpoint.next().requests[0];
  assert.throws(() => f.endpoint.acknowledge({ ...tx, consumerEpoch: 'retired' }), /consumer-ack-invalid/);
  assert.equal(f.endpoint.next().requests.length, 1); f.endpoint.retire(); await assert.rejects(adopting);
  assert.throws(() => f.endpoint.acknowledge(tx), /consumer-ack-invalid/); assert.equal(f.broker.targets().targets.length, 0);
});
