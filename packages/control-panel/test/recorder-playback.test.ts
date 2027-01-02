import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { PanelExtensions } from '../src/panel-extensions.ts';
import { RecordedInputBroker } from '../src/recorded-input.ts';
import { REPO } from '../src/env.ts';
import { HandInput, HandFrameIngress } from '@app/runtime/core';
import { RecordedHandSource } from '@app/runtime/recorded-hand-source';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
const wait = (ms = 5) => new Promise(r => setTimeout(r, ms));
async function until(check: () => boolean | Promise<boolean>) { for (let n = 0; n < 300; n++) { if (await check()) return; await wait(); } assert.fail('Playback did not settle'); }
function recording(id = randomUUID(), complete = false, mouse = false) {
  const track = (kind = 'hands') => ({ trackId: kind, kind, schema: { id: kind === 'hands' ? 'provider-hands-v1' : 'app-mouse-v1', version: 1 }, source: { owner: 'fixture', id: kind, sourceEpoch: 'source', trackEpoch: 'track', sessionId: 'session', providerVersion: '1' }, capture: { stage: 'provider-publication', fidelity: 'provider-published' }, units: kind === 'hands' ? 'panel-metres:x-right,y-up,z-viewer' : 'normalized-surface', clock: { domain: 'synthetic-ms', mappings: [{ segment: 0, sourceOriginMs: 1000, offsetOriginMs: 0, scale: 1, uncertaintyMs: 0 }] }, initialState: { known: false }, bounds: { eventBytes: kind === 'hands' ? 2097152 : 8192, stateItems: 255, textBytes: 0 } });
  const frame = (sequence: number, offset: number) => ({ type: 2, version: 2, seq: sequence, captureTimeMs: 1000 + offset, hostTimeMs: 1000 + offset, trackingHz: 60, capabilities: { pinch: false, grab: false, palm: false }, hands: [{ id: 1, handedness: 1, grabbing: false, pinch: [false,false,false,false], keypoints: Array.from({ length: 21 }, () => [0,0,0]), scores: Array(21).fill(.99), pinchPositions: Array.from({ length: 4 }, () => [0,0,0]), grabPosition: [0,0,0], palm: Array.from({ length: 4 }, () => [0,0,0]) }] });
  const event = (sequence: number, clip: number, offset: number, data: any, origin = 'boundary', sourceSequence: number | null = null) => ({ trackId: 'hands', trackSequence: sequence, clipSequence: clip, offsetMs: offset, sourceSequence, clocks: { captureMs: sourceSequence === null ? null : 1000 + offset, publishMs: sourceSequence === null ? null : 1000 + offset, arrivalMs: null }, uncertaintyMs: 0, origin, data });
  const publication = (sequence: number, clip: number, offset: number, sourceSequence: number) => event(sequence, clip, offset, { type: 'publication', sample: { sequence: sourceSequence, captureTimeMs: 1000 + offset, publishTimeMs: 1000 + offset, frame: frame(sourceSequence, offset) } }, 'physical', sourceSequence);
  const tracks: any[] = [{ ...track(), events: [event(1,1,0,{ type: 'clock-segment', mapping: { segment: 1, sourceOriginMs: 1000, offsetOriginMs: 0, scale: 1, uncertaintyMs: null } }), publication(2,2,0,1), event(3,3,20,{ type: 'checkpoint', state: { known: false } }), event(4,4,20,{ type: 'focus', focused: false }), publication(5,5,20,2), event(6,6,20,{ type: 'cancel', reason: 'owned-cleanup' },'cleanup'), event(7,7,40,{ type: 'gap', throughSequence: 9, reason: 'capture-gap' }), publication(10,8,60,3)] }];
  if (mouse) tracks.push({ ...track('mouse'), events: [] });
  return { kind: 'xrbuild-input-session', version: 3, id, createdUtc: '2026-12-11T12:00:00Z', durationMs: 100, complete, stopReason: 'synthetic', integrity: { endMs: 100, reason: complete ? null : 'verified-prefix' }, timeline: { clock: 'active-monotonic', pausedTime: 'excluded', latenessMs: 0 }, tracks };
}
async function fixture(t: any, options: { paused?: boolean; mouse?: boolean; supportMouse?: boolean; resynced?: boolean; legacy?: boolean; uncertain?: boolean; pauseDelay?: number; targetKind?: string } = {}) {
  const home = await temporaryDirectory(t, { prefix: 'playback-home' }); await fs.mkdir(path.join(home, 'recordings'));
  // This recorder host does not implement AI storage or start a credential back end.
  const pluginsFile = path.join(home, 'xrb-plugins.json');
  await fs.writeFile(pluginsFile, JSON.stringify({ disabled: ['agents'] }));
  const doc = recording(undefined, false, options.mouse), raw = path.join(home, 'recordings', doc.id + '.json');
  // JSON.parse retains the signed-zero token; no production reader/codec is duplicated here.
  const stored = options.legacy ? { kind: 'xrbuild-hand-session', version: 2, id: doc.id, source: { owner: 'fixture', id: 'hands', version: '1' }, sessionId: 'legacy-session', epoch: 'legacy-epoch', frameSpace: 'panel-metres', axes: 'x-right,y-up,z-viewer', processing: 'provider-published', globalAdjustmentsApplied: false, clockDomain: 'windows-qpc-ms', samples: doc.tracks[0].events.filter((e: any) => e.data.type === 'publication').map((e: any) => e.data.sample) } : doc;
  await fs.writeFile(raw, JSON.stringify(stored).replace('[0,0,0]', '[-0,0,0]'));
  await fs.writeFile(path.join(home, 'recordings', doc.id + '.meta.json'), JSON.stringify({ version: 1, id: doc.id, name: 'Synthetic only', duration: options.legacy ? .060001 : .1, in: 0, out: options.legacy ? .060001 : .1, createdUtc: doc.createdUtc }));
  let wall = 1000, adopts = 0; const broker = new RecordedInputBroker({ now: () => wall }), input = new HandInput(), ingress = new HandFrameIngress(input, 'native'), source = new RecordedHandSource(ingress, { wallNow: () => wall });
  const applied: any[] = [], resets: any[] = []; let descriptor: any = { targetId: 'fixture', targetEpoch: 'run', consumerEpoch: 'page', surfaceId: 'standalone', kind: options.targetKind ?? 'hands', label: 'Synthetic', running: true, paused: options.paused ?? false, stateRecords: 1, supported: [{ kind: 'hands', schema: 'provider-hands-v1', mode: 'raw', enabled: true, available: true, reason: '' }, ...(options.supportMouse ? [{ kind: 'mouse', schema: 'app-mouse-v1', mode: 'default', enabled: true, available: true, reason: '' }] : [])] };
  let track: any;
  const registration = broker.registerTarget(descriptor, { async request(r) {
    if (r.role === 'adopt') { adopts++; track = r.trackDescriptors![0]; source.reset(r.positionMs, `${r.leaseId}/${r.timelineEpoch}`); }
    else if (r.role === 'consume') { source.consume(r.event!, track, r.silent); if (!r.silent) source.sample(r.event!.offsetMs); applied.push({ event: r.event, silent: r.silent }); }
    else if (r.action === 'seek' || r.action === 'range') { resets.push(r); source.reset(r.positionMs, `${r.leaseId}/${r.timelineEpoch}`); }
    else if (r.action === 'reconstructionComplete') { source.reconstructionComplete(); source.sample(r.positionMs); source.setPaused(descriptor.paused); }
    else if (r.action === 'pause') { if (options.pauseDelay) await wait(options.pauseDelay); source.sample(r.positionMs); source.setPaused(true); }
    else if (r.action === 'resume') source.setPaused(false);
    else if (r.action === 'release') source.release();
    return { targetId: r.targetId, targetEpoch: r.targetEpoch, consumerEpoch: r.consumerEpoch, leaseId: r.leaseId, timelineEpoch: r.timelineEpoch, role: r.role, sequence: r.sequence, tracks: r.tracks,
      ...(r.event ? { trackId: r.event.trackId, clipSequence: r.event.clipSequence, trackSequence: r.event.trackSequence } : {}), ...(r.action === 'release' ? { resynced: options.resynced ?? true } : {}) };
  } });
  let uncertain = options.uncertain;
  const extensions = new PanelExtensions(REPO, home, scope => {
    const cap = broker.capability(scope);
    return { recordedInputV1: { ...cap, async send(request: any) { const state = await cap.send(request); if (uncertain) { uncertain = false; throw Error('Uncertain receipt'); } return state; } }, inputActivityV1: broker.activities.capability(scope) };
  }, () => home);
  const server = http.createServer((req, res) => { void extensions.handle(req, res).catch(e => { res.writeHead(e.status ?? 500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: e.message })); }); });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r)); const origin = `http://127.0.0.1:${(server.address() as any).port}`;
  onTeardown(t, async () => { registration.retire(); await extensions.close(); await broker.close(); source.release(); ingress.close(); await new Promise<void>(r => server.close(() => r())); });
  const inventory = await extensions.status(); assert.deepEqual(inventory.problems, []); const route = inventory.extensions.find(e => e.key.endsWith(':hand-recorder'))!.api;
  const call = async (action = 'state', body?: any) => { const response = await fetch(origin + route + action, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }); const value = await response.json(); if (!response.ok) throw Error(value.error); return value; };
  const entry = (await call()).entries[0]; const select = () => call('select', entry), command = (action: string, fields = {}) => call(action, { id: entry.id, revision: entry.revision, ...fields });
  return { home, raw, broker, source, applied, resets, entry, call, command, select, async disable() { await fs.writeFile(pluginsFile, JSON.stringify({ disabled: ['agents', 'hand-recorder'] })); await extensions.refresh(); }, addTarget() { const other = broker.registerTarget({ ...descriptor, targetId: 'other-target' }, { request() { throw Error('Ambiguous target must not be used'); } }); t.after(() => other.retire()); return other; },
    get adopts() { return adopts; }, advance(ms: number) { wall += ms; broker.tick(); }, pause(value: boolean) { descriptor = { ...descriptor, paused: value }; registration.update(descriptor); }, state: async () => (await call()).playback };
}
test('actual selected reader, real broker and runtime consume ordered state/poses with one credit, causal paused seek and incomplete integrity', async t => {
  const f = await fixture(t, { mouse: true }); await f.select(); let s = await f.command('play');
  assert.equal(s.integrity.complete, false); assert.deepEqual(s.unsupported, ['mouse']);
  await until(() => f.applied.length === 2);
  assert.deepEqual(f.applied.map(e => e.event.clipSequence), [1,2]); assert.ok(Object.is(f.applied[1].event.data.frame.hands[0].keypoints[0][0], -0));
  s = await f.state(); assert.equal(s.metrics.maxPending, 1); assert.equal(s.metrics.maxLookahead, 1); assert.equal(s.metrics.reader.maxDecodedPayloads, 2);
  assert.equal(f.source.ingress.inputClock(), f.source.inputTime); await assert.rejects(f.call('delete', f.entry), /Finish this recording operation/);
  f.advance(20); await until(() => f.applied.length === 6); assert.deepEqual(f.applied.map(e => e.event.clipSequence), [1,2,3,4,5,6]);
  f.pause(true); await until(async () => (await f.state()).paused); s = await f.command('seek', { positionMs: 60 });
  assert.equal(s.paused, true); assert.equal(f.resets.length, 1); assert.deepEqual(f.resets[0].checkpoints[0].state, { known: false });
  assert.ok(f.applied.filter(e => e.silent).every(e => e.event.offsetMs < 60)); assert.equal(f.source.visibleCapture, null);
  await until(async () => !(await f.state()).metrics.readerOpen);
  f.pause(false); await until(() => f.applied.some(e => !e.silent && e.event.clipSequence === 8)); f.advance(40);
  await until(async () => !(await f.state()).busy); s = await f.state(); assert.equal(s.positionMs, 100); assert.equal(s.integrity.complete, false); assert.equal(s.integrity.reason, 'verified-prefix');
  await f.command('play'); await until(() => f.adopts === 2); s = await f.state(); assert.equal(s.positionMs, 0, 'explicit Play at Out restarts In'); await f.call('stop', {});
});
test('existing recorder operations resolve a unique managed app and refuse ambiguous targets without a chooser', async t => {
  const f = await fixture(t, { targetKind: 'managed-app' });
  assert.equal((await f.call()).playbackAvailable, true);
  const other = f.addTarget(); assert.equal((await f.call()).playbackAvailable, false);
  await f.select(); await assert.rejects(f.command('play'), /one supported running input target/); assert.equal(f.adopts, 0);
  other.retire(); await f.command('play'); await until(() => f.applied.length === 2);
  assert.equal(f.adopts, 1); assert.equal(f.source.active, true);
  await f.call('stop', {}); assert.equal(f.source.active, false);
});
test('v2 is normalized by the sole reader without rewriting raw bytes or loading captured settings', async t => {
  const f = await fixture(t, { legacy: true }); const before = await fs.readFile(f.raw); await f.select(); await f.command('play');
  await until(() => f.applied.length === 1); assert.equal(f.applied[0].event.originalCaptureMs, 1000);
  f.advance(20); await until(() => f.applied.length === 2); f.advance(40); await until(() => f.applied.length === 3); f.advance(1);
  await until(async () => !(await f.state()).busy); assert.equal((await f.state()).durationMs, 60.001); assert.deepEqual(await fs.readFile(f.raw), before);
});
test('range reset defers revision-safe metadata publication until file/input cleanup and coalesces unsent seeks', async t => {
  const f = await fixture(t, { paused: true }); await f.select(); await f.command('play');
  await f.command('range', { in: .02, out: .08 }); let s = await f.state(); assert.equal(s.inMs, 20); assert.equal(s.outMs, 80); assert.equal(s.paused, true);
  const meta = f.raw.replace(/\.json$/, '.meta.json'); assert.equal(JSON.parse(await fs.readFile(meta, 'utf8')).in, 0, 'active pin cannot be edited behind the reader');
  const requests = [30,40,60].map(positionMs => f.command('seek', { positionMs })); await Promise.all(requests); s = await f.state(); assert.equal(s.positionMs, 60);
  await f.call('stop', {}); const saved = JSON.parse(await fs.readFile(meta, 'utf8')); assert.equal(saved.in, .02); assert.equal(saved.out, .08); assert.equal((await f.state()).positionMs, 60);
});
test('uncertain committed receipt is reconciled, never blindly resent, and disabling retires the pinned reader and owner', async t => {
  const f = await fixture(t, { uncertain: true }); await f.select(); await f.command('play'); await until(() => f.applied.length === 2);
  assert.deepEqual(f.applied.map(e => e.event.clipSequence), [1,2]);
  await f.disable(); await until(() => !f.source.active);
  const capture = f.broker.activities.capability({ owner: 'after-disable', workspace: f.home, signal: new AbortController().signal }).reserveCapture(); capture.release();
});
test('a supported mouse track the normalizer cannot represent refuses the complete set before any gate changes', async t => {
  // This fixture's mouse track is a provider publication, not accepted app input: never played, never relabeled unsupported.
  const f = await fixture(t, { mouse: true, supportMouse: true }); await f.select(); await assert.rejects(f.command('play'), /Supported mouse stage is not accepted app input/);
  assert.equal(f.adopts, 0); assert.equal(f.source.active, false); assert.equal((await f.state()).busy, false);
});
test('shared capture reservation and revision/active guards cover playback preflight through cleanup', async t => {
  const f = await fixture(t, { paused: true }); await f.select();
  const abort = new AbortController(), capture = f.broker.activities.capability({ owner: 'capture-fixture', workspace: f.home, signal: abort.signal });
  const held = capture.reserveCapture(); await assert.rejects(f.command('play'), /activity-busy/); held.release(); assert.equal(f.adopts, 0);
  await f.command('play'); assert.throws(() => capture.reserveCapture(), /activity-busy/);
  await assert.rejects(f.call('rename', { ...f.entry, name: 'No' }), /Finish this recording operation/);
  await f.call('stop', {}); const resumed = capture.reserveCapture(); resumed.release();
  await assert.rejects(f.command('play', { revision: 'stale' }), /selection changed/);
});
test('unverified live cleanup stays busy and edit/capture guards remain until exact live resync', async t => {
  const f = await fixture(t, { paused: true, resynced: false }); await f.select(); await f.command('play'); const stopped = await f.call('stop', {});
  assert.equal(stopped.phase, 'awaiting-live-resync'); assert.equal(stopped.busy, true); assert.equal(stopped.paused, true); assert.equal(stopped.metrics.readerOpen, false); assert.equal(stopped.metrics.iteratorOpen, false);
  const activity = f.broker.activities.capability({ owner: 'other', workspace: f.home, signal: new AbortController().signal }); assert.throws(() => activity.reserveCapture(), /activity-busy/);
  await assert.rejects(f.call('delete', f.entry), /Finish this recording operation/);
  const s = f.broker.consumerClock('fixture', 'page')!; f.broker.acknowledgeLiveResync(s.targetId, s.consumerEpoch, s.leaseId, s.timelineEpoch);
  await until(async () => !(await f.state()).busy); assert.equal((await f.state()).paused, true); const capture = activity.reserveCapture(); capture.release();
});
test('target Pause ACK serializes with a simultaneous seek without an invented Resume or control-order failure', async t => {
  const f = await fixture(t, { pauseDelay: 100 }); await f.select(); await f.command('play');
  f.pause(true); const seek = await f.command('seek', { positionMs: 60 }); assert.equal(seek.positionMs, 60); assert.equal(seek.paused, true); assert.equal(f.source.visibleCapture, null); await f.call('stop', {});
});
test('UI command admission is bounded and cancellation retains its independent slot during seek floods', async t => {
  const f = await fixture(t, { paused: true }); await f.select(); await f.command('play');
  const seeks = Array.from({ length: 40 }, (_, n) => f.command('seek', { positionMs: n % 2 ? 20 : 60 }));
  const stopped = f.call('stop', {}); await Promise.allSettled(seeks); await stopped;
  assert.equal((await f.state()).busy, false); assert.equal(f.source.active, false); assert.ok((await f.state()).metrics.commandQueue <= 17); assert.ok(f.resets.length < 40, 'only admitted unsent latest intents execute');
});
for (const action of ['seek', 'range']) for (const resynced of [true, false]) {
  test(`paused ${action} clamped to Out ends with retained Pause and verified cleanup (${resynced})`, async t => {
    const f = await fixture(t, { paused: true, resynced }); await f.select(); await f.command('play');
    if (action === 'range') await f.command('seek', { positionMs: 60 });
    await f.command(action, action === 'seek' ? { positionMs: 100 } : { in: .02, out: .04 });
    await until(async () => { const s = await f.state(); return resynced ? !s.busy : s.phase === 'awaiting-live-resync'; });
    let s = await f.state(); assert.equal(s.positionMs, action === 'seek' ? 100 : 40); assert.equal(s.positionMs, s.outMs);
    assert.equal(s.paused, true); assert.equal(s.metrics.readerOpen, false); assert.equal(s.metrics.iteratorOpen, false); assert.equal(f.source.active, false);
    const activity = f.broker.activities.capability({ owner: 'after-Out', workspace: f.home, signal: new AbortController().signal });
    if (!resynced) {
      assert.equal(s.busy, true); assert.throws(() => activity.reserveCapture(), /activity-busy/);
      await assert.rejects(f.call('delete', f.entry), /Finish this recording operation/);
      const lease = f.broker.consumerClock('fixture', 'page')!;
      f.broker.acknowledgeLiveResync(lease.targetId, lease.consumerEpoch, lease.leaseId, lease.timelineEpoch);
      await until(async () => !(await f.state()).busy); s = await f.state();
    }
    assert.equal(s.phase, 'realtime'); assert.equal(s.paused, true); const capture = activity.reserveCapture(); capture.release();
    if (action === 'range') {
      const meta = JSON.parse(await fs.readFile(f.raw.replace(/\.json$/, '.meta.json'), 'utf8'));
      assert.equal(meta.in, .02); assert.equal(meta.out, .04);
    }
  });
}
test('pinned raw mutation fails closed and clears the reader rather than adopting changed data', async t => {
  const f = await fixture(t, { paused: true }); await f.select(); await f.command('play');
  await fs.appendFile(f.raw, ' '); f.pause(false);
  await until(async () => !(await f.state()).busy); assert.match((await f.state()).reason, /changed/); assert.equal(f.source.active, false);
});
