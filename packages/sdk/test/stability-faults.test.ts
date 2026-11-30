import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeMessage, type HandsMessage } from '../src/protocol.ts';
import { handsMessage, openHand } from './fixtures.ts';
import { BUILTIN_VARIANTS, distance, replayVariant } from './stability.ts';
import { FAULT_SETTINGS, faultRecovery, faultSchedules, injectFault, type ScheduledFault } from './stability-faults.ts';

const frames = (count = 100): HandsMessage[] => Array.from({ length: count }, (_, i) =>
  decodeMessage(handsMessage([{ id: 1, keypoints: openHand([i * 0.0001, 0, 0.2]) }], 1000 + i * 16)) as HandsMessage);
const raw = BUILTIN_VARIANTS[0];
const scheduled = (data: HandsMessage[], seed = 12345) => faultSchedules(data, seed).filter((s): s is ScheduledFault => s.status === 'scheduled');

test('fault schedules are seeded, cover all kinds/durations and never mutate input', () => {
  const data = frames(), before = structuredClone(data), a = scheduled(data);
  assert.equal(a.length, 13);
  assert.deepEqual(faultSchedules(data), faultSchedules(data));
  assert.notDeepEqual(a, scheduled(data, 12346));
  assert.deepEqual(new Set(a.map((x) => x.kind)), new Set(['fingertip', 'joint-drop', 'zero-score-garbage', 'whole-finger', 'whole-hand']));
  assert.deepEqual(a.filter((x) => x.kind === 'fingertip').map((x) => x.duration), [1, 2, 3]);
  assert.deepEqual(a.filter((x) => x.kind === 'joint-drop').map((x) => x.duration), [1, 3, 10]);
  for (const event of a) {
    const bad = injectFault(data, event);
    assert.equal(event.endFrame - event.startFrame + 1, event.duration);
    assert.ok(event.startMs - data[0].captureTimeMs >= 100);
    assert.ok(data.at(-1)!.captureTimeMs - event.clearMs >= 530);
    const expectedMagnitude = event.kind === 'joint-drop' ? 0 : event.kind === 'zero-score-garbage' ? 2 : 0.08;
    assert.ok(Math.abs(Math.hypot(...event.offset) - expectedMagnitude) < 1e-12);
    for (let i = 0; i < data.length; i++) for (let j = 0; j < 21; j++) {
      const changed = i >= event.startFrame && i <= event.endFrame && event.joints.includes(j);
      assert.ok(Math.abs(distance(data[i].hands[0].keypoints[j], bad[i].hands[0].keypoints[j]) - (changed ? expectedMagnitude : 0)) < 1e-12);
      assert.equal(bad[i].hands[0].scores[j], changed && ['joint-drop', 'zero-score-garbage'].includes(event.kind) ? 0 : data[i].hands[0].scores[j]);
    }
  }
  assert.deepEqual(data, before);
});

test('short or unsupported tracks explicitly skip; custom dropout duration is retained', () => {
  const short = faultSchedules(frames(4));
  assert.ok(short.every((x) => x.status === 'skipped'));
  const data = frames(); data.forEach((f) => f.hands[0].scores.fill(0));
  assert.ok(faultSchedules(data).every((x) => x.status === 'skipped'));
  const custom = faultSchedules(frames(), 9, [7]);
  assert.deepEqual(custom.filter((x) => x.kind === 'joint-drop').map((x) => x.duration), [7]);
});

test('raw recovery is immediate and scores untouched clean reference, including zero-score garbage', () => {
  const data = frames(), reference = replayVariant(data, raw);
  for (const event of scheduled(data)) {
    const bad = replayVariant(injectFault(data, event), raw);
    const result = faultRecovery(reference, reference, bad, event);
    assert.deepEqual(result.recovery, { status: 'recovered', ms: 0 });
    assert.ok(result.during.affected.samples > 0);
    if (event.kind === 'joint-drop') assert.equal(result.during.excess.peak, 0);
    else assert.ok(result.during.excess.peak! >= (event.kind === 'zero-score-garbage' ? 1.999 : 0.0799));
    assert.ok(result.after.excess.peak! < 1e-12);
  }
});

test('clean identity run has zero fault excess; SDK smoothing can leave post-fault error', () => {
  const data = frames(), reference = replayVariant(data, raw), event = scheduled(data)[0];
  const clean = replayVariant(data, BUILTIN_VARIANTS[1]);
  const identity = faultRecovery(reference, clean, clean, event);
  assert.equal(identity.during.excess.peak, 0); assert.equal(identity.after.excess.peak, 0);
  const bad = replayVariant(injectFault(data, event), BUILTIN_VARIANTS[1]);
  assert.ok(faultRecovery(reference, clean, bad, event).after.excess.peak! > 0);
});

test('persistent corruption is unrecovered; missing output cannot be successful recovery', () => {
  const data = frames(), reference = replayVariant(data, raw), event = scheduled(data)[0];
  const persistent = structuredClone(reference);
  for (let i = event.startFrame; i < persistent.length; i++) persistent[i].hands[0].keypoints[event.joints[0]][0] += 0.01;
  assert.deepEqual(faultRecovery(reference, reference, persistent, event).recovery, { status: 'unrecovered', ms: null });
  const missing = reference.map((f) => ({ t: f.t, hands: [] }));
  const result = faultRecovery(reference, reference, missing, event);
  assert.equal(result.recovery.status, 'unrecovered');
  assert.ok(result.after.missingJointSamples > 0); assert.equal(result.after.all.rms, null);
  assert.equal(faultRecovery(reference.slice(0, event.clearFrame + 2), reference, persistent, event).recovery.status, 'censored');
});

test('recovery needs three consecutive good samples and respects tolerance', () => {
  const data = frames(), reference = replayVariant(data, raw), event = scheduled(data)[0];
  const bad = structuredClone(reference);
  for (let i = event.clearFrame; i < bad.length; i++) {
    if (i % 3 === 0) bad[i].hands[0].keypoints[event.joints[0]][0] += FAULT_SETTINGS.recoveryToleranceM * 2;
  }
  assert.equal(faultRecovery(reference, reference, bad, event).recovery.status, 'unrecovered');
  bad[event.clearFrame].hands = [];
  assert.equal(faultRecovery(reference, reference, bad, event).recovery.status, 'unrecovered');
});
