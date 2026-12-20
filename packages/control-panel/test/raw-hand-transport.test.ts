import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { RawHandPublicationBroker } from '../src/raw-hand-publications.ts';
import type { RawObserverBootstrap } from '../src/raw-hand-socket.ts';
const exe = process.env.XRB_TEST_RAW_PUBLICATIONS;
const origin = 'http://127.0.0.1:33333';
const delay = (ms: number) => new Promise(r => setTimeout(r, ms));
async function until(f: () => boolean) { const end = Date.now() + 4000; while (!f()) { if (Date.now() > end) throw new Error('fixture deadline'); await delay(5); } }
async function fixture(bootstrap?: RawObserverBootstrap) {
  const boot = bootstrap ?? { version: 1, token: randomBytes(32).toString('hex'), epoch: randomBytes(32).toString('hex'), origin };
  const child = spawn(exe!, ['--serve'], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let lines = '', done = 0, receipt: { url: string; version: number; sources: string[]; frontiers?: number } | undefined; child.stderr.resume(); child.stdin.on('error', () => {});
  child.stdout.setEncoding('utf8').on('data', text => { lines += text; for (;;) { const at = lines.indexOf('\n'); if (at < 0) break; const line = lines.slice(0, at); lines = lines.slice(at + 1); if (line === 'done\r' || line === 'done') done++; else if (line.startsWith('{')) receipt = JSON.parse(line); } });
  child.stdin.write(JSON.stringify(boot) + '\n');
  try { await until(() => !!receipt); } catch (e) { child.kill(); throw e; }
  return { boot, child, receipt: receipt!, url: receipt!.url, async publish(count: number, producer = 0, hands = 1) { const previous = done; child.stdin.write(JSON.stringify({ publish: count, producer, hands }) + '\n'); await until(() => done > previous); }, async close() { if (child.exitCode !== null || child.signalCode !== null) return; const end = once(child, 'close'); child.stdin.end('{"stop":true}\n'); const timer = setTimeout(() => child.kill(), 5000); try { await end; } finally { clearTimeout(timer); } } };
}
function masked(data: Uint8Array) {
  const offset = data.length < 126 ? 2 : 4, out = Buffer.alloc(offset + 4 + data.length), mask = randomBytes(4);
  out[0] = 0x82; out[1] = 0x80 | (offset === 2 ? data.length : 126); if (offset === 4) out.writeUInt16BE(data.length, 2);
  mask.copy(out, offset); for (let i = 0; i < data.length; i++) out[offset + 4 + i] = data[i] ^ mask[i % 4]; return out;
}
async function connect(url: string, peerOrigin = origin) {
  const endpoint = new URL(url), socket = net.connect(Number(endpoint.port), '127.0.0.1');
  let buffer = Buffer.alloc(0), response = '', closed = false; const packets: Buffer[] = [];
  socket.on('error', () => {}); socket.on('close', () => { closed = true; });
  socket.on('data', data => {
    buffer = Buffer.concat([buffer, data]);
    if (!response) { const at = buffer.indexOf('\r\n\r\n'); if (at < 0) return; response = buffer.subarray(0, at).toString(); buffer = buffer.subarray(at + 4); }
    while (buffer.length >= 2) {
      let length = buffer[1] & 127, offset = 2;
      if (length === 126) { if (buffer.length < 4) return; length = buffer.readUInt16BE(2); offset = 4; }
      if (length === 127) { if (buffer.length < 10) return; length = Number(buffer.readBigUInt64BE(2)); offset = 10; }
      if (buffer.length < offset + length) return;
      packets.push(Buffer.from(buffer.subarray(offset, offset + length))); buffer = buffer.subarray(offset + length);
    }
  });
  await once(socket, 'connect'); socket.write(`GET /hands HTTP/1.1\r\nHost: ${endpoint.host}\r\nOrigin: ${peerOrigin}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${randomBytes(16).toString('base64')}\r\n\r\n`);
  await until(() => !!response);
  return { socket, packets, response, get closed() { return closed; }, send: (bytes: Uint8Array) => socket.write(masked(bytes)), async next() { await until(() => packets.length > 0); return packets.shift()!; }, ack(packet: Buffer) { const ack = Buffer.alloc(5); ack[0] = 110; ack.writeUInt32LE(packet.readUInt32LE(4), 1); socket.write(masked(ack)); } };
}
const metadata = (p: Buffer) => JSON.parse(p.subarray(84, 84 + p.readUInt32LE(80)).toString());
test('real native observer feeds the production broker with checked clocks, both sources and verified retirement', { skip: !exe }, async () => {
  const broker = new RawHandPublicationBroker();
  const sources = ['fixture-app', 'fixture-hands'].map(runtimeName => ({ owner: 'core', id: runtimeName, runtimeName }));
  const producer = broker.createProducer({ targetId: 'fixture', sessionId: 'fixture-session', kind: 'app', origin, sources });
  const f = await fixture(producer.bootstrap);
  try {
    producer.attach(f.receipt); producer.running(); await f.publish(1);
    await until(() => broker.sources().sources[0]?.eligible === true);
    const h = broker.observe(broker.sources().sources[0]); await f.publish(1); const event = await h.read();
    assert.equal(event?.kind, 'publication'); if (event?.kind !== 'publication') throw new Error(); assert.equal(event.sequence, 2); assert.equal(event.nativeHands.length, 456);
    await f.publish(1, 1, 0); await until(() => broker.sources().sources[1]?.eligible === true);
    const empty = broker.observe(broker.sources().sources[1]); await f.publish(1, 1, 0); const zero = await empty.read(); assert.equal(zero?.kind, 'publication'); if (zero?.kind === 'publication') assert.equal(zero.frame.hands.length, 0);
    // A real native receipt drains the marked handle without stopping a second observer or the provider.
    const continuing = broker.observe(broker.sources().sources[0]);
    await f.publish(1); assert.equal(await h.frontier?.(), 3);
    const marked = await h.read(); assert.equal(marked?.kind, 'publication'); if (marked?.kind === 'publication') assert.equal(marked.sequence, 3);
    await f.publish(1); assert.equal(await h.read(), null);
    for (const sequence of [3, 4]) {
      const live = await continuing.read(); assert.equal(live?.kind, 'publication'); if (live?.kind === 'publication') assert.equal(live.sequence, sequence);
    }
    const retired = continuing.read(); await f.close(); const end = await retired; assert.equal(end?.kind, 'terminal'); if (end?.kind === 'terminal') assert.equal(end.drainComplete, true);
    assert.equal(await continuing.read(), null); empty.close();
  } finally { broker.close(); await f.close(); }
});
test('native raw observer authenticates exact Origin, token, epoch and protocol without URL credentials', { skip: !exe }, async () => {
  const f = await fixture();
  try {
    assert.equal(new URL(f.url).search, '');
    for (const [peerOrigin, auth] of [['https://foreign.invalid', ''], [origin, f.boot.token + '0'.repeat(64) + '1'], [origin, f.boot.token + f.boot.epoch + '2']]) {
      const p = await connect(f.url, peerOrigin);
      try { if (peerOrigin !== origin) assert.match(p.response, /403/); else { p.send(Buffer.from(auth)); await until(() => p.closed); } assert.equal(p.packets.length, 0); }
      finally { p.socket.destroy(); }
    }
  } finally { await f.close(); }
});
test('both producer seams retain unchanged bytes, empty frames and every ordered publication under credit', { skip: !exe }, async () => {
  const f = await fixture(), p = await connect(f.url);
  try {
    p.send(Buffer.from(f.boot.token + f.boot.epoch + '1'));
    await f.publish(3, 0, 255);
    let packet = await p.next(); assert.equal(packet[0], 24); assert.equal(packet[1], 1); assert.equal(packet.subarray(16, 80).toString(), f.boot.epoch);
    let m = metadata(packet); assert.equal(m.sequence, 1); assert.equal(m.count, 255); assert.equal(packet.readUInt16LE(84 + packet.readUInt32LE(80) + 10), 123, 'reserved native bytes retained');
    await delay(80); assert.equal(p.packets.length, 0, 'one in flight, no coalescing');
    for (let i = 2; i <= 3; i++) { p.ack(packet); packet = await p.next(); assert.equal(metadata(packet).sequence, i); }
    p.ack(packet); await f.publish(1, 1, 0); packet = await p.next(); m = metadata(packet); assert.equal(m.source, 1); assert.equal(m.sequence, 1); assert.equal(m.count, 0); assert.equal(m.kind, 'publication'); p.ack(packet);
  } finally { p.socket.destroy(); await f.close(); }
});
test('overflow preserves a bounded accepted prefix and terminal outside the pose ring', { skip: !exe }, async () => {
  const f = await fixture(); await f.publish(65); const p = await connect(f.url);
  try {
    p.send(Buffer.from(f.boot.token + f.boot.epoch + '1'));
    for (let i = 1; i <= 64; i++) { const packet = await p.next(); assert.equal(metadata(packet).sequence, i); p.ack(packet); }
    const packet = await p.next(), end = metadata(packet); assert.equal(end.kind, 'terminal'); assert.equal(end.reason, 'observation-overflow'); assert.equal(end.lastSequences[0], 64); assert.equal(end.drainComplete, false); p.ack(packet);
    await f.publish(1); await delay(30); assert.equal(p.packets.length, 0, 'terminal epoch cannot revive');
  } finally { p.socket.destroy(); await f.close(); }
});
