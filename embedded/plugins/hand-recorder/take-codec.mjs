// The binary take format (`.xrtake`, container version 4 of the input-session file): records and chunk frames.
//
//   file   = MAGIC, u32 headLength, head JSON, u32 crc32(head), (chunk | time)*, [index]
//   chunk  = "CHNK", u32 compressedLength, u32 rawLength, u32 eventCount, u32 crc32(compressed), deflate-raw(records)
//   time   = "TIME", f64 ms, u32 crc32(the f64): the take's clock had reached ms (written at a checkpoint, between chunks)
//   index  = "XIDX", u32 length, u32 crc32(json), json { chunks, events, final }, then the seal "XEND", u32 length of that json
//
// A finished file is told from one cut short by its footer, the index and seal in full: a file that has it, even with the
// seal's own bytes damaged, is refused if anything in it is damaged, and a file without it is read up to its last intact chunk.
//
// A chunk is a durable block: the events of one 200 ms slice of the take (five to a second, so a chunk never crosses a second) in
// global clip order. Production captures on a 500 ms lateness allowance and a 250 ms checkpoint cadence, so a killed take
// keeps everything up to about a second before the kill. A chunk stands alone: the radius memory below restarts in each one,
// so a chunk decodes with no other. Native hand frames and WebXR hand frames are stored as float32 tables; every other
// event (gaps, mouse, keyboard, checkpoints, clock segments) is a side record holding its compact JSON, in the same order.
import zlib from 'node:zlib';
import { demand, INPUT_LIMITS } from './input-format.mjs';
import { parseJSON } from './input-json.mjs';

export const MAGIC = Buffer.from('XRTAKE4\n');
export const CHUNK_TAG = 'CHNK', INDEX_TAG = 'XIDX', SEAL_TAG = 'XEND', TIME_TAG = 'TIME', SEAL_BYTES = 8, CHUNK_HEADER = 20, TIME_BYTES = 16;
/** A chunk's records, inflated, stay within this (one record is at most a track's event budget); the writer closes a chunk before it would pass it. */
export const MAX_CHUNK_BYTES = 4 * 1024 * 1024, MAX_CHUNK_PAYLOAD = MAX_CHUNK_BYTES + 65536, CHUNK_TARGET_BYTES = 1024 * 1024;
/** The span of a block, which divides the one-second seek groups of the layout. */
export const BLOCK_MS = 200;
/** The most events a chunk holds, so that what a reader builds from one chunk stays small however the bytes were packed. */
export const MAX_CHUNK_EVENTS = 8192;
const CRC_TABLE = (() => { const table = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1; table[n] = c >>> 0; } return table; })();
/** CRC-32 (zlib's), written out because `zlib.crc32` is missing before Node 22.2. */
export function crc32(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ c >>> 8; return (c ^ 0xffffffff) >>> 0; }

const ORIGINS = ['physical', 'boundary', 'cleanup'], JOINTS = 21;
const SIDE = 0, HANDS = 1, WEBXR = 2;

/** JSON with no whitespace that, unlike JSON.stringify, keeps a negative zero. */
export function compactJSON(value, depth = 0) {
  if (depth > 32) throw new Error('Take JSON exceeds its nesting bound');
  if (typeof value === 'number') { if (!Number.isFinite(value)) throw new Error('Take JSON needs finite numbers'); return Object.is(value, -0) ? '-0' : JSON.stringify(value); }
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(item => compactJSON(item, depth + 1)).join(',') + ']';
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) throw new Error('Unsupported take JSON value');
  return '{' + Object.entries(value).map(([key, item]) => JSON.stringify(key) + ':' + compactJSON(item, depth + 1)).join(',') + '}';
}

class Out {
  constructor(size = 512) { this.b = Buffer.allocUnsafe(size); this.n = 0; }
  need(k) { if (this.n + k > this.b.length) { const next = Buffer.allocUnsafe(Math.max(this.b.length * 2, this.n + k)); this.b.copy(next, 0, 0, this.n); this.b = next; } }
  u8(v) { this.need(1); this.b[this.n++] = v; }
  u32(v) { this.need(4); this.b.writeUInt32LE(v, this.n); this.n += 4; }
  i32(v) { this.need(4); this.b.writeInt32LE(v, this.n); this.n += 4; }
  f64(v) { this.need(8); this.b.writeDoubleLE(v, this.n); this.n += 8; }
  f32(v) { const r = Math.fround(v); if (!Number.isFinite(r)) throw new Error('Value outside float32 range'); this.need(4); this.b.writeFloatLE(r, this.n); this.n += 4; }
  vec(v) { this.f32(v[0]); this.f32(v[1]); this.f32(v[2]); }
  bytes(buffer) { this.need(buffer.length); buffer.copy(this.b, this.n); this.n += buffer.length; }
  done() { return this.b.subarray(0, this.n); }
}
class In {
  constructor(b) { this.b = b; this.n = 0; }
  u8() { return this.b.readUInt8(this.n++); }
  u32() { const v = this.b.readUInt32LE(this.n); this.n += 4; return v; }
  i32() { const v = this.b.readInt32LE(this.n); this.n += 4; return v; }
  f64() { const v = this.b.readDoubleLE(this.n); this.n += 8; if (v - v !== 0) throw new Error('Malformed take record'); return v; }
  f32() { const v = this.b.readFloatLE(this.n); this.n += 4; if (v - v !== 0) throw new Error('Malformed take record'); return v; }
  vec() { return [this.f32(), this.f32(), this.f32()]; }
  vecs(k) { const out = new Array(k); for (let i = 0; i < k; i++) out[i] = this.vec(); return out; }
  floats(k) { const out = new Array(k); for (let i = 0; i < k; i++) out[i] = this.f32(); return out; }
  take(k) { demand(this.n + k <= this.b.length, 'Malformed take record'); const out = this.b.subarray(this.n, this.n + k); this.n += k; return out; }
}

const kindOf = (track, event) => track.kind === 'hands' && event.data.type === 'publication' ? HANDS : track.kind === 'webxr-hands' && event.data.type === 'webxr-hands' ? WEBXR : SIDE;
const popcount = mask => { let n = 0; for (let m = mask >>> 0; m; m &= m - 1) n++; return n; };

/**
 * Encodes what an event holds apart from its place in the take: for a hand frame, the float32 table; for any other event
 * nothing (the whole event is written as a side record). `extras` carries each WebXR hand's radius block, written only when
 * it differs from the hand's last one in the chunk. A value that float32 cannot hold throws, so a frame is refused when it
 * is admitted and never when it is written.
 */
export function encodeBody(track, event) {
  const kind = kindOf(track, event);
  demand(event.trackSequence <= 0xffffffff && event.clipSequence <= 0xffffffff, 'Take counters exceed their range');
  if (kind === SIDE) return { kind, body: null, extras: null };
  const out = new Out(), sample = event.data.sample;
  if (kind === HANDS) {
    const frame = sample.frame;
    out.f64(sample.captureTimeMs); out.f64(sample.publishTimeMs); out.f64(sample.sequence); out.u32(frame.seq); out.f64(frame.trackingHz);
    out.u8((frame.capabilities.pinch ? 1 : 0) | (frame.capabilities.grab ? 2 : 0) | (frame.capabilities.palm ? 4 : 0) | (Object.is(frame.seq, -0) ? 8 : 0)); out.u8(frame.hands.length);
    for (const hand of frame.hands) {
      out.i32(hand.id); out.u8(hand.handedness + 1); out.u8((hand.grabbing ? 1 : 0) | hand.pinch.reduce((bits, on, index) => bits | (on ? 2 << index : 0), 0) | (Object.is(hand.id, -0) ? 32 : 0) | (Object.is(hand.handedness, -0) ? 64 : 0));
      for (const point of hand.keypoints) out.vec(point);
      for (const score of hand.scores) out.f32(score);
      for (const point of hand.pinchPositions) out.vec(point);
      out.vec(hand.grabPosition); for (const point of hand.palm) out.vec(point);
    }
    return { kind, body: out.done(), extras: null };
  }
  out.f64(sample.captureTimeMs); out.f64(sample.sequence); out.f64(sample.frameEpoch); out.u8(sample.hands.length);
  const extras = [];
  for (const hand of sample.hands) {
    let valid = 0; hand.joints.forEach((joint, index) => { if (joint.valid) valid |= 1 << index; });
    out.u8(hand.handedness === 'left' ? 0 : 1); out.u32(valid >>> 0);
    for (const joint of hand.joints) if (joint.valid) out.vec(joint.position);
    const block = new Out(64); let radius = 0, emulated = 0, emulatedValue = 0;
    hand.joints.forEach((joint, index) => { if (joint.radius !== undefined) radius |= 1 << index; if (joint.emulated !== undefined) { emulated |= 1 << index; if (joint.emulated) emulatedValue |= 1 << index; } });
    block.u32(radius >>> 0); for (const joint of hand.joints) if (joint.radius !== undefined) block.f32(joint.radius); block.u32(emulated >>> 0); block.u32(emulatedValue >>> 0);
    extras.push(block.done());
  }
  return { kind, body: out.done(), extras };
}

/** What one native hand takes on the wire: id, side, bits, then 21 keypoints, 21 scores, 4 pinch points, a grab point and 4 palm points. */
const HAND_WIRE_BYTES = 6 + (JOINTS + 4 + 1 + 4) * 12 + JOINTS * 4;
const EMPTY_BLOCK = Buffer.from(new Uint8Array(12));
/** The radius memory of a chunk: the last block each WebXR hand (by track and side) wrote or read. */
export const newMemory = () => new Map();

/** One record: the event's place in the take, then its table or its JSON. Adds the chunk's radius memory on the way. */
export function encodeRecord(trackIndex, event, encoded, memory) {
  const out = new Out(encoded.body ? encoded.body.length + 64 : 512);
  out.u8(encoded.kind);
  if (encoded.kind === SIDE) { out.u8(trackIndex); const json = Buffer.from(compactJSON(event)); out.u32(json.length); out.bytes(json); return out.done(); }
  out.u8(trackIndex); out.u32(event.trackSequence); out.u32(event.clipSequence); out.f64(event.offsetMs);
  const arrival = event.clocks.arrivalMs, uncertainty = event.uncertaintyMs;
  out.u8((arrival === null ? 0 : 1) | (uncertainty === null ? 0 : 2) | ORIGINS.indexOf(event.origin) << 2);
  if (arrival !== null) out.f64(arrival); if (uncertainty !== null) out.f64(uncertainty);
  out.bytes(encoded.body);
  if (encoded.extras) encoded.extras.forEach((block, index) => {
    const key = trackIndex * 2 + (event.data.sample.hands[index].handedness === 'left' ? 0 : 1), last = memory.get(key) ?? EMPTY_BLOCK;
    if (last.equals(block)) out.u8(0); else { out.u8(1); out.bytes(block); memory.set(key, block); }
  });
  return out.done();
}

export function freezeDeep(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); for (const item of Array.isArray(value) ? value : Object.values(value)) freezeDeep(item); }
  return value;
}

/** Decodes a chunk's records into events, with the byte at which each record ends. */
export function decodeRecords(raw, tracks, count) {
  const input = new In(raw), events = new Array(count), trackAt = new Uint8Array(count), kindAt = new Uint8Array(count), ends = new Array(count), memory = newMemory();
  try {
    for (let i = 0; i < count; i++) {
      const start = input.n, kind = input.u8(), index = input.u8(); demand(index < tracks.length, 'Malformed take record');
      const budget = tracks[index].bounds.eventBytes;
      let event;
      if (kind === SIDE) {
        const length = input.u32(); demand(length <= budget, 'Malformed take record'); const json = parseJSON(input.take(length)); demand(json && json.trackId === tracks[index].trackId, 'Malformed take record'); event = json;
      } else {
        const trackSequence = input.u32(), clipSequence = input.u32(), offsetMs = input.f64(), flags = input.u8();
        const arrivalMs = flags & 1 ? input.f64() : null, uncertaintyMs = flags & 2 ? input.f64() : null, origin = ORIGINS[flags >> 2 & 3]; demand(origin, 'Malformed take record');
        if (kind === HANDS) {
          demand(tracks[index].kind === 'hands', 'Malformed take record');
          const captureTimeMs = input.f64(), publishTimeMs = input.f64(), sequence = input.f64(), seqValue = input.u32(), trackingHz = input.f64(), caps = input.u8(), n = input.u8(), seq = seqValue === 0 && caps & 8 ? -0 : seqValue;
          demand(input.n + n * HAND_WIRE_BYTES <= raw.length, 'Malformed take record'); const hands = new Array(n);
          for (let h = 0; h < n; h++) {
            const idValue = input.i32(), handednessValue = input.u8() - 1, bits = input.u8(), id = idValue === 0 && bits & 32 ? -0 : idValue, handedness = handednessValue === 0 && bits & 64 ? -0 : handednessValue;
            hands[h] = { id, handedness, grabbing: (bits & 1) === 1, pinch: [(bits & 2) !== 0, (bits & 4) !== 0, (bits & 8) !== 0, (bits & 16) !== 0], keypoints: input.vecs(JOINTS), scores: input.floats(JOINTS), pinchPositions: input.vecs(4), grabPosition: input.vec(), palm: input.vecs(4) };
          }
          event = { trackId: tracks[index].trackId, trackSequence, clipSequence, offsetMs, sourceSequence: sequence, clocks: { captureMs: captureTimeMs, publishMs: publishTimeMs, arrivalMs }, uncertaintyMs, origin, data: { type: 'publication', sample: { sequence, captureTimeMs, publishTimeMs, frame: { type: 2, version: 2, seq, hostTimeMs: publishTimeMs, captureTimeMs, trackingHz, capabilities: { pinch: (caps & 1) !== 0, grab: (caps & 2) !== 0, palm: (caps & 4) !== 0 }, hands } } } };
        } else {
          demand(kind === WEBXR && tracks[index].kind === 'webxr-hands', 'Malformed take record');
          const captureTimeMs = input.f64(), sequence = input.f64(), frameEpoch = input.f64(), n = input.u8(), shapes = new Array(n); demand(n <= 2, 'Malformed take record');
          for (let h = 0; h < n; h++) { const side = input.u8(), valid = input.u32(); demand(side < 2 && valid >>> JOINTS === 0, 'Malformed take record'); shapes[h] = { side, valid, positions: input.vecs(popcount(valid)) }; }
          const hands = new Array(n);
          for (let h = 0; h < n; h++) {
            const { side, valid, positions } = shapes[h], key = index * 2 + side; let block;
            if (input.u8() === 1) { const start = input.n, radius = input.u32(); input.take(popcount(radius) * 4); input.take(8); block = raw.subarray(start, input.n); memory.set(key, block); } else block = memory.get(key) ?? EMPTY_BLOCK;
            const view = new In(block), radiusMask = view.u32(), radii = view.floats(popcount(radiusMask)), emulated = view.u32(), emulatedValue = view.u32(), joints = new Array(JOINTS);
            let position = 0, radiusAt = 0;
            for (let j = 0; j < JOINTS; j++) {
              const ok = (valid >>> j & 1) === 1, joint = { valid: ok, position: ok ? positions[position++] : null };
              if (radiusMask >>> j & 1) joint.radius = radii[radiusAt++];
              if (emulated >>> j & 1) joint.emulated = (emulatedValue >>> j & 1) === 1;
              joints[j] = joint;
            }
            hands[h] = { handedness: side === 0 ? 'left' : 'right', joints };
          }
          event = { trackId: tracks[index].trackId, trackSequence, clipSequence, offsetMs, sourceSequence: sequence, clocks: { captureMs: captureTimeMs, publishMs: null, arrivalMs }, uncertaintyMs, origin, data: { type: 'webxr-hands', sample: { sequence, captureTimeMs, frameEpoch, hands } } };
        }
        event.trackId = tracks[index].trackId;
      }
      demand(input.n - start <= budget, 'Malformed take record'); events[i] = event; trackAt[i] = index; kindAt[i] = kind; ends[i] = input.n;
    }
  } catch (error) { throw new Error(error?.message?.startsWith('Malformed') || error?.message?.startsWith('Duplicate') ? error.message : 'Malformed take chunk'); }
  demand(input.n === raw.length, 'Malformed take chunk');
  return { events, trackAt, kindAt, ends };
}

/** A chunk frame for the records `raw`: its header and its deflate-raw payload. */
export async function frameChunk(raw, count) {
  demand(raw.length > 0 && raw.length <= MAX_CHUNK_BYTES, 'Take chunk exceeds its bound');
  const payload = await new Promise((resolve, reject) => zlib.deflateRaw(raw, { level: 6 }, (error, result) => error ? reject(error) : resolve(result)));
  const header = Buffer.alloc(CHUNK_HEADER); header.write(CHUNK_TAG, 0, 'latin1'); header.writeUInt32LE(payload.length, 4); header.writeUInt32LE(raw.length, 8); header.writeUInt32LE(count, 12); header.writeUInt32LE(crc32(payload), 16);
  return { frame: Buffer.concat([header, payload]), compressed: payload.length };
}
/** The records of a chunk's payload, checked against the length and checksum its header gave. */
export function inflateChunk(payload, { compressed, raw, crc }) {
  demand(payload.length === compressed && crc32(payload) === crc, 'Take chunk checksum failure');
  let out; try { out = zlib.inflateRawSync(payload, { maxOutputLength: Math.max(raw, 1) }); } catch { throw new Error('Take chunk does not inflate'); }
  demand(out.length === raw, 'Take chunk length mismatch'); return out;
}
export function headFrame(head) {
  const json = Buffer.from(compactJSON(head)), out = Buffer.alloc(8 + 4 + json.length + 4); MAGIC.copy(out, 0); out.writeUInt32LE(json.length, 8); json.copy(out, 12); out.writeUInt32LE(crc32(json), 12 + json.length); return out;
}
export function indexFrame(index) {
  const json = Buffer.from(compactJSON(index)), out = Buffer.alloc(12 + json.length + SEAL_BYTES); out.write(INDEX_TAG, 0, 'latin1'); out.writeUInt32LE(json.length, 4); out.writeUInt32LE(crc32(json), 8); json.copy(out, 12);
  out.write(SEAL_TAG, 12 + json.length, 'latin1'); out.writeUInt32LE(json.length, 16 + json.length); return out;
}
/** A timeline frontier, written at a checkpoint between chunks: the take's own clock is known to have reached `ms`, events or not. */
export function timeFrame(ms) {
  const out = Buffer.alloc(TIME_BYTES); out.write(TIME_TAG, 0, 'latin1'); out.writeDoubleLE(ms, 4); out.writeUInt32LE(crc32(out.subarray(4, 12)), 12); return out;
}
/** Whether the last bytes of a file are a seal. */
export const isSeal = tail => tail.length === SEAL_BYTES && tail.toString('latin1', 0, 4) === SEAL_TAG;
export const HEAD_LIMIT = INPUT_LIMITS.descriptorBytes * INPUT_LIMITS.tracks + 131072;
