// XR2-1121 part player-reader: the Hands viewer plays every recorded frame, blending the two frames around the playback time.
import assert from 'node:assert/strict';
import test from 'node:test';
import { JOINT_FLOATS, decodeTable, frameIndexAt, poseAt, stillTable, type FrameTable } from '../ui/features/recordings/hand-canvas.ts';

const b64 = (view: Float32Array | Float64Array) => Buffer.from(view.buffer, view.byteOffset, view.byteLength).toString('base64');
// One hand, three frames 10 ms apart: the wrist x goes 0 -> 1 -> 3, joint 1 is untracked in the first frame only.
function table(): FrameTable {
  const joints = new Float32Array(3 * JOINT_FLOATS).fill(NaN);
  joints[0] = 0; joints[JOINT_FLOATS] = 1; joints[2 * JOINT_FLOATS] = 3;
  joints[JOINT_FLOATS + 3] = 5; joints[2 * JOINT_FLOATS + 3] = 7;
  return { durationMs: 20, bones: [], slots: ['right'], count: 3, view: { x0: 0, y0: 0, size: 1 }, times: Float64Array.from([0, 10, 20]), joints };
}

test('the frame found for a time is the last recorded frame at or before it', () => {
  const times = Float64Array.from([0, 10, 20, 30]);
  assert.deepEqual([-5, 0, 9.9, 10, 25, 30, 99].map(ms => frameIndexAt(times, ms)), [0, 0, 0, 1, 2, 3, 3]);
  assert.equal(frameIndexAt(times, 25, 3), 2, 'a stale hint still finds the right frame');
});

test('a pose between two frames is their blend, and an untracked joint waits for the middle of the gap', () => {
  const out = new Float32Array(JOINT_FLOATS);
  poseAt(table(), 15, out);
  assert.equal(out[0], 2);
  poseAt(table(), 4, out); assert.ok(Number.isNaN(out[3]), 'not yet tracked before the middle of the gap');
  poseAt(table(), 6, out); assert.equal(out[3], 5, 'arrives at the middle');
  poseAt(table(), 14, out); assert.ok(Math.abs(out[3] - 5.8) < 1e-5, 'tracked in both frames: blended');
});

test('the table decodes from the route\'s base64 and refuses a short one', () => {
  const t = table(), answer = { durationMs: 20, bones: [], slots: ['right'], count: 3, view: t.view, times: b64(t.times), joints: b64(t.joints) };
  const back = decodeTable(answer);
  assert.deepEqual(Array.from(back.times), [0, 10, 20]);
  assert.equal(back.joints[2 * JOINT_FLOATS], 3);
  assert.throws(() => decodeTable({ ...answer, count: 4 }), /incomplete/);
});

test('a saved still stands in for the table, one frame with the take\'s framing, and gives no picture without a hand or a framing', () => {
  const k = Array.from({ length: 21 }, (_, i) => i === 3 ? null : [i / 100, i / 50, 0]);
  const answer = { bones: [[0, 1]], frames: [{ hands: [{ handedness: 'left', k }] }], poster: 0, view: { x0: -1, y0: -1, size: 2 } };
  const stand = stillTable(answer, 5000)!;
  assert.deepEqual([stand.slots, stand.count, stand.view, stand.durationMs], [['left'], 1, answer.view, 5000]);
  assert.equal(stand.joints[2 * 3 + 1], Math.fround(0.04));
  assert.ok(Number.isNaN(stand.joints[3 * 3]), 'an untracked joint stays NaN');
  assert.equal(stillTable({ ...answer, poster: null }, 1), null);
  assert.equal(stillTable({ ...answer, view: null }, 1), null);
});
