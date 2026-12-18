// Intent: the Corrective skeleton's settings can be adjusted live ("expose settings so i can adjust ... and see results in viewport").
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { correctionCaptureInput, correctionProcessOutput, correctionSampleOutput } from '../src/hand-correction.ts';
import { handCorrectionModules } from '../src/hand-correction-modules.ts';
import { POSE_CORRECTOR_DEFAULTS, POSE_CORRECTOR_LIMITS, poseCorrectorSettings } from '../src/hand-correction-pose-settings.ts';
import { POSE_CORRECTOR_SETTING_DECLARATIONS } from '../src/hand-correction-settings.ts';
import { fixtureTrace } from './hand-refiner-fixtures.ts';

const trace = fixtureTrace('fast-turn', 'right', 60, 'clean', 400);
function capture(i: number, unsupportedPalm = false) {
  const { raw } = trace[i], t = i * 1000 / 60;
  return correctionCaptureInput({ version: 1, token: { provider: 'core/test', epoch: 'one', sequence: i + 1, ingressGeneration: 0, geometryGeneration: 0, configurationGeneration: 1 },
    capturePageMs: t, arrivalPageMs: t + 1, providerCaptureMs: t, providerPublicationMs: t + 1, mappingUncertaintyMs: null,
    hands: [{ id: 1, handedness: 1, keypoints: raw.joints, observations: raw.scores.map((score, j) => {
      const supported = !(unsupportedPalm && [5, 9, 17].includes(j));
      return { score: supported ? score : 0, supported, supportedCapturePageMs: supported ? t : null };
    }) }] });
}
const create = async (settings = {}) => (await handCorrectionModules().find(m => m.id === 'experimental-refiner')!.load()).create({ version: 1, settingsVersion: 1, settings });

test('settings are clamped to their declared range and fall back to the defaults', () => {
  const s = poseCorrectorSettings({ palmSteadiness: 99, predictionMs: -4, boneLengthLock: 'x', outlierRejection: false });
  assert.equal(s.palmSteadiness, 5); assert.equal(s.predictionMs, 0); assert.equal(s.boneLengthLock, POSE_CORRECTOR_DEFAULTS.boneLengthLock); assert.equal(s.outlierRejection, false);
  assert.deepEqual(poseCorrectorSettings({}), POSE_CORRECTOR_DEFAULTS);
  assert.equal(POSE_CORRECTOR_SETTING_DECLARATIONS.length, Object.keys(POSE_CORRECTOR_DEFAULTS).length);
  for (const d of POSE_CORRECTOR_SETTING_DECLARATIONS) {
    assert.equal(d.default, POSE_CORRECTOR_DEFAULTS[d.key as keyof typeof POSE_CORRECTOR_DEFAULTS]);
    const limits = POSE_CORRECTOR_LIMITS[d.key as keyof typeof POSE_CORRECTOR_LIMITS];
    if (limits) assert.deepEqual([d.min, d.max], [...limits]);
  }
});

test('configure changes the prediction of the next sample without losing the tracked hand', async () => {
  const instance = await create({ predictionMs: 0 });
  let input = capture(0);
  for (let i = 0; i < 20; i++) { input = capture(i); correctionProcessOutput(input, instance.process(input)); }
  const at = input.capturePageMs + 30;
  const still = correctionSampleOutput(input, instance.sample({ token: input.token, samplePageMs: at }), at).hands[0].keypoints[8];
  instance.configure!({ ...POSE_CORRECTOR_DEFAULTS, predictionMs: 50 });
  const ahead = correctionSampleOutput(input, instance.sample({ token: input.token, samplePageMs: at }), at).hands[0].keypoints[8];
  assert.ok(Math.hypot(ahead[0] - still[0], ahead[1] - still[1], ahead[2] - still[2]) > 1e-4, 'prediction moves the fingertip');
  const next = capture(20), out = correctionProcessOutput(next, instance.process(next));
  assert.ok(!('available' in out), 'the hand is still posed after configure');
});

test('a hand that loses palm joints is held within the grace and reports where it was held from', async () => {
  const instance = await create();
  for (let i = 0; i < 10; i++) { const input = capture(i); correctionProcessOutput(input, instance.process(input)); }
  const lost = capture(10, true), out = correctionProcessOutput(lost, instance.process(lost));
  assert.ok(!('available' in out));
  const held = out.hands[0].provenance.filter(p => p.kind === 'held');
  assert.ok(held.length > 0 && held.every(p => p.heldFrom!.sequence === 10));
  assert.deepEqual(out.hands[0].keypoints[0], lost.hands[0].keypoints[0]);
});

// Intent: "skeleton poses make even worse" is measured as a finger bending sideways out of its flexion plane.
test('sideways bend counts a finger joint pushed across the palm and not an open hand', async () => {
  const { sidewaysBend } = await import('./stability.ts');
  const hand = (joints: readonly (readonly number[])[]) => [{ t: 0, hands: [{ id: 1, handedness: 1, keypoints: joints.map(p => [...p] as [number, number, number]), supported: joints.map(() => true) }] }];
  const open = trace[0].raw.joints, kinked = open.map(p => [...p]);
  const across = open[5].map((v, i) => v - open[17][i]), length = Math.hypot(...across);
  for (const j of [7, 8]) kinked[j] = kinked[j].map((v, i) => v + across[i] / length * 0.03);
  assert.equal(sidewaysBend(hand(open)).overLimitFraction, 0);
  assert.ok(sidewaysBend(hand(kinked)).overLimitFraction! > 0);
});
