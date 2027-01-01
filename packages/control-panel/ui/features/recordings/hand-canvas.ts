// The Hands viewer's drawing: a take's frame table (every recorded frame, joints as float32) turned into a pose at any time and
// drawn on a canvas. Nothing here touches React, so a frame costs one pass over the joints.

export const JOINT_FLOATS = 63;
export interface Framing { x0: number; y0: number; size: number }
/** What the Recorder's skeleton route answers: little-endian arrays as base64. `view` is the box of panel metres the whole take is drawn in. */
/** One hand track's frames; a take with several hand tracks answers with one of these for each, and every one is drawn at the display time from its own neighbouring events. */
export interface TrackAnswer { durationMs: number; bones: number[][]; count: number; entries: number; view: Framing | null; times: string; offsets: string; ids: string; joints: string }
export type TableAnswer = Omit<TrackAnswer, 'times' | 'offsets' | 'ids' | 'joints'> & Partial<Pick<TrackAnswer, 'times' | 'offsets' | 'ids' | 'joints'>> & { tracks?: TrackAnswer[] }
/**
 * The answer for a take too large to send whole: its numbers and the byte size of each array (times, offsets, ids, joints),
 * then `parts` more requests for the arrays' bytes laid end to end, track after track, of at most `partBytes` each.
 */
export type BatchShape = Omit<TrackAnswer, 'times' | 'offsets' | 'ids' | 'joints'> & { sizes: number[] };
export type BatchedAnswer = { id: string; batched: { build: string; parts: number; partBytes: number } } & (BatchShape | (Omit<BatchShape, 'sizes'> & { tracks: BatchShape[] }));
export type TableRequest = (body: { id: string; build?: string; part?: number; release?: true }) => Promise<any>;
function isBatched(answer: any): answer is BatchedAnswer { return !!answer?.batched; }
// A viewer that does not finish a transfer, whatever the reason, gives it up, so the next take is not kept waiting for it.
async function receive(request: TableRequest, id: string, answer: BatchedAnswer, stop: () => boolean): Promise<FrameTable> {
  if (stop()) { void request({ id, build: answer.batched.build, release: true }).catch(() => {}); throw new Error('Stopped'); }
  try { return await receiveParts(request, id, answer, stop); } catch (error) { void request({ id, build: answer.batched.build, release: true }).catch(() => {}); throw error; }
}
async function receiveParts(request: TableRequest, id: string, answer: BatchedAnswer, stop: () => boolean): Promise<FrameTable> {
  const shapes = 'tracks' in answer ? answer.tracks : [answer as BatchShape];
  const stores = shapes.map(shape => [new Float64Array(shape.sizes[0] / 8), new Uint32Array(shape.sizes[1] / 4), new Uint32Array(shape.sizes[2] / 4), new Float32Array(shape.sizes[3] / 4)] as const);
  const targets = stores.flatMap(store => store.map(array => new Uint8Array(array.buffer)));
  let which = 0, at = 0;
  for (let part = 0; part < answer.batched.parts; part++) {
    if (stop()) throw new Error('Stopped');
    const reply = await request({ id, build: answer.batched.build, part });
    if (reply?.part !== part || reply.build !== answer.batched.build || typeof reply.data !== 'string') throw new Error('The take\'s frames are incomplete');
    // Each part is written into the arrays it belongs to; a part may end inside one and continue in the next.
    const text = atob(reply.data);
    for (let i = 0; i < text.length; i++) {
      while (which < targets.length && at === targets[which].length) { which++; at = 0; }
      if (which === targets.length) throw new Error('The take\'s frames are incomplete');
      targets[which][at++] = text.charCodeAt(i);
    }
  }
  while (which < targets.length && at === targets[which].length) { which++; at = 0; }
  if (which < targets.length) throw new Error('The take\'s frames are incomplete');
  const tracks = shapes.map((shape, i) => assemble(shape, stores[i][0], stores[i][1], stores[i][2], stores[i][3]));
  return 'tracks' in answer ? combine(answer, tracks) : tracks[0];
}
/**
 * A take's frame table from the skeleton route: whole in one answer, or, when the route says the take is large, part after part
 * from the one build it named, each part of bounded size. A part lost to a changed or expired build starts the whole again once.
 * `stop` is asked before each request, so a viewer that has moved on asks for no more.
 */
export async function loadTable(request: TableRequest, id: string, stop: () => boolean = () => false): Promise<FrameTable> {
  for (let attempt = 0; ; attempt++) {
    const answer = await request({ id });
    if (!isBatched(answer)) return decodeTable(answer);
    try { return await receive(request, id, answer, stop); } catch (error) { if (attempt > 0 || stop()) throw error; }
  }
}

/**
 * Frame `i` owns entries `offsets[i]` to `offsets[i + 1]`, one per hand that was present. An entry is 21 joints of x, y, z in panel
 * metres (x right, y up), NaN for an invalid joint, and `ids[entry]` is the hand's number, the same for that hand in every frame.
 */
export interface FrameTable { durationMs: number; bones: number[][]; count: number; entries: number; widest: number; view: Framing | null; times: Float64Array; offsets: Uint32Array; ids: Uint32Array; joints: Float32Array; parts: FrameTable[] | null }

function bytes(base64: string): Uint8Array {
  const text = atob(base64), out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}
export function decodeTable(answer: TableAnswer): FrameTable {
  return answer.tracks ? combine(answer as Omit<TrackAnswer, 'times' | 'offsets' | 'ids' | 'joints'>, answer.tracks.map(decodeTrack)) : decodeTrack(answer as TrackAnswer);
}
/** The table of a take with several hand tracks, from its tracks' tables; the whole and the batched answer are put together here alike. */
function combine(answer: Omit<TrackAnswer, 'times' | 'offsets' | 'ids' | 'joints'>, parts: FrameTable[]): FrameTable {
  if (parts.reduce((sum, part) => sum + part.count, 0) !== answer.count || parts.reduce((sum, part) => sum + part.entries, 0) !== answer.entries) throw new Error('The take\'s frames are incomplete');
  return { durationMs: answer.durationMs, bones: answer.bones, count: answer.count, entries: answer.entries, widest: parts.reduce((sum, part) => sum + part.widest, 0), view: answer.view, times: new Float64Array(0), offsets: Uint32Array.of(0), ids: new Uint32Array(0), joints: new Float32Array(0), parts };
}
function decodeTrack(answer: TrackAnswer): FrameTable {
  return assemble(answer, new Float64Array(bytes(answer.times).buffer), new Uint32Array(bytes(answer.offsets).buffer), new Uint32Array(bytes(answer.ids).buffer), new Float32Array(bytes(answer.joints).buffer));
}
function assemble(answer: Omit<TrackAnswer, 'times' | 'offsets' | 'ids' | 'joints'>, times: Float64Array, offsets: Uint32Array, ids: Uint32Array, joints: Float32Array): FrameTable {
  const complete = times.length === answer.count && offsets.length === answer.count + 1 && offsets[0] === 0 && offsets[answer.count] === answer.entries && ids.length === answer.entries && joints.length === answer.entries * JOINT_FLOATS;
  if (!complete) throw new Error('The take\'s frames are incomplete');
  let widest = 0;
  for (let i = 0; i < answer.count; i++) {
    if (offsets[i + 1] < offsets[i]) throw new Error('The take\'s frames are incomplete');
    widest = Math.max(widest, offsets[i + 1] - offsets[i]);
  }
  return { durationMs: answer.durationMs, bones: answer.bones, count: answer.count, entries: answer.entries, widest, view: answer.view, times, offsets, ids, joints, parts: null };
}

/** What a tile's saved still answers: one pose (hands of 21 joints, null for an untracked one) and the take's framing. */
export interface StillAnswer { bones: number[][]; frames: { hands: { handedness: string; k: (number[] | null)[] }[] }[]; poster: number | null; view: Framing | null }
/** The still as a one-frame table, drawn like any other, so the viewer can show it until the take's frames arrive and then swap without the picture moving. */
export function stillTable(still: StillAnswer, durationMs: number): FrameTable | null {
  const hands = still.poster === null ? [] : still.frames[still.poster]?.hands ?? [];
  if (!hands.length || !still.view) return null;
  const joints = new Float32Array(hands.length * JOINT_FLOATS).fill(NaN);
  hands.forEach((hand, entry) => hand.k.forEach((point, index) => { if (point && index < 21) joints.set(point, entry * JOINT_FLOATS + index * 3); }));
  return { durationMs, bones: still.bones, count: 1, entries: hands.length, widest: hands.length, view: still.view, times: Float64Array.of(0), offsets: Uint32Array.of(0, hands.length), parts: null, ids: Uint32Array.from(hands, (_, i) => i), joints };
}

/** The index of the last frame at or before `ms` (0 before the first), starting the search at `hint` since playback moves forward. */
export function frameIndexAt(times: Float64Array, ms: number, hint = 0): number {
  const last = times.length - 1;
  if (last <= 0 || ms <= times[0]) return 0;
  if (ms >= times[last]) return last;
  if (hint < last && times[hint] <= ms && ms < times[hint + 1]) return hint;
  if (hint + 1 < last && times[hint + 1] <= ms && ms < times[hint + 2]) return hint + 1;
  let low = 0, high = last;
  while (low < high) { const middle = (low + high + 1) >> 1; if (times[middle] <= ms) low = middle; else high = middle - 1; }
  return low;
}

/** The hands of a pose: `hands` entries of 63 floats in `joints`, each with the number of its hand in `ids`. */
export interface Pose { hands: number; ids: Uint32Array; joints: Float32Array }
/** Room for every hand of the two frames a pose can blend, whatever the take. */
export function newPose(table: FrameTable): Pose {
  const room = Math.max(1, table.widest * 2);
  return { hands: 0, ids: new Uint32Array(room), joints: new Float32Array(room * JOINT_FLOATS) };
}

/**
 * Writes the pose at `ms` into `pose`, blending the two recorded frames around it by their share of the gap. A joint known in
 * only one of them stays as it is until the middle of the gap and then goes, or arrives at the middle, so a hand never
 * stretches towards a joint that was not tracked and one that is lost leaves as early as one that is found arrives. A hand
 * is matched between the frames by its number; one absent from a frame counts as all joints untracked there.
 * Returns the frame index to hand back as the next `hint`.
 */
export function poseAt(table: FrameTable, ms: number, pose: Pose, hint = 0): number {
  if (!table.parts) return blend(table, ms, pose, hint, 0);
  // Each hand track is blended between its own two events, whatever the others do, and the tracks are drawn together.
  let hands = 0;
  pose.hands = 0;
  for (const part of table.parts) {
    if (!part.count || ms < part.times[0]) continue; // a track that has not begun shows no hand yet
    blend(part, ms, pose, 0, hands); hands = pose.hands;
  }
  return 0;
}
function blend(table: FrameTable, ms: number, pose: Pose, hint: number, start: number): number {
  const { times, offsets, ids, joints } = table, index = frameIndexAt(times, ms, hint), next = Math.min(index + 1, table.count - 1);
  const t0 = times[index], span = times[next] - t0, u = span > 0 ? Math.min(1, Math.max(0, (ms - t0) / span)) : 0;
  const out = pose.joints; let hands = start;
  const first = offsets[index], last = offsets[index + 1], from = offsets[next], to = offsets[next + 1];
  for (let entry = first; entry < last; entry++) {
    let match = -1;
    if (next !== index) for (let other = from; other < to; other++) if (ids[other] === ids[entry]) { match = other; break; }
    const a = entry * JOINT_FLOATS, b = match * JOINT_FLOATS, o = hands * JOINT_FLOATS;
    for (let i = 0; i < JOINT_FLOATS; i++) {
      const p = joints[a + i], q = match < 0 ? NaN : joints[b + i];
      out[o + i] = p === p ? (q === q ? p + (q - p) * u : next === index || u < 0.5 ? p : NaN) : (q === q && u >= 0.5 ? q : NaN);
    }
    pose.ids[hands++] = ids[entry];
  }
  if (next !== index) for (let entry = from; entry < to; entry++) {
    let seen = false;
    for (let other = first; other < last; other++) if (ids[other] === ids[entry]) { seen = true; break; }
    if (seen) continue;
    const b = entry * JOINT_FLOATS, o = hands * JOINT_FLOATS;
    for (let i = 0; i < JOINT_FLOATS; i++) { const q = joints[b + i]; out[o + i] = q === q && u >= 0.5 ? q : NaN; }
    pose.ids[hands++] = ids[entry];
  }
  pose.hands = hands;
  return index;
}

export interface Colors { line: string; joint: string }
/**
 * Draws one pose, fitted to the canvas by `framing` with the y axis up. Returns how many joints it drew, and a number that
 * changes with where they are, for tests and diagnostics to compare frames by.
 */
export function drawPose(ctx: CanvasRenderingContext2D, table: FrameTable, pose: Pose, framing: Framing, width: number, height: number, colors: Colors): { joints: number; checksum: number } {
  ctx.clearRect(0, 0, width, height);
  const scale = Math.min(width, height) / framing.size, left = (width - framing.size * scale) / 2, top = (height - framing.size * scale) / 2;
  const px = (x: number) => left + (x - framing.x0) * scale, py = (y: number) => top + (framing.size - (y - framing.y0)) * scale;
  ctx.lineWidth = Math.max(1, 0.012 * framing.size * scale); ctx.lineCap = 'round'; ctx.strokeStyle = colors.line; ctx.fillStyle = colors.joint;
  const radius = Math.max(1, 0.012 * framing.size * scale), out = pose.joints; let checksum = 0, drawn = 0;
  ctx.beginPath();
  for (let hand = 0; hand < pose.hands; hand++) {
    const base = hand * JOINT_FLOATS;
    for (const [a, b] of table.bones) {
      const ax = out[base + a * 3], ay = out[base + a * 3 + 1], bx = out[base + b * 3], by = out[base + b * 3 + 1];
      if (ax === ax && bx === bx) { ctx.moveTo(px(ax), py(ay)); ctx.lineTo(px(bx), py(by)); }
    }
  }
  ctx.stroke(); ctx.beginPath();
  for (let hand = 0; hand < pose.hands; hand++) {
    const base = hand * JOINT_FLOATS;
    for (let joint = 0; joint < 21; joint++) {
      const x = out[base + joint * 3], y = out[base + joint * 3 + 1];
      if (x === x) { const cx = px(x), cy = py(y); ctx.moveTo(cx + radius, cy); ctx.arc(cx, cy, radius, 0, Math.PI * 2); checksum += cx * 1.37 + cy * 2.11; drawn++; }
    }
  }
  ctx.fill();
  return { joints: drawn, checksum };
}
