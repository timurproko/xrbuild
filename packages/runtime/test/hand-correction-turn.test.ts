// Intent: a change that keeps a resting hand steadier must not make a turning hand or a curling finger trail the real one (review of the corrective skeleton filter; a fade of the finger look-ahead that did, see hand-correction-results.md).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HandFrameIngress } from '../src/hand-source.ts';
import { HandInput, KP } from '../src/hands.ts';
import pose from '../src/hand-correction-pose.ts';
import { decodeMessage, type HandsMessage, type Vec3 } from '../src/protocol.ts';
import { handsMessage, openHand } from './fixtures.ts';
const LEAD_MS = 69, HAND = openHand([0, 0, 0.15]);
type Move = (rad: number) => Vec3[];
const turn: Move = th => HAND.map(p => { const x = p[0] - HAND[0][0], y = p[1] - HAND[0][1]; return [HAND[0][0] + x * Math.cos(th) - y * Math.sin(th), HAND[0][1] + x * Math.sin(th) + y * Math.cos(th), p[2]] as Vec3; });
const curl: Move = th => HAND.map((p, j) => { if (j < 6 || j > 8) return p; const m = HAND[5], y = p[1] - m[1], z = p[2] - m[2]; return [p[0], m[1] + y * Math.cos(th) - z * Math.sin(th), m[2] + y * Math.sin(th) + z * Math.cos(th)] as Vec3; });
function run(move: Move, omega: number, fps: number, delayMs: number): number[] {
  let clock = 0;
  const ingress = new HandFrameIngress(new HandInput(), 'native', () => clock);
  ingress.configureCorrectionLayers([{ module: pose }], () => clock);
  ingress.displayLeadMs = LEAD_MS;
  const start = 1000, interval = 1000 / fps; let capture = start;
  for (let i = 0; i < 40; i++) {
    capture = start + i * interval; clock = capture + delayMs;
    ingress.push('native', decodeMessage(handsMessage([{ id: 1, keypoints: move(omega * (capture - start) / 1000) }], capture, i + 1, fps)) as HandsMessage, capture);
  }
  return [0, interval / 2, interval - 1].map(ms => {
    const shown = capture + delayMs + ms + LEAD_MS; clock = shown - LEAD_MS;
    const d = ingress.sample(shown)[0].keypoints[KP.INDEX_TIP], t = move(omega * (shown - start) / 1000)[KP.INDEX_TIP];
    return Math.hypot(d[0] - t[0], d[1] - t[1], d[2] - t[2]) * 1000;
  });
}
// Drawn index tip minus the real one, mm, at the panel, over a pose interval at the display lead's 69 ms. Bounds are the measured trail plus a tenth.
test('Smoothing draws the index tip of a hand turning at 3 and 6 rad/s as near as the estimator draws it today, at 30 and 26 fps', () => {
  for (const [omega, bound] of [[3, 37], [6, 32]]) for (const [fps, delay] of [[30, 40], [26, 61]]) {
    const worst = Math.max(...run(turn, omega, fps, delay));
    assert.ok(worst <= bound, `${omega} rad/s at ${fps} fps: ${worst.toFixed(1)} mm from the real tip`);
  }
});
test('Smoothing draws the index tip of a finger curling at 5 rad/s within 3 mm of the real one at 30 and 26 fps', () => {
  for (const [fps, delay] of [[30, 40], [26, 61]]) {
    const worst = Math.max(...run(curl, 5, fps, delay));
    assert.ok(worst <= 3, `${fps} fps: ${worst.toFixed(1)} mm from the real tip`);
  }
});
