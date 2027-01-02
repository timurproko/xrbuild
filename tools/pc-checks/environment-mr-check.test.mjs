import assert from 'node:assert/strict';
import { test } from 'node:test';
import { environmentMrCheck, environmentMrResults, GPU_BAR_MS, LOOK } from './environment-mr-check.mjs';
import { partsFor, preparationFor, prerequisitesFor } from './parts.mjs';
import { catalog, CHECKS } from './engine.mjs';

const histogram = () => ({ counts: [...Array(24).fill(0), 40, ...Array(176).fill(0)], frameRate: 72 });

test('the MR Environment comparison is one headset test of at most five minutes with nothing built in the window', () => {
  assert.deepEqual(partsFor('environment-mr'), [{ id: 'compare', name: 'Room and MR look' }]);
  assert.deepEqual(preparationFor('environment-mr', 'headset'), ['app-copy']);
  assert.deepEqual(prerequisitesFor('environment-mr', 'headset'), ['adb', 'xr-build-dev']);
  assert.ok(catalog().some(check => check.id === 'environment-mr' && check.platforms.includes('headset')));
  assert.ok(CHECKS.find(check => check.id === 'environment-mr').minutes <= 5);
});

test('the log names the Quest, both GPU readings and the cost against the bar', () => {
  const text = environmentMrResults([{ id: 'off', gpu: [4.0, 4.1, 4.2, 4.1, 4.0], frames: histogram() }, { id: 'look', gpu: [4.1, 4.2, 4.3, 4.2, 4.1], frames: histogram(), look: 'Yes' }], 'Quest 3').join('\n');
  assert.match(text, /on Quest 3/); assert.match(text, /Room as it is: GPU time p95 4\.20 ms/); assert.match(text, /Brightness 50% and Tint 50%: GPU time p95 4\.30 ms/);
  assert.match(text, /Cost of the look: \+0\.10 ms p95 GPU time against the bar of 0\.2 ms/);
  assert.match(environmentMrResults([], null).join('\n'), /GPU time p95 missing/);
});

const drive = async ({ gpu, look = 'Yes', profiler = true, fail = false }) => {
  const actions = [], state = { projectId: 'copy', startedMs: 4, phase: 'running', headset: { frameReady: true, frameDocument: 'doc', environmentSession: 1 } };
  let variant = null;
  const run = { project: { id: 'copy' }, startedMs: 4, wear: { begin() { actions.push('wear'); }, end() { actions.push('remove'); } }, state: async () => state,
    async headsetGeneral() { actions.push('read'); return { mode: 'vr' }; }, async writeHeadsetGeneral(general) { actions.push(`restore ${general.mode}`); },
    async setHeadsetEnvironment(environment) { variant = environment ? 'look' : 'off'; actions.push(environment ? JSON.stringify(environment) : 'none'); },
    async runHeadsetLane(_lane, _seconds, _step, opts) { assert.equal(opts.offHead, true); assert.deepEqual(opts.targets, []); await opts.during('mr', 'MR (at start)', { moved: () => false }); return { drawn: true, stillRunning: true }; } };
  const readings = { off: [...gpu.off], look: [...gpu.look] };
  const tracer = { async trace() { const next = readings[variant].shift(); return next === undefined ? null : { surface: { ms: next } }; }, run: async () => 'Quest 3\n' };
  const running = environmentMrCheck(run, { prepared: {} }, { step() {}, begin: () => true, withRelaunch: (_run, action) => action(), answer: true, profiler: profiler ? tracer : null,
    sample: async () => { if (fail) throw new Error('Stopped'); actions.push(`sample ${variant}`); await new Promise(resolve => setTimeout(resolve, 20)); return { frames: histogram() }; }, ask: async () => { actions.push('ask'); return look; } });
  if (fail) return { actions, error: await running.then(() => null, error => error) };
  return { actions, result: await running };
};

test('both variants are sampled off-head, the look is asked last, and the values are put back', async () => {
  const { actions, result } = await drive({ gpu: { off: [4, 4, 4, 4, 4, 4], look: [4.1, 4.1, 4.1, 4.1, 4.1, 4.1] } });
  assert.deepEqual(actions, ['read', 'none', 'sample off', JSON.stringify(LOOK), 'sample look', 'wear', 'ask', 'remove', 'restore vr']);
  assert.deepEqual(result.faults, []); assert.deepEqual(result.missing, []);
  assert.match(result.results.join('\n'), /on Quest 3/);
});

test('a session error still puts the copy\'s own Environment back', async () => {
  const { actions, error } = await drive({ gpu: { off: [], look: [] }, fail: true });
  assert.match(String(error), /Stopped/);
  assert.equal(actions.at(-1), 'restore vr', 'the copy\'s own values are written back last');
});

test('more than 0.2 ms extra p95 GPU time, a "No" look and a missing profiler are reported, never passed', async () => {
  const over = await drive({ gpu: { off: [4, 4, 4, 4, 4, 4], look: [4.5, 4.5, 4.5, 4.5, 4.5, 4.5] }, look: 'No' });
  assert.ok(over.result.faults.some(fault => fault.includes(`over the bar of ${GPU_BAR_MS} ms`)));
  assert.ok(over.result.faults.some(fault => /did not look darker/.test(fault)));
  const none = await drive({ gpu: { off: [], look: [] }, profiler: false });
  assert.ok(none.result.missing.some(text => /no GPU profiler/.test(text)));
});
