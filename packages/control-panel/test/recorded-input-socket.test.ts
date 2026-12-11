import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';
import { createHash, createHmac } from 'node:crypto';
import { connectRecordedInputSocket, nativeInputAuthentication, withoutRecordedInputEnvironment, type NativeInputBootstrap } from '../src/recorded-input-socket.ts';

const boot: NativeInputBootstrap = { version: 1, token: '1'.repeat(64), epoch: '2'.repeat(64), origin: 'http://127.0.0.1:5180' };
const mac = (role: string, ...parts: Buffer[]) => { const h = createHmac('sha256', Buffer.from(boot.token, 'hex')).update(`recorded-input/${role}/${boot.epoch}/`); for (const p of parts) h.update(p); return h.digest(); };
const frame = (body: Buffer) => { const h = Buffer.alloc(body.length < 126 ? 2 : 4); h[0] = 0x82; h[1] = h.length === 2 ? body.length : 126; if (h.length === 4) h.writeUInt16BE(body.length, 2); return Buffer.concat([h, body]); };
async function server(onPacket: (packet: Buffer, socket: net.Socket) => void) {
  const clients = new Set<net.Socket>();
  const server = net.createServer(socket => {
    clients.add(socket); socket.on('error', () => {}); socket.on('close', () => clients.delete(socket));
    let input: Buffer = Buffer.alloc(0), upgraded = false;
    socket.on('data', data => {
      input = Buffer.concat([input, data]);
      if (!upgraded) {
        const at = input.indexOf('\r\n\r\n'); if (at < 0) return;
        const header = input.subarray(0, at).toString();
        assert.match(header, /^GET \/recorded-input HTTP\/1.1/); assert.ok(header.includes(`Origin: ${boot.origin}`)); assert.ok(!header.includes(boot.token));
        const key = /Sec-WebSocket-Key: ([^\r]+)/.exec(header)![1];
        const accept = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
        socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
        upgraded = true; input = input.subarray(at + 4);
      }
      while (input.length >= 2) {
        assert.equal(input[0], 0x82); assert.ok(input[1] & 128);
        let size = input[1] & 127, offset = 2;
        if (size === 126) { if (input.length < 4) return; size = input.readUInt16BE(2); offset = 4; }
        if (size === 127) { if (input.length < 10) return; size = Number(input.readBigUInt64BE(2)); offset = 10; }
        if (input.length < offset + 4 + size) return;
        const mask = input.subarray(offset, offset + 4), body = Buffer.from(input.subarray(offset + 4, offset + 4 + size));
        for (let i = 0; i < body.length; i++) body[i] ^= mask[i % 4]; input = input.subarray(offset + 4 + size);
        if (body.length === 9 && body[0] === 111) {
          const clock = Buffer.alloc(40); clock[0] = 22; clock[1] = 2; clock.writeDoubleLE(body.readDoubleLE(1), 16); clock.writeDoubleLE(10, 24); clock.writeDoubleLE(11, 32); socket.write(frame(clock));
        } else onPacket(body, socket);
      }
    });
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  return { url: `ws://127.0.0.1:${(server.address() as net.AddressInfo).port}/recorded-input`, close: async () => { for (const c of clients) c.destroy(); server.close(); await once(server, 'close'); } };
}
function reply(sequence: number, value: object, role = 'native') {
  const h = Buffer.alloc(16); h[0] = 34; h[1] = 1; h.writeUInt32LE(sequence, 4); h.writeDoubleLE(10, 8);
  const body = Buffer.from(JSON.stringify(value)); return frame(Buffer.concat([h, mac(role, h, body), body]));
}

test('native socket authenticates roles without disclosing a bootstrap key, preserving large event and control bytes', async t => {
  let received!: () => void; const done = new Promise<void>(resolve => { received = resolve; }); let count = 0;
  const peer = await server((packet, socket) => {
    if (packet.toString() === nativeInputAuthentication(boot)) { assert.ok(!packet.includes(Buffer.from(boot.token))); socket.write(reply(1, { version: 1, type: 'document' })); return; }
    if (packet[0] === 110) return; assert.equal(packet[0], 112);
    assert.equal(packet.readBigUInt64LE(1), BigInt(++count));
    assert.deepEqual(packet.subarray(9, 41), mac('core', packet.subarray(1, 9), packet.subarray(41)));
    const value = JSON.parse(packet.subarray(41).toString());
    if (count === 1) assert.equal(value.event.length, 2 * 1024 * 1024); else { assert.equal(value.type, 'cancel'); received(); }
  }); t.after(peer.close);
  const connection = connectRecordedInputSocket(peer.url, boot, { packet(bytes) {
    assert.deepEqual(JSON.parse(bytes.toString()), { version: 1, type: 'document' });
    assert.equal(connection.send({ type: 'request', event: 'x'.repeat(2 * 1024 * 1024) }), true);
    assert.equal(connection.send({ type: 'cancel', id: 1 }), true);
  }, lost() { assert.fail('Unexpected transport loss'); } }); t.after(connection.close);
  await done; assert.equal(count, 2);
});

for (const fault of ['role', 'sequence', 'payload'] as const) test(`native socket fails closed on ${fault} forgery without granting a receipt`, async t => {
  let lost!: () => void; const done = new Promise<void>(resolve => { lost = resolve; }); let packets = 0;
  const peer = await server((packet, socket) => {
    if (packet.toString() !== nativeInputAuthentication(boot)) return;
    const bytes = reply(fault === 'sequence' ? 2 : 1, { type: 'reply', ack: 'untrusted' }, fault === 'role' ? 'core' : 'native');
    if (fault === 'payload') bytes[bytes.length - 2] ^= 1;
    socket.write(bytes);
  }); t.after(peer.close);
  const connection = connectRecordedInputSocket(peer.url, boot, { packet() { packets++; }, lost }); t.after(connection.close);
  await done; assert.equal(packets, 0);
});

test('native socket rejects foreign endpoints and strips ambient credentials case-insensitively', () => {
  for (const url of ['ws://example.invalid:80/recorded-input', 'ws://127.0.0.1:80/hands', 'ws://127.0.0.1:80/recorded-input?token=a']) assert.throws(() => connectRecordedInputSocket(url, boot, { packet() {}, lost() {} }));
  assert.deepEqual(withoutRecordedInputEnvironment({ app_recorded_input: 'secret', APP_RECORDED_INPUT: 'secret', KEEP: 'yes' }), { KEEP: 'yes' });
});
