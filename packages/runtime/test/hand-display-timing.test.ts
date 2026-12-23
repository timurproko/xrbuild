import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HandDrops, HandToDisplay, HAND_DROPS_WINDOW_MS } from '../src/hand-display-timing.ts';

const FRAME_MS = 1000 / 60;

// Source: the task's ask. Hand to display is Hand latency plus the wait for a page frame plus the measured draw-to-vblank
// delay, as the median over the last second.
test('Hand to display is the pose delivery, the wait for a page frame and the display lead, as a median over a second', () => {
  const timing = new HandToDisplay();
  // PC capture: poses arrive every 36 ms, 32 ms after their camera frame; the page samples every 16.7 ms.
  let nextPose = 1000;
  const waits: number[] = [];
  for (let frame = 0; frame < 90; frame++) {
    const now = 1000 + frame * FRAME_MS;
    while (nextPose <= now) { timing.posed(32, nextPose); if (nextPose + 36 > now) waits.push(now - nextPose); nextPose += 36; }
    timing.sampled(now);
  }
  const now = 1000 + 89 * FRAME_MS;
  const delivered = [...waits].sort((a, b) => a - b);
  const medianWait = delivered.length % 2 ? delivered[delivered.length >> 1] : (delivered[delivered.length / 2 - 1] + delivered[delivered.length / 2]) / 2;
  const reading = timing.medianMs(now, 11.4, 32.5);
  assert.ok(reading !== null);
  // The newest pose each frame found shows; its wait is 0 to 16.7 ms, so the median sits near 8 ms above delivery plus the lead.
  assert.ok(Math.abs(reading - (32 + 11.4 + 32.5 + 8)) < 5, `reading ${reading} (median wait of all frames ${medianWait})`);
});

test('Hand to display is unmeasured, never a guess, while the host gave no delay or no pose was sampled', () => {
  const timing = new HandToDisplay();
  timing.posed(30, 100); timing.sampled(110);
  assert.equal(timing.medianMs(110, null, 20), null, 'no page share');
  assert.equal(timing.medianMs(110, 10, null), null, 'no host delay');
  assert.equal(timing.medianMs(110, 10, 20), 30 + 10 + 10 + 20, 'one pose waited 10 ms for the frame');
  assert.equal(timing.medianMs(5000, 10, 20), null, 'a second without poses');
});

test('a pose a newer pose replaced before any page frame sampled it never counts', () => {
  const timing = new HandToDisplay();
  timing.posed(90, 100); timing.posed(30, 105); timing.sampled(110);
  assert.equal(timing.medianMs(110, 0, 0), 30 + 5);
});

// Source: the task's ask: the Dec 22 PC capture holds 44 drops in 35 s; each one a hand missing from the tracker's
// results that came back within the page's 400 ms hold.
test('Hand drops counts a hand that went missing and came back within the hold, over the last minute', () => {
  const drops = new HandDrops(400);
  let t = 0;
  const pass = (hands: number, ms = 36) => { drops.result(hands, t); t += ms; };
  for (let i = 0; i < 10; i++) pass(1);
  pass(0); pass(0); pass(0); pass(1);
  assert.equal(drops.count(t), 1, 'three passes missing, back after about 144 ms');
  for (let i = 0; i < 10; i++) pass(1);
  pass(0); pass(1);
  assert.equal(drops.count(t), 2);
  for (let i = 0; i < 20; i++) pass(0);
  pass(1);
  assert.equal(drops.count(t), 2, 'gone for 720 ms: the page let go of it, so a return is a new hand');
  pass(1); pass(0); pass(1);
  assert.equal(drops.count(t), 3);
  assert.equal(drops.count(t + HAND_DROPS_WINDOW_MS - 100), 1, 'drops older than a minute leave');
  assert.equal(drops.count(t + HAND_DROPS_WINDOW_MS + 5000), 0);
});

test('Hand drops counts each of two hands that went missing', () => {
  const drops = new HandDrops(400);
  drops.result(2, 0); drops.result(2, 36); drops.result(0, 72); drops.result(2, 108);
  assert.equal(drops.count(108), 2);
  drops.result(1, 144); drops.result(2, 180);
  assert.equal(drops.count(180), 3, 'one of two hands missing for one pass');
});
