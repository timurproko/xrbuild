// Intent: Play on a sleeping headset waits with the app open until adb has read the Quest asleep for a minute, never the
// whole wait, so the test stays within five minutes; without an adb reading it keeps the timed wait and says so.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WAKE_WAIT_S, wakeCheck } from './wake.mjs';

const timing = (label, ms) => `[panel] [Headset timing] ${label} +${ms}ms from click`;
const WOKEN = [
  timing('headset power asleep/sleep', 702), timing('headset asleep, put-on simulated', 731), timing('headset power awake/running', 3760),
  timing('headset awake', 3760), timing('VIEW sent', 3912), timing('loaded', 6120), timing('proximity sensor handed back', 6305),
  timing('xr-requested', 6410), timing('first immersive frame', 6801),
];

// One cable Play that draws, then the wait and the wearer's answer. `power` answers each adb read in turn, the last again.
async function wake(t, { waits, power = null, answer = async (_question, choices) => choices[0] }) {
  const kept = { ...WAKE_WAIT_S };
  t.after(() => Object.assign(WAKE_WAIT_S, kept));
  Object.assign(WAKE_WAIT_S, waits);
  const notes = [], steps = [], questions = [], powerReads = [];
  let readers = 0;
  const running = { phase: 'running', projectId: 'copy', startedMs: 1 };
  const run = {
    project: { id: 'copy' }, startedMs: 1, port: 0, note: line => notes.push(line), state: async () => running,
    runOnHeadset: async (_lane, _seconds, _source, afterStart, options) => {
      await options.beforeStart();
      options.evidence({ lines: WOKEN, afterStop: [], lane: 'XR Build Dev', ended: null, quest: { name: 'Meta Quest 3' } });
      await afterStart(options.next);
    },
  };
  const readPower = async () => (readers++, power) && (async () => { powerReads.push(Date.now()); return power[Math.min(powerReads.length, power.length) - 1]; });
  const io = {
    step: line => steps.push(line), sleep: async () => {}, reading: () => {}, relaunch: action => action(),
    api: async () => ({ state: { ...running, headset: { frameReady: true } }, log: WOKEN }),
    answer: answer && (async (question, choices) => { questions.push(question); return answer(question, choices); }),
  };
  const started = Date.now();
  const outcome = await wakeCheck(run, 0, io, { readPower });
  return { outcome, notes, steps, questions, powerReads, readers, tookMs: Date.now() - started };
}

const survival = outcome => outcome.results.find(line => line.startsWith('Survival'));

test('the wait with the app open ends once adb has read the Quest asleep for the set time, long before its longest wait', async t => {
  const { outcome, steps, questions, tookMs } = await wake(t, { waits: { asleep: 0, again: 120, slept: 1 }, power: ['asleep'] });
  assert.ok(tookMs < 10000, `the 2-minute wait ended a second after the Quest read asleep, not at its end: ${tookMs} ms`);
  assert.ok(steps.some(line => /The wait ends 1 s after the Quest reads asleep, at most 2 minutes\./.test(line)), steps.join('\n'));
  assert.match(survival(outcome), /^Survival after hand-back: after a 1-second wait with the app open, in which adb read the Quest asleep 0 s in, the panel's run was running/);
  assert.deepEqual(questions.slice(-1), ['Put the headset on. Does the app still draw?']);
});

test('a Quest adb never reads asleep keeps the longest wait, and the result says adb never read it asleep', async t => {
  const { outcome, powerReads } = await wake(t, { waits: { asleep: 0, again: 1, slept: 0 }, power: ['awake'] });
  assert.ok(powerReads.length >= 1, 'the power was read during the wait');
  assert.match(survival(outcome), /after a timed 0-minute wait with the app open, in which adb never read the Quest asleep, the panel's run was running/);
});

test('an unattended run reads no power and keeps its timed wait', async t => {
  const { outcome, readers } = await wake(t, { waits: { asleep: 0, again: 0 }, power: ['asleep'], answer: null });
  assert.equal(readers, 0, 'no power reader was made');
  assert.match(survival(outcome), /after a timed 0-minute wait with the app open \(the check does not know whether the headset slept again\)/);
});
