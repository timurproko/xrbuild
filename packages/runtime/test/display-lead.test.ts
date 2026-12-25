import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DisplayLead, DEFAULT_DISPLAY_LEAD_MS, MAX_DISPLAY_LEAD_MS, SCAN_OUT_MS, handSampleTarget, type DisplayTiming } from '../src/display-lead.ts';

const FRAME_MS = 1000 / 60;

/**
 * A page drawing at 60 fps for `frames` frames: each draw samples at `s`, ends `drawMs` later, and the host copies the frame
 * `paintMs` after the draw ended, so a copy of the previous frame also lands `paintMs - FRAME_MS` after it when that is
 * positive. The host reports each copy, `copyToVblankMs` and the newest DISPLAY_COPIES copies in its message.
 */
function run(lead: DisplayLead, o: { frames?: number; drawMs: number; paintMs: number; copyToVblankMs: number; hostSamples?: number; hostFrames?: boolean; deliverEvery?: number }): void {
  const copies: number[] = [];
  let message = 0;
  for (let i = 0; i < (o.frames ?? 120); i++) {
    const s = 1000 + i * FRAME_MS, end = s + o.drawMs;
    lead.drawn(s, end);
    copies.unshift(end + o.paintMs);
    copies.splice(4);
    // The host publishes once per frame; a page that reads its channel late gets only the newest message.
    if (++message % (o.deliverEvery ?? 1) === 0) {
      const timing: DisplayTiming = { copyToVblankMs: o.copyToVblankMs, samples: o.hostSamples ?? Math.min(i + 1, 64), hostFrames: !!o.hostFrames, copiesPageMs: [...copies].filter(c => c <= end + FRAME_MS) };
      lead.display(timing);
    }
  }
}

test('without a measuring host the lead is the fallback: 8 ms, or the app\'s own value', () => {
  const lead = new DisplayLead();
  assert.equal(lead.ms, DEFAULT_DISPLAY_LEAD_MS);
  assert.equal(lead.measured, false);
  for (let i = 0; i < 100; i++) lead.drawn(1000 + i * FRAME_MS, 1005 + i * FRAME_MS);
  assert.equal(lead.ms, 8, 'draws alone measure nothing');
  assert.equal(new DisplayLead(20).ms, 20);
});

test('PC timing at the browser\'s timer: the page share is draw time plus one compositor frame, and the lead adds the host delay and scan-out', () => {
  // On the PC: sample to draw end 5.4 ms, draw end to paint 22.5 ms, copy to vblank 32.7 ms.
  const lead = new DisplayLead();
  run(lead, { drawMs: 5.4, paintMs: 22.5, copyToVblankMs: 32.7 });
  assert.ok(lead.measured);
  assert.ok(Math.abs(lead.pageShareMs! - 27.9) < 0.01, `share ${lead.pageShareMs}`);
  assert.equal(lead.copyToVblankMs, 32.7);
  assert.ok(Math.abs(lead.ms - (27.9 + 32.7 + SCAN_OUT_MS)) < 0.01, `lead ${lead.ms}`);
});

test('the copy right after a draw still shows the previous draw at the browser\'s timer, so it is never taken as this draw\'s', () => {
  // The previous draw's copy lands 5.8 ms after this draw ended (22.5 - 16.7); taking it would measure 11.2 ms, not 27.9.
  const lead = new DisplayLead();
  run(lead, { drawMs: 5.4, paintMs: 22.5, copyToVblankMs: 32.7, frames: 200 });
  assert.ok(lead.pageShareMs! > 27);
});

test('frames the host starts are copied as soon as they are drawn', () => {
  const lead = new DisplayLead();
  run(lead, { drawMs: 4, paintMs: 3, copyToVblankMs: 20, hostFrames: true });
  assert.ok(Math.abs(lead.pageShareMs! - 7) < 0.01, `share ${lead.pageShareMs}`);
  assert.ok(Math.abs(lead.ms - 35) < 0.01);
});

test('a page that reads every second message still matches every draw: each message carries the newest four copies', () => {
  const every = new DisplayLead(), half = new DisplayLead();
  run(every, { drawMs: 5.4, paintMs: 22.5, copyToVblankMs: 32.7 });
  run(half, { drawMs: 5.4, paintMs: 22.5, copyToVblankMs: 32.7, deliverEvery: 2 });
  assert.equal(half.pageShareMs, every.pageShareMs);
});

test('the lead stays at the fallback until the host measured enough frames, and is clamped', () => {
  const unmeasured = new DisplayLead();
  run(unmeasured, { drawMs: 5, paintMs: 20, copyToVblankMs: 30, hostSamples: 7 });
  assert.ok(unmeasured.pageShareMs !== null);
  assert.equal(unmeasured.copyToVblankMs, null);
  assert.equal(unmeasured.ms, 8);
  const huge = new DisplayLead();
  run(huge, { drawMs: 5, paintMs: 20, copyToVblankMs: 400 });
  assert.equal(huge.ms, MAX_DISPLAY_LEAD_MS);
});

test('a draw whose copy comes more than 200 ms later is not counted', () => {
  const lead = new DisplayLead();
  for (let i = 0; i < 20; i++) lead.drawn(1000 + i * FRAME_MS, 1004 + i * FRAME_MS);
  lead.display({ copyToVblankMs: 30, samples: 64, hostFrames: false, copiesPageMs: [2000, 1990, 1980, 1970] });
  assert.equal(lead.pageShareMs, null);
  assert.equal(lead.ms, 8);
});

// Intent: the captain's jitter report. With no correction stage a live hand is sampled at the draw time with the default
// lead, as the Hands view does; a correction stage keeps the display time and the measured lead.
test('a live hand is sampled at the draw time without a correction stage and at the display time with one', () => {
  assert.deepEqual(handSampleTarget(5000, 68.6, false), { targetMs: 5000, leadMs: DEFAULT_DISPLAY_LEAD_MS });
  assert.deepEqual(handSampleTarget(5000, 68.6, true), { targetMs: 5068.6, leadMs: 68.6 });
});
