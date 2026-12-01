import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HandFrameIngress, prepareHandFrame } from '../src/hand-source.ts';
import { HandInput } from '../src/hands.ts';
import { decodeMessage, type HandsMessage } from '../src/protocol.ts';
import type { HandCorrectionModule, CorrectionCaptureInput, CorrectionCaptureOutput, CorrectionReset } from '../src/hand-correction.ts';
import { handsMessage } from './fixtures.ts';

const wire = (seq = 1, ids = [1]) => decodeMessage(handsMessage(ids.map(id => ({ id })), seq * 16, seq)) as HandsMessage;
const output = (c: CorrectionCaptureInput): CorrectionCaptureOutput => ({ version: 1, token: c.token, hands: c.hands.map(h => ({ id: h.id, handedness: h.handedness, keypoints: h.keypoints,
  provenance: h.keypoints.map(() => ({ kind: 'unchanged', reason: 'observed', residualM: null })) })) });
function fixture(process = output, policy: 'pre-filter' | 'owns-smoothing' = 'pre-filter') {
  const calls: CorrectionCaptureInput[] = [], resets: CorrectionReset[] = []; let disposed = 0;
  const module: HandCorrectionModule = { filteringPolicy: policy, create: () => ({ process(c) { calls.push(c); return process(c); },
    sample() { throw Error('not implemented'); }, reset(c) { resets.push(c); }, dispose() { disposed++; } }) };
  const input = new HandInput(), ingress = new HandFrameIngress(input, 'native');
  ingress.configureCorrection(module, {}, () => 0);
  return { input, ingress, calls, resets, module, get disposed() { return disposed; } };
}
test('Off is exactly the original path including native flags, custom filters, transforms and event traces', () => {
  for (const options of [{}, { smoothing: false as const, nativePinch: true, prediction: false }]) {
    const baseline = new HandInput(options), input = new HandInput(options), ingress = new HandFrameIngress(input, 'native');
    const a: unknown[] = [], b: unknown[] = []; baseline.on(e => a.push(e)); input.on(e => b.push(e));
    ingress.profile.sizeFactor = .8; ingress.profile.offsetMm.x = 5;
    for (let seq = 1; seq < 20; seq++) {
      const raw = wire(seq), before = structuredClone(raw); baseline.push(prepareHandFrame(raw, ingress.profile), seq * 16);
      assert.equal(ingress.push('native', raw, seq * 16), true);
      assert.deepEqual(input.sample(seq * 16 + 8), baseline.sample(seq * 16 + 8)); assert.deepEqual(raw, before);
    }
    assert.deepEqual(a, b);
  }
});
test('On invokes once per admitted capture, freezes raw input, retains 255 hands and native evidence', () => {
  const f = fixture(); const raw = wire(1, Array.from({ length: 255 }, (_, i) => i)); const copy = structuredClone(raw);
  assert.ok(f.ingress.push('native', raw, 16)); assert.equal(f.calls.length, 1); assert.equal(f.calls[0].hands.length, 255);
  assert.ok(Object.isFrozen(f.calls[0].hands[0].keypoints[0])); assert.deepEqual(raw, copy);
  assert.equal(f.ingress.push('native', raw, 16), false); assert.equal(f.ingress.push('webxr', wire(2), 32), false); assert.equal(f.calls.length, 1);
  assert.deepEqual(f.input.sample(16)[0].observations?.confidence, raw.hands[0].scores);
});
test('source, epoch, clock, identity, geometry and Stop fence state; appearance does not', () => {
  const f = fixture();
  const push = (n: number, provider = 'core/test', epoch = 'one', at = n * 16) => f.ingress.push('native', wire(n), at, f.ingress.generation, { provider, epoch, sequence: n });
  push(1); f.ingress.profile.appearance.opacity = .4; push(2); assert.equal(f.resets.length, 0);
  push(1, 'core/test', 'two'); assert.equal(f.resets.at(-1)?.reason, 'epoch');
  push(1, 'core/other', 'two'); assert.equal(f.resets.at(-1)?.reason, 'source');
  push(2, 'core/other', 'two', 1); assert.equal(f.resets.at(-1)?.reason, 'clock');
  push(3); const changed = wire(4); changed.hands[0].handedness = 0; f.ingress.push('native', changed, 64, f.ingress.generation, { provider: 'core/test', epoch: 'one', sequence: 4 });
  assert.ok(f.resets.some(r => r.reason === 'identity'));
  f.ingress.reset(70, 'geometry'); assert.equal(f.resets.at(-1)?.reason, 'geometry');
  f.ingress.close(80); assert.equal(f.resets.at(-1)?.reason, 'stop'); assert.equal(f.disposed, 1); assert.equal(f.input.count, 0);
});
test('throws, async results, invalid output and returned overruns bypass whole current raw frame and latch after three failures', () => {
  for (const mode of ['throw', 'promise', 'invalid', 'overrun']) {
    let at = 0;
    const f = fixture(c => {
      if (mode === 'throw') throw Error('bad');
      if (mode === 'promise') return Promise.resolve(output(c)) as unknown as CorrectionCaptureOutput;
      if (mode === 'invalid') return { ...output(c), hands: [] };
      at += 3; return output(c);
    });
    if (mode === 'overrun') f.ingress.configureCorrection(f.module, {}, () => at);
    for (let seq = 1; seq <= 4; seq++) { const raw = wire(seq); assert.ok(f.ingress.push('native', raw, seq * 16)); assert.deepEqual(f.ingress.correctionStage?.raw, raw); }
    assert.equal(f.calls.length, 3); assert.equal(f.ingress.correctionState.state, 'failed'); assert.equal(f.ingress.correctionState.failures, 3);
    f.ingress.configureCorrection(f.module, {}, () => 0); f.ingress.push('native', wire(5), 80); assert.equal(f.calls.length, 4);
  }
});
test('budget exhaustion and insufficient measurements are outcomes, not callback failures; false held references fail', () => {
  for (const status of ['budget-exhausted', 'insufficient-measurements'] as const) {
    const f = fixture(c => ({ ...output(c), status })); f.ingress.push('native', wire(), 16);
    assert.equal(f.ingress.correctionState.status, status); assert.equal(f.ingress.correctionState.failures, 0);
  }
  const f = fixture(c => { const result = output(c); return { ...result, hands: result.hands.map(h => ({ ...h, provenance: h.provenance.map((p, j) => j === 8 ? { ...p, kind: 'held', heldFrom: { sequence: 0, capturePageMs: 0 } } : p) })) }; });
  f.ingress.push('native', wire(), 16); assert.equal(f.ingress.correctionState.state, 'bypassed');
});
test('reset failures retire the instance rather than retrying it per capture', () => {
  let calls = 0, disposed = 0;
  const ingress = new HandFrameIngress(new HandInput(), 'native');
  ingress.configureCorrection({ create: () => ({ process() { calls++; throw Error('bad'); }, sample() { throw Error('bad'); }, reset() { throw Error('bad reset'); }, dispose() { disposed++; } }) }, {}, () => 0);
  ingress.push('native', wire(1), 16); ingress.push('native', wire(2), 32);
  assert.equal(calls, 1); assert.equal(disposed, 1); assert.equal(ingress.correctionState.state, 'failed');
});
