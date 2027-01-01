// Every hand frame of one take as flat tables the viewer draws from directly, sent little-endian as base64 inside the
// route's JSON. Only hands that are present are stored: frame `i` owns the slots `offsets[i]` up to `offsets[i + 1]` (an entry each, or the entry `refs[slot]` when the take has several hand tracks), each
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
 * frames are kept apart and merged in clip order at the end.
 */
export function frameTableBuilder() {
  const numbers = new Map(), sampler = new PointSampler(), tracks = [];
  const observe = track => {
    if (track.kind !== 'hands' && track.kind !== 'webxr-hands') return undefined;
    const own = { times: [], clips: [], offsets: [0], ids: [], entries: 0, joints: new Float32Array(FLOATS * 64) }; tracks.push(own);
    return event => {
      const hands = presentHands(event); if (!hands) return;
      for (const hand of hands) {
        let number = numbers.get(hand.key); if (number === undefined) numbers.set(hand.key, number = numbers.size);
        if ((own.entries + 1) * FLOATS > own.joints.length) { const bigger = new Float32Array(own.joints.length * 2); bigger.set(own.joints); own.joints = bigger; }
        const at = own.entries * FLOATS; own.joints.fill(NaN, at, at + FLOATS);
        hand.joints.forEach((point, index) => { if (point && index < JOINTS) { own.joints.set(point, at + index * 3); sampler.push(point[0], point[1]); } });
        own.ids.push(number); own.entries++;
      }
      own.times.push(event.offsetMs); own.clips.push(event.clipSequence); own.offsets.push(own.entries);
    };
  };
  /**
   * With one hand track each event is a frame. With several, each event is still a frame but shows the latest hands of every
   * track, so a track's hands stay on screen between its own events and events at one time compose into one scene. A hand
   * recorded once is stored once: a frame lists the entries it shows in `refs`, so a track that updates rarely costs four
   * bytes per hand in each frame of the others, never its joints again.
   */
  let merged = null;
  const merge = () => {
    if (merged) return merged;
    const heads = tracks.map(() => 0), latest = tracks.map(() => [0, 0]), picks = [], times = []; let refs = 0;
    for (;;) {
      let pick = -1;
      for (let i = 0; i < tracks.length; i++) {
        if (heads[i] >= tracks[i].times.length) continue;
        if (pick < 0 || tracks[i].times[heads[i]] < tracks[pick].times[heads[pick]] || tracks[i].times[heads[i]] === tracks[pick].times[heads[pick]] && tracks[i].clips[heads[i]] < tracks[pick].clips[heads[pick]]) pick = i;
      }
      if (pick < 0) break;
      latest[pick] = [tracks[pick].offsets[heads[pick]], tracks[pick].offsets[heads[pick] + 1]];
      for (const range of latest) refs += range[1] - range[0];
      picks.push(pick); times.push(tracks[pick].times[heads[pick]]); heads[pick]++;
    }
    return merged = { picks, times, refs };
  };
  /** The bytes the table's arrays will take, worked out before any of them is allocated. */
  const plan = () => {
    const entries = tracks.reduce((sum, own) => sum + own.entries, 0);
    if (tracks.length <= 1) return { entries, bytes: entries * (FLOATS * 4 + 4) + (tracks[0]?.times.length ?? 0) * 12 + 4 };
    const { picks, refs } = merge();
    return { entries, bytes: entries * (FLOATS * 4 + 4) + refs * 4 + picks.length * 12 + 4 };
  };
  const result = durationMs => {
    const framing = sampler.framing();
    if (tracks.length === 1) {
      const [only] = tracks;
      return { durationMs, bones: HAND_BONES, count: only.times.length, entries: only.entries, view: framing, times: Float64Array.from(only.times), offsets: Uint32Array.from(only.offsets), refs: null, ids: Uint32Array.from(only.ids), joints: only.joints.subarray(0, only.entries * FLOATS) };
    }
    const { picks, times, refs: total } = merge(), base = [], entries = plan().entries;
    const joints = new Float32Array(entries * FLOATS), ids = new Uint32Array(entries);
    let at = 0;
    for (const own of tracks) { base.push(at); joints.set(own.joints.subarray(0, own.entries * FLOATS), at * FLOATS); ids.set(own.ids, at); at += own.entries; }
    const heads = tracks.map(() => 0), latest = tracks.map(() => [0, 0]), offsets = new Uint32Array(picks.length + 1), refs = new Uint32Array(total); let used = 0;
    picks.forEach((pick, frame) => {
      latest[pick] = [tracks[pick].offsets[heads[pick]], tracks[pick].offsets[heads[pick] + 1]]; heads[pick]++;
      latest.forEach((range, i) => { for (let entry = range[0]; entry < range[1]; entry++) refs[used++] = base[i] + entry; });
      offsets[frame + 1] = used;
    });
    return { durationMs, bones: HAND_BONES, count: picks.length, entries, view: framing, times: Float64Array.from(times), offsets, refs, ids, joints };
  };
  const empty = durationMs => ({ durationMs, bones: HAND_BONES, count: 0, entries: 0, view: null, times: new Float64Array(0), offsets: Uint32Array.of(0), refs: null, ids: new Uint32Array(0), joints: new Float32Array(0) });
  return { observe, plan, result: durationMs => tracks.length ? result(durationMs) : empty(durationMs) };
}

const base64 = array => Buffer.from(array.buffer, array.byteOffset, array.byteLength).toString('base64');
/** The route's answer: the table's arrays as base64 of their little-endian bytes (`refs` only when frames share entries). */
export function encodeFrameTable(table) {
  return { durationMs: table.durationMs, bones: table.bones, count: table.count, entries: table.entries, view: table.view, times: base64(table.times), offsets: base64(table.offsets), refs: table.refs ? base64(table.refs) : null, ids: base64(table.ids), joints: base64(table.joints) };
}
