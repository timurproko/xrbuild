// A fast hand keeps moving between tracker poses at tracking 26 to 32 fps (XR2-332 part hand-gap-prediction).
// The rig recording is resampled to the tracking fps a busy GPU leaves, each pose arrives `delayMs` after its camera
// frame, and the page draws at 60 fps, as Xrb does (push on arrival, sample 8 ms ahead of the draw).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { HandInput, KP, type HandInputOptions } from '../src/hands.ts';
import { decodeMessage, type HandsMessage, type Vec3 } from '../src/protocol.ts';
import { handsMessage, openHand } from './fixtures.ts';
import { readHandsRecording } from './recording.ts';

const RECORDING = readHandsRecording(fileURLToPath(new URL('./data/rig-2026-10-08.hands', import.meta.url)));
const DRAW_MS = 1000 / 60, AHEAD_MS = 8;
const lerp = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The recording as a tracker running at `fps` would have captured it: poses interpolated at a fixed interval, none across a gap over 50 ms. */
function resample(frames: HandsMessage[], fps: number): HandsMessage[] {
  const out: HandsMessage[] = [];
  let i = 0;
  const start = frames[0].captureTimeMs, end = frames[frames.length - 1].captureTimeMs;
  for (let t = start; t < end; t += 1000 / fps) {
    while (frames[i + 1].captureTimeMs <= t) i++;
    const a = frames[i], b = frames[i + 1];
    if (b.captureTimeMs - a.captureTimeMs > 50) continue;
    const k = (t - a.captureTimeMs) / (b.captureTimeMs - a.captureTimeMs);
    const hands = a.hands.flatMap(h => {
      const next = b.hands.find(n => n.id === h.id);
      return next ? [{ ...h, keypoints: h.keypoints.map((p, j) => lerp(p, next.keypoints[j], k)) }] : [];
    });
    out.push({ ...a, captureTimeMs: t, hands });
  }
  return out;
}

/**
 * `moving`: the newest three poses of the hand came in a row and the wrist went the same way over both steps, each faster
 * than 0.4 m/s. Only then is there a velocity to predict with: the first poses after a tracking gap have none, and a
 * reversal is a stop the window velocity ends the prediction at on purpose.
 */
interface Shown { t: number; wrist: Vec3; coasting: boolean; moving: boolean }

/** Pushes each pose when it arrives and draws at 60 fps; returns the wrist of hand `id` at every draw that shows it. */
function play(poses: HandsMessage[], delayMs: number, id: number, options: HandInputOptions = {}, end = Infinity): Shown[] {
  const input = new HandInput(options);
  const shown: Shown[] = [];
  let next = 0, run = 0, wrists: Vec3[] = [];
  const interval = poses[1].captureTimeMs - poses[0].captureTimeMs;
  for (let draw = poses[0].captureTimeMs + delayMs; draw < Math.min(end, poses[poses.length - 1].captureTimeMs); draw += DRAW_MS) {
    while (next < poses.length && poses[next].captureTimeMs + delayMs <= draw) {
      const pose = poses[next], previous = poses[next - 1];
      run = pose.hands.some(h => h.id === id) && previous && pose.captureTimeMs - previous.captureTimeMs < 1.5 * poses[1].captureTimeMs - 1.5 * poses[0].captureTimeMs ? run + 1 : pose.hands.some(h => h.id === id) ? 1 : 0;
      const own = pose.hands.find(h => h.id === id);
      if (own) wrists = [...wrists.slice(-2), own.keypoints[KP.WRIST]]; else wrists = [];
      input.push(pose, pose.captureTimeMs, undefined, undefined, pose.captureTimeMs + delayMs); next++;
    }
    const hand = input.sample(draw + AHEAD_MS).find(h => h.id === id);
    if (hand) shown.push({ t: draw + AHEAD_MS, wrist: hand.keypoints[KP.WRIST], coasting: hand.coasting, moving: run >= 3 && movingAhead(wrists, interval) });
  }
  return shown;
}

function movingAhead(wrists: Vec3[], intervalMs: number, minSpeed = 0.4): boolean {
  if (wrists.length < 3) return false;
  const [a, b, c] = wrists, speed = (p: Vec3, q: Vec3) => dist(p, q) / (intervalMs / 1000);
  const along = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) + (b[2] - a[2]) * (c[2] - b[2]);
  return speed(a, b) > minSpeed && speed(b, c) > minSpeed && along > 0;
}

/** Draws while the wrist moves (see `Shown.moving`) that show it where the previous draw did, within 0.2 mm. */
function repeatedDraws(shown: Shown[]): { fast: number; repeated: number } {
  let fast = 0, repeated = 0;
  for (let i = 1; i < shown.length; i++) {
    if (!shown[i].moving || shown[i].coasting || shown[i].t - shown[i - 1].t > 25) continue;
    fast++;
    if (dist(shown[i].wrist, shown[i - 1].wrist) < 0.0002) repeated++;
  }
  return { fast, repeated };
}

const HAND_ID = RECORDING.find(f => f.hands.length)!.hands[0].id;

test('tracking 30 fps, pose 50 ms late: the wrist never repeats while it moves faster than 0.4 m/s', () => {
  const poses = resample(RECORDING, 30);
  const m = repeatedDraws(play(poses, 50, HAND_ID));
  console.log(`30 fps: ${m.fast} fast draws, ${m.repeated} repeated`);
  assert.ok(m.fast > 30, `the recording has fast motion: ${m.fast}`);
  assert.equal(m.repeated, 0);
});

test('tracking 26 fps, pose 61 ms late: the wrist never repeats while it moves faster than 0.4 m/s', () => {
  const m = repeatedDraws(play(resample(RECORDING, 26), 61, HAND_ID));
  console.log(`26 fps: ${m.fast} fast draws, ${m.repeated} repeated`);
  assert.equal(m.repeated, 0);
});

test('tracking 60 fps: knowing the measured delay changes the drawn wrist by under 1 mm', () => {
  const poses = resample(RECORDING, 60);
  const measured = play(poses, 25, HAND_ID);
  const unknown = (() => {
    const input = new HandInput(), out: Shown[] = [];
    let next = 0;
    for (let draw = poses[0].captureTimeMs + 25; draw < poses[poses.length - 1].captureTimeMs; draw += DRAW_MS) {
      while (next < poses.length && poses[next].captureTimeMs + 25 <= draw) { input.push(poses[next], poses[next].captureTimeMs); next++; }
      const hand = input.sample(draw + AHEAD_MS).find(h => h.id === HAND_ID);
      if (hand) out.push({ t: draw + AHEAD_MS, wrist: hand.keypoints[KP.WRIST], coasting: hand.coasting, moving: true });
    }
    return out;
  })();
  assert.equal(measured.length, unknown.length);
  const worst = Math.max(...measured.map((s, i) => s.coasting || unknown[i].coasting ? 0 : dist(s.wrist, unknown[i].wrist)));
  console.log(`60 fps: worst difference ${(worst * 1000).toFixed(2)} mm`);
  assert.ok(worst < 0.001, `${(worst * 1000).toFixed(2)} mm`);
});

/** A fingertip moving along +x at `speed` m/s that stops dead on a capture, at `fps`, each pose `delayMs` late; the draws after the first at-rest pose arrived (before it nothing can know of the stop). */
function stop(fps: number, delayMs: number, speed: number, options: HandInputOptions = {}): { overshoot: number; draws: number } {
  const interval = 1000 / fps, t0 = 1000, stopAt = t0 + Math.round(0.6 * fps) * interval;
  const xAt = (t: number) => -0.1 + (Math.min(t, stopAt) - t0) / 1000 * speed;
  const input = new HandInput(options);
  const base = openHand([0, 0, 0.15])[KP.INDEX_TIP][0];
  let overshoot = 0, draws = 0, next = 0;
  const captures: number[] = [];
  for (let t = t0; t <= stopAt + 300; t += interval) captures.push(t);
  for (let draw = t0; draw < stopAt + 300; draw += DRAW_MS) {
    while (next < captures.length && captures[next] + delayMs <= draw) {
      const c = captures[next++];
      const kp = openHand([0, 0, 0.15]).map(p => [p[0] + xAt(c), p[1], p[2]] as Vec3);
      input.push(decodeMessage(handsMessage([{ id: 1, keypoints: kp }], c)) as HandsMessage, c, undefined, undefined, c + delayMs);
    }
    const hand = input.sample(draw + AHEAD_MS)[0];
    if (!hand || draw < stopAt + interval + delayMs) continue;
    draws++;
    overshoot = Math.max(overshoot, hand.keypoints[KP.INDEX_TIP][0] - base - xAt(stopAt));
  }
  return { overshoot, draws };
}

test('a stop at 1 m/s at tracking 30 fps overshoots by under 1 cm once the stopped pose arrived', () => {
  const s = stop(30, 50, 1);
  console.log(`30 fps stop: overshoot ${(s.overshoot * 1000).toFixed(1)} mm over ${s.draws} draws`);
  assert.ok(s.draws > 10);
  assert.ok(s.overshoot < 0.01, `${(s.overshoot * 1000).toFixed(1)} mm`);
});

test('a stop at 1 m/s at tracking 60 fps overshoots by under 1 cm', () => {
  assert.ok(stop(60, 25, 1).overshoot < 0.01);
});

test('interpolate draws the hand one tracker interval late, between the last two poses', () => {
  const input = new HandInput({ smoothing: false, gaps: 'interpolate' });
  const at = (c: number, x: number) => input.push(decodeMessage(handsMessage([{ id: 1, keypoints: openHand([0, 0, 0.15]).map(p => [p[0] + x, p[1], p[2]] as Vec3) }], c)) as HandsMessage, c, undefined, undefined, c + 40);
  const x = (draw: number) => input.sample(draw)[0].keypoints[KP.WRIST][0] - openHand([0, 0, 0.15])[KP.WRIST][0];
  at(1000, 0); at(1033.3, 0.033); at(1066.7, 0.067);
  // The newest pose arrived at 1106.7: it starts there at the previous pose (0.033) and reaches itself (0.067) one interval later.
  assert.ok(Math.abs(x(1106.7) - 0.033) < 1e-4);
  assert.ok(Math.abs(x(1106.7 + 16.65) - 0.05) < 1e-4);
  assert.ok(Math.abs(x(1106.7 + 33.3) - 0.067) < 1e-4);
  assert.ok(Math.abs(x(1106.7 + 100) - 0.067) < 1e-4, 'holds the newest pose when the next one is late');
});

test('a hand missing from the newest pose keeps a look-ahead that fades out over one tracker interval', () => {
  const input = new HandInput({ smoothing: false });
  const interval = 1000 / 30;
  const frame = (i: number, ids: number[]) => {
    const c = 1000 + i * interval;
    input.push(decodeMessage(handsMessage(ids.map(id => ({ id, keypoints: openHand([0, 0, 0.15]).map(p => [p[0] + i * 0.033, p[1], p[2]] as Vec3) })), c)) as HandsMessage, c, undefined, undefined, c + 30);
    return c + 30;
  };
  for (let i = 0; i < 6; i++) frame(i, [1, 2]);
  const arrived = frame(6, [2]);
  const ahead = (draw: number) => { const h = input.sample(draw).find(x => x.id === 1)!; return { coasting: h.coasting, metres: h.keypoints[KP.WRIST][0] - h.rawKeypoints[KP.WRIST][0] }; };
  const first = ahead(arrived + 1), half = ahead(arrived + interval / 2), after = ahead(arrived + interval + 1);
  assert.equal(first.coasting, true);
  assert.ok(first.metres > 0.05, `kept look-ahead ${first.metres} m`);
  assert.ok(half.metres > 0 && half.metres < first.metres * 0.6, `fading ${half.metres} m`);
  assert.equal(after.metres, 0);
});

test('a pinch starts once its distance held for 12 ms of capture time, at tracking 30, 60 and 120 fps alike', () => {
  const startedAfter = (fps: number) => {
    const input = new HandInput({ smoothing: false });
    let startedAt = -1;
    input.on(e => { if (e.type === 'pinchstart') startedAt = e.hand.lastSeen; });
    const interval = 1000 / fps;
    for (let i = 0; i < 24; i++) {
      const t = 1000 + i * interval, kp = openHand([0, 0, 0.2]);
      if (i >= 3) kp[KP.INDEX_TIP] = [kp[KP.THUMB_TIP][0] + 0.01, kp[KP.THUMB_TIP][1], kp[KP.THUMB_TIP][2]] as Vec3;
      input.push(decodeMessage(handsMessage([{ id: 2, keypoints: kp }], t)) as HandsMessage, t);
    }
    return { delay: startedAt - (1000 + 3 * interval), interval };
  };
  for (const fps of [30, 60, 120]) {
    const { delay, interval } = startedAfter(fps);
    assert.ok(delay >= 12 && delay < 12 + interval, `${fps} fps: ${delay.toFixed(1)} ms`);
  }
});
