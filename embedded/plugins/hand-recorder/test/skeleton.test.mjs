// Intent: XR2-968: a Hands tile shows a real skeleton poster sampled from its own take, not just the first frame, and
// fabricates no pose when no hand is visible.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { openRecording } from '../input-reader.mjs';
import { sampleSkeleton, HAND_BONES } from '../skeleton.mjs';
import { rawJSON } from '../format.mjs';
import { track, event, header, scratch } from './storage-fixtures.mjs';

const vec = (x = 0, y = 0, z = 0) => [x, y, z];
const hand = (score, id = 1) => ({ id, handedness: 1, grabbing: false, pinch: [false, false, false, false], keypoints: Array.from({ length: 21 }, (_, j) => vec(j / 100, j / 50, 0.3)), scores: Array(21).fill(score), pinchPositions: Array(4).fill(vec()), grabPosition: vec(), palm: Array(4).fill(vec()) });
const frameAt = (seq, offset, hands) => ({ sequence: seq, captureTimeMs: 1000 + offset, publishTimeMs: 1000 + offset, frame: { type: 2, version: 2, seq, captureTimeMs: 1000 + offset, hostTimeMs: 1000 + offset, trackingHz: 60, capabilities: { pinch: true, grab: true, palm: true }, hands } });

async function open(t, scores) {
  const hands = track(), events = scores.map((score, index) => event(hands, index * 100, index + 1, index + 1, { type: 'publication', sample: frameAt(index + 1, index * 100, score === 0 ? [] : [hand(score)]) }));
  const file = path.join(await scratch(t), 'clip.json');
  await fs.writeFile(file, rawJSON({ ...header(scores.length * 100), tracks: [{ ...hands, events }] }));
  const reader = await openRecording(file);
  t.after(() => reader.close());
  return reader;
}

test('the poster is the clearest frame nearest the middle, never merely the first', async t => {
  const skeleton = await sampleSkeleton(await open(t, [0.9, 0.2, 0.5, 0.9, 0.9, 0.3, 0.1]));
  assert.equal(skeleton.frames.length, 7);
  assert.equal(skeleton.poster, 3, 'the equally clear frames at 0, 3 and 4 give way to the one nearest the middle of the take');
  assert.equal(skeleton.frames[3].hands[0].k.length, 21);
  assert.equal(skeleton.bones, HAND_BONES);
});

test('a take with no visible hand has no poster and no invented pose', async t => {
  const skeleton = await sampleSkeleton(await open(t, [0, 0, 0]));
  assert.equal(skeleton.poster, null);
  assert.ok(skeleton.frames.every(frame => frame.hands.length === 0));
});

test('a long take is thinned to a bounded, evenly spread sample', async t => {
  const skeleton = await sampleSkeleton(await open(t, Array(400).fill(0.8)), { keep: 16 });
  assert.equal(skeleton.frames.length, 16);
  assert.equal(skeleton.frames[0].t, 0);
  assert.ok(skeleton.frames.at(-1).t >= 36000, 'the sample reaches the end of a 40 s take');
});
