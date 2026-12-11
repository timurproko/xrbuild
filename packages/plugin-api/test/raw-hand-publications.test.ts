import test from 'node:test';
import assert from 'node:assert/strict';
import { PLUGIN_API_VERSION, RAW_HAND_PUBLICATIONS_VERSION, RAW_HAND_PUBLICATION_FORMAT, RAW_HAND_PUBLICATION_LIMITS, validRawHandPublication, type RawPublication } from '../index.ts';
function observation(count = 0): RawPublication {
  const nativeHands = Buffer.alloc(count * 456);
  const vec = (): [number, number, number] => [0, 0, 0];
  const hands = Array.from({ length: count }, (_, id) => { nativeHands.writeInt32LE(id, id * 456); nativeHands.writeInt8(-1, id * 456 + 4); nativeHands.writeUInt16LE(123, id * 456 + 10); return { id, handedness: -1, grabbing: false, pinch: [false, false, false, false] as [boolean, boolean, boolean, boolean], keypoints: Array.from({ length: 21 }, vec), scores: Array(21).fill(0), pinchPositions: Array.from({ length: 4 }, vec), grabPosition: vec(), palm: Array.from({ length: 4 }, vec) as [[number, number, number], [number, number, number], [number, number, number], [number, number, number]] }; });
  return { version: 1, kind: 'publication', sourceId: 'source', sourceEpoch: 'source-epoch', observationEpoch: 'observation-epoch', targetId: 'target', sessionId: 'session', owner: 'workspace:tracker', provider: 'tracker', sequence: 2, captureTimeMs: 100, publishTimeMs: 101, frameSize: 32, nativeHands, frame: { type: 2, version: 2, seq: 1, hostTimeMs: 101, captureTimeMs: 100, trackingHz: 60, capabilities: { pinch: false, grab: false, palm: false }, hands } };
}
test('additive version-one raw capability declares original unadjusted space, clocks and finite limits', () => {
  assert.equal(PLUGIN_API_VERSION, 1); assert.equal(RAW_HAND_PUBLICATIONS_VERSION, 1);
  assert.deepEqual(RAW_HAND_PUBLICATION_FORMAT, { frameSpace: 'panel-metres', axes: 'x-right,y-up,z-viewer', processing: 'provider-published', globalAdjustmentsApplied: false, clockDomain: 'windows-qpc-ms' });
  assert.equal(Object.isFrozen(RAW_HAND_PUBLICATION_FORMAT), true); assert.equal(Object.isFrozen(RAW_HAND_PUBLICATION_LIMITS), true);
  assert.equal(RAW_HAND_PUBLICATION_LIMITS.hands, 255); assert.equal(RAW_HAND_PUBLICATION_LIMITS.freshnessMs, 250); assert.equal(RAW_HAND_PUBLICATION_LIMITS.records, 64);
});
test('publication validator retains 0–255 hands, native reserved bytes, original clocks and separate counters', () => {
  for (const count of [0, 1, 2, 255]) { const p = observation(count); assert.equal(validRawHandPublication(p), true); if (count) assert.equal(p.nativeHands[10], 123); assert.equal(p.sequence, 2); assert.equal(p.frame.seq, 1); }
  const signed = observation(1); Buffer.from(signed.nativeHands.buffer).writeFloatLE(-0, 12); signed.frame.hands[0].keypoints[0][0] = -0;
  assert.equal(validRawHandPublication(signed), true); signed.frame.hands[0].keypoints[0][0] = 0; assert.equal(validRawHandPublication(signed), false, 'decoded convenience cannot replace native signed zero');
});
test('malformed clocks, counts, flags, confidences and changed decoded fields are not intact raw evidence', () => {
  const p = observation(1); assert.equal(validRawHandPublication({ ...p, captureTimeMs: 102 }), false); assert.equal(validRawHandPublication({ ...p, sequence: 0 }), false); assert.equal(validRawHandPublication({ ...p, owner: '' }), false);
  for (const edit of [(b: Buffer) => { b[5] = 128; }, (b: Buffer) => { b[6] = 2; }, (b: Buffer) => { b.writeFloatLE(2, 24); }, (b: Buffer) => { b.writeFloatLE(NaN, 348); }]) { const next = observation(1); edit(next.nativeHands as Buffer); assert.equal(validRawHandPublication(next), false); }
  p.frame.hands[0].id = 99; assert.equal(validRawHandPublication(p), false);
  assert.equal(validRawHandPublication({ ...observation(), nativeHands: Buffer.alloc(256 * 456) }), false);
});
