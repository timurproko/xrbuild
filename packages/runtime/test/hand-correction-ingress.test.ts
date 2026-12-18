import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HandFrameIngress, prepareHandFrame } from '../src/hand-source.ts';
import { HandInput, restoreHandBoneLengths } from '../src/hands.ts';
import { HandMeshClient } from '../src/hand-mesh-client.ts';
import { decodeMessage, type HandsMessage } from '../src/protocol.ts';
import type { HandCorrectionModule, CorrectionCaptureInput, CorrectionCaptureOutput, CorrectionReset, CorrectionUnavailable } from '../src/hand-correction.ts';
import { handsMessage } from './fixtures.ts';

const wire = (seq = 1, ids = [1]) => decodeMessage(handsMessage(ids.map(id => ({ id })), seq * 16, seq)) as HandsMessage;
const output = (c: CorrectionCaptureInput): CorrectionCaptureOutput => ({ version: 1, token: c.token, hands: c.hands.map(h => ({ id: h.id, handedness: h.handedness, keypoints: h.keypoints,
  provenance: h.keypoints.map(() => ({ kind: 'unchanged', reason: 'observed', residualM: null })) })) });
function fixture(process: (c: CorrectionCaptureInput) => CorrectionCaptureOutput | CorrectionUnavailable = output, policy: 'pre-filter' | 'owns-smoothing' = 'pre-filter') {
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
test('reacquisition during SDK grace does not inherit the retired numeric identity track', () => {
  const f = fixture(); f.ingress.push('native', wire(1), 16);
  f.ingress.push('native', wire(2, []), 32); assert.equal(f.input.count, 1, 'existing app grace is retained');
  const replacement = wire(3); replacement.hands[0].keypoints = replacement.hands[0].keypoints.map(p => [p[0] + 1, p[1], p[2]]);
  f.ingress.push('native', replacement, 48); assert.equal(f.ingress.sample(48)[0].keypoints[0][0], 1);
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
  const cold = fixture(c => ({ version: 1, token: c.token, available: false, status: 'insufficient-measurements' }));
  for (let seq = 1; seq <= 4; seq++) cold.ingress.push('native', wire(seq), seq * 16);
  assert.equal(cold.ingress.correctionState.failures, 0); assert.equal(cold.ingress.correctionState.status, 'insufficient-measurements');
  assert.equal(cold.calls.length, 4); assert.equal(cold.ingress.correctionStage?.output, null);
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
test('held joints cannot begin computed pinch or grab and fresh evidence must complete debounce', () => {
  const f = fixture(c => ({ ...output(c), hands: output(c).hands.map(h => {
    const keypoints = h.keypoints.map(p => [...p] as [number, number, number]);
    if (c.token.sequence > 1) keypoints[8] = [...keypoints[4]];
    return { ...h, keypoints, provenance: h.provenance.map((p, j) => j === 8 && c.token.sequence > 1 ? {
      ...p, kind: c.token.sequence < 5 ? 'held' as const : 'constrained' as const,
      ...(c.token.sequence < 5 ? { heldFrom: { sequence: 1, capturePageMs: 16 } } : {}) } : p) };
  }) }));
  for (let seq = 1; seq <= 4; seq++) { f.ingress.push('native', wire(seq), seq * 16); assert.equal(f.ingress.sample(seq * 16)[0].pinching, false); }
  f.ingress.push('native', wire(5), 80); assert.equal(f.ingress.sample(80)[0].pinching, false);
  for (let i = 0; i < 10; i++) assert.equal(f.ingress.sample(80 + i)[0].pinching, false);
  f.ingress.push('native', wire(6), 96); assert.equal(f.ingress.sample(96)[0].pinching, true);
  const input = new HandInput({ nativeGrab: false }); const ingress = new HandFrameIngress(input, 'native');
  ingress.configureCorrection({ filteringPolicy: 'pre-filter', create: () => ({ process(c) {
    const result = output(c); return { ...result, hands: result.hands.map(h => ({ ...h, keypoints: h.keypoints.map((p, j) => [8, 12, 16, 20].includes(j) ? h.keypoints[9] : p),
      provenance: h.provenance.map((p, j) => [8, 12, 16, 20].includes(j) ? { ...p, kind: 'held' as const, heldFrom: { sequence: c.token.sequence, capturePageMs: c.capturePageMs } } : p) })) };
  }, sample() { throw Error('unused'); }, reset() {}, dispose() {} }) }, {}, () => 0);
  for (let seq = 1; seq < 5; seq++) { ingress.push('native', wire(seq), seq * 16); assert.equal(ingress.sample(seq * 16)[0].grabbing, false); }
});
test('native provider flags retain their meaning even with held computed dependencies', () => {
  const input = new HandInput({ nativePinch: true }), ingress = new HandFrameIngress(input, 'native');
  ingress.configureCorrection(fixture().module, {}, () => 0);
  const raw = wire(); raw.hands[0].pinch[0] = true; raw.hands[0].grabbing = true;
  ingress.push('native', raw, 16); const h = ingress.sample(16)[0]; assert.ok(h.pinching); assert.ok(h.grabbing);
});
test('owns-smoothing uses validated module prediction, not SDK axes, and sample failures latch without repeat capture callbacks', () => {
  let calls = 0, samples = 0, fail = false;
  const input = new HandInput(), ingress = new HandFrameIngress(input, 'native'); let capture: CorrectionCaptureInput;
  ingress.configureCorrection({ filteringPolicy: 'owns-smoothing', create: () => ({ process(c) { calls++; capture = c; return output(c); },
    sample(r) { samples++; if (fail) throw Error('sample'); return { ...output(capture), samplePageMs: r.samplePageMs, hands: output(capture).hands.map(h => ({ ...h, keypoints: h.keypoints.map(p => [p[0] + .02, p[1], p[2]] as [number, number, number]) })) }; }, reset() {}, dispose() {} }) }, {}, () => 0);
  ingress.push('native', wire(), 16); const a = ingress.sample(24)[0]; assert.equal(a.keypoints[0][0], wire().hands[0].keypoints[0][0] + .02); assert.equal(a.lastSeen, 16);
  assert.deepEqual(a.tip, a.keypoints[8]); assert.equal(calls, 1);
  fail = true;
  for (let seq = 2; seq <= 4; seq++) {
    ingress.push('native', wire(seq), seq * 16); const raw = ingress.sample(seq * 16)[0]; assert.deepEqual(raw.rawKeypoints, wire(seq).hands[0].keypoints);
    const old = samples; ingress.sample(seq * 16 + 1); assert.equal(samples, old);
  }
  assert.equal(ingress.correctionState.state, 'failed'); ingress.push('native', wire(5), 80); assert.equal(calls, 4);
});
test('pre-filter retains SDK smoothing/prediction and restores every final length including scaled degenerate directions', () => {
  const f = fixture(); f.ingress.profile.sizeFactor = .7;
  let last: HandsMessage = wire();
  for (let seq = 1; seq <= 8; seq++) {
    last = wire(seq); const angle = seq * .3;
    last.hands[0].keypoints = last.hands[0].keypoints.map(p => [p[0] * Math.cos(angle) - p[1] * Math.sin(angle) + seq * .03, p[0] * Math.sin(angle) + p[1] * Math.cos(angle), p[2]]);
    f.ingress.push('native', last, seq * 16);
    const reference = prepareHandFrame(last, f.ingress.profile).hands[0].keypoints, sampled = f.ingress.sample(seq * 16 + 8)[0];
    for (let j = 1; j < 21; j++) { const parent = j % 4 === 1 ? 0 : j - 1;
      const length = (k: typeof reference) => Math.hypot(...k[j].map((v, a) => v - k[parent][a]));
      assert.ok(Math.abs(length(sampled.keypoints) - length(reference)) < 1e-12);
    }
    assert.deepEqual(sampled.tip, sampled.keypoints[8]);
  }
  assert.notDeepEqual(f.ingress.sample(136)[0].keypoints[0], prepareHandFrame(last, f.ingress.profile).hands[0].keypoints[0]);
  const reference = last.hands[0].keypoints, restored = restoreHandBoneLengths(reference.map(() => [0, 0, 0]), reference);
  assert.ok(restored.flat().every(Number.isFinite)); assert.deepEqual(restored[0], [0, 0, 0]);
});
test('comparison snapshots are immutable capture pairs with the same transform and retire on bypass, staleness and reset', () => {
  let fail = false;
  const f = fixture(c => { if (fail) throw Error('failed'); const out = output(c); return { ...out, hands: out.hands.map(h => ({ ...h,
    keypoints: h.keypoints.map((p, j) => j === 8 ? [p[0] + .01, p[1], p[2]] : p), provenance: h.provenance.map((p, j) => j === 8 ? { ...p, kind: 'constrained' as const } : p) })) } as CorrectionCaptureOutput; });
  f.ingress.profile.sizeFactor = .8; f.ingress.profile.offsetMm.x = 20;
  f.ingress.push('native', wire(), 16); const before = f.ingress.sample(16), pair = f.ingress.comparison(16)!;
  assert.ok(Object.isFrozen(pair.hands[0].rawAdjustedKeypoints[0])); assert.equal(pair.token.sequence, 1);
  assert.equal(pair.hands[0].providerKeypoints[8][0], wire().hands[0].keypoints[8][0]);
  assert.ok(Math.abs(pair.hands[0].correctedAdjustedKeypoints[8][0] - pair.hands[0].rawAdjustedKeypoints[8][0] - .008) < 1e-12);
  assert.deepEqual(f.ingress.sample(16), before, 'reading a pair cannot change input or gestures');
  assert.equal(f.ingress.comparison(500), null);
  fail = true; f.ingress.push('native', wire(2), 32); assert.equal(f.ingress.comparison(32), null);
  fail = false; f.ingress.push('native', wire(3), 48); assert.equal(f.ingress.comparison(48)!.token.sequence, 3);
  f.ingress.reset(50, 'geometry'); assert.equal(f.ingress.comparison(50), null);
  f.ingress.configureCorrection(null); assert.equal(f.ingress.comparison(50), null);
});
test('optional mesh receives the final corrected sample, never the raw comparison branch', async () => {
  const f = fixture(c => ({ ...output(c), hands: output(c).hands.map(h => ({ ...h, keypoints: h.keypoints.map((p, j) => j === 8 ? [p[0] + .02, p[1], p[2]] : p),
    provenance: h.provenance.map((p, j) => j === 8 ? { ...p, kind: 'constrained' as const } : p) })) } as CorrectionCaptureOutput));
  f.ingress.push('native', wire(), 16); const frames: any[] = [];
  const client = new HandMeshClient({ version: 1, url: 'http://127.0.0.1:1', token: 'a'.repeat(64) }, (async (url, init) => {
    if (String(url).endsWith('/frame')) frames.push(JSON.parse(String(init?.body)));
    return new Response(null, { status: 204 });
  }) as typeof fetch, () => 16);
  try {
    await new Promise(setImmediate); const hands = f.ingress.sample(16); client.update(hands, 16, f.ingress.generation); await new Promise(setImmediate);
    const pair = f.ingress.comparison(16)!; client.update(f.ingress.sample(16), 16, f.ingress.generation); await new Promise(setImmediate);
    assert.equal(frames.length, 2);
    assert.deepEqual(frames[0].hands[0].keypoints, hands[0].keypoints); assert.deepEqual(frames[1].hands[0].keypoints, hands[0].keypoints);
    assert.notDeepEqual(frames[0].hands[0].keypoints, pair.hands[0].rawAdjustedKeypoints);
  } finally { client.close(); f.ingress.close(16); }
});
test('SDK expiry retires learned identity state on sampling and before the next admitted capture', () => {
  for (const sampleDuringGap of [true, false]) {
    let learned = 0; const resets: CorrectionReset[] = [];
    const input = new HandInput(), ingress = new HandFrameIngress(input, 'native');
    ingress.configureCorrection({ filteringPolicy: 'pre-filter', create: () => ({ process(c) { learned++; return output(c); }, sample() { throw Error('unused'); },
      reset(c) { learned = 0; resets.push(c); }, dispose() {} }) }, {}, () => 0);
    ingress.push('native', wire(1), 16); ingress.push('native', wire(2), 32); assert.equal(learned, 2);
    if (sampleDuringGap) { assert.deepEqual(ingress.sample(500), []); assert.equal(input.count, 0); assert.equal(learned, 0); }
    else {
      assert.equal(ingress.push('native', wire(2), 516), false, 'duplicate admission must not expire a live track');
      assert.equal(input.count, 1); assert.equal(learned, 2); assert.equal(resets.length, 0);
    }
    assert.ok(ingress.push('native', wire(3), 516)); assert.equal(learned, 1);
    assert.equal(resets.length, 1); assert.equal(resets[0].reason, 'identity'); assert.equal(resets[0].handId, 1);
    assert.equal(ingress.sample(516).length, 1); ingress.close(516);
  }
});
test('backwards capture clocks immediately release old gesture/filter tracks and fence comparison output', () => {
  const f = fixture(); let boundaries = 0; const events: string[] = [];
  f.ingress.onReset = () => boundaries++; f.input.on(e => events.push(e.type));
  const push = (seq: number, at: number) => { const raw = wire(seq); raw.hands[0].keypoints[8] = [...raw.hands[0].keypoints[4]]; return f.ingress.push('native', raw, at); };
  push(1, 100); push(2, 116); assert.ok(f.ingress.sample(116)[0].pinching);
  const before = boundaries, generation = f.ingress.generation;
  assert.equal(push(3, 80), false); assert.equal(f.resets.at(-1)?.reason, 'clock');
  assert.equal(boundaries, before + 1); assert.equal(f.ingress.generation, generation + 1);
  assert.equal(f.input.count, 0); assert.deepEqual(f.ingress.sample(120), []); assert.equal(f.ingress.comparison(120), null);
  assert.equal(events.filter(e => e === 'pinchend').length, 1);
  f.ingress.close(120);
});

// Intent: sliders redraw the yellow skeleton without resetting hands (captain: adjust live and see results in the viewport).
test('new setting values reach a module that can configure itself without a reset or a new stage', () => {
  const applied: unknown[] = [], f = fixture();
  const module: HandCorrectionModule = { filteringPolicy: 'owns-smoothing', create: () => ({ process: output, sample() { throw Error('unused'); }, reset() {}, dispose() {},
    configure(settings) { applied.push(settings); } }) };
  f.ingress.configureCorrection(module, { predictionMs: 50 }, () => 0, 1);
  f.ingress.push('native', wire(1), 16);
  const stage = f.ingress.correctionStage, generation = f.ingress.generation;
  f.ingress.configureCorrection(module, { predictionMs: 10 }, () => 0, 1);
  assert.deepEqual(applied, [{ predictionMs: 10 }]);
  assert.equal(f.ingress.correctionStage, stage); assert.equal(f.ingress.generation, generation);
  f.ingress.configureCorrection(module, { predictionMs: 10 }, () => 0, 2);
  assert.notEqual(f.ingress.correctionStage, stage);
});
