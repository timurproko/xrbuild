// One bounded authenticated observer connection; never a provider/acquisition controller.
import net from 'node:net';
import { createHash, randomBytes } from 'node:crypto';
export function withoutRawObserverEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([key]) => !['APP_RAW_HAND_OBSERVER', 'APP_DELIVERED_INPUT'].includes(key.toUpperCase())));
}
export interface RawObserverBootstrap { version: 1; token: string; epoch: string; origin: string }
interface RawObserverConnection { close(): void; requestFrontier?(request: number): boolean }
const masked = (data: Uint8Array) => {
  const offset = data.length < 126 ? 2 : 4, out = Buffer.alloc(offset + 4 + data.length), mask = randomBytes(4);
  out[0] = 0x82; out[1] = 0x80 | (offset === 2 ? data.length : 126);
  if (offset === 4) out.writeUInt16BE(data.length, 2);
  mask.copy(out, offset); for (let i = 0; i < data.length; i++) out[offset + 4 + i] = data[i] ^ mask[i % 4]; return out;
};
export function connectRawObserver(url: string, boot: RawObserverBootstrap, callbacks: { packet(bytes: Buffer): void; lost(): void; clock(p0: number, h1: number, h2: number, p3: number): void }, now = () => performance.now()): RawObserverConnection {
  const endpoint = new URL(url);
  if (endpoint.protocol !== 'ws:' || endpoint.hostname !== '127.0.0.1' || endpoint.pathname !== '/hands' || !endpoint.port || endpoint.search || endpoint.hash || endpoint.username || endpoint.password) throw new Error('Invalid raw observer endpoint');
  const socket = net.connect(Number(endpoint.port), '127.0.0.1'), key = randomBytes(16).toString('base64');
  let input: Buffer = Buffer.alloc(0), upgraded = false, closed = false, ping: number | null = null;
  const send = (bytes: Uint8Array) => {
    if (closed) return false;
    if (socket.write(masked(bytes))) return true;
    fail(); return false;
  };
  const clock = () => { if (!upgraded || closed || ping !== null) return; ping = now(); const bytes = Buffer.alloc(9); bytes[0] = 111; bytes.writeDoubleLE(ping, 1); send(bytes); };
  const timer = setInterval(clock, 250); timer.unref();
  const deadline = setTimeout(() => { if (!upgraded) fail(); }, 2500); deadline.unref();
  const fail = () => { if (closed) return; close(); callbacks.lost(); };
  const close = () => { if (closed) return; closed = true; clearInterval(timer); clearTimeout(deadline); socket.destroy(); input = Buffer.alloc(0); };
  socket.setTimeout(3000, fail); socket.on('error', fail); socket.on('close', fail);
  socket.on('connect', () => socket.write(`GET /hands HTTP/1.1\r\nHost: ${endpoint.host}\r\nOrigin: ${boot.origin}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${key}\r\n\r\n`));
  socket.on('data', data => {
    if (closed) return;
    try {
      // The buffer contains at most one incomplete event plus one network chunk.
      if (input.length + data.length > 256 * 1024) throw new Error();
      input = Buffer.concat([input, Buffer.from(data)]);
      if (!upgraded) {
        const at = input.indexOf('\r\n\r\n'); if (at < 0) { if (input.length > 8192) throw new Error(); return; }
        const response = input.subarray(0, at).toString(), expected = createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
        if (!response.startsWith('HTTP/1.1 101 ') || !response.toLowerCase().includes(`sec-websocket-accept: ${expected}`.toLowerCase())) throw new Error();
        input = input.subarray(at + 4); upgraded = true; clearTimeout(deadline);
        send(Buffer.from(boot.token + boot.epoch + '1')); clock();
      }
      while (input.length >= 2 && !closed) {
        if (input[0] !== 0x82 || input[1] & 128) throw new Error();
        let size = input[1] & 127, offset = 2;
        if (size === 126) { if (input.length < 4) return; size = input.readUInt16BE(2); offset = 4; }
        if (size === 127) { if (input.length < 10) return; const n = input.readBigUInt64BE(2); if (n > 128n * 1024n) throw new Error(); size = Number(n); offset = 10; }
        if (size > 128 * 1024) throw new Error(); if (input.length < offset + size) return;
        const packet = Buffer.from(input.subarray(offset, offset + size)); input = input.subarray(offset + size);
        if (packet.length === 40 && packet[0] === 22) {
          const p0 = packet.readDoubleLE(16); if (ping === null || p0 !== ping) throw new Error(); ping = null;
          callbacks.clock(p0, packet.readDoubleLE(24), packet.readDoubleLE(32), now());
        } else {
          callbacks.packet(packet); // Validation and broker ownership precede ACK, never mere socket receipt.
          if (closed) return;
          const ack = Buffer.alloc(5); ack[0] = 110; ack.writeUInt32LE(packet.readUInt32LE(4), 1); send(ack);
        }
      }
    } catch { fail(); }
  });
  return { close, requestFrontier(request) {
    if (!upgraded) return false;
    const bytes = Buffer.alloc(5); bytes[0] = 112; bytes.writeUInt32LE(request, 1);
    return send(bytes);
  } };
}
