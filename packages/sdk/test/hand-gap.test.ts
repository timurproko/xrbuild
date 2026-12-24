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
  // A pose glides in only when its arrival is known, so both sides give one; here it reads as no delay at all.
  const unknown = (() => {
    const input = new HandInput(), out: Shown[] = [];
    let next = 0;
    for (let draw = poses[0].captureTimeMs + 25; draw < poses[poses.length - 1].captureTimeMs; draw += DRAW_MS) {
      while (next < poses.length && poses[next].captureTimeMs + 25 <= draw) { input.push(poses[next], poses[next].captureTimeMs, undefined, undefined, poses[next].captureTimeMs); next++; }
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

/**
 * A fingertip moving along +x at `speed` m/s that stops dead on a capture, at `fps`, each pose `delayMs` late, each draw predicted
 * `leadMs` ahead; the draws after the first at-rest pose arrived (before it nothing can know of the stop).
 */
function stop(fps: number, delayMs: number, speed: number, options: HandInputOptions = {}, leadMs = AHEAD_MS): { overshoot: number; draws: number } {
  const interval = 1000 / fps, t0 = 1000, stopAt = t0 + Math.round(0.6 * fps) * interval;
  const xAt = (t: number) => -0.1 + (Math.min(t, stopAt) - t0) / 1000 * speed;
  const input = new HandInput(options);
  input.displayLeadMs = leadMs;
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
    const hand = input.sample(draw + leadMs)[0];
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
  // Half an interval after the newest pose arrived, the hand's own pose is 80 ms old (33.3 + 30 + 16.7) and half its look-ahead is left: 0.5 x 0.080 s x 0.99 m/s.
  assert.ok(Math.abs(half.metres - 0.0396) < 0.002, `fading ${half.metres} m`);
  assert.equal(after.metres, 0);
});

// The hand must not stick while it moves at medium to high speed with tracking near 28 fps: the report from a rig whose
// tracker shared the GPU with the page (hands 28 fps beside render 60 fps).

/**
 * The recording as the tracker loop publishes it: cameras deliver 60 fps, each pass takes the newest camera frame when
 * it starts and its pose arrives `passMs` later, so at 35 ms passes the capture intervals alternate between 33 and 50 ms.
 */
function trackerLoop(frames: HandsMessage[], passMs: number): { pose: HandsMessage; arrival: number }[] {
  const camera = resample(frames, 60), out: { pose: HandsMessage; arrival: number }[] = [];
  let free = camera[0].captureTimeMs, newest = 0, used = -1;
  for (;;) {
    while (newest + 1 < camera.length && camera[newest + 1].captureTimeMs <= free) newest++;
    const taken = Math.max(newest, used + 1);
    if (taken >= camera.length) return out;
    const start = Math.max(free, camera[taken].captureTimeMs);
    out.push({ pose: camera[taken], arrival: start + passMs });
    used = taken; free = start + passMs;
  }
}

/** The recorded wrist of hand `id` at `t`, or null across a tracking gap. */
function recordedWrist(frames: HandsMessage[], id: number, t: number, from: { i: number }): Vec3 | null {
  while (from.i + 2 < frames.length && frames[from.i + 1].captureTimeMs <= t) from.i++;
  const a = frames[from.i], b = frames[from.i + 1];
  const p = a.hands.find(h => h.id === id), q = b.hands.find(h => h.id === id);
  if (!p || !q || t < a.captureTimeMs || t > b.captureTimeMs || b.captureTimeMs - a.captureTimeMs > 50) return null;
  return lerp(p.keypoints[KP.WRIST], q.keypoints[KP.WRIST], (t - a.captureTimeMs) / (b.captureTimeMs - a.captureTimeMs));
}

/**
 * How unevenly the drawn wrist advances while the recorded one moves faster than `minSpeed`: the root mean square
 * change of its step along the recorded direction of travel from one 60 fps draw to the next, in metres. The recorded
 * wrist's own value is its acceleration; steps that alternate short and long add to it.
 */
function stepUnevenness(frames: HandsMessage[], passMs: number, id: number, minSpeed: number): { steps: number; drawn: number; recorded: number } {
  const poses = trackerLoop(frames, passMs), input = new HandInput(), cursor = { i: 0 };
  let next = 0, steps = 0, drawn2 = 0, recorded2 = 0;
  let before: { drawn: Vec3; recorded: Vec3 } | null = null, last: { drawn: number; recorded: number } | null = null;
  for (let draw = poses[0].arrival; draw < frames[frames.length - 1].captureTimeMs - AHEAD_MS; draw += DRAW_MS) {
    while (next < poses.length && poses[next].arrival <= draw) { const p = poses[next++]; input.push(p.pose, p.pose.captureTimeMs, undefined, undefined, p.arrival); }
    const hand = input.sample(draw + AHEAD_MS).find(h => h.id === id), recorded = recordedWrist(frames, id, draw + AHEAD_MS, cursor);
    const now = hand && !hand.coasting && recorded ? { drawn: hand.keypoints[KP.WRIST], recorded } : null;
    const from = before, real = now && from ? dist(now.recorded, from.recorded) : 0;
    before = now;
    if (!now || !from || real / (DRAW_MS / 1000) < minSpeed) { last = null; continue; }
    const along = [0, 1, 2].reduce((sum, a) => sum + (now.drawn[a] - from.drawn[a]) * (now.recorded[a] - from.recorded[a]) / real, 0);
    if (last) { steps++; drawn2 += (along - last.drawn) ** 2; recorded2 += (real - last.recorded) ** 2; }
    last = { drawn: along, recorded: real };
  }
  return { steps, drawn: Math.sqrt(drawn2 / steps), recorded: Math.sqrt(recorded2 / steps) };
}

test('tracking 28 fps: a wrist faster than 0.3 m/s advances in even steps, not short and long ones', () => {
  const m = stepUnevenness(RECORDING, 35, HAND_ID, 0.3);
  console.log(`28 fps: ${m.steps} fast steps, step change ${(m.drawn * 1000).toFixed(2)} mm drawn, ${(m.recorded * 1000).toFixed(2)} mm recorded`);
  assert.ok(m.steps > 100, `the recording has fast motion: ${m.steps}`);
  assert.ok(m.drawn < 0.0055, `${(m.drawn * 1000).toFixed(2)} mm`);
});

/** A hand moving along +x, a pose every 33.3 ms (or at `fps`) that arrives `delayMs` after its capture. `metres[i]` is the wrist's x at pose i. */
function sweep(metres: number[], input: HandInput, from = 0, fps = 30, delayMs = 40): { capture: number; arrival: number } {
  let capture = 0;
  for (let i = from; i < metres.length; i++) {
    capture = 1000 + i * (1000 / fps);
    input.push(decodeMessage(handsMessage([{ id: 1, keypoints: openHand([0, 0, 0.15]).map(p => [p[0] + metres[i], p[1], p[2]] as Vec3) }], capture)) as HandsMessage, capture, undefined, undefined, capture + delayMs);
  }
  return { capture, arrival: capture + delayMs };
}
const wristX = (input: HandInput, t: number) => input.sample(t)[0].keypoints[KP.WRIST][0] - openHand([0, 0, 0.15])[KP.WRIST][0];

test('a new pose moves the drawn hand to its own look-ahead over one tracker interval, starting from the last draw', () => {
  // Six poses at 0.6 m/s, then the hand sped up: the seventh is 4 cm on, further than the look-ahead drawn before it.
  const steady = [0, 0.02, 0.04, 0.06, 0.08, 0.1], faster = [...steady, 0.14], interval = 1000 / 30;
  const drawn = new HandInput({ smoothing: false }), undrawn = new HandInput({ smoothing: false });
  sweep(steady, drawn); sweep(steady, undrawn);
  const lastDraw = 1000 + 6 * interval + 40 - 5;
  const before = wristX(drawn, lastDraw);
  sweep(faster, drawn, 6); sweep(faster, undrawn, 6);
  // `undrawn` had no draw before the pose, so it shows the pose's own look-ahead.
  const own = [0, interval / 2, interval].map(later => wristX(undrawn, lastDraw + later));
  assert.ok(own[0] - before > 0.02, `the pose corrects the drawn wrist by ${own[0] - before} m`);
  assert.ok(Math.abs(wristX(drawn, lastDraw) - before) < 1e-9, 'the draw the pose arrives after is where the glide starts');
  assert.ok(Math.abs(wristX(drawn, lastDraw + interval / 2) - (own[1] - 0.5 * (own[0] - before))) < 1e-9, 'half the correction is left half an interval later');
  assert.ok(Math.abs(wristX(drawn, lastDraw + interval) - own[2]) < 1e-9, 'none is left one interval later');
});

test('tracking 50 fps and above: a new pose moves the drawn hand to its own look-ahead over three tracker intervals', () => {
  // At 60 fps a 60 fps page draws about once per pose, so over one interval the next draw would carry the whole correction.
  // Six poses at 0.6 m/s, 20 ms late, then the hand sped up: the seventh is 2 cm on.
  const steady = [0, 0.01, 0.02, 0.03, 0.04, 0.05], faster = [...steady, 0.07], interval = 1000 / 60;
  const drawn = new HandInput({ smoothing: false }), undrawn = new HandInput({ smoothing: false });
  sweep(steady, drawn, 0, 60, 20); sweep(steady, undrawn, 0, 60, 20);
  const lastDraw = 1000 + 6 * interval + 20 - 5;
  const before = wristX(drawn, lastDraw);
  sweep(faster, drawn, 6, 60, 20); sweep(faster, undrawn, 6, 60, 20);
  const own = [0, interval, 1.5 * interval, 3 * interval].map(later => wristX(undrawn, lastDraw + later));
  assert.ok(own[0] - before > 0.01, `the pose corrects the drawn wrist by ${own[0] - before} m`);
  assert.ok(Math.abs(wristX(drawn, lastDraw) - before) < 1e-9, 'the draw the pose arrives after is where the glide starts');
  assert.ok(Math.abs(wristX(drawn, lastDraw + interval) - (own[1] - (2 / 3) * (own[0] - before))) < 1e-9, 'two thirds of the correction are left at the next draw');
  assert.ok(Math.abs(wristX(drawn, lastDraw + 1.5 * interval) - (own[2] - 0.5 * (own[0] - before))) < 1e-9, 'half is left one and a half intervals later');
  assert.ok(Math.abs(wristX(drawn, lastDraw + 3 * interval) - own[3]) < 1e-9, 'none is left three intervals later');
});

test('dropping lost hands with expire is not a draw: the next pose still glides from the last sample', () => {
  const steady = [0, 0.02, 0.04, 0.06, 0.08, 0.1], interval = 1000 / 30, input = new HandInput({ smoothing: false });
  sweep(steady, input);
  const lastDraw = 1000 + 6 * interval + 40 - 5;
  const before = wristX(input, lastDraw);
  // The Smoothing-place stage drops lost hands at each capture time, 40 ms before the pose reaches the page.
  input.expire(1000 + 6 * interval);
  sweep([...steady, 0.14], input, 6);
  assert.ok(Math.abs(wristX(input, lastDraw) - before) < 1e-9, `the glide starts ${wristX(input, lastDraw) - before} m from the last draw`);
});

test('a late pose: the look-ahead keeps its speed until the pose is half a tracker interval overdue, then fades out over one interval', () => {
  const input = new HandInput({ smoothing: false });
  // 1 m/s: 33.3 mm per pose. The next pose is due 73.3 ms after the last capture (40 ms delay plus one interval).
  const { capture } = sweep(Array.from({ length: 9 }, (_, i) => i / 30), input);
  const ahead = (age: number) => wristX(input, capture + age) - 8 / 30;
  assert.ok(Math.abs(ahead(90) - 0.090) < 0.0005, `90 ms after capture, half an interval overdue: ${ahead(90)} m`);
  // Fading from 1 m/s to rest over 33.3 ms adds half of it: 90 + 16.7 ms of travel, reached 123.3 ms after capture.
  assert.ok(Math.abs(ahead(123.4) - 0.1067) < 0.0005, `at the limit: ${ahead(123.4)} m`);
  assert.ok(Math.abs(ahead(200) - 0.1067) < 0.0005, `past the limit: ${ahead(200)} m`);
});

test('a pinch starts once its distance held for 8 ms of capture time, at tracking 30, 60 and 120 fps alike', () => {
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
    assert.ok(delay >= 8 && delay < 8 + interval, `${fps} fps: ${delay.toFixed(1)} ms`);
  }
});

// The page sets HandInput.displayLeadMs from the measured delay to the panel (on a PC about 69 ms): `sample` then takes the
// page time plus that lead, and the window, the coast fade and the glide move out by the lead past the default 8 ms.
const LEAD_MS = 69, SHIFT_S = (LEAD_MS - AHEAD_MS) / 1000;

test('a measured display lead: a hand at 1 m/s is drawn where it is when the frame lights the panel', () => {
  // 1 m/s along x: the true wrist is at (t - 1000) / 1000 m. A pose every 33.3 ms arrives 40 ms after capture.
  const led = new HandInput({ smoothing: false }), raisedOnly = new HandInput({ smoothing: false });
  led.displayLeadMs = LEAD_MS;
  const poses = Array.from({ length: 9 }, (_, i) => i / 30);
  const { capture, arrival } = sweep(poses, led); sweep(poses, raisedOnly);
  const errors = (input: HandInput) => [0, 10, 20, 33].map(after => {
    const shown = arrival + after + LEAD_MS;
    return wristX(input, shown) - (shown - 1000) / 1000;
  });
  const withWindow = errors(led), leadAlone = errors(raisedOnly);
  console.log(`lead ${LEAD_MS} ms, errors at the panel: window moved ${withWindow.map(e => (e * 1000).toFixed(1)).join(' ')} mm, lead alone ${leadAlone.map(e => (e * 1000).toFixed(1)).join(' ')} mm`);
  assert.ok(capture + 40 === arrival);
  for (const e of withWindow) assert.ok(Math.abs(e) < 0.0005, `${(e * 1000).toFixed(2)} mm`);
  assert.ok(leadAlone[3] < -0.02, `a larger lead without the window falls ${(leadAlone[3] * 1000).toFixed(1)} mm behind before the next pose`);
});

test('a measured display lead moves the late-pose window by the lead past 8 ms, so it still starts half an interval overdue in page time', () => {
  const led = new HandInput({ smoothing: false }), plain = new HandInput({ smoothing: false });
  led.displayLeadMs = LEAD_MS;
  const poses = Array.from({ length: 9 }, (_, i) => i / 30);
  const { capture } = sweep(poses, led); sweep(poses, plain);
  for (const age of [60, 90, 107, 123.4, 200, 260]) {
    const moved = wristX(led, capture + age + LEAD_MS - AHEAD_MS) - SHIFT_S, before = wristX(plain, capture + age);
    assert.ok(Math.abs(moved - before) < 1e-4, `${age} ms: ${moved} against ${before} m`);
  }
});

test('a measured display lead: a hand missing from the newest pose still fades its look-ahead over one interval after that pose arrived', () => {
  const input = new HandInput({ smoothing: false });
  input.displayLeadMs = LEAD_MS;
  const interval = 1000 / 30;
  const frame = (i: number, ids: number[]) => {
    const c = 1000 + i * interval;
    input.push(decodeMessage(handsMessage(ids.map(id => ({ id, keypoints: openHand([0, 0, 0.15]).map(p => [p[0] + i * 0.033, p[1], p[2]] as Vec3) })), c)) as HandsMessage, c, undefined, undefined, c + 30);
    return c + 30;
  };
  for (let i = 0; i < 6; i++) frame(i, [1, 2]);
  const arrived = frame(6, [2]);
  // The draws of the test at the default lead, each shown LEAD_MS - 8 ms later.
  const ahead = (at: number) => { const h = input.sample(at + LEAD_MS - AHEAD_MS).find(x => x.id === 1)!; return { coasting: h.coasting, metres: h.keypoints[KP.WRIST][0] - h.rawKeypoints[KP.WRIST][0] }; };
  const half = ahead(arrived + interval / 2), after = ahead(arrived + interval + 1);
  assert.equal(half.coasting, true);
  // Half an interval after the newest pose arrived the hand's own pose is 80 + 61 = 141 ms old at the panel, and half its look-ahead is left.
  assert.ok(Math.abs(half.metres - 0.5 * 0.141 * 0.99) < 0.002, `fading ${half.metres} m`);
  assert.equal(after.metres, 0);
});

test('a measured display lead: a stop at 1 m/s at tracking 30 fps still overshoots by under 1 cm once the stopped pose arrived', () => {
  const s = stop(30, 50, 1, {}, LEAD_MS);
  console.log(`30 fps stop at a ${LEAD_MS} ms lead: overshoot ${(s.overshoot * 1000).toFixed(1)} mm over ${s.draws} draws`);
  assert.ok(s.draws > 10);
  assert.ok(s.overshoot < 0.01, `${(s.overshoot * 1000).toFixed(1)} mm`);
});

test('a measured display lead: a new pose still glides in from the last draw', () => {
  const steady = [0, 0.02, 0.04, 0.06, 0.08, 0.1], interval = 1000 / 30, input = new HandInput({ smoothing: false });
  input.displayLeadMs = LEAD_MS;
  sweep(steady, input);
  // Drawn 5 ms before the pose arrives, so shown 64 ms after its arrival: past the 50 ms a draw in display time may lead it.
  const lastDraw = 1000 + 6 * interval + 40 - 5 + LEAD_MS;
  const before = wristX(input, lastDraw);
  sweep([...steady, 0.14], input, 6);
  assert.ok(Math.abs(wristX(input, lastDraw) - before) < 1e-9, `the glide starts ${wristX(input, lastDraw) - before} m from the last draw`);
});
