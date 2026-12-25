import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readHandsRecording } from '@app/runtime/testing';
import { RecordedInputCodecs } from '../src/recorded-input.ts';

// Intent: a recording of frames that acquisition admitted stays playable. Acquisition passes a tracker score a little over 1
// unchanged (up to 1.04 on the rig recording), so the hands codec takes those frames; a score of 2 still means a malformed
// or differently scaled tracker.
const codec = new RecordedInputCodecs().get('hands', 'provider-hands-v1')!;
// The rig recording holds HANDS v1 frames, decoded with every capability; acquisition sends and records them as HANDS v2
// with the same capabilities.
const frames = readHandsRecording(fileURLToPath(new URL('../../sdk/test/data/rig-2026-10-08.hands', import.meta.url))).map(f => ({ ...f, version: 2 }));

test('the hands codec takes the rig recording frames with a tracker score a little over 1', () => {
  const over = frames.filter(f => f.hands.some(h => h.scores.some(s => s > 1)));
  assert.deepEqual(over.map(f => f.seq), [2728, 2730, 2736, 2738, 2740, 2989, 3176]);
  for (const frame of over) assert.equal(codec.validate({ type: 'hands', frame }), true, `frame ${frame.seq}`);
});

test('the hands codec refuses a frame with a score of 2', () => {
  const frame = frames.find(f => f.hands.length)!, [hand] = frame.hands;
  assert.equal(codec.validate({ type: 'hands', frame }), true);
  assert.equal(codec.validate({ type: 'hands', frame: { ...frame, hands: [{ ...hand, scores: hand.scores.map((s, j) => j === 20 ? 2 : s) }] } }), false);
});
