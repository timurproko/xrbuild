import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HAND_CORRECTION_ALLOWANCE_MS, correctionCaptureInput, correctionCaptureOutput } from '../src/hand-correction.ts';

function capture() {
  return { version: 1, token: { provider: 'workspace:example/tracker', epoch: 'session-one', sequence: 4, ingressGeneration: 1, geometryGeneration: 2, configurationGeneration: 3 },
    capturePageMs: 100, arrivalPageMs: 110, mappingUncertaintyMs: null, providerCaptureMs: 1000, providerPublicationMs: 1005,
    hands: [{ id: 7, handedness: 0, keypoints: Array.from({ length: 21 }, (_, i) => [i / 100, .1, .2]),
      observations: Array.from({ length: 21 }, () => ({ score: .8, supported: true, supportedCapturePageMs: 100 })) }] };
}
function output(input = correctionCaptureInput(capture())) {
  return { version: 1, token: { ...input.token }, hands: input.hands.map(h => ({ id: h.id, handedness: h.handedness,
    keypoints: h.keypoints.map(p => [...p]), provenance: h.keypoints.map(() => ({ kind: 'unchanged', reason: 'observed', residualM: null, heldFrom: undefined as undefined | { sequence: number; capturePageMs: number } })) })) };
}

test('capture contract is copied and deeply immutable without touching raw data', () => {
  const raw = capture(), input = correctionCaptureInput(raw), checked = correctionCaptureOutput(input, output(input));
  assert.equal(HAND_CORRECTION_ALLOWANCE_MS, 2);
  raw.hands[0].keypoints[1][0] = 99;
  assert.equal(input.hands[0].keypoints[1][0], .01);
  assert.equal(checked.hands[0].keypoints[1][0], .01);
  assert.ok(Object.isFrozen(input.hands[0].observations[0]));
  assert.throws(() => { (input.hands[0].keypoints[0] as number[])[0] = 9; }, TypeError);
  assert.ok(Object.isFrozen(checked.hands[0].provenance[0]));
});

test('capture admission rejects malformed layouts, scores, clocks, identities and sparse arrays', () => {
  const bad: unknown[] = [null, { ...capture(), version: 2 }, { ...capture(), capturePageMs: NaN }, { ...capture(), mappingUncertaintyMs: -1 },
    { ...capture(), hands: Array(256).fill(capture().hands[0]) }, { ...capture(), hands: [capture().hands[0], capture().hands[0]] }];
  for (const change of [
    (v: ReturnType<typeof capture>) => { v.hands[0].keypoints = Array(21); },
    (v: ReturnType<typeof capture>) => { v.hands[0].keypoints[1] = [1, 2, Infinity]; },
    (v: ReturnType<typeof capture>) => { v.hands[0].observations[1].score = 1.1; },
    (v: ReturnType<typeof capture>) => { v.hands[0].observations[1].supportedCapturePageMs = 101; },
    (v: ReturnType<typeof capture>) => { v.hands[0].observations[1].score = 0; },
    (v: ReturnType<typeof capture>) => { v.token.sequence = -1; },
  ]) { const v = capture(); change(v); bad.push(v); }
  for (const value of bad) assert.throws(() => correctionCaptureInput(value), /correction/);
});

test('result tokens, count, handedness, order, wrist and 21-joint provenance are checked', () => {
  const input = correctionCaptureInput(capture());
  for (const change of [
    (v: ReturnType<typeof output>) => { v.token.epoch = 'old'; },
    (v: ReturnType<typeof output>) => { v.token.configurationGeneration++; },
    (v: ReturnType<typeof output>) => { v.hands.length = 0; },
    (v: ReturnType<typeof output>) => { v.hands[0].id++; },
    (v: ReturnType<typeof output>) => { v.hands[0].handedness = 1; },
    (v: ReturnType<typeof output>) => { v.hands[0].keypoints[0][0] += .01; },
    (v: ReturnType<typeof output>) => { v.hands[0].provenance.pop(); },
    (v: ReturnType<typeof output>) => { v.hands[0].keypoints[1][0] = NaN; },
    (v: ReturnType<typeof output>) => { v.hands[0].provenance[1].reason = 'private/path'; },
    (v: ReturnType<typeof output>) => { v.hands[0].keypoints[1][0] += .01; },
  ]) { const v = output(input); change(v); assert.throws(() => correctionCaptureOutput(input, v), /correction/); }
  assert.throws(() => correctionCaptureOutput(input, { ...output(input), scores: Array(21).fill(1) }), /correction/);
  assert.throws(() => correctionCaptureOutput(input, Promise.resolve(output(input))), /correction/);
});

test('inferred and held joints never replace provider evidence; displacement is consumer computed', () => {
  const raw = capture(); raw.hands[0].observations[2] = { score: 0, supported: false, supportedCapturePageMs: 80 };
  const input = correctionCaptureInput(raw), result = output(input);
  result.hands[0].keypoints[2][0] += .01;
  result.hands[0].provenance[2] = { kind: 'held', reason: 'missing', residualM: null, heldFrom: { sequence: 3, capturePageMs: 80 } };
  const checked = correctionCaptureOutput(input, result);
  assert.ok(Math.abs(checked.hands[0].displacementM[2] - .01) < 1e-12);
  assert.deepEqual(input.hands[0].observations[2], { score: 0, supported: false, supportedCapturePageMs: 80 });
  result.hands[0].keypoints[2][0] = 12;
  assert.ok(checked.hands[0].keypoints[2][0] < 1);
  result.hands[0].provenance[2].heldFrom!.capturePageMs = 101;
  assert.throws(() => correctionCaptureOutput(input, result), /correction/);
  result.hands[0].provenance[2].heldFrom = { sequence: 5, capturePageMs: 80 };
  assert.throws(() => correctionCaptureOutput(input, result), /correction/);
});

test('unknown observation evidence and all 255 admitted hands remain representable', () => {
  const raw = capture();
  const unknown = { ...raw, hands: [{ ...raw.hands[0], observations: Array.from({ length: 21 }, () => ({ score: null, supported: null, supportedCapturePageMs: null })) }] };
  assert.equal(correctionCaptureInput(unknown).hands[0].observations[0].score, null);
  const max = { ...raw, hands: Array.from({ length: 255 }, (_, id) => ({ ...raw.hands[0], id })) };
  const input = correctionCaptureInput(max);
  assert.equal(correctionCaptureOutput(input, output(input)).hands.length, 255);
  const empty = correctionCaptureInput({ ...raw, hands: [] });
  assert.deepEqual(correctionCaptureOutput(empty, output(empty)).hands, []);
});
