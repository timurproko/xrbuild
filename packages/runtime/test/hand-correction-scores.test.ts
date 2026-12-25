import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readHandsRecording } from '@app/runtime/testing';
import { HandFrameIngress } from '../src/hand-source.ts';
import { HandInput } from '../src/hands.ts';
import constraints from '../src/hand-constraints.ts';
import pose from '../src/hand-correction-pose.ts';

// Intent: a tracker score a little over 1 keeps the correction layers working. The rig recording's tracker reports scores
// up to 1.04; the stage used to hand them to the capture contract, which refuses them, so three such frames latched the layer off.
const frames = readHandsRecording(fileURLToPath(new URL('../../sdk/test/data/rig-2026-10-08.hands', import.meta.url))).filter(f => f.hands.length).slice(0, 240);
const overScores = frames.flatMap(f => f.hands.flatMap(h => h.scores.filter(s => s > 1))).length;
const layer = (module: typeof pose | typeof constraints) => {
  const ingress = new HandFrameIngress(new HandInput(), 'native');
  ingress.configureCorrectionLayers([{ module }], () => 0);
  return ingress;
};
// A shown frame's successful sample clears the failure count, so each test reads it after the capture and before sampling.

test('Smoothing works on each capture with a tracker score over 1, sees that score as 1 and hands on the tracker\'s own', () => {
  assert.ok(overScores >= 3, `${overScores} scores over 1: too few to latch the layer`);
  const ingress = layer(pose);
  let checked = 0;
  for (const f of frames) {
    const t = f.captureTimeMs + 5;
    ingress.push('native', f, t);
    const stage = ingress.correctionStage!;
    assert.equal(stage.state.failures, 0, `capture ${f.seq}: ${stage.state.reason}`);
    f.hands.forEach((hand, i) => hand.scores.forEach((score, j) => {
      if (score <= 1) return;
      assert.equal(stage.captureInput!.hands[i].observations[j].score, 1);
      assert.equal(stage.raw!.hands[i].scores[j], score);
      checked++;
    }));
    ingress.sample(t + 8);
  }
  assert.equal(checked, overScores);
});

test('Constraints takes each capture with a tracker score over 1', () => {
  assert.ok(overScores >= 3, `${overScores} scores over 1: too few to latch the layer`);
  const ingress = layer(constraints);
  for (const f of frames) {
    const t = f.captureTimeMs + 5;
    ingress.push('native', f, t);
    assert.equal(ingress.constraintsStage!.state.failures, 0, `capture ${f.seq}: ${ingress.constraintsStage!.state.reason}`);
    ingress.sample(t + 8);
  }
});
