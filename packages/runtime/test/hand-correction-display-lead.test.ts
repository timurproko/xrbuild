// Intent: with the Smoothing layer on, a desktop app's hands are predicted to the moment the frame lights the panel (the measured
// display lead, about 69 ms on the PC with the 3D display), not capped short of it, which left them trailing by about that lead.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { HandFrameIngress } from '../src/hand-source.ts';
import { HandInput, KP } from '../src/hands.ts';
import pose from '../src/hand-correction-pose.ts';
import { correctionCaptureInput, correctionProcessOutput, correctionSampleOutput } from '../src/hand-correction.ts';
import { decodeMessage, type HandsMessage, type Vec3 } from '../src/protocol.ts';
import { handsMessage, openHand } from './fixtures.ts';
import { readHandsRecording } from './recording.ts';

const LEAD_MS = 69, DEFAULT_LEAD_MS = 8;
const HAND = openHand([0, 0, 0.15]);

/**
 * A hand moving along +x at 1 m/s, tracked at `fps` with each pose reaching the page `delayMs` after capture, through the
 * ingress with Smoothing on and `leadMs` as the page's display lead. Returns where the drawn wrist is, minus where the hand
 * really is, at each panel time `newest pose's arrival + after + LEAD_MS`.
 */
function sweep(fps: number, delayMs: number, leadMs: number, after: readonly number[]): number[] {
  let clock = 0;
  const ingress = new HandFrameIngress(new HandInput(), 'native', () => clock);
  ingress.configureCorrectionLayers([{ module: pose }], () => clock);
  ingress.displayLeadMs = leadMs;
  const start = 1000, interval = 1000 / fps;
  let capture = start;
  for (let i = 0; i < 30; i++) {
    capture = start + i * interval; clock = capture + delayMs;
    const metres = (capture - start) / 1000;
    const frame = decodeMessage(handsMessage([{ id: 1, keypoints: HAND.map(p => [p[0] + metres, p[1], p[2]] as Vec3) }], capture, i + 1, fps)) as HandsMessage;
    assert.equal(ingress.push('native', frame, capture), true);
  }
  assert.equal(ingress.correctionStage!.state.state, 'active');
  return after.map(ms => {
    const shown = capture + delayMs + ms + LEAD_MS;
    clock = shown - LEAD_MS;
    return ingress.sample(shown)[0].keypoints[KP.WRIST][0] - HAND[KP.WRIST][0] - (shown - start) / 1000;
  });
}
const mm = (errors: number[]) => errors.map(e => (e * 1000).toFixed(1)).join(' ');

test('Smoothing at a 69 ms display lead draws a hand moving at 1 m/s where it is when the frame lights the panel', () => {
  // Tracking 60 fps, poses 25 ms late: until the next pose a draw shows each pose 25 to 42 ms after capture, plus the lead.
  const errors = sweep(60, 25, LEAD_MS, [0, 8, 16]);
  console.log(`Smoothing at a ${LEAD_MS} ms lead, wrist error at the panel: ${mm(errors)} mm`);
  for (const e of errors) assert.ok(Math.abs(e) < 0.003, `${(e * 1000).toFixed(2)} mm from where the hand is`);
});

// Intent: the uncertainty limit must not stop a hand between poses at slower tracking (the hand filter's late-pose window keeps it up).
test('Smoothing at a 69 ms display lead keeps a 1 m/s hand within 3 mm of where it is across a pose interval at 30 and 26 fps', () => {
  for (const [fps, delayMs] of [[30, 40], [26, 61]]) {
    const interval = 1000 / fps;
    const errors = sweep(fps, delayMs, LEAD_MS, [0, interval / 2, interval - 1]);
    console.log(`Smoothing at ${fps} fps, ${delayMs} ms late, ${LEAD_MS} ms lead, wrist error at the panel: ${mm(errors)} mm`);
    for (const e of errors) assert.ok(Math.abs(e) < 0.003, `${fps} fps: ${(e * 1000).toFixed(2)} mm from where the hand is`);
  }
});

// Intent: prediction never reaches further than the estimate is certain (the corrective skeleton filter's bar).
test('Smoothing carries a hand on only as far as the estimate is certain, however old the newest pose is', () => {
  // The newest pose is 300 ms old at the panel, far past what a 1 m/s hand's estimate knows: the drawn wrist rests where the
  // limit puts it, between 50 and 190 ms of motion past the pose's capture (the late-pose window: delay plus 2.5 intervals plus the lead past 8 ms, the last interval faded), not at the hand's real place 300 ms on.
  for (const [fps, delayMs] of [[60, 25], [30, 40]]) {
    const [late] = sweep(fps, delayMs, LEAD_MS, [300 - delayMs - LEAD_MS]);
    const aheadMs = 300 + late * 1000;
    assert.ok(aheadMs >= 50 && aheadMs <= 190, `${fps} fps: carried ${aheadMs.toFixed(0)} ms past the pose`);
  }
});

test('Smoothing draws the same joints at the default 8 ms display lead, a shorter one or none given', async () => {
  // A recorded rig hand, so the filters and the prediction see real motion and noise.
  const frames = readHandsRecording(fileURLToPath(new URL('../../sdk/test/data/rig-2026-10-08.hands', import.meta.url))).filter(f => f.hands.length).slice(400, 460);
  const instance = pose.create({ version: 1, settingsVersion: 3, settings: { prediction: 50 } });
  let compared = 0;
  frames.forEach((f, i) => {
    const input = correctionCaptureInput({ version: 1, token: { provider: 'core/test', epoch: 'one', sequence: i + 1, ingressGeneration: 0, geometryGeneration: 0, configurationGeneration: 1 },
      capturePageMs: f.captureTimeMs, arrivalPageMs: f.captureTimeMs + 30, providerCaptureMs: f.captureTimeMs, providerPublicationMs: f.hostTimeMs, mappingUncertaintyMs: null,
      hands: f.hands.map(h => ({ id: h.id, handedness: h.handedness, keypoints: h.keypoints, observations: h.scores.map(score => ({ score, supported: score > 0, supportedCapturePageMs: score > 0 ? f.captureTimeMs : null })) })) });
    if ('available' in correctionProcessOutput(input, instance.process(input))) return;
    const at = f.captureTimeMs + 70, joints = (displayLeadMs?: number) => correctionSampleOutput(input, instance.sample({ token: input.token, samplePageMs: at, ...(displayLeadMs === undefined ? {} : { displayLeadMs }) }), at).hands.map(h => h.keypoints);
    const none = joints();
    assert.deepEqual(joints(DEFAULT_LEAD_MS), none);
    assert.deepEqual(joints(0), none);
    assert.deepEqual(joints(5), none);
    compared++;
  });
  assert.ok(compared > 40, `${compared} captures compared`);
});
