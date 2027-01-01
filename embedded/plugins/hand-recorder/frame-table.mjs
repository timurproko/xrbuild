// Every hand frame of one take as flat tables the viewer draws from directly, sent little-endian as base64 inside the
// route's JSON. Only hands that are present are stored: frame `i` owns entries `offsets[i]` up to `offsets[i + 1]`, each
// entry one hand's 21 joints (x, y, z) and the number of the hand it is (`ids`), so a take that is mostly empty costs no more
// than its hands, and a frame with any number of hands keeps them all.
import { HAND_BONES } from './skeleton.mjs';
import { PointSampler } from './framing.mjs';

export const JOINTS = 21, FLOATS = JOINTS * 3;
const side = value => typeof value === 'string' ? value : value === -1 ? 'left' : value === 1 ? 'right' : 'unknown';
const round = v => Math.round(v * 10000) / 10000;

/**
 * The hands one stored event holds: their side, the provider's own id for the hand when it has one, each joint's position
 * (null when invalid), and the score a tile's picture is chosen by. A WebXR joint carries no confidence, so its score is the
 * share of joints the page reported as valid. Events that are not hand frames hold none.
 */
export function handsOf(event) {
  const data = event.data, sample = data?.sample;
  if (data?.type === 'webxr-hands' && sample) return sample.hands.map(hand => ({ side: side(hand.handedness), id: null, joints: hand.joints.map(joint => joint.valid ? joint.position : null), score: hand.joints.filter(joint => joint.valid).length / hand.joints.length }));
  if (data?.type === 'publication' && sample?.frame) return sample.frame.hands.map(hand => ({ side: side(hand.handedness), id: hand.id, joints: hand.keypoints, score: hand.scores.reduce((a, b) => a + b, 0) / hand.scores.length }));
  return null;
}
export { round };
/** The hands of an event that show at least one valid joint, each once, with the key that names the hand across frames: its track, side and provider id. Null for an event that is not a hand frame. */
export function presentHands(event) {
  const hands = handsOf(event); if (!hands) return null;
  const present = [], seen = new Set();
  for (const hand of hands) {
    if (!hand.joints.some(point => point)) continue;
    const key = `${event.trackId}|${hand.side}|${hand.id ?? ''}`;
    if (seen.has(key)) continue; seen.add(key); present.push({ ...hand, key });
  }
  return present;
}

/**
 * Builds the table from the hand events an open's single pass shows it (`openRecording(file, { observe: builder.observe })`),
 * so no second read of the take is made. Joints are float32, whose error (0.00003 mm) is far below tracker noise, and times
 * stay float64 so the clock is exact. A hand's number comes from its track, side and provider id, so a change in the order a
 * provider lists its hands never turns one hand into another. The pass shows one track after another, so each track's
 * frames are kept apart, one table each.
 */
export function frameTableBuilder({ maxEntries = Infinity, refuse = () => new RangeError('Too many hands'), stage = () => undefined } = {}) {
  const numbers = new Map(), sampler = new PointSampler(), tracks = []; let total = 0, bytes = 0;
  const observe = track => {
    if (track.kind !== 'hands' && track.kind !== 'webxr-hands') return undefined;
    const own = { times: [], offsets: [0], ids: [], entries: 0, joints: new Float32Array(FLOATS * 64) }; tracks.push(own);
    return event => {
      const hands = presentHands(event); if (!hands) return;
      for (const hand of hands) {
        if (++total > maxEntries) throw refuse();
        let number = numbers.get(hand.key); if (number === undefined) numbers.set(hand.key, number = numbers.size);
        if ((own.entries + 1) * FLOATS > own.joints.length) { const bigger = new Float32Array(own.joints.length * 2); bigger.set(own.joints); own.joints = bigger; }
        const at = own.entries * FLOATS; own.joints.fill(NaN, at, at + FLOATS);
        hand.joints.forEach((point, index) => { if (point && index < JOINTS) { own.joints.set(point, at + index * 3); sampler.push(point[0], point[1]); } });
        own.ids.push(number); own.entries++; bytes += FLOATS * 4 + 4;
      }
      own.times.push(event.offsetMs); own.offsets.push(own.entries); bytes += 12;
      // Asked after each frame with the bytes the arrays take so far; an error it returns stops the build.
      const stop = stage(bytes); if (stop) throw stop;
    };
  };
  /**
   * Each hand track keeps its own frames, and the viewer draws every track at the display time from its own two neighbouring
   * events, so a track that updates rarely costs nothing in the others' frames and a hand moves at its own track's pace.
   * A take with one track is that track's table; with several, the answer lists the tracks' tables.
   */
  const single = (own, durationMs, view) => ({ durationMs, bones: HAND_BONES, count: own.times.length, entries: own.entries, view, times: Float64Array.from(own.times), offsets: Uint32Array.from(own.offsets), ids: Uint32Array.from(own.ids), joints: own.joints.slice(0, own.entries * FLOATS) });
  /** The bytes the table's arrays take, from the hands the pass has counted. */
  const plan = () => ({ entries: tracks.reduce((sum, own) => sum + own.entries, 0), bytes: tracks.reduce((sum, own) => sum + own.entries * (FLOATS * 4 + 4) + own.times.length * 12 + 4, 0) });
  const result = durationMs => {
    const view = sampler.framing();
    if (tracks.length === 0) return { durationMs, bones: HAND_BONES, count: 0, entries: 0, view: null, times: new Float64Array(0), offsets: Uint32Array.of(0), ids: new Uint32Array(0), joints: new Float32Array(0) };
    if (tracks.length === 1) return single(tracks[0], durationMs, view);
    return { durationMs, bones: HAND_BONES, count: tracks.reduce((sum, own) => sum + own.times.length, 0), entries: plan().entries, view, tracks: tracks.map(own => single(own, durationMs, view)) };
  };
  return { observe, plan, result };
}

const base64 = array => Buffer.from(array.buffer, array.byteOffset, array.byteLength).toString('base64');
/** The route's answer: the table's arrays as base64 of their little-endian bytes; a take with several hand tracks lists one table per track. */
export function encodeFrameTable(table) {
  const { tracks, times, offsets, ids, joints, ...rest } = table;
  if (tracks) return { ...rest, tracks: tracks.map(encodeFrameTable) };
  return { ...rest, times: base64(times), offsets: base64(offsets), ids: base64(ids), joints: base64(joints) };
}

const ARRAYS = ['times', 'offsets', 'ids', 'joints'];
const tracksOf = table => table.tracks ?? [table];
/** The bytes of every array the table's answer carries. */
export const tableBytes = table => tracksOf(table).reduce((sum, own) => sum + ARRAYS.reduce((inner, name) => inner + own[name].byteLength, 0), 0);
/**
 * The answer of a table too large to send whole: its numbers as the whole answer has them, without the arrays, and the byte size
 * of each array (times, offsets, ids, joints) in the order the parts carry them. A take with several hand tracks lists one shape per track.
 */
export function describeTable(table) {
  const describe = own => { const { times, offsets, ids, joints, tracks, ...rest } = own; return { ...rest, sizes: ARRAYS.map(name => own[name].byteLength) }; };
  if (!table.tracks) return describe(table);
  const { tracks, times, offsets, ids, joints, ...rest } = table; return { ...rest, tracks: tracks.map(describe) };
}
/** The number of parts of at most `size` bytes that carry the table's arrays, one after the other, float32 as they are. */
export const tableParts = (table, size) => Math.max(1, Math.ceil(tableBytes(table) / size));
/** Part `index` (base64): bytes [index * size, index * size + size) of the arrays laid end to end, track after track, each in the order times, offsets, ids, joints. */
export function tablePart(table, index, size) {
  const from = index * size, to = Math.min(tableBytes(table), from + size), pieces = []; let at = 0;
  for (const own of tracksOf(table)) for (const name of ARRAYS) {
    const array = own[name], start = Math.max(from, at), end = Math.min(to, at + array.byteLength);
    if (end > start) pieces.push(Buffer.from(array.buffer, array.byteOffset + (start - at), end - start));
    at += array.byteLength;
  }
  return Buffer.concat(pieces).toString('base64');
}
