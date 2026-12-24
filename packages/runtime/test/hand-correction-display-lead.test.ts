// Intent: with the Smoothing layer on, a desktop app's hands are predicted to the measured display lead (the time until the
// frame lights the panel, about 69 ms on the PC with the 3D display), not capped at the layer's Prediction setting from
// capture, which left them trailing by about that lead (follow-up of the measured display lead change).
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

const LEAD_MS = 69, DEFAULT_LEAD_MS = 8, PREDICTION_MS = 50;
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
  const after = [0, 8, 16];
  const led = sweep(60, 25, LEAD_MS, after);
  // The page's own lead without the layer knowing it: what Smoothing drew before it was given the lead.
  const capped = sweep(60, 25, DEFAULT_LEAD_MS, after);
  console.log(`Smoothing at a ${LEAD_MS} ms lead, wrist error at the panel: given the lead ${mm(led)} mm, not given ${mm(capped)} mm`);
  for (const e of led) assert.ok(Math.abs(e) < 0.003, `${(e * 1000).toFixed(2)} mm from where the hand is`);
  // Not told the lead, the look-ahead stops 58.3 ms after capture (Prediction's 50 ms, then the fade's half interval), while
  // the wrist is shown 94 to 110 ms after capture: at least 35 mm behind.
  for (const e of capped) assert.ok(e < -0.035, `${(e * 1000).toFixed(1)} mm behind`);
});

// Intent: with the Smoothing layer on, the look-ahead follows the measured tracker delay and interval as the SDK's does, with
// Prediction as its least value, instead of stopping at Prediction while slower poses are older when drawn.
test('Smoothing at a 69 ms display lead stops predicting at a limit that follows the measured delay and interval', () => {
  const shift = LEAD_MS - DEFAULT_LEAD_MS;
  // The look-ahead keeps its speed until the next pose is half an interval overdue (the delay plus 1.5 intervals, never
  // before Prediction) plus the lead past 8 ms, then fades over one interval, which carries it half an interval further.
  for (const [fps, delayMs, aheadMs] of [[60, 25, Math.max(PREDICTION_MS, 25 + 25) + shift + 1000 / 120], [30, 40, Math.max(PREDICTION_MS, 40 + 50) + shift + 1000 / 60]]) {
    // The newest pose 300 ms old at the panel: far past the limit, so the drawn wrist rests where the limit puts it.
    const [late] = sweep(fps, delayMs, LEAD_MS, [300 - delayMs - LEAD_MS]);
    // The pose's own wrist is 300 mm behind the hand; the look-ahead carries it `aheadMs` of motion on.
    const expected = -(300 - aheadMs) / 1000;
    assert.ok(Math.abs(late - expected) < 0.003, `${fps} fps: ${(late * 1000).toFixed(1)} mm against ${(expected * 1000).toFixed(1)} mm`);
  }
});

test('Smoothing draws the same joints at the default 8 ms display lead, a shorter one or none given', async () => {
  // A recorded rig hand, so the filters and the prediction see real motion and noise.
  const frames = readHandsRecording(fileURLToPath(new URL('../../sdk/test/data/rig-2026-10-08.hands', import.meta.url))).filter(f => f.hands.length).slice(400, 460);
  const instance = pose.create({ version: 1, settingsVersion: 2, settings: {} });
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
    compared++;
  });
  assert.ok(compared > 40, `${compared} captures compared`);
});
