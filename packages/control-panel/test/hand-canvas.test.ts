// XR2-1121 part player-reader: the Hands viewer plays every recorded frame, blending the two frames around the playback time,
// keeping each hand under its own number and letting a joint leave and arrive at the middle of the gap.
import assert from 'node:assert/strict';
import test from 'node:test';
import { JOINT_FLOATS, decodeTable, loadTable, drawPose, frameIndexAt, newPose, poseAt, stillTable, type FrameTable } from '../ui/features/recordings/hand-canvas.ts';

const b64 = (view: Float32Array | Float64Array | Uint32Array) => Buffer.from(view.buffer, view.byteOffset, view.byteLength).toString('base64');
/** Frames 10 ms apart. `frames[i]` lists that frame's hands as [hand number, wrist x, joint-1 x]; NaN leaves the joint untracked. */
function build(frames: [number, number, number][][]): FrameTable {
  const entries = frames.flat().length, joints = new Float32Array(entries * JOINT_FLOATS).fill(NaN), ids: number[] = [], offsets = [0];
  let entry = 0;
  for (const hands of frames) {
    for (const [id, wrist, other] of hands) { joints[entry * JOINT_FLOATS] = wrist; joints[entry * JOINT_FLOATS + 3] = other; ids.push(id); entry++; }
    offsets.push(entry);
  }
  const widest = Math.max(...frames.map(hands => hands.length));
  return { durationMs: (frames.length - 1) * 10, bones: [[0, 1]], count: frames.length, entries, widest, view: { x0: 0, y0: 0, size: 1 }, times: Float64Array.from(frames, (_, i) => i * 10), offsets: Uint32Array.from(offsets), parts: null, ids: Uint32Array.from(ids), joints };
}
const at = (table: FrameTable, ms: number) => { const pose = newPose(table); poseAt(table, ms, pose); return pose; };
/** The x of a hand's wrist and joint 1 in a pose, by its number. */
const handIn = (pose: ReturnType<typeof newPose>, id: number) => { const slot = Array.from(pose.ids.subarray(0, pose.hands)).indexOf(id); return slot < 0 ? null : [pose.joints[slot * JOINT_FLOATS], pose.joints[slot * JOINT_FLOATS + 3]]; };

test('the frame found for a time is the last recorded frame at or before it', () => {
  const times = Float64Array.from([0, 10, 20, 30]);
  assert.deepEqual([-5, 0, 9.9, 10, 25, 30, 99].map(ms => frameIndexAt(times, ms)), [0, 0, 0, 1, 2, 3, 3]);
  assert.equal(frameIndexAt(times, 25, 3), 2, 'a stale hint still finds the right frame');
});

test('a pose between two frames is their blend, and a joint that arrives comes at the middle of the gap', () => {
  const table = build([[[1, 0, NaN]], [[1, 1, 5]], [[1, 3, 7]]]);
  assert.equal(handIn(at(table, 15), 1)![0], 2);
  assert.ok(Number.isNaN(handIn(at(table, 4), 1)![1]), 'not yet tracked before the middle of the gap');
  assert.equal(handIn(at(table, 6), 1)![1], 5, 'arrives at the middle');
  assert.ok(Math.abs(handIn(at(table, 14), 1)![1] - 5.8) < 1e-5, 'tracked in both frames: blended');
});

test('a joint that is lost leaves at the middle of the gap, as one that arrives comes at it', () => {
  const table = build([[[1, 0, 5]], [[1, 1, NaN]]]);
  assert.equal(handIn(at(table, 4), 1)![1], 5, 'still shown before the middle');
  assert.ok(Number.isNaN(handIn(at(table, 5), 1)![1]), 'gone from the middle');
  assert.ok(Number.isNaN(handIn(at(table, 9), 1)![1]), 'and stays gone until the next frame');
});

test('a hand is followed by its number, whatever place it holds in its frame, and one that is lost or found does the same as a joint', () => {
  const table = build([[[1, 0, 0], [2, 100, 100]], [[2, 110, 110], [1, 10, 10]], [[2, 120, 120]]]);
  const pose = at(table, 5);
  assert.deepEqual([handIn(pose, 1), handIn(pose, 2)], [[5, 5], [105, 105]], 'both hands blend with themselves');
  assert.equal(pose.hands, 2);
  const late = at(table, 14);
  assert.deepEqual(handIn(late, 1), [10, 10], 'hand 1 is shown until the middle of its last gap');
  const gone = at(table, 16);
  assert.equal(handIn(gone, 1)!.every(Number.isNaN), true, 'then it is untracked');
  assert.equal(handIn(gone, 2)![0], 116);
  const arriving = build([[[2, 0, 0]], [[2, 1, 1], [3, 50, 50]]]);
  assert.equal(handIn(at(arriving, 4), 3)!.every(Number.isNaN), true, 'a hand not yet found is not drawn');
  assert.deepEqual(handIn(at(arriving, 6), 3), [50, 50], 'and arrives at the middle');
});

test('more than two hands, or a gap with none, is posed without losing any', () => {
  const table = build([[[1, 0, 0], [2, 1, 1], [3, 2, 2]], [], [[3, 4, 4]]]);
  const pose = at(table, 0);
  assert.equal(pose.hands, 3);
  assert.equal(handIn(at(table, 10), 3)!.every(Number.isNaN), true, 'an empty frame shows no joint of the hand that comes next');
  assert.equal(at(table, 5).hands, 3, 'hands found in no later frame still leave at the middle');
  assert.equal(handIn(at(table, 5), 1)!.every(Number.isNaN), true);
});

test('the table decodes from the route\'s base64 and refuses a short or inconsistent one', () => {
  const t = build([[[1, 0, 0]], [[1, 1, 1], [2, 5, 5]]]);
  const answer = { durationMs: 10, bones: [], count: 2, entries: 3, view: t.view, times: b64(t.times), offsets: b64(t.offsets), ids: b64(t.ids), joints: b64(t.joints) };
  const back = decodeTable(answer);
  assert.deepEqual([Array.from(back.times), Array.from(back.offsets), Array.from(back.ids), back.widest], [[0, 10], [0, 1, 3], [1, 1, 2], 2]);
  assert.equal(back.joints[JOINT_FLOATS], 1);
  assert.throws(() => decodeTable({ ...answer, count: 3 }), /incomplete/);
  assert.throws(() => decodeTable({ ...answer, entries: 4 }), /incomplete/);
  assert.throws(() => decodeTable({ ...answer, offsets: b64(Uint32Array.from([0, 3, 1])) }), /incomplete/);
});

test('a saved still stands in for the table, one frame with the take\'s framing, and gives no picture without a hand or a framing', () => {
  const k = Array.from({ length: 21 }, (_, i) => i === 3 ? null : [i / 100, i / 50, 0]);
  const answer = { bones: [[0, 1]], frames: [{ hands: [{ handedness: 'left', k }] }], poster: 0, view: { x0: -1, y0: -1, size: 2 } };
  const stand = stillTable(answer, 5000)!;
  assert.deepEqual([stand.count, stand.entries, stand.view, stand.durationMs], [1, 1, answer.view, 5000]);
  assert.equal(stand.joints[2 * 3 + 1], Math.fround(0.04));
  assert.ok(Number.isNaN(stand.joints[3 * 3]), 'an untracked joint stays NaN');
  assert.equal(stillTable({ ...answer, poster: null }, 1), null);
  assert.equal(stillTable({ ...answer, view: null }, 1), null);
});

test('drawing reports how many joints it painted, none for an empty pose', () => {
  const calls: string[] = [], ctx = new Proxy({}, { get: (_, name) => (..._args: unknown[]) => { calls.push(String(name)); }, set: () => true }) as unknown as CanvasRenderingContext2D;
  const table = build([[[1, 0, 0.5]], []]), colors = { line: '#000', joint: '#fff' };
  assert.equal(drawPose(ctx, table, at(table, 0), table.view!, 100, 100, colors).joints, 2);
  assert.equal(drawPose(ctx, table, at(table, 10), table.view!, 100, 100, colors).joints, 0);
});

test('each hand track is blended between its own events and drawn with the others, so another track\'s update never holds a hand still', () => {
  // Track A: hand 1's wrist moves from x 0 at 0 ms to x 1 at 1000 ms. Track B: hand 2 is at x 5, with events at 0 and 999 ms.
  const a = build([[[1, 0, 0]]]), b = build([[[2, 5, 5]], [[2, 5, 5]]]);
  const one = { ...a, count: 2, times: Float64Array.of(0, 1000), offsets: Uint32Array.of(0, 1, 2), ids: Uint32Array.of(1, 1), entries: 2, joints: Float32Array.from([...a.joints, ...a.joints.map((v, i) => i % JOINT_FLOATS === 0 ? 1 : v)]) };
  const two = { ...b, times: Float64Array.of(0, 999) };
  const both: FrameTable = { ...one, count: 4, entries: 4, widest: 2, times: new Float64Array(0), offsets: Uint32Array.of(0), ids: new Uint32Array(0), joints: new Float32Array(0), parts: [one, two] };
  const pose = newPose(both); poseAt(both, 500, pose);
  assert.equal(pose.hands, 2);
  assert.deepEqual([pose.ids[0], pose.joints[0], pose.ids[1], pose.joints[JOINT_FLOATS]], [1, 0.5, 2, 5], 'hand 1 is half way at 500 ms although track B has no event until 999 ms');
  const late = newPose(both), lateTwo = { ...two, times: Float64Array.of(999, 1999) }, staggered: FrameTable = { ...both, parts: [one, lateTwo] };
  poseAt(staggered, 998, late);
  assert.deepEqual([late.hands, late.ids[0]], [1, 1], 'a track that begins at 999 ms shows no hand before then');
  poseAt(staggered, 999, late);
  assert.deepEqual([late.hands, late.ids[1], late.joints[JOINT_FLOATS]], [2, 2, 5], 'and shows its hand from its first timestamp');
  const track = (ms: number) => ({ durationMs: 1000, bones: [], count: 1, entries: 1, view: { x0: 0, y0: 0, size: 1 }, times: b64(Float64Array.of(ms)), offsets: b64(Uint32Array.of(0, 1)), ids: b64(Uint32Array.of(7)), joints: b64(new Float32Array(JOINT_FLOATS)) });
  const decoded = decodeTable({ durationMs: 1000, bones: [], count: 2, entries: 2, view: { x0: 0, y0: 0, size: 1 }, tracks: [track(0), track(5)] });
  assert.equal(decoded.parts?.length, 2); assert.equal(decoded.widest, 2);
  assert.throws(() => decodeTable({ durationMs: 1000, bones: [], count: 3, entries: 2, view: null, tracks: [track(0), track(5)] }), /incomplete/);
});

// Intent: XR2-1127 extras, the viewer receives a very large take's frames part by part from one build and they are the whole table.
/** The route's whole answer for `table` (every track's arrays as base64) and the same take as it answers when sent in parts of `partBytes`. */
function serve(table: { durationMs: number; tracks: FrameTable[] }, partBytes: number, log: any[] = []) {
  const fields = ['times', 'offsets', 'ids', 'joints'] as const, arrays = table.tracks.flatMap(own => fields.map(name => Buffer.from(own[name].buffer, own[name].byteOffset, own[name].byteLength)));
  const stream = Buffer.concat(arrays), parts = Math.ceil(stream.length / partBytes), shape = (own: FrameTable) => ({ durationMs: own.durationMs, bones: own.bones, count: own.count, entries: own.entries, view: own.view, sizes: fields.map(name => own[name].byteLength) });
  return async (body: { id: string; build?: string; part?: number }) => {
    log.push(body);
    if (body.build === undefined) return table.tracks.length === 1 ? { id: body.id, batched: { build: 'b1', parts, partBytes }, ...shape(table.tracks[0]) }
      : { id: body.id, batched: { build: 'b1', parts, partBytes }, durationMs: table.durationMs, bones: [[0, 1]], count: table.tracks.reduce((n, own) => n + own.count, 0), entries: table.tracks.reduce((n, own) => n + own.entries, 0), view: null, tracks: table.tracks.map(shape) };
    if (body.build !== 'b1') throw new Error('Recording changed; reload');
    return { id: body.id, build: 'b1', part: body.part, data: stream.subarray(body.part! * partBytes, (body.part! + 1) * partBytes).toString('base64') };
  };
}
test('a take sent in parts is put together into the table the whole answer gives, float32 and every frame, across track and array boundaries', async () => {
  const one = build([[[1, 0.1, 5]], [[1, 0.2, 6], [2, 0.3, 7]], [[2, 0.4, 8]]]), other = build([[[3, 1.5, 9]], [[3, 1.75, 10]]]);
  for (const bytes of [1, 7, 64, 100000]) {
    const single = await loadTable(serve({ durationMs: 20, tracks: [one] }, bytes), 'take'), twin = await loadTable(serve({ durationMs: 20, tracks: [one, other] }, bytes), 'take');
    for (const [got, want] of [[single, one], [twin.parts![0], one], [twin.parts![1], other]] as const) {
      assert.deepEqual([got.times, got.offsets, got.ids], [want.times, want.offsets, want.ids]);
      assert.ok(Buffer.from(got.joints.buffer).equals(Buffer.from(want.joints.buffer)), 'the joints are the same float32 bytes, NaN included');
      assert.equal(got.count, want.count); assert.equal(got.widest, want.widest);
    }
    assert.equal(twin.count, 5); assert.equal(twin.entries, 6);
  }
});
test('a build lost between parts starts the take again once, a second loss is an error, and a viewer that moved on asks for no more', async () => {
  const table = build([[[1, 0.1, 5]], [[1, 0.2, 6]]]), log: any[] = [], inner = serve({ durationMs: 10, tracks: [table] }, 16, log);
  let builds = 0, failOnce = true;
  const lossy = async (body: any) => { if (!body.build) builds++; const lose = !!body.build && failOnce && body.part === 2; if (lose) failOnce = false; return inner(lose ? { ...body, build: 'gone' } : body); };
  const loaded = await loadTable(lossy, 'take'); assert.equal(builds, 2, 'one more start'); assert.equal(loaded.count, 2);
  await assert.rejects(loadTable(async body => { if (body.build) throw new Error('Recording changed; reload'); return inner(body); }, 'take'), /Recording changed/);
  log.length = 0; let asked = 0; const sent: any[] = [];
  await assert.rejects(loadTable(async body => { sent.push(body); if (!body.release) asked++; return inner(body); }, 'take', () => asked >= 2), /Stopped/);
  assert.equal(asked, 2, 'the first answer and one part, then no more');
  assert.deepEqual(sent.at(-1), { id: 'take', build: 'b1', release: true }, 'and the transfer is given up');
  sent.length = 0; await assert.rejects(loadTable(async body => { sent.push(body); if (body.part === 1) throw new Error('network'); return inner(body); }, 'take'), /network/);
  assert.deepEqual(sent.at(-1), { id: 'take', build: 'b1', release: true }, 'a part that fails on the way gives the transfer up too');
  sent.length = 0; await assert.rejects(loadTable(async body => { sent.push(body); return inner(body); }, 'take', () => sent.length > 0), /Stopped/);
  assert.deepEqual(sent.map(body => [body.build ?? null, body.part ?? null, body.release ?? null]), [[null, null, null], ['b1', null, true]], 'a first answer that arrives after the switch is given up without a part');
  await assert.rejects(loadTable(async body => body.build ? { ...(await inner(body)), data: 'AAAA' } : inner(body), 'take'), /incomplete/, 'a part that does not fill its arrays is refused');
});
