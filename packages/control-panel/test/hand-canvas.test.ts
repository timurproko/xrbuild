// XR2-1121 part player-reader: the Hands viewer plays every recorded frame, blending the two frames around the playback time,
// keeping each hand under its own number and letting a joint leave and arrive at the middle of the gap.
import assert from 'node:assert/strict';
import test from 'node:test';
import { JOINT_FLOATS, decodeTable, drawPose, frameIndexAt, newPose, poseAt, stillTable, type FrameTable } from '../ui/features/recordings/hand-canvas.ts';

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
  return { durationMs: (frames.length - 1) * 10, bones: [[0, 1]], count: frames.length, entries, widest, view: { x0: 0, y0: 0, size: 1 }, times: Float64Array.from(frames, (_, i) => i * 10), offsets: Uint32Array.from(offsets), refs: null, ids: Uint32Array.from(ids), joints };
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
  const answer = { durationMs: 10, bones: [], count: 2, entries: 3, view: t.view, times: b64(t.times), offsets: b64(t.offsets), refs: null, ids: b64(t.ids), joints: b64(t.joints) };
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

test('frames that share entries through refs draw the same pose as frames that each hold their own, and a ref outside the entries is refused', () => {
  // Frame 0 shows hand 1 (entry 0); frame 1 shows hand 1 again (entry 0) and hand 2 (entry 1), which frame 0 never held.
  const dense = build([[[1, 0, 0]], [[1, 0, 0], [2, 5, 5]]]);
  const shared: FrameTable = { ...dense, entries: 2, offsets: Uint32Array.of(0, 1, 3), refs: Uint32Array.of(0, 0, 1), ids: Uint32Array.of(1, 2), joints: Float32Array.from([...dense.joints.subarray(0, JOINT_FLOATS), ...dense.joints.subarray(JOINT_FLOATS * 2, JOINT_FLOATS * 3)]) };
  for (const ms of [0, 3, 5, 7, 10]) {
    const a = newPose(dense), b = newPose(shared); poseAt(dense, ms, a); poseAt(shared, ms, b);
    assert.equal(b.hands, a.hands, `${ms} ms: same hands`);
    assert.deepEqual(Array.from(b.joints.subarray(0, b.hands * JOINT_FLOATS)), Array.from(a.joints.subarray(0, a.hands * JOINT_FLOATS)), `${ms} ms: same joints`);
  }
  const answer = { durationMs: 10, bones: [], count: 2, entries: 2, view: shared.view, times: b64(shared.times), offsets: b64(shared.offsets), refs: b64(shared.refs!), ids: b64(shared.ids), joints: b64(shared.joints) };
  assert.equal(decodeTable(answer).refs?.length, 3);
  assert.throws(() => decodeTable({ ...answer, refs: b64(Uint32Array.of(0, 0, 2)) }), /incomplete/);
  assert.throws(() => decodeTable({ ...answer, refs: b64(Uint32Array.of(0, 0)) }), /incomplete/);
});
