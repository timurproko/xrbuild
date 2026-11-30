import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { decodeMessage, type HandsMessage, type Vec3 } from '../src/protocol.ts';
import { handsMessage, openHand } from './fixtures.ts';
import { readHandsRecording } from './recording.ts';
import { replayAccuracy } from './replay.ts';
import { accuracy, ANGLES, baselineMetrics, BONES, BUILTIN_VARIANTS, distance, groupTracks, pointAt, replayVariant, skeletonMetrics, type Variant } from './stability.ts';

export function synthetic(count = 100, dt = 16): HandsMessage[] {
  return Array.from({ length: count }, (_, i) => decodeMessage(handsMessage([{ id: 1, keypoints: openHand([0, 0, 0.2]) }], 1000 + i * dt)) as HandsMessage);
}
const raw = BUILTIN_VARIANTS[0], sdk = BUILTIN_VARIANTS[1];

test('raw adapter copies unmodified provider coordinates, not SDK validity/coasting', () => {
  const frames = synthetic(2); frames[0].hands[0].scores.fill(0);
  const before = structuredClone(frames), result = replayVariant(frames, raw);
  assert.deepEqual(frames, before);
  assert.deepEqual(result[0].hands[0].keypoints, frames[0].hands[0].keypoints);
  result[0].hands[0].keypoints[0][0] = 999;
  assert.deepEqual(frames, before);
  assert.equal(replayVariant(frames, sdk)[0].hands.length, 0);
});

test('pure third-column correction has explicit fresh state, reset on identity/gap', () => {
  const states: number[] = [];
  const variant: Variant<{ n: number }> = { name: 'dummy', sdk: false, correction: {
    initialState: () => ({ n: 0 }),
    step: (frame, state) => {
      const old = structuredClone(state); states.push(state.n);
      const corrected = structuredClone(frame);
      corrected.hands.forEach((h) => h.keypoints.forEach((p) => { p[0] += state.n * 0.001; }));
      assert.deepEqual(state, old);
      return { frame: corrected, state: { n: state.n + 1 } };
    },
  } };
  const frames = synthetic(5); frames[2].hands = [];
  frames[4].captureTimeMs += 100;
  const before = structuredClone(frames);
  const a = replayVariant(frames, variant), b = replayVariant(frames, variant);
  assert.deepEqual(a, b); assert.deepEqual(frames, before);
  assert.deepEqual(states.slice(0, 5), [0, 1, 0, 0, 0]);
  assert.notDeepEqual(a[1], replayVariant(frames, raw)[1]);
  const withSdk = replayVariant(synthetic(4), { ...variant, sdk: true });
  assert.equal(withSdk.length, 4);
});

test('existing replay metrics agree on both recordings, including exact stillness gate', () => {
  for (const name of ['rig-2026-10-08.hands', 'touch-2026-10-09.hands']) {
    const frames = readHandsRecording(fileURLToPath(new URL(`./data/${name}`, import.meta.url)));
    const a = accuracy(replayVariant(frames, raw), replayVariant(frames, sdk));
    const old = replayAccuracy(frames);
    assert.equal(a.lag.samples, old.samples);
    assert.ok(Math.abs(a.lag.rms! - old.errorRms) < 1e-12);
    assert.ok(Math.abs(a.lag.p95! - old.errorP95) < 1e-12);
    assert.ok(Math.abs(a.still.rms! - old.stillJitter) < 1e-12);
    assert.ok(Math.abs(a.rawStill.rms! - old.rawStillJitter) < 1e-12);
  }
});

test('20 bone CVs per track use population variance; identities are never pooled', () => {
  assert.equal(BONES.length, 20); assert.equal(new Set(BONES.map((x) => x.join(':'))).size, 20);
  assert.equal(ANGLES.length, 15);
  const shown = replayVariant(synthetic(2), raw);
  // Uniform scale doubles each length; population CV of [L,2L] = 1/3.
  shown[1].hands[0].keypoints = shown[0].hands[0].keypoints.map((p) => p.map((x) => x * 2) as Vec3);
  const result = skeletonMetrics(shown);
  for (const b of result.boneTracks[0].bones) assert.ok(Math.abs(b.cv! - 1 / 3) < 1e-12);
  shown[1].hands[0].id = 2;
  assert.equal(skeletonMetrics(shown).boneTracks.length, 2);
  assert.equal(skeletonMetrics(shown).boneCv.worst, 0);
});

test('unsupported, degenerate, gaps, absence and chirality have explicit coverage', () => {
  const shown = replayVariant(synthetic(2), raw);
  shown[0].hands[0].supported.fill(false);
  let metrics = skeletonMetrics(shown);
  assert.equal(metrics.boneTracks[0].bones[0].unsupported, 1);
  assert.equal(metrics.angleJumps.eligible, 0);
  shown[1].hands[0].keypoints.fill([0, 0, 0]);
  metrics = skeletonMetrics(shown);
  assert.equal(metrics.boneTracks[0].bones[0].cv, null);
  assert.equal(metrics.boneTracks[0].bones[0].degenerate, 1);
  const noData = baselineMetrics([], []);
  assert.equal(noData.lag.rms, null); assert.equal(noData.still.rms, null); assert.equal(noData.boneCv.worst, null);
  const frames = replayVariant(synthetic(5), raw);
  frames[1].hands[0].handedness = 0; frames[2].hands = []; frames[4].t += 100;
  assert.equal(groupTracks(frames).size, 4);
  const track = [...groupTracks(replayVariant(synthetic(3), raw)).values()][0];
  assert.ok(pointAt(track, 1008, 8)); assert.equal(pointAt(track, 999, 8), null);
  track[1].hand.supported[8] = false;
  assert.equal(pointAt(track, 1008, 8), null);
});

test('second difference, speed gate, display reference and empty shown coverage', () => {
  const reference = replayVariant(synthetic(4), raw);
  reference.forEach((f, i) => { f.hands[0].keypoints[8][0] = [0, 0.0001, 0, 0.0001][i]; });
  const a = accuracy(reference, reference, 0);
  assert.ok(Math.abs(a.still.rms! - 0.0002) < 1e-12);
  assert.equal(a.lag.rms, 0);
  const none = accuracy(reference, reference.map((f) => ({ t: f.t, hands: [] })), 0);
  assert.equal(none.still.eligible, 2); assert.equal(none.still.samples, 0); assert.equal(none.still.rms, null);
});

test('angle heuristic counts isolated jumps, not rigid translation; fast motion adds allowance', () => {
  const still = replayVariant(synthetic(2), raw);
  still[1].hands[0].keypoints[8][0] += 0.08;
  assert.equal(skeletonMetrics(still).angleJumps.count, 1);
  assert.ok(skeletonMetrics(still).angleJumps.sizeDeg.peak! > 70);
  const moving = replayVariant(synthetic(2), raw);
  moving[1].hands[0].keypoints.forEach((p) => { p[0] += 0.08; });
  assert.equal(skeletonMetrics(moving).angleJumps.count, 0);
  moving[1].hands[0].keypoints[8][0] += 0.08;
  assert.equal(skeletonMetrics(moving).angleJumps.count, 0);
  const zero = replayVariant(synthetic(2), raw);
  zero[1].hands[0].keypoints[8] = zero[1].hands[0].keypoints[7];
  assert.ok(skeletonMetrics(zero).angleJumps.degenerate > 0);
  assert.equal(distance([0, 0, 0], [0.08, 0, 0]), 0.08);
});
