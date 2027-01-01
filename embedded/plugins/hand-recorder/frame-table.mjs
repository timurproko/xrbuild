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
 * Reads the hand events of an open take once. Joints are float32, whose error (0.00003 mm) is far below tracker noise, and
 * times stay float64 so the clock is exact. A hand's number comes from its track, side and provider id, so a change in the
 * order a provider lists its hands never turns one hand into another.
 */
export async function readFrameTable(reader) {
  const trackIds = reader.tracks.filter(track => track.kind === 'hands' || track.kind === 'webxr-hands').map(track => track.trackId);
  const numbers = new Map(), sampler = new PointSampler(), times = [], offsets = [0], ids = [];
  let joints = new Float32Array(FLOATS * 64), entries = 0;
  if (trackIds.length) {
    for await (const event of reader.events({ trackIds })) {
      const hands = presentHands(event); if (!hands) continue;
      for (const hand of hands) {
        let number = numbers.get(hand.key); if (number === undefined) numbers.set(hand.key, number = numbers.size);
        if ((entries + 1) * FLOATS > joints.length) { const bigger = new Float32Array(joints.length * 2); bigger.set(joints); joints = bigger; }
        const at = entries * FLOATS; joints.fill(NaN, at, at + FLOATS);
        hand.joints.forEach((point, index) => { if (point && index < JOINTS) { joints.set(point, at + index * 3); sampler.push(point[0], point[1]); } });
        ids.push(number); entries++;
      }
      times.push(event.offsetMs); offsets.push(entries);
    }
  }
  return { durationMs: reader.header.durationMs, bones: HAND_BONES, count: times.length, entries, view: sampler.framing(), times: Float64Array.from(times), offsets: Uint32Array.from(offsets), ids: Uint32Array.from(ids), joints: joints.slice(0, entries * FLOATS) };
}

const base64 = array => Buffer.from(array.buffer, array.byteOffset, array.byteLength).toString('base64');
/** The route's answer: the table's four arrays as base64 of their little-endian bytes. */
export function encodeFrameTable(table) {
  return { durationMs: table.durationMs, bones: table.bones, count: table.count, entries: table.entries, view: table.view, times: base64(table.times), offsets: base64(table.offsets), ids: base64(table.ids), joints: base64(table.joints) };
}
