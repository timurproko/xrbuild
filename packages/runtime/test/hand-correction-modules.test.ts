import assert from 'node:assert/strict';
import { test } from 'node:test';
import { correctionCaptureInput, correctionProcessOutput, correctionFilteringPolicy, correctionSampleOutput } from '../src/hand-correction.ts';
import { handCorrectionModules, migrateCorrectionSettings, registerHandCorrection } from '../src/hand-correction-modules.ts';
import { fixtureTrace } from './hand-refiner-fixtures.ts';

export function capture(sequence = 1) {
  const raw = fixtureTrace('open', 'right', 60, 'clean', 20)[0].raw;
  return correctionCaptureInput({ version: 1, token: { provider: 'core/test', epoch: 'one', sequence, ingressGeneration: 0, geometryGeneration: 0, configurationGeneration: 1 },
    capturePageMs: sequence * 16, arrivalPageMs: sequence * 16 + 1, providerCaptureMs: sequence * 16, providerPublicationMs: sequence * 16 + 1, mappingUncertaintyMs: null,
    hands: [{ id: 1, handedness: 1, keypoints: raw.joints, observations: raw.scores.map(score => ({ score, supported: true, supportedCapturePageMs: sequence * 16 })) }] });
}
export function identity(input = capture()) {
  return { version: 1 as const, token: input.token, hands: input.hands.map(h => ({ id: h.id, handedness: h.handedness, keypoints: h.keypoints,
    provenance: h.keypoints.map(() => ({ kind: 'unchanged' as const, reason: 'observed', residualM: null })) })) };
}
test('policies, outcomes and separately labelled samples are checked', () => {
  assert.equal(correctionFilteringPolicy(), 'owns-smoothing'); assert.equal(correctionFilteringPolicy('pre-filter'), 'pre-filter');
  assert.throws(() => correctionFilteringPolicy('automatic'));
  const input = capture();
  for (const status of ['budget-exhausted', 'insufficient-measurements', 'stalled', 'converged']) assert.equal(correctionProcessOutput(input, { ...identity(input), status }).status, status);
  assert.throws(() => correctionProcessOutput(input, { ...identity(input), status: 'failed' }));
  const unavailable = { version: 1, token: input.token, available: false, status: 'insufficient-measurements' };
  assert.deepEqual(correctionProcessOutput(input, unavailable), unavailable);
  assert.throws(() => correctionProcessOutput(input, { ...unavailable, status: 'budget-exhausted' }));
  const pose = identity(input); const predicted = { ...pose, hands: pose.hands.map(h => ({ ...h, keypoints: h.keypoints.map(p => [p[0] + .1, p[1], p[2]]) })), samplePageMs: 30 };
  assert.equal(correctionSampleOutput(input, predicted, 30).hands[0].keypoints[0][0], pose.hands[0].keypoints[0][0] + .1);
  assert.throws(() => correctionSampleOutput(input, predicted, 31));
});
test('registry is lazy and extensible; duplicate identities do not win by order', () => {
  let loaded = 0;
  const remove = registerHandCorrection({ owner: 'core', id: 'test-module', label: 'Test', filteringPolicy: 'pre-filter', load: async () => { loaded++; throw Error('not called'); } });
  assert.ok(handCorrectionModules().some(m => m.id === 'test-module')); assert.equal(loaded, 0);
  assert.throws(() => registerHandCorrection(handCorrectionModules().find(m => m.id === 'test-module')!)); remove();
});
test('Smoothing is a registered engine that owns smoothing and declares its six settings', async () => {
  const entry = handCorrectionModules().find(m => m.id === 'experimental-refiner')!;
  assert.equal(entry.label, 'Smoothing'); assert.equal(entry.filteringPolicy, 'owns-smoothing');
  assert.deepEqual(entry.settings!.map(d => d.key), ['steadiness', 'responsiveness', 'prediction', 'boneLengthLock', 'palmRigidity', 'outlierRejection']);
  assert.equal((await entry.load()).filteringPolicy, 'owns-smoothing');
});

// Intent: "Migrate settings version 2 presets" - a saved Smoothing choice at version 2 opens at version 3 with its meaning kept.
test('a Smoothing choice saved at version 2 opens at version 3 with steadiness, prediction share and the other values kept', () => {
  const steadier = migrateCorrectionSettings('core/experimental-refiner', { version: 2, values: { palmSteadiness: .75, fingerSteadiness: .75, responsiveness: 2, predictionMs: 25, boneLengthLock: .5, palmRigidity: .1, outlierRejection: false } });
  assert.deepEqual(steadier, { version: 3, values: { responsiveness: 2, boneLengthLock: .5, palmRigidity: .1, outlierRejection: false, steadiness: 2, prediction: 50 } });
  const defaults = migrateCorrectionSettings('core/experimental-refiner', { version: 2, values: { palmSteadiness: 1.5, fingerSteadiness: 1.5, predictionMs: 50 } });
  assert.deepEqual(defaults, { version: 3, values: { steadiness: 1, prediction: 100 } });
  const untouched = migrateCorrectionSettings('core/experimental-refiner', { version: 2, values: { boneLengthLock: 1 } });
  assert.deepEqual(untouched, { version: 3, values: { boneLengthLock: 1 } });
  const first = migrateCorrectionSettings('core/experimental-refiner', { version: 1, values: { fingerHinge: 1, palmSteadiness: 3, fingerSteadiness: 3 } });
  assert.deepEqual(first, { version: 3, values: { steadiness: .5 } });
});
