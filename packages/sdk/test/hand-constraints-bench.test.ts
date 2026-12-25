import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import constraints from '@app/runtime/hand-constraints';
import { HandCorrectionStage } from '@app/runtime/hand-correction-stage';
import { baselineMetrics, BUILTIN_VARIANTS, fingerFrameMetrics, replayVariant, type PoseFrame } from './stability.ts';
import { variants } from './hand-correction-variants.ts';
import { readHandsRecording } from './recording.ts';

// Intent: the Constraints layer fixes bone orientations on the final joints of the rig recording, after Off and after Smoothing.
const EVIDENCE = process.env.CONSTRAINTS_BENCH_OUT;
const RIG = new URL('./data/rig-2026-10-08.hands', import.meta.url);
const recording = readHandsRecording(RIG.pathname.replace(/^\/([A-Za-z]:)/, '$1'));

function constrained(shown: PoseFrame[]): PoseFrame[] {
  const stage = new HandCorrectionStage(constraints, {}, () => {}, () => 0);
  return shown.map((f) => {
    const out = stage.constrainSample(f.hands.map(h => ({ id: h.id, handedness: h.handedness as -1 | 0 | 1, keypoints: h.keypoints })), f.t);
    return { ...f, hands: f.hands.map(h => ({ ...h, keypoints: out?.get(h.id) ?? h.keypoints })) };
  });
}

for (const [name, variant] of [['Off', BUILTIN_VARIANTS[1]], ['Smoothing', variants[0]]] as const) {
  test(`after ${name}, Constraints meets the finger-frame targets on the rig recording`, () => {
    const shown = replayVariant(recording, variant, 30), after = constrained(shown);
    const before = fingerFrameMetrics(shown), m = fingerFrameMetrics(after, shown);
    assert.ok(m.fingers > 3000, `${m.fingers} fingers`);
    assert.ok(before.sideways! > 0.01, 'the input has sideways bends to remove');
    assert.ok(m.sideways! <= 0.005, `sideways over 15 deg ${m.sideways}`);
    assert.equal(m.dipBackward, 0);
    assert.equal(m.spread, 0);
    assert.ok(m.dipOffCoupling! <= 0.1, `DIP off 2/3 PIP ${m.dipOffCoupling}`);
    assert.ok(m.tipMovedMm.p50! <= 2, `tips moved p50 ${m.tipMovedMm.p50} mm`);
    assert.ok(m.tipMovedMm.p95! <= 6, `tips moved p95 ${m.tipMovedMm.p95} mm`);
    // Clamping at a limit adds a kink to a still tip's path: about 4% on a 0.25 mm jitter, so the bound is 5%, not equality.
    assert.ok(m.jitterMm.mean! <= before.jitterMm.mean! * 1.05, `jitter ${m.jitterMm.mean} vs input ${before.jitterMm.mean}`);
    assert.ok(m.thumbAxisStepDeg.samples > 100);
    assert.ok(m.thumbAxisStepDeg.p95! <= before.thumbAxisStepDeg.p95! / 4, `thumb axis step ${m.thumbAxisStepDeg.p95} vs input ${before.thumbAxisStepDeg.p95}`);
    if (EVIDENCE) mkdirSync(EVIDENCE, { recursive: true });
    if (EVIDENCE) writeFileSync(`${EVIDENCE}/constraints-bench-${name}.json`, JSON.stringify({ input: before, constrained: m }, null, 1));
  });
}

// Intent: the captain chose to fix the resting hand: on the rig recording Smoothing may not shake a still fingertip much more than the no-layer path.
test('Smoothing draws a still fingertip on the rig recording within a quarter of the no-layer path jitter', () => {
  const off = fingerFrameMetrics(replayVariant(recording, BUILTIN_VARIANTS[1], 30)).jitterMm.mean!;
  const smoothing = fingerFrameMetrics(replayVariant(recording, variants[0], 30)).jitterMm.mean!;
  // 0.251 against 0.221 mm (1.13 times) with the rest damping; 2.2 times before it.
  assert.ok(smoothing <= off * 1.25, `Smoothing ${smoothing} mm against no-layer ${off} mm`);
});

// Intent: the captain asked to keep working until a resting fingertip is no shakier than the no-layer path: a resting finger's estimated rate is noise, so the look-ahead may not carry it into shake.
test('Smoothing draws a still fingertip on the rig recording no shakier than the no-layer path', () => {
  const reference = replayVariant(recording, BUILTIN_VARIANTS[0], 30);
  const still = (v: typeof variants[number]) => baselineMetrics(reference, replayVariant(recording, v, 30), 30, replayVariant(recording, v, 0)).still.rms!;
  const off = still(BUILTIN_VARIANTS[1]), smoothing = still(variants[0]);
  // 0.247 against 0.313 mm with the look-ahead fading at rest; 0.369 against 0.313 mm without it.
  assert.ok(smoothing <= off, `Smoothing ${smoothing} m against no-layer ${off} m`);
});
