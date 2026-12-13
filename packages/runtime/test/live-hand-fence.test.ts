import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveHandFence } from '../src/live-hand-fence.ts';
test('muted frames update only the watermark; release rejects stale sequence/capture, uncertainty, old/future and reconnect seeds', () => {
  let now = 1000; const f = new LiveHandFence(() => now);
  assert.equal(f.admit(1, 0, 0), true); // no replay: original live admission is untouched
  f.mute(); assert.equal(f.admit(10, now, 0), false); f.release(false);
  now = 1100;
  for (const [seq, capture, uncertainty] of [[10,1050,0],[11,1000,0],[12,1010,10],[13,800,0],[14,1101,0],[15,1050,NaN],[16,NaN,0],[17,1050,-1]]) {
    assert.equal(f.admit(seq, capture, uncertainty), false); assert.equal(f.awaiting, true);
  }
  assert.equal(f.admit(18, 1050, 1), true); assert.equal(f.awaiting, false);
});
test('paused release drains; only a capture and sequence after Resume can return live', () => {
  let now = 1000; const f = new LiveHandFence(() => now); f.mute(); f.admit(4,1000,0); f.release(true);
  now = 1100; assert.equal(f.admit(5,1090,0), false);
  f.setPaused(false); now = 1200;
  assert.equal(f.admit(5,1150,0), false); assert.equal(f.admit(6,1100,0), false);
  assert.equal(f.admit(7,1150,0), true);
});
