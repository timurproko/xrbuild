// Every hand frame of one take as two flat tables the viewer draws from directly: the frame times, and the 21 joints of
// each hand slot per frame. Both are sent little-endian as base64 inside the route's JSON.
import { HAND_BONES } from './skeleton.mjs';

const JOINTS = 21, FLOATS = JOINTS * 3, MAX_SLOTS = 4;
const handedness = value => typeof value === 'string' ? value : value === -1 ? 'left' : value === 1 ? 'right' : 'unknown';

/**
 * Reads the hand events of an open take once. A slot is one hand identity (its handedness, then its place among equal
 * ones in the frame); a joint that is invalid, or a hand that is absent from a frame, is NaN. Joints are float32, whose
 * error (0.00003 mm) is far below tracker noise, and times stay float64 so the clock is exact.
 */
export async function readFrameTable(reader) {
  const trackIds = reader.tracks.filter(track => track.kind === 'hands' || track.kind === 'webxr-hands').map(track => track.trackId);
  const slots = [], frames = [];
  if (trackIds.length) {
    for await (const event of reader.events({ trackIds })) {
      const data = event.data, sample = data?.sample;
      let hands;
      if (data?.type === 'webxr-hands' && sample) hands = sample.hands.map(hand => ({ side: handedness(hand.handedness), joints: hand.joints.map(joint => joint.valid ? joint.position : null) }));
      else if (data?.type === 'publication' && sample?.frame) hands = sample.frame.hands.map(hand => ({ side: handedness(hand.handedness), joints: hand.keypoints }));
      else continue;
      const seen = new Map(), parts = [];
      for (const hand of hands) {
        const nth = seen.get(hand.side) ?? 0; seen.set(hand.side, nth + 1);
        const key = `${hand.side}#${nth}`; let slot = slots.indexOf(key);
        if (slot < 0) { if (slots.length >= MAX_SLOTS) continue; slot = slots.push(key) - 1; }
        const joints = new Float32Array(FLOATS).fill(NaN);
        hand.joints.forEach((point, index) => { if (point && index < JOINTS) joints.set(point, index * 3); });
        parts.push([slot, joints]);
      }
      frames.push({ t: event.offsetMs, parts });
    }
  }
  const times = new Float64Array(frames.length), joints = new Float32Array(frames.length * slots.length * FLOATS).fill(NaN);
  frames.forEach((frame, index) => {
    times[index] = frame.t;
    for (const [slot, values] of frame.parts) joints.set(values, (index * slots.length + slot) * FLOATS);
  });
  return { durationMs: reader.header.durationMs, bones: HAND_BONES, slots: slots.map(key => key.split('#')[0]), count: frames.length, times, joints };
}

const BOUND_SAMPLES = 60000;
/**
 * The box of panel metres the whole take is drawn in, fixed for the take so the hand moves inside a still frame. It spans
 * all but the most extreme 0.2% of joint positions on each side, so one tracker glitch does not shrink every other pose.
 * Null when no joint was ever valid.
 */
export function framingOf(table) {
  const stride = Math.max(1, Math.ceil(table.joints.length / 3 / BOUND_SAMPLES)), xs = [], ys = [];
  for (let at = 0; at < table.joints.length; at += 3 * stride) { const x = table.joints[at], y = table.joints[at + 1]; if (x === x && y === y) { xs.push(x); ys.push(y); } }
  if (!xs.length) return null;
  const span = values => { const sorted = Float32Array.from(values).sort(), cut = Math.floor(sorted.length * 0.002); return [sorted[cut], sorted[sorted.length - 1 - cut]]; };
  const [xa, xb] = span(xs), [ya, yb] = span(ys), size = Math.max(xb - xa, yb - ya, 0.05), pad = size * 0.12;
  return { x0: (xa + xb) / 2 - size / 2 - pad, y0: (ya + yb) / 2 - size / 2 - pad, size: size + pad * 2 };
}

const base64 = array => Buffer.from(array.buffer, array.byteOffset, array.byteLength).toString('base64');
/** The route's answer: the table's two arrays as base64 of their little-endian bytes. */
export function encodeFrameTable(table) {
  return { durationMs: table.durationMs, bones: table.bones, slots: table.slots, count: table.count, view: framingOf(table), times: base64(table.times), joints: base64(table.joints) };
}
