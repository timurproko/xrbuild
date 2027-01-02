// Intent (captain, XR2-968 and standing direction on comparison checks): one Debug Tests test runs the Browser and the Quest's VR and
// MR over Cable and Wi-Fi by itself and saves one sanitized log. A refused source logs its reason and starts nothing; an accepted one
// records Hands only and reads the take back; a Browser run ends mid-take; a lane the Quest cannot run is skipped and named.
// Intent: each take, refusal and lane also reaches report.json as a reading, not only the log, with the take's length rounded.
// Intent: a take is read back in the format the Recorder answers now, its frame table, whole or part after part, and the
// share of valid joints is worked out from every frame it holds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { webxrHandsCheck } from './webxr-hands-check.mjs';
import { watchSubsteps } from './fixtures/substeps-watch.mjs';
import { batchedTable, handTable } from './fixtures/hand-table.mjs';

/**
 * Answers as the Recorder does: its last take stays in its state once saved, and only the phase says it still records.
 * `endsEarly`: each take ends by itself (the headset slept) before the check stops it. `skeleton` answers the readback; by
 * default a take of three frames, a hand with all 21 joints valid, the same hand with 14, then no hand: 35 of 42 joints valid.
 */
function fixture({ hands = '', platform = 'browser', endsEarly = false, skeleton = body => handTable(body.id, 5000, [[21], [14], []]) } = {}) {
  const calls = [];
  let phase = 'idle', take = null, nextTake = 0;
  const entries = [];
  const save = duration => { entries.push({ id: take.id, duration, kinds: ['webxr-hands'], platform }); phase = 'saved'; };
  const api = async (port, method, path, body) => {
    calls.push(`${method} ${path.split('/').at(-1)}${body?.only ? ` only=${body.only}` : ''}`);
    if (path.endsWith('/state')) return { entries: [...entries], capture: { phase, take, targets: [{ headerId: 'h', targetEpoch: 'e', platform, eligible: hands === '', reason: hands, groups: { hands } }] } };
    if (path.endsWith('/capture-start')) { take = { id: `take-${++nextTake}` }; phase = 'recording'; if (endsEarly) save(2); return {}; }
    if (path.endsWith('/capture-stop')) { if (phase === 'recording') save(5); return {}; }
    if (path.endsWith('/skeleton')) return skeleton(body);
    throw new Error(path);
  };
  const run = { port: 1, label: 'Fixture app', started: true, async stopRun() { if (phase === 'recording') save(3); } };
  return { api, run, calls, steps: [], readings: [] };
}
const parts = (...ids) => ({ part: ids.join(',') });
const io = f => ({
  step: text => f.steps.push(text), api: f.api, sleep: async () => {}, move: 'Move a hand.', seconds: 1, reading: value => f.readings.push(value),
  begin: (options, id) => options.part.split(',').includes(id),
  withRelaunch: (run, launch) => launch(), launchBrowser: async () => {},
});
// A stand-in for the Headset lane runner: it visits MR, then VR, then MR again, calling the hook at each as the real lane does.
const lanes = f => { f.run.runHeadsetLane = async (lane, seconds, step, { during }) => {
  const phases = [];
  for (const [mode, name] of [['mr', 'MR (at start)'], ['vr', 'VR'], ['mr', 'MR (back)']]) { const reading = await during(mode, name); phases.push({ name, mode, ...(reading ? { reading } : {}) }); }
  return { drawn: true, through: 'XR Build Dev', phases };
}; };

test('the Browser step records Hands only, then ends the run mid-take and reads both takes back', async () => {
  const f = fixture();
  const { results } = await webxrHandsCheck(f.run, parts('browser'), io(f));
  assert.deepEqual(f.calls.filter(c => c.includes('capture-start')), ['POST capture-start only=hands', 'POST capture-start only=hands']);
  assert.match(results[1], /^Browser: stored 5\.0 s \(stopped by the person\) as webxr-hands on browser; 3 frames read back, 83% of joints valid\./);
  assert.match(results[2], /stored 3\.0 s \(the run ended during the take\)/);
  assert.equal(f.run.started, false);
  assert.deepEqual(f.readings, [
    { label: 'Hands recording', step: 'Browser', ending: 'stopped', stored: true, opened: true, seconds: 5, platform: 'browser', validJoints: 83 },
    { label: 'Hands recording', step: 'Browser', ending: 'run ended', stored: true, opened: true, seconds: 3, platform: 'browser', validJoints: 83 },
  ]);
});

// Intent: the fix for a stop that left a take recording. A take that ended before the check stopped it (the headset slept)
// is reported as ended, never stopped again or counted as stopped by the person.
test('a take that ended by itself is reported as ended, not stopped', async () => {
  const f = fixture({ endsEarly: true });
  const { results } = await webxrHandsCheck(f.run, parts('browser'), io(f));
  assert.equal(results[1], 'Browser: the recording ended before it was stopped.');
  assert.equal(f.calls.includes('POST capture-stop'), false);
  assert.deepEqual(f.readings, [{ label: 'Hands recording', step: 'Browser', stored: false, opened: false, reason: 'The recording ended before it was stopped.' }]);
});

test('a refused source logs its reason, starts nothing and uses no device', async () => {
  const f = fixture({ hands: 'Hands are turned off for this run.' });
  const { results } = await webxrHandsCheck(f.run, parts('browser'), io(f));
  assert.equal(results[1], 'Browser: Hands refused: Hands are turned off for this run. No recording was started and no device was used.');
  assert.equal(f.calls.some(c => c.includes('capture-start')), false);
  assert.deepEqual(f.readings, [{ label: 'Hands recording', step: 'Browser', stored: false, opened: false, refused: true, reason: 'Hands are turned off for this run' }]);
});

test('a Quest lane records MR and VR but not the return to MR, and tells the wearer when to move a hand', async () => {
  const f = fixture({ platform: 'headset' });
  lanes(f);
  const { results } = await webxrHandsCheck(f.run, parts('cable'), io(f));
  assert.equal(results.filter(line => /stored 5\.0 s/.test(line)).length, 2);
  assert.match(results.join('\n'), /Cable MR: stored[^\n]*\n {2}Cable VR: stored/);
  assert.equal(f.steps.filter(text => /Move one hand in front of you now/.test(text)).length, 2);
  assert.deepEqual(f.readings.map(({ label, step, drawn }) => [label, step, drawn]), [['Hands recording', 'Cable MR', undefined], ['Hands recording', 'Cable VR', undefined], ['Hands lane', 'Cable', true]]);
});

test('a lane the Quest cannot run is skipped and named, and the other lane still runs', async () => {
  const f = fixture({ platform: 'headset' });
  let calls = 0;
  f.run.runHeadsetLane = async (lane, seconds, step, { during }) => ++calls === 1 ? { skipped: 'no Quest is ready over the cable' } : { drawn: true, through: 'XR Build Dev', phases: [{ name: 'VR (at start)', mode: 'vr', reading: await during('vr', 'VR (at start)') }] };
  const { results } = await webxrHandsCheck(f.run, parts('cable', 'wifi'), io(f));
  assert.ok(results.includes('Cable: skipped, no Quest is ready over the cable'));
  assert.match(results.join('\n'), /Wi-Fi VR: stored 5\.0 s/);
  assert.deepEqual(f.readings.filter(value => value.label === 'Hands lane'), [
    { label: 'Hands lane', step: 'Cable', drawn: false, skipped: true, reason: 'no Quest is ready over the cable' },
    { label: 'Hands lane', step: 'Wi-Fi', drawn: true },
  ]);
});

// The Debug dialog's substep dots (substeps.mjs): each step's questions and instructions must follow its list. The Browser
// launch stands in with App launch's own step line and question; the Quest lane's own lines are checked with Headset VR and MR.
test('WebXR Hands reaches each step\'s substeps in order: the Browser\'s opening, its question and take, then each Quest take', async () => {
  const f = fixture({ platform: 'headset' });
  lanes(f);
  const watch = watchSubsteps('webxr-hands', { platform: 'headset' }, { answer: async (_question, choices) => choices[0] });
  const panel = watch.direct();
  await webxrHandsCheck(f.run, parts('browser', 'cable'), { ...io(f),
    step: text => { f.steps.push(text); panel.say(text); },
    begin: (options, id) => options.part.split(',').includes(id) && (panel.begin(id), true),
    launchBrowser: async () => { panel.begin('open'); panel.say('Open app on browser.'); await panel.ask('Is the newly opened app visible and drawing?', ['Visible', 'Not visible', 'Could not tell']); },
  });
  // The stand-in lane says no hold or switch, so the Cable step passes over those and ends on its VR take.
  assert.deepEqual(watch.verify(), [{ part: 'browser', count: 3, reached: 3 }, { part: 'cable', count: 5, reached: 4 }]);
});

test('the log carries no address, port or serial', async () => {
  const f = fixture({ platform: 'headset' });
  lanes(f);
  const { results } = await webxrHandsCheck(f.run, parts('browser', 'cable'), io(f));
  assert.doesNotMatch(results.join('\n'), /https?:|127\.0\.0\.1|:\d{4}|serial/i);
});

test('a temporary Hands readback error is not proof of a broken take', async () => {
  const f = fixture(), api = f.api;
  f.api = async (...args) => { if (args[2].endsWith('/skeleton')) throw Object.assign(new Error('Read answered 503'), { status:503 }); return api(...args); };
  await webxrHandsCheck(f.run, parts('browser'), io(f));
  assert.deepEqual(f.readings.map(row => [row.stored, row.opened]), [[true,null],[true,null]]);
});

// A take too large for one answer comes part after part, and the share is the same as read whole. A readback that never
// answered leaves the take's result missing (Incomplete); a table that does not hold together is a broken take (Failed).
test('a large take is read part by part; an unanswered part is missing and a broken table fails', async () => {
  const browser = async skeleton => { const f = fixture({ skeleton }); const { results } = await webxrHandsCheck(f.run, parts('browser'), io(f)); return { line: results[1], reading: f.readings[0] }; };
  const large = batchedTable(handTable('take-1', 5000, [[21], [14], []]), 100), asked = [];
  const whole = await browser(body => { asked.push(body.release ? 'release' : body.part ?? 'first'); return body.build === undefined ? { ...large.first, id: body.id } : large.part(body.part); });
  assert.match(whole.line, /; 3 frames read back, 83% of joints valid\./);
  assert.deepEqual(asked.slice(0, 7), ['first', 0, 1, 2, 3, 4, 5]);
  assert.equal(asked.includes('release'), false);

  const released = [];
  const unread = await browser(body => {
    if (body.release) { released.push(body.build); return {}; }
    if (body.part === 1) throw Object.assign(new Error('Read answered 503'), { status: 503 });
    return body.build === undefined ? { ...large.first, id: body.id } : large.part(body.part);
  });
  assert.deepEqual([unread.reading.stored, unread.reading.opened, unread.reading.reason], [true, null, 'Read answered 503']);
  assert.match(unread.line, /but readback was not observed \(Read answered 503\)\./);
  assert.deepEqual(released, ['build-1', 'build-1']);

  const broken = await browser(body => ({ ...handTable(body.id, 5000, [[21], [14], []]), entries: 3 }));
  assert.deepEqual([broken.reading.stored, broken.reading.opened, broken.reading.reason], [true, false, 'Invalid hand frames']);
  assert.match(broken.line, /but it could not be opened again \(Invalid hand frames\)\./);
});
