// Owned native session only. No ambient browser WebSocket, reconnect, clip parser or pose queue.
import net from 'node:net';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { NATIVE_RECORDED_INPUT } from '@app/runtime/core';
export interface NativeInputBootstrap { version: 1; token: string; epoch: string; origin: string }
export const withoutRecordedInputEnvironment = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(env).filter(([key]) => key.toUpperCase() !== 'APP_RECORDED_INPUT'));
// Authenticate BOTH directions. An endpoint marker (which may be spoofed) never receives the secret.
export const nativeInputAuthentication = (b: NativeInputBootstrap) => createHmac('sha256', Buffer.from(b.token, 'hex')).update(`recorded-input/hello/${b.epoch}`).digest('hex');
export function connectRecordedInputSocket(url: string, boot: NativeInputBootstrap, callbacks: { packet(bytes: Buffer): void; lost(): void }) {
  const endpoint = new URL(url);
  if (endpoint.protocol !== 'ws:' || endpoint.hostname !== '127.0.0.1' || endpoint.pathname !== '/recorded-input' || !endpoint.port || endpoint.search || endpoint.hash || endpoint.username || endpoint.password) throw new Error('Invalid recorded-input endpoint');
  if (boot.version !== 1 || !/^[a-f0-9]{64}$/.test(boot.token) || !/^[a-f0-9]{64}$/.test(boot.epoch) || new URL(boot.origin).origin !== boot.origin || !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(boot.origin).hostname)) throw new Error('Invalid recorded-input bootstrap');
  const socket = net.connect(Number(endpoint.port), '127.0.0.1'), key = randomBytes(16).toString('base64'), secret = Buffer.from(boot.token, 'hex');
  let input: Buffer = Buffer.alloc(0), upgraded = false, closed = false, ping: number | null = null, sequence = 0, sent = 0;
  const maxResponse = NATIVE_RECORDED_INPUT.responseBytes + 48;
  const mac = (role: 'core' | 'native', ...parts: Uint8Array[]) => { const h = createHmac('sha256', secret).update(`recorded-input/${role}/${boot.epoch}/`); for (const p of parts) h.update(p); return h.digest(); };
  const frame = (bytes: Uint8Array) => {
    const offset = bytes.length < 126 ? 2 : bytes.length <= 65535 ? 4 : 10;
    const out = Buffer.alloc(offset + 4 + bytes.length), mask = randomBytes(4);
    out[0] = 0x82; out[1] = 0x80 | (offset === 2 ? bytes.length : offset === 4 ? 126 : 127);
    if (offset === 4) out.writeUInt16BE(bytes.length, 2); else if (offset === 10) out.writeBigUInt64BE(BigInt(bytes.length), 2);
    mask.copy(out, offset); for (let i = 0; i < bytes.length; i++) out[offset + 4 + i] = bytes[i] ^ mask[i % 4]; return out;
  };
  const close = () => { if (closed) return; closed = true; clearInterval(timer); clearTimeout(deadline); socket.destroy(); input = Buffer.alloc(0); secret.fill(0); };
  const fail = () => { if (closed) return; close(); callbacks.lost(); };
  const send = (bytes: Uint8Array) => {
    if (!upgraded || closed || bytes.length > NATIVE_RECORDED_INPUT.bytes + 41) { fail(); return false; }
    const next = frame(bytes);
    // One bounded event plus reserved control; write(false) means backpressure, not consumption/failure.
    if (socket.writableLength + next.length > NATIVE_RECORDED_INPUT.bytes + NATIVE_RECORDED_INPUT.controlBytes + 1024) { fail(); return false; }
    socket.write(next); return true;
  };
  const heartbeat = () => {
    if (!upgraded || closed || ping !== null) return;
    ping = performance.now(); const b = Buffer.alloc(9); b[0] = 111; b.writeDoubleLE(ping, 1); send(b);
  };
  const timer = setInterval(heartbeat, 250); timer.unref();
  const deadline = setTimeout(fail, 2500); deadline.unref();
  socket.setTimeout(3000, fail); socket.on('error', fail); socket.on('close', fail);
  socket.on('connect', () => socket.write(`GET /recorded-input HTTP/1.1\r\nHost: ${endpoint.host}\r\nOrigin: ${boot.origin}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${key}\r\n\r\n`));
  socket.on('data', data => {
    if (closed) return;
    try {
      if (input.length + data.length > maxResponse + 65536) throw new Error();
      input = Buffer.concat([input, Buffer.from(data)]);
      if (!upgraded) {
        const at = input.indexOf('\r\n\r\n'); if (at < 0) { if (input.length > 8192) throw new Error(); return; }
        const response = input.subarray(0, at).toString(), expected = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
        if (at > 8192 || !response.startsWith('HTTP/1.1 101 ') || !response.toLowerCase().includes(`sec-websocket-accept: ${expected}`.toLowerCase())) throw new Error();
        input = input.subarray(at + 4); upgraded = true; clearTimeout(deadline);
        send(Buffer.from(nativeInputAuthentication(boot))); heartbeat();
      }
      while (input.length >= 2 && !closed) {
        if (input[0] !== 0x82 || input[1] & 128) throw new Error();
        let size = input[1] & 127, offset = 2;
        if (size === 126) { if (input.length < 4) return; size = input.readUInt16BE(2); offset = 4; }
        if (size === 127) { if (input.length < 10) return; const n = input.readBigUInt64BE(2); if (n > BigInt(maxResponse)) throw new Error(); size = Number(n); offset = 10; }
        if (size > maxResponse) throw new Error(); if (input.length < offset + size) return;
        const packet = Buffer.from(input.subarray(offset, offset + size)); input = input.subarray(offset + size);
        if (packet.length === 40 && packet[0] === 22) {
          if (packet[1] !== 2 || packet.readUInt16LE(2) !== 0 || ping === null || packet.readDoubleLE(16) !== ping || !Number.isFinite(packet.readDoubleLE(24)) || !Number.isFinite(packet.readDoubleLE(32))) throw new Error();
          ping = null;
        } else {
          if (packet.length < 49 || packet[0] !== 34 || packet[1] !== 1 || packet.readUInt16LE(2) !== 0 || packet.readUInt32LE(4) !== sequence + 1 || !Number.isFinite(packet.readDoubleLE(8))) throw new Error();
          if (!timingSafeEqual(packet.subarray(16, 48), mac('native', packet.subarray(0, 16), packet.subarray(48)))) throw new Error();
          sequence++;
          callbacks.packet(packet.subarray(48));
          if (closed) return;
          // Transport dequeue only; the broker separately checks actual applied consumer replies.
          const ack = Buffer.alloc(5); ack[0] = 110; ack.writeUInt32LE(sequence, 1); send(ack);
        }
      }
    } catch { fail(); }
  });
  return Object.freeze({ close, send(packet: object) {
    if (closed) return false;
    const data = Buffer.from(JSON.stringify(packet)), counter = Buffer.alloc(8);
    if (data.length > NATIVE_RECORDED_INPUT.bytes || !Number.isSafeInteger(++sent)) { fail(); return false; }
    counter.writeBigUInt64LE(BigInt(sent));
    return send(Buffer.concat([Buffer.from([112]), counter, mac('core', counter, data), data]));
  } });
}
