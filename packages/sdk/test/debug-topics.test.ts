import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HostChannel } from '../src/channel.ts';
import { FRAME_DECLARATION, FRAME_TOPIC, FrameTimes, FrameTopic, type FrameTopicChannel } from '../src/debug-frame.ts';
import {
  DEBUG_MAX_PAYLOAD_BYTES, decodeDebug, decodeDebugControl, encodeDebugControl, HEADER_BYTES, MSG_DEBUG, MSG_DEBUG_CONTROL,
  PROTOCOL_VERSION, validDeclaration, validDebugData, validTopic,
  type DebugData, type DebugDeclaration, type DebugMessage,
} from '../src/protocol.ts';
import type { HostInfo } from '../src/host.ts';
import { FakeSocket } from './fixtures.ts';

/** A host -> client debug message: header + UTF-8 JSON (as the host writes it). */
function hostDebug(payload: unknown, type = MSG_DEBUG): ArrayBuffer {
  const json = new TextEncoder().encode(typeof payload === 'string' ? payload : JSON.stringify(payload));
  const b = new ArrayBuffer(HEADER_BYTES + json.byteLength);
  const v = new DataView(b);
  v.setUint8(0, type);
  v.setUint8(1, PROTOCOL_VERSION);
  v.setFloat64(8, 1234, true);
  new Uint8Array(b, HEADER_BYTES).set(json);
  return b;
}

const declaration: DebugDeclaration = {
  op: 'declare', topic: 'app.physics', title: 'Physics', group: 'App', kind: 'metrics',
  fields: [{ key: 'bodies', label: 'Bodies', good: 100, warn: 500, max: 1000 }, { key: 'stepMs', unit: 'ms' }],
};

// --- 1.1 protocol -------------------------------------------------------------------------------------------------

test('debug control: 16-byte header and UTF-8 JSON, decoded back', () => {
  const data: DebugData = { op: 'data', topic: 'app.physics', t: 123456.7, values: { bodies: 3, stepMs: null, name: 'Grüße' } };
  const b = encodeDebugControl(999.5, data);
  const v = new DataView(b);
  assert.equal(v.getUint8(0), MSG_DEBUG_CONTROL);
  assert.equal(MSG_DEBUG_CONTROL, 106);
  assert.equal(MSG_DEBUG, 9);
  assert.equal(v.getUint8(1), PROTOCOL_VERSION);
  assert.equal(v.getFloat64(8, true), 999.5);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(new Uint8Array(b, HEADER_BYTES))), data);
  assert.deepEqual(decodeDebugControl(b), data);
  assert.deepEqual(decodeDebugControl(encodeDebugControl(0, declaration)), declaration);
  assert.deepEqual(decodeDebugControl(encodeDebugControl(0, { op: 'watch', topics: ['core.frame', 'nope', 'app.x'] })), { op: 'watch', topics: ['core.frame', 'app.x'] });
  assert.equal(decodeDebug(b), null, 'a control message is not a host debug message');
});

test('host debug messages: declare, data and watched decode; wrong type, malformed and oversize are null', () => {
  assert.deepEqual(decodeDebug(hostDebug(declaration)), declaration);
  assert.deepEqual(decodeDebug(hostDebug(FRAME_DECLARATION)), FRAME_DECLARATION);
  const data = { op: 'data', topic: 'core.frame', t: 5, values: { fps: 54, frameMs: 18.6, latencyMs: null } };
  assert.deepEqual(decodeDebug(hostDebug(data)), data);
  assert.deepEqual(decodeDebug(hostDebug({ op: 'watched', topics: ['core.frame', 'bad name'] })), { op: 'watched', topics: ['core.frame'] });
  assert.equal(decodeDebug(hostDebug(data, MSG_DEBUG_CONTROL)), null);
  assert.equal(decodeDebug(hostDebug(data, 3)), null);
  assert.equal(decodeDebug(hostDebug('{not json')), null);
  assert.equal(decodeDebug(hostDebug('[1,2]')), null);
  assert.equal(decodeDebug(hostDebug({ op: 'other' })), null);
  assert.equal(decodeDebug(hostDebug({ op: 'watched', topics: 'core.frame' })), null);
  assert.equal(decodeDebug(hostDebug({ ...data, t: 'now' })), null);
  assert.equal(decodeDebug(hostDebug({ ...data, values: { fps: 'x'.repeat(201) } })), null);
  assert.equal(decodeDebug(new ArrayBuffer(8)), null);
  const bytes = new Uint8Array(hostDebug(data));
  bytes[HEADER_BYTES] = 0xff;
  assert.equal(decodeDebug(bytes.buffer), null, 'invalid UTF-8');
});

test('debug payload cap: 16384 bytes pass, one more is rejected', () => {
  const at = (size: number) => {
    const base = JSON.stringify({ op: 'data', topic: 'app.big', t: 1, values: { s: '' }, pad: '' });
    return { op: 'data', topic: 'app.big', t: 1, values: { s: '' }, pad: 'x'.repeat(size - base.length) };
  };
  assert.equal(JSON.stringify(at(DEBUG_MAX_PAYLOAD_BYTES)).length, DEBUG_MAX_PAYLOAD_BYTES);
  assert.ok(decodeDebug(hostDebug(at(DEBUG_MAX_PAYLOAD_BYTES))));
  assert.equal(decodeDebug(hostDebug(at(DEBUG_MAX_PAYLOAD_BYTES + 1))), null);
  assert.equal(decodeDebugControl(hostDebug(at(DEBUG_MAX_PAYLOAD_BYTES + 1), MSG_DEBUG_CONTROL)), null);
});

test('topic namespaces: core, app and scoped plugins, lower case, at most 64 characters', () => {
  for (const ok of ['core.frame', 'app.physics', 'app.a.b-c_d', 'core.0', `app.${'a'.repeat(60)}`]) assert.ok(validTopic(ok), ok);
  assert.equal(validTopic('plugin.x.y'), true);
  for (const bad of ['plugin.x', 'frame', 'core', 'core.', 'core.Frame', 'app._x', 'app.-x', 'app.a..b', 'app.a.', 'APP.x', ' core.frame',
    `app.${'a'.repeat(61)}`, 7, null]) assert.equal(validTopic(bad), false, String(bad));
});

test('declarations: kind, title, group and fields are validated', () => {
  assert.ok(validDeclaration(declaration));
  assert.ok(validDeclaration(FRAME_DECLARATION));
  assert.ok(validDeclaration({ ...declaration, kind: 'images', fields: [] }));
  const bad: Array<Record<string, unknown>> = [
    { topic: 'plugin.x' }, { kind: 'chart' }, { title: '' }, { title: 'x'.repeat(81) }, { group: '' }, { group: 'x'.repeat(41) },
    { fields: 'fps' }, { fields: Array.from({ length: 33 }, (_, i) => ({ key: `f${i}` })) }, { fields: [{ key: '1fps' }] },
    { fields: [{ key: 'a'.repeat(41) }] }, { fields: [{ key: 'fps', good: 'high' }] }, { fields: [{ key: 'fps', label: 3 }] }, { op: 'data' },
  ];
  for (const b of bad) assert.equal(validDeclaration({ ...declaration, ...b }), false, JSON.stringify(b).slice(0, 60));
  assert.ok(validDeclaration({ ...declaration, fields: Array.from({ length: 32 }, (_, i) => ({ key: `f${i}` })) }));
  assert.ok(validDebugData({ op: 'data', topic: 'app.x', t: 0, values: {} }));
  assert.equal(validDebugData({ op: 'data', topic: 'app.x', t: 0, values: { a: Number.NaN } }), false);
  assert.equal(validDebugData({ op: 'data', topic: 'app.x', t: 0, values: [1] }), false);
});

// --- 1.3 channel --------------------------------------------------------------------------------------------------

function setup() {
  FakeSocket.all = [];
  const timers: Array<{ fn: () => void; ms: number }> = [];
  const host: HostInfo = {
    version: 1, stereo: true, eye: { width: 1920, height: 1080 },
    display: { widthM: 0.6, heightM: 0.34, tiltRad: 0.785, pixelsW: 1920, pixelsH: 1080 },
    channel: { url: 'ws://127.0.0.1:1/?token=t' },
    hostNow: () => 50_000,
  };
  const ch = new HostChannel(host, {
    createSocket: (url) => new FakeSocket(url),
    pageNow: () => 1_000,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout: () => {},
  });
  return { ch, timers, socket: () => FakeSocket.all.at(-1)! };
}

const sentOps = (s: FakeSocket) => s.sent.map((b) => decodeDebugControl(b));

test('channel: keeps the watched state, tells listeners, clears it on disconnect', () => {
  const { ch, socket, timers } = setup();
  socket().open();
  const seen: string[][] = [];
  const all: DebugMessage[] = [];
  ch.onDebugWatched((t) => seen.push([...t]));
  ch.onDebug((m) => all.push(m));
  socket().receive(hostDebug({ op: 'watched', topics: ['core.frame', 'core.session'] }));
  assert.deepEqual([...ch.debugWatched], ['core.frame', 'core.session']);
  socket().receive(hostDebug({ op: 'watched', topics: ['core.session', 'core.frame'] }));
  assert.equal(seen.length, 1, 'same set: no change reported');
  socket().receive(hostDebug(declaration));
  socket().receive(hostDebug({ op: 'data', topic: 'core.session', t: 1, values: { clients: 2 } }));
  socket().receive(hostDebug('{broken'));
  assert.deepEqual(all.map((m) => m.op), ['watched', 'watched', 'declare', 'data']);
  assert.equal(ch.counts.debug, 4);
  socket().drop();
  assert.equal(ch.debugWatched.size, 0);
  assert.deepEqual(seen, [['core.frame', 'core.session'], []]);
  timers[0].fn();
  socket().open();
  assert.equal(ch.debugWatched.size, 0, 'nothing watched until the host says');
});

test('channel: sendDebug and watchDebug send only when connected; declarations and the watch list return on reconnect', () => {
  const { ch, socket, timers } = setup();
  assert.equal(ch.sendDebug(declaration), false, 'not connected');
  assert.equal(ch.watchDebug(['core.frame']), false);
  assert.equal(ch.sendDebug({ op: 'data', topic: 'app.physics', t: 1, values: { bodies: 1 } }), false);
  socket().open();
  assert.deepEqual(sentOps(socket()), [declaration, { op: 'watch', topics: ['core.frame'] }], 'sent on connect');
  assert.equal(ch.sendDebug({ op: 'data', topic: 'app.physics', t: 2, values: { bodies: 2 } }), true);
  assert.equal(ch.sendDebug({ ...declaration, topic: 'plugin.x.y' }), false, 'namespace');
  assert.equal(ch.sendDebug({ op: 'data', topic: 'app.physics', t: 2, values: { s: 'x'.repeat(DEBUG_MAX_PAYLOAD_BYTES) } }), false, 'invalid value');
  const big: Record<string, string> = {};
  for (let i = 0; i < 100; i++) big[`k${i}`] = 'x'.repeat(200);
  assert.equal(ch.sendDebug({ op: 'data', topic: 'app.physics', t: 2, values: big }), false, 'oversize');
  assert.equal(socket().sent.length, 3);
  const first = socket();
  first.drop();
  timers[0].fn();
  assert.notEqual(socket(), first);
  socket().open();
  assert.deepEqual(sentOps(socket()), [declaration, { op: 'watch', topics: ['core.frame'] }], 're-sent after reconnect (a restarted host lost them)');
  ch.watchDebug([]);
  assert.deepEqual(sentOps(socket()).at(-1), { op: 'watch', topics: [] });
});

// --- 1.3 / 2.1 core.frame publisher -------------------------------------------------------------------------------

function fakeChannel() {
  const listeners = new Set<(t: ReadonlySet<string>) => void>();
  const sent: Array<DebugDeclaration | DebugData> = [];
  const ch: FrameTopicChannel & { setWatched(t: string[]): void } = {
    debugWatched: new Set<string>(),
    sendDebug(op) { sent.push(op); return true; },
    onDebugWatched(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    setWatched(t) { this.debugWatched = new Set(t); for (const fn of listeners) fn(this.debugWatched); },
  };
  return { ch, sent };
}

test('core.frame: declared at once; with nobody watching nothing is sampled or sent', () => {
  const { ch, sent } = fakeChannel();
  const topic = new FrameTopic(ch, { hostNow: () => 7, latencyMs: () => { throw new Error('not asked while unwatched'); } });
  assert.deepEqual(sent, [FRAME_DECLARATION]);
  for (let i = 0; i < 1000; i++) topic.frame(i * 16, 2);
  assert.equal(sent.length, 1);
  assert.equal(topic.times.count, 0, 'no samples kept');
  ch.setWatched(['core.session']);
  topic.frame(20_000, 2);
  assert.equal(topic.times.count, 0, 'another topic watched');
});

test('core.frame: while watched, data four times a second; stops and clears when watching stops', () => {
  const { ch, sent } = fakeChannel();
  let hostClock = 100_000;
  const topic = new FrameTopic(ch, { hostNow: () => hostClock, latencyMs: () => 42 });
  ch.setWatched([FRAME_TOPIC]);
  // 20 ms frames: a send every 13 intervals (260 ms >= 250 ms).
  for (let i = 0; i <= 52; i++) { topic.frame(1000 + i * 20, 4); hostClock += 20; }
  const data = sent.slice(1) as DebugData[];
  assert.equal(data.length, 4);
  for (const d of data) {
    assert.equal(d.topic, FRAME_TOPIC);
    assert.ok(validDebugData(d));
  }
  assert.deepEqual(data[0].values, { fps: 50, frameMs: 20, avgFps: 50, low1: 50, low01: 50, renderMs: 4, latencyMs: 42, displayMs: null, handDrops: null });
  assert.equal(data[0].t, 100_000 + 13 * 20, 'host clock at the send');
  assert.equal(topic.times.count, 52);
  ch.setWatched([]);
  assert.equal(topic.times.count, 0, 'cleared');
  for (let i = 0; i < 100; i++) topic.frame(5000 + i * 20, 4);
  assert.equal(sent.length, 5, 'nothing sent unwatched');
  ch.setWatched([FRAME_TOPIC]);
  topic.frame(9000, 4);
  topic.frame(9020, 4);
  assert.equal(topic.times.count, 1, 'a fresh start: no interval across the unwatched gap');
  topic.dispose();
  assert.equal(topic.watched, false);
});

test('core.frame: hand latency is null without hands', () => {
  const { ch, sent } = fakeChannel();
  const topic = new FrameTopic(ch, { hostNow: () => 0, latencyMs: () => null });
  ch.setWatched([FRAME_TOPIC]);
  for (let i = 0; i <= 13; i++) topic.frame(i * 20, 1);
  assert.equal((sent.at(-1) as DebugData).values.latencyMs, null);
});

// The ask: Hand to display (good 60 ms, warn 100 ms) and Hand drops beside Hand latency; unmeasured stays null.
test('core.frame: sends Hand to display and Hand drops, with thresholds 60 and 100 ms', () => {
  const { ch, sent } = fakeChannel();
  const topic = new FrameTopic(ch, { hostNow: () => 0, latencyMs: () => 30, displayMs: () => 88.1234, handDrops: () => 3 });
  ch.setWatched([FRAME_TOPIC]);
  for (let i = 0; i <= 13; i++) topic.frame(i * 20, 1);
  const values = (sent.at(-1) as DebugData).values;
  assert.equal(values.displayMs, 88.12);
  assert.equal(values.handDrops, 3);
  const field = FRAME_DECLARATION.fields.find(f => f.key === 'displayMs')!;
  assert.deepEqual([field.label, field.good, field.warn], ['Hand to display', 60, 100]);
  assert.equal(FRAME_DECLARATION.fields.find(f => f.key === 'handDrops')!.label, 'Hand drops');
});

test('lows: 1024 frames of 16.67 ms with 10 frames of 50 ms', () => {
  const t = new FrameTimes();
  for (let i = 0; i < 1024; i++) t.push(i % 100 === 50 && i < 1000 ? 50 : 16.67);
  assert.equal(t.count, 1024);
  // floor(1024 * 1%) = 10 slowest frames: exactly the ten 50 ms frames.
  assert.equal(t.low(0.01), 20);
  // floor(1024 * 0.1%) = 1 frame.
  assert.equal(t.low(0.001), 20);
  const mean = (1014 * 16.67 + 10 * 50) / 1024;
  assert.ok(Math.abs(t.averageFps()! - 1000 / mean) < 1e-9);
});

test('lows: the ring keeps only the last 1024 frames', () => {
  const t = new FrameTimes();
  for (let i = 0; i < 10; i++) t.push(100);
  for (let i = 0; i < 1024; i++) t.push(10);
  assert.equal(t.count, 1024);
  assert.equal(t.low(0.001), 100, 'the slow frames were overwritten');
  assert.equal(t.averageFps(), 100);
});

test('lows: fewer than 1024 frames use at least one frame', () => {
  const t = new FrameTimes();
  assert.equal(t.low(0.01), null);
  assert.equal(t.averageFps(), null);
  t.push(20);
  assert.equal(t.low(0.01), 50);
  assert.equal(t.low(0.001), 50);
  for (let i = 0; i < 98; i++) t.push(10);
  t.push(40);
  // 100 frames: 1% = 1 frame (40 ms), 0.1% = at least 1 frame.
  assert.equal(t.low(0.01), 25);
  assert.equal(t.low(0.001), 25);
  for (let i = 0; i < 100; i++) t.push(10);
  // 200 frames: 1% = 2 frames (40 ms and 20 ms).
  assert.equal(t.low(0.01), 1000 / 30);
  assert.equal(t.low(0.001), 25);
});
