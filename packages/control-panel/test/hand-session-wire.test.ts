import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { decodeMessage } from '@app/runtime';
import { recordingDataRoot } from '@xr-build/sdk/testing';
import { providerPacket, sessionPacket, createSessionClock } from '../ui/features/hands/hands-session-wire.js';
// The packets the provider worker sends for a recording: WBHANDS1, then length-prefixed host channel messages, HANDS ones
// type 2. The rig recording holds HANDS v1, which has the v2 layout without a capabilities byte; the Replay input reads a
// v1 frame as having every capability (builtin_inputs.cpp) and the worker sends it as HANDS v2, so set both bytes so.
function recordedPackets(name: string) {
  const file = readFileSync(new URL(name, recordingDataRoot)), packets: Uint8Array[] = [];
  for (let at = 8; at + 4 <= file.length;) {
    const length = file.readUInt32LE(at), message = new Uint8Array(file.subarray(at + 4, at + 4 + length)); at += 4 + length;
    if (message[0] !== 2) continue;
    if (message[1] === 1) { message[1] = 2; message[29] = 7; }
    packets.push(message);
  }
  return packets;
}
const packetScores = (p: Uint8Array) => { const v = new DataView(p.buffer, p.byteOffset); return Array.from({ length: p[28] * 21 }, (_, i) => v.getFloat32(32 + Math.floor(i / 21) * 456 + 12 + (i % 21) * 16 + 12, true)); };
// Intent: a tracker score a little over 1 keeps the Hands page session running. The provider worker passes such scores
// unchanged, and the session stops on any packet this check refuses.
test('provider packets with a tracker score a little over 1, from the rig recording, pass with the score unchanged', () => {
  const over = recordedPackets('rig-2026-10-08.hands').filter(p => packetScores(p).some(s => s > 1));
  assert.deepEqual(over.map(p => new DataView(p.buffer).getUint32(4, true)), [2728, 2730, 2736, 2738, 2740, 2989, 3176]);
  for (const p of over) assert.deepEqual(providerPacket(p, decodeMessage).hands.flatMap(h => h.scores), packetScores(p));
});
function packet(count = 0) { const data = new Uint8Array(32 + count * 456), v = new DataView(data.buffer); v.setUint8(0, 2); v.setUint8(1, 2); v.setUint32(4, 1, true); v.setFloat64(8, 1010, true); v.setFloat64(16, 1000, true); v.setFloat32(24, 120, true); v.setUint8(28, count); v.setUint8(29, 7); return data; }
test('raw packet validation preserves empty/all-255 hands and rejects normalization, duplicates, invalid fields and lengths', () => {
  const empty = packet(); assert.equal(providerPacket(empty, decodeMessage).hands.length, 0);
  const all = packet(255), v = new DataView(all.buffer); for (let i = 0; i < 255; i++) v.setInt32(32 + i * 456, i, true);
  assert.equal(providerPacket(all, decodeMessage).hands.length, 255);
  for (const mutate of [(p: Uint8Array) => p[37] = 2, (p: Uint8Array) => p[38] = 2, (p: Uint8Array) => p[36] = 9, (p: Uint8Array) => new DataView(p.buffer).setFloat32(44, NaN, true), (p: Uint8Array) => new DataView(p.buffer).setFloat32(56, 2, true), (p: Uint8Array) => p[29] = 128]) {
    const p = packet(1); mutate(p); assert.throws(() => providerPacket(p, decodeMessage));
  }
  assert.throws(() => providerPacket(packet(2), decodeMessage)); assert.throws(() => providerPacket(empty.slice(0, 31), decodeMessage));
  const env = new Uint8Array(88 + empty.length), e = new DataView(env.buffer); e.setUint8(0, 21); e.setUint8(1, 2); e.setFloat64(8, 1011, true); env.set(new TextEncoder().encode('a'.repeat(64)), 16); e.setBigUint64(80, 1n, true); env.set(empty, 88);
  assert.deepEqual(sessionPacket(env.buffer, 'a'.repeat(64), decodeMessage).packet, empty);
  e.setUint8(0, 23); const filtered = sessionPacket(env.buffer, 'a'.repeat(64), decodeMessage);
  assert.equal(filtered.filtered, true, 'filtered empty observation is distinguishable from genuine no detection');
  assert.equal(filtered.frame.hands.length, 0); e.setUint8(0, 21);
  assert.throws(() => sessionPacket(env.buffer, 'b'.repeat(64), decodeMessage), /epoch/);
  e.setBigUint64(80, 2n ** 54n, true); assert.throws(() => sessionPacket(env.buffer, 'a'.repeat(64), decodeMessage), /sequence/);
});
test('four-timestamp clock admission excludes stale/future/duplicate, detects backwards time and mapping discontinuity', () => {
  let now = 100; const c = createSessionClock({ now: () => now });
  assert.equal(c.admit({ sequence: 1, frame: { captureTimeMs: 1090 } }), null);
  assert.equal(c.sample([90, 1091, 1092], 93), true); now = 110;
  assert.equal(c.mapping.offset, 1000); assert.equal(c.mapping.uncertainty, 1);
  assert.equal(c.admit({ sequence: 1, frame: { captureTimeMs: 1100 } }), 100);
  assert.equal(c.admit({ sequence: 1, frame: { captureTimeMs: 1100 } }), null);
  assert.throws(() => c.admit({ sequence: 2, frame: { captureTimeMs: 1099 } }), /backwards/);
  assert.equal(c.admit({ sequence: 3, frame: { captureTimeMs: 1200 } }), null);
  now = 500; assert.equal(c.admit({ sequence: 4, frame: { captureTimeMs: 1201 } }), null);
  now = 12000; assert.equal(c.mapping, null);
  assert.throws(() => c.sample([12000, 15000, 15000], 12000), /mapping changed/);
  const uncertain = createSessionClock({ now: () => 200 }); assert.equal(uncertain.sample([0, 1000, 1000], 200), false); assert.equal(uncertain.mapping, null);
});
