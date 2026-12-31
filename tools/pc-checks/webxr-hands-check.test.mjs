// Intent: Debug Tests compares what the Recorder offers for Hands on a Browser or Headset run, with one sanitized log:
// a refused source logs its reason and starts nothing; an accepted one records, ends mid-take and reads both takes back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { webxrHandsCheck } from './webxr-hands-check.mjs';

function fixture({ hands = '', platform = 'headset' } = {}) {
  const calls = [];
  let taking = null, nextTake = 0;
  const entries = [];
  const frames = [{ t: 0, hands: [{ handedness: 'right', k: [[0, 0, 0], null, [1, 1, 1], [2, 2, 2]], s: 0.75 }] }, { t: 16, hands: [] }];
  const api = async (port, method, path, body) => {
    calls.push(`${method} ${path.split('/').at(-1)}${body?.only ? ` only=${body.only}` : ''}`);
    if (path.endsWith('/state')) return { entries: [...entries], capture: { take: taking, targets: [{ headerId: 'h', targetEpoch: 'e', platform, eligible: hands === '', reason: hands, groups: { hands } }] } };
    if (path.endsWith('/capture-start')) { taking = { id: `take-${++nextTake}` }; return {}; }
    if (path.endsWith('/capture-stop')) { entries.push({ id: taking.id, duration: 5, kinds: ['webxr-hands'], platform }); taking = null; return {}; }
    if (path.endsWith('/skeleton')) return { id: body.id, durationMs: 5000, bones: [], frames, poster: 0 };
    throw new Error(path);
  };
  const run = { port: 1, started: true, async stopRun() { if (taking) { entries.push({ id: taking.id, duration: 3, kinds: ['webxr-hands'], platform }); taking = null; } } };
  return { api, run, calls, steps: [] };
}
const io = f => ({ step: text => f.steps.push(text), api: f.api, sleep: async () => {}, move: 'Move a hand.', platform: 'headset' });

test('an accepted Headset source records Hands only, then ends mid-take and reads both takes back', async () => {
  const f = fixture();
  const { results } = await webxrHandsCheck(f.run, io(f));
  assert.deepEqual(f.calls.filter(c => c.includes('capture-start')), ['POST capture-start only=hands', 'POST capture-start only=hands']);
  assert.equal(results.length, 2);
  assert.match(results[0], /^Headset: stored 5 s \(stopped by the person\) as webxr-hands on headset; 2 frames read back, 75% of joints valid\./);
  assert.match(results[1], /stored 3 s \(the run ended during the take\)/);
  assert.equal(f.run.started, false);
});

test('a refused source logs its reason, starts nothing and uses no device', async () => {
  const f = fixture({ hands: 'Hands are turned off for this run.' });
  const { results } = await webxrHandsCheck(f.run, io(f));
  assert.deepEqual(results, ['Headset: Hands refused: Hands are turned off for this run. No recording was started and no device was used.']);
  assert.equal(f.calls.some(c => c.includes('capture-start')), false);
});

test('the log carries no address, port or serial', async () => {
  const f = fixture();
  const { results } = await webxrHandsCheck(f.run, io(f));
  assert.doesNotMatch(results.join('\n'), /https?:|127\.0\.0\.1|:\d{4}|serial/i);
});
