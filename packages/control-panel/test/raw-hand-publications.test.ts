import test from 'node:test';
import assert from 'node:assert/strict';
import { RawHandPublicationBroker, type RawProducer, validRawHandPublication } from '../src/raw-hand-publications.ts';
import { rawObservationLaunch, devProcessEnvironment, HostRunner } from '../src/host-runner.ts';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { withoutRawObserverEnvironment } from '../src/raw-hand-socket.ts';
export function packet(producer: RawProducer, sequence: number, capture = 100, extras: Record<string, unknown> = {}, native = Buffer.alloc(0)) {
  const { wire = sequence, ...meta } = extras;
  const m = Buffer.from(JSON.stringify({ version: 1, kind: 'publication', source: 0, sequence, captureTimeMs: capture, publishTimeMs: Math.max(capture, 101), frameSize: 32, count: native.length / 456, capabilities: 0, trackingHz: 60, ...meta }));
  const out = Buffer.alloc(84 + m.length + native.length); out[0] = 24; out[1] = 1; out.writeUInt32LE(Number(wire), 4); out.writeDoubleLE(101, 8); out.write(producer.bootstrap.epoch, 16, 'ascii'); out.writeUInt32LE(m.length, 80); out.set(m, 84); out.set(native, 84 + m.length); return out;
}
function fixture(sourceCount = 1) {
  let now = 1000;
  const broker = new RawHandPublicationBroker(() => now, () => ({ close() {} }));
  const sources = Array.from({ length: sourceCount }, (_, i) => ({ owner: 'workspace:tracker', id: i ? 'tracker-other' : 'tracker', runtimeName: i ? 'tracker-other' : 'tracker' }));
  const producer = broker.createProducer({ targetId: 'target', sessionId: 'session', kind: 'app', origin: 'http://127.0.0.1:33333', sources });
  producer.attach({ version: 1, url: 'ws://127.0.0.1:33334/hands', sources: sources.map(s => s.runtimeName) }); producer.running(); producer.clock(1000, 100, 100, 1000);
  return { broker, producer, setNow: (value: number) => { now = value; }, first: () => { producer.accept(packet(producer, 1)); return broker.sources().sources[0]; } };
}
test('freshness is original capture age with independent expiry, not a run flag or recent receipt', () => {
  const f = fixture();
  try {
    assert.equal(f.broker.sources().sources[0].eligible, false);
    f.first(); assert.equal(f.broker.sources().sources[0].eligible, true, 'genuine empty detection is actual data');
    f.setNow(1250); f.broker.expire(); assert.equal(f.broker.sources().sources[0].eligible, true);
    f.setNow(1250.01); f.broker.expire(); assert.equal(f.broker.sources().sources[0].reason, 'stale-data');
    f.producer.accept(packet(f.producer, 2)); assert.equal(f.broker.sources().sources[0].eligible, false, 'recent old capture does not refresh');
    f.producer.accept(packet(f.producer, 3, 351)); assert.equal(f.broker.sources().sources[0].eligible, true, 'same epoch recovers on fresh empty');
  } finally { f.broker.close(); }
});
test('unknown/uncertain clock and future input cannot qualify; a clock discontinuity retires', () => {
  const f = fixture();
  try {
    f.producer.accept(packet(f.producer, 1, 200)); assert.equal(f.broker.sources().sources[0].eligible, false, 'future beyond uncertainty+50');
    f.producer.clock(1000, 500, 500, 1000); assert.equal(f.broker.sources().sources.length, 0, 'clock jump retires without source restart');
    const b = new RawHandPublicationBroker(() => 1000, () => ({ close() {} }));
    try { const p = b.createProducer({ targetId: 'other', sessionId: 'session', kind: 'hands', origin: 'http://127.0.0.1:33333', sources: [{ owner: 'core', id: 'simulated', runtimeName: 'simulated' }] }); p.running(); p.accept(packet(p, 1)); assert.equal(b.sources().sources[0].reason, 'runtime-unsupported'); p.attach({ version: 1, url: 'ws://127.0.0.1:33334/hands', sources: ['simulated'] }); p.clock(800, 100, 100, 1000); assert.equal(b.sources().sources[0].reason, 'clock-unavailable'); } finally { b.close(); }
  } finally { f.broker.close(); }
});
test('watermark, owned copies, complete native fields and identical poses preserve order', async () => {
  const f = fixture();
  try {
    const source = f.first(), a = f.broker.observe(source), b = f.broker.observe(source);
    assert.equal(a.startAfterSequence, 1);
    const native = Buffer.alloc(456); native.writeInt32LE(-7); native.writeInt8(-1, 4); native[5] = 1; native[6] = 1; native.writeUInt16LE(123, 10); native.writeFloatLE(-0, 12); native.writeFloatLE(.25, 348);
    f.producer.accept(packet(f.producer, 2, 100, { capabilities: 7 }, native)); native.fill(0);
    const one = await a.read(), two = await b.read(); assert.equal(one?.kind, 'publication'); assert.equal(two?.kind, 'publication');
    if (one?.kind !== 'publication' || two?.kind !== 'publication') throw new Error();
    assert.equal(validRawHandPublication(one), true); assert.equal(one.frame.hands[0].id, -7); assert.equal(Object.is(one.frame.hands[0].keypoints[0][0], -0), true); assert.equal(one.nativeHands[10], 123);
    one.nativeHands.fill(0); one.frame.hands[0].id = 999; assert.equal(two.frame.hands[0].id, -7); assert.equal(two.nativeHands[10], 123);
    const pending = a.read(); await assert.rejects(a.read(), /one.*pending/i);
    f.producer.accept(packet(f.producer, 3)); assert.equal((await pending)?.kind, 'publication'); a.close(); b.close();
  } finally { f.broker.close(); }
});
test('gaps are not fake empty detections, and graceful retirement drains the broker prefix exactly once', async () => {
  const f = fixture();
  try {
    const source = f.first(), h = f.broker.observe(source);
    f.producer.accept(packet(f.producer, 2, 100, { kind: 'gap', throughSequence: 4, reason: 'frame-header', joint: -1, captureTimeMs: null, publishTimeMs: null }));
    assert.equal(f.broker.sources().sources[0].eligible, false); const gap = await h.read(); assert.equal(gap?.kind, 'gap');
    f.producer.accept(packet(f.producer, 5, 100, { wire: 3 })); f.producer.close('source-retired');
    assert.equal((await h.read())?.kind, 'publication'); const terminal = await h.read(); assert.equal(terminal?.kind, 'terminal');
    if (terminal?.kind !== 'terminal') throw new Error(); assert.equal(terminal.lastAcceptedSequence, 5); assert.equal(terminal.drainComplete, false, 'supervisor close is not verified native drain'); assert.equal(await h.read(), null);
    assert.throws(() => f.producer.accept(packet(f.producer, 6)), /retired/); assert.throws(() => f.broker.observe(source), /retired/);
  } finally { f.broker.close(); }
});
test('slow subscriber has a bounded ring and explicit missing prefix; other subscriptions continue', async () => {
  const f = fixture();
  try {
    const source = f.first(), slow = f.broker.observe(source), fast = f.broker.observe(source);
    for (let seq = 2; seq <= 67; seq++) { f.producer.accept(packet(f.producer, seq)); const event = await fast.read(); assert.equal(event?.kind, 'publication'); }
    const lost = await slow.read(); assert.equal(lost?.kind, 'terminal'); if (lost?.kind !== 'terminal') throw new Error();
    assert.equal(lost.reason, 'subscriber-overflow'); assert.equal(lost.lastAcceptedSequence, 1); assert.equal(lost.firstMissingSequence, 2); assert.equal(await slow.read(), null); fast.close();
  } finally { f.broker.close(); }
});
test('broker capacity is shared across producer sources and terminal never evicts an accepted pose', async () => {
  const f = fixture(2);
  try {
    const source = f.first(), h = f.broker.observe(source);
    f.producer.accept(packet(f.producer, 2));
    for (let seq = 1; seq <= 64; seq++) f.producer.accept(packet(f.producer, seq, 100, { source: 1, wire: seq + 2 }));
    const end = await h.read(); assert.equal(end?.kind, 'terminal'); if (end?.kind === 'terminal') assert.equal(end.reason, 'subscriber-overflow');
  } finally { f.broker.close(); }
  const g = fixture();
  try {
    const h = g.broker.observe(g.first()); for (let seq = 2; seq <= 65; seq++) g.producer.accept(packet(g.producer, seq)); g.producer.close();
    for (let seq = 2; seq <= 65; seq++) { const event = await h.read(); assert.equal(event?.kind, 'publication'); if (event?.kind === 'publication') assert.equal(event.sequence, seq); }
    assert.equal((await h.read())?.kind, 'terminal'); assert.equal(await h.read(), null);
  } finally { g.broker.close(); }
});
test('abort, source replacement and malformed old-epoch data cannot affect a replacement', async () => {
  const f = fixture();
  try {
    const source = f.first(), abort = new AbortController(), h = f.broker.observe(source, { signal: abort.signal }); const pending = h.read(); abort.abort(); assert.equal((await pending)?.kind, 'terminal');
    for (let i = 0; i < 12; i++) { const a = new AbortController(); f.broker.observe(source, { signal: a.signal }); a.abort(); }
    const old = packet(f.producer, 2); old[16] = old[16] === 97 ? 98 : 97; assert.throws(() => f.producer.accept(old)); assert.equal(f.broker.sources().sources[0].lastSequence, 1);
    f.producer.close(); const next = f.broker.createProducer({ targetId: 'target', sessionId: 'new-session', kind: 'app', origin: 'http://127.0.0.1:33333', sources: [{ owner: 'workspace:tracker', id: 'tracker', runtimeName: 'tracker' }] }); next.running();
    assert.throws(() => f.broker.observe(source), /retired/); assert.equal(f.broker.sources().sources[0].eligible, false); assert.notEqual(f.broker.sources().sources[0].sourceEpoch, source.sourceEpoch);
  } finally { f.broker.close(); }
});
test('managed host receives only private launch bootstrap; receipts bind to that child and old runtimes stay ordinary runs', async () => {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'raw-host-'));
  const broker = new RawHandPublicationBroker(() => 1000, () => ({ close() {} }));
  const runner = new HostRunner(async () => [], async () => {}); runner.rawPublications = broker;
  try {
    await fs.writeFile(path.join(root, 'index.html'), 'fixture');
    const request = { projectId: 'app', mode: 'built' as const, hostExe: process.execPath, projectDir: root, entryDir: root, panelUrl: 'http://127.0.0.1:33333', handPolicy: 'native' as const, rawSources: [{ owner: 'core', id: 'simulated', runtimeName: 'simulated' }] };
    for (const receipt of [true, false]) {
      const script = `const b=JSON.parse(process.env.APP_RAW_HAND_OBSERVER);if(${receipt})console.log('@rawhands '+JSON.stringify({version:1,url:'ws://127.0.0.1:33334/hands',sources:['simulated']}));console.log('private-bootstrap-present '+!!b.token);setTimeout(()=>{},150);`;
      const exit = once(runner, 'exit'); await runner.start({ ...request, hostArgs: ['--input-type=module', '-e', script, '--'] });
      assert.equal(broker.sources().sources.length, 1);
      await exit; assert.equal(broker.sources().sources.length, 0);
      assert.ok(runner.logLines().some(line => line === 'private-bootstrap-present true')); assert.equal(runner.logLines().some(line => line.startsWith('@rawhands ')), false);
    }
  } finally { await runner.stop(10); broker.close(); await fs.rm(root, { recursive: true, force: true }); }
});
test('managed launch proof excludes Debug, Hand-off, browser/unmanaged and absent source identities; ambient secrets are stripped', () => {
  const base = { projectId: 'app', handPolicy: 'native' as const, panelUrl: 'http://127.0.0.1:33333', rawSources: [{ owner: 'core', id: 'simulated', runtimeName: 'simulated' }] };
  assert.equal(rawObservationLaunch(base), true); assert.equal(rawObservationLaunch({ ...base, projectId: 'debug:background' }), false);
  for (const handPolicy of ['off', 'webxr'] as const) assert.equal(rawObservationLaunch({ ...base, handPolicy }), false);
  assert.equal(rawObservationLaunch({ ...base, rawSources: undefined }), false); assert.equal(rawObservationLaunch({ ...base, panelUrl: undefined }), false);
  assert.deepEqual(withoutRawObserverEnvironment({ app_raw_hand_observer: 'secret', APP_RAW_HAND_OBSERVER: 'secret', KEEP: 'yes' }), { KEEP: 'yes' });
  assert.equal(devProcessEnvironment({ APP_RAW_HAND_OBSERVER: 'secret' }, true).APP_RAW_HAND_OBSERVER, undefined);
});
