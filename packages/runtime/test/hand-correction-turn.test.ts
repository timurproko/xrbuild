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
// Drawn index tip minus the real one, mm, at the panel, over a pose interval at the display lead's 69 ms. The bounds are the worst trail the default
// branch's Smoothing (the line-by-line extrapolation this one replaces) shows on the same drive: 39.4 and 45.6 mm at 3 rad/s, 59.1 and 73.0 mm at 6 rad/s
// (30 and 26 fps; evidence turn-probe-default-branch.txt). A change that trails more than the filter it replaces is a regression.
test('Smoothing draws the index tip of a hand turning at 3 and 6 rad/s no further from the real one than the default branch did, at 30 and 26 fps', () => {
  const bounds: Record<string, number> = { '3/30': 39.4, '3/26': 45.6, '6/30': 59.1, '6/26': 73.0 };
  for (const [omega, fps, delay] of [[3, 30, 40], [3, 26, 61], [6, 30, 40], [6, 26, 61]]) {
    const worst = Math.max(...run(turn, omega, fps, delay));
    assert.ok(worst <= bounds[`${omega}/${fps}`], `${omega} rad/s at ${fps} fps: ${worst.toFixed(1)} mm from the real tip`);
  }
});
// The default branch trails a finger curling at 5 rad/s by 41 and 48 mm; a finger follows its tracker closely, and an estimator that holds it back is a loss the user sees.
test('Smoothing draws the index tip of a finger curling at 5 rad/s within 3 mm of the real one at 30 and 26 fps', () => {
  for (const [fps, delay] of [[30, 40], [26, 61]]) {
    const worst = Math.max(...run(curl, 5, fps, delay));
    assert.ok(worst <= 3, `${fps} fps: ${worst.toFixed(1)} mm from the real tip`);
  }
});
