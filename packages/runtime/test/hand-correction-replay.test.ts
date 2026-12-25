// Intent (the corrective skeleton filter's bar): replaying the Dec 25 PC check 10 timelines through Smoothing at 100% Prediction,
// the moving drawn wrist jitters at most 3.8 mm with the next-refresh present and 5.4 mm with the default present, and trails
// within 1 mm of what the shipped page filter did (19.7 and 22.0 mm).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measure, replay, timelines } from './hand-replay.ts';

const BAR = {
  on: { movingMm: 3.8, shippedLagMm: 19.7 },
  off: { movingMm: 5.4, shippedLagMm: 22.0 },
} as const;
const log = (name: string, m: ReturnType<typeof measure>) => console.log(`Smoothing replay, ${name}: moving jitter ${m.movingMm.toFixed(2)} mm, still ${m.stillMm.toFixed(2)} mm, lag ${m.lagMm.toFixed(1)} mm, ${m.draws} draws`);

for (const [run, name] of [['on', 'next-refresh present'], ['off', 'default present']] as const) {
  test(`Smoothing at 100% Prediction holds the moving wrist within the bar on the ${name} timeline`, () => {
    const m = measure(timelines[run], replay(timelines[run]));
    log(name, m);
    assert.ok(m.draws > 1000, `${m.draws} measured draws`);
    assert.ok(m.movingMm <= BAR[run].movingMm, `moving jitter ${m.movingMm.toFixed(2)} mm, bar ${BAR[run].movingMm} mm`);
    assert.ok(m.lagMm <= BAR[run].shippedLagMm + 1, `lag ${m.lagMm.toFixed(1)} mm, bar ${BAR[run].shippedLagMm + 1} mm`);
  });
}

// Intent: Prediction is the share of the display delay the hand is guessed ahead, so less of it trades lag for steadiness.
test('Prediction 0, 50 and 100% shorten the lag in that order and 100% draws the moving wrist least steady', () => {
  const run = timelines.on, share = (prediction: number) => measure(run, replay(run, { prediction }));
  const [none, half, full] = [0, 50, 100].map(share);
  assert.ok(none.lagMm > half.lagMm && half.lagMm > full.lagMm, `lag ${none.lagMm.toFixed(1)} > ${half.lagMm.toFixed(1)} > ${full.lagMm.toFixed(1)} mm`);
  assert.ok(full.movingMm > none.movingMm && full.movingMm > half.movingMm, `jitter ${none.movingMm.toFixed(2)}, ${half.movingMm.toFixed(2)} and ${full.movingMm.toFixed(2)} mm`);
});

// Intent: Steadiness is the visible way to hold the hand steadier at the cost of lag.
test('Steadiness 2 draws the moving wrist steadier and later than Steadiness 1', () => {
  const run = timelines.on, base = measure(run, replay(run)), steady = measure(run, replay(run, { steadiness: 2 }));
  assert.ok(steady.movingMm < base.movingMm && steady.lagMm > base.lagMm, `${steady.movingMm.toFixed(2)} mm and ${steady.lagMm.toFixed(1)} mm against ${base.movingMm.toFixed(2)} mm and ${base.lagMm.toFixed(1)} mm`);
});

// Intent: "live readouts of tracker noise, drawn jitter and lag" must report what the PC check's own methods measure.
test('the layer\'s readouts agree with the PC check\'s jitter and lag over the same replay', () => {
  const run = timelines.on, noise: number[] = [], jitter: number[] = [], lag: number[] = [];
  const rows = replay(run, {}, readouts => { if (readouts?.noiseMm != null) noise.push(readouts.noiseMm); if (readouts?.jitterMm != null) jitter.push(readouts.jitterMm); if (readouts?.lagMm != null) lag.push(readouts.lagMm); });
  const reference = measure(run, rows), mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const jitterMm = Math.sqrt(mean(jitter.map(v => v * v))), lagMm = mean(lag), noiseMm = mean(noise);
  console.log(`Smoothing readouts over the next-refresh replay: noise ${noiseMm.toFixed(2)} mm, jitter ${jitterMm.toFixed(2)} mm (check ${reference.allMm.toFixed(2)}), lag ${lagMm.toFixed(1)} mm (check ${reference.lagMm.toFixed(1)})`);
  assert.ok(Math.abs(jitterMm - reference.allMm) < .25 * reference.allMm, `jitter ${jitterMm.toFixed(2)} mm against ${reference.allMm.toFixed(2)} mm`);
  assert.ok(Math.abs(lagMm - reference.lagMm) < 2, `lag ${lagMm.toFixed(1)} mm against ${reference.lagMm.toFixed(1)} mm`);
  // The tracker's wrist residual measured on the PC runs from 0.5 mm still to 3.9 mm fast.
  assert.ok(noiseMm > .5 && noiseMm < 3.9, `noise ${noiseMm.toFixed(2)} mm`);
});
