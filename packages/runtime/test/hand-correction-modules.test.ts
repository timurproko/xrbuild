import assert from 'node:assert/strict';
import { test } from 'node:test';
import { correctionCaptureInput, correctionProcessOutput, correctionFilteringPolicy, correctionSampleOutput } from '../src/hand-correction.ts';
import { handCorrectionModules, registerHandCorrection } from '../src/hand-correction-modules.ts';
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
test('experimental refiner is an immutable capture-only pre-filter adapter with explicit solver outcomes and reset', async () => {
  const entry = handCorrectionModules().find(m => m.id === 'experimental-refiner')!;
  assert.equal(entry.label, 'Corrective skeleton'); const module = await entry.load(); assert.equal(module.filteringPolicy, 'pre-filter');
  const instance = module.create({ version: 1, settingsVersion: 1, settings: { maxIterations: 0 } });
  const input = capture(), before = JSON.stringify(input);
  const result = correctionProcessOutput(input, instance.process(input)); assert.equal(result.status, 'budget-exhausted'); assert.equal(JSON.stringify(input), before);
  instance.reset({ reason: 'epoch', token: input.token });
  assert.deepEqual(correctionProcessOutput(input, instance.process(input)), result);
  instance.dispose(); assert.throws(() => instance.sample({ token: input.token, samplePageMs: 30 }), /SDK sampling/);
});
