import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer as createHttpServer } from 'node:http';
import { test, type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { TestArchive } from '../src/debug-test-archive.ts';
import { DebugTests } from '../src/debug-tests.ts';
import { HttpError, sendJson } from '../src/http.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import type { CheckRun, TestState } from '../ui/shared/models/debug-tests.ts';

type Check = ConstructorParameters<typeof DebugTests>[1];

/** Debug Tests behind its own route, with `check` standing in for the PC check; the answer starts one run and reads its report. */
async function debugTests(t: TestContext, check: Check) {
  const archive = new TestArchive(await temporaryDirectory(t,{prefix:'debug-test-outcome'})), port = await freePort();
  const tests = new DebugTests({ core:REPO, port, archive, busy:()=>false, changed:()=>{}, log:()=>{}, available:async()=>true, hold:()=>()=>{} }, check);
  const server = createHttpServer((req,res) => void tests.handle(req,res,req.url==='/'?'':req.url ?? '').catch(error => sendJson(res,error instanceof HttpError ? error.status : 500,{error:String(error)})));
  await new Promise<void>(resolve => server.listen(port,'127.0.0.1',resolve));
  t.after(async () => { await tests.close(); await new Promise<void>(resolve => server.close(() => resolve())); });
  const base = `http://127.0.0.1:${port}`;
  return async (body: Record<string, string>) => {
    const start = await fetch(base+'/start',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    assert.equal(start.status,202,await start.clone().text());
    const {id} = await start.json() as CheckRun;
    let saved: CheckRun | undefined;
    for (const deadline = Date.now()+10_000; !saved; await new Promise(resolve => setTimeout(resolve,20))) {
      const state = await (await fetch(base)).json() as TestState;
      saved = state.active ? undefined : state.history.find(row => row.id === id);
      if (Date.now() > deadline) assert.fail('the run was not finalized');
    }
    return { saved, report: JSON.parse((await archive.file(id,'report',true,true)).text!), archive };
  };
}

// The ask (XR2-1204): Desktop > Recorder photo and Hands fails, rather than reading incomplete, when a photo or Hands take it
// stored cannot be opened again, and stays incomplete when the run ended before it stored one. The readings are the ones the
// recordings check gives for a real run against its Recorder (tools/pc-checks/pc-checks.test.mjs owns that they are): a
// 2048-byte 1920x1080 photo, and a 5.0633 s take that the closed Recorder would not open again.
const photo = { label:'Photo', stored:true, opened:true, bytes:2048, width:1920, height:1080, layout:'single', platform:'desktop' };
const takes = {
  opened: { label:'Hands recording', stored:true, opened:true, seconds:5.0633, platform:'desktop', previewSamples:48 },
  unopened: { label:'Hands recording', stored:true, opened:false, seconds:5.0633, platform:'desktop', reason:'POST /api/panel-extensions/bundled%3Ahand-recorder/skeleton answered 409: Recorder is closed' },
  'ended early': { label:'Hands recording', stored:false, opened:false, reason:'The recording ended before it was stopped.' },
};
const expected = {
  opened: { outcome:'recorded', reason:undefined },
  unopened: { outcome:'failed', reason:'Hands take did not open again.' },
  'ended early': { outcome:'incomplete', reason:'Required observations are missing.' },
};

test('the Recorder photo and Hands test fails on a stored take that does not open again and is incomplete when none was stored', async t => {
  let take: Record<string, unknown> = takes.opened;
  const finish = await debugTests(t, async (run, io) => { io.part(run.part); io.reading(photo); io.reading(take); return []; });
  for (const [name, reading] of Object.entries(takes) as [keyof typeof takes, Record<string, unknown>][]) {
    take = reading;
    const { saved, report } = await finish({check:'recordings',part:'capture',platform:'desktop',app:'bundled:launcher'});
    assert.deepEqual({ outcome:saved.outcome, reason:report.reason }, expected[name], name);
    assert.equal(report.outcome, saved.outcome, name);
    assert.deepEqual(report.observations.map((row: { label: string; recorder: { stored: boolean; opened: boolean } }) => [row.label, row.recorder.stored, row.recorder.opened]),
      [['Photo', true, true], ['Hands recording', reading.stored, reading.opened]], name);
  }
});

// The ask (XR2-1204): other Debug Tests fail the same way when their own result is broken. A check names what it found broken
// as its measurements' faults; these are the two the Quest connection test gives for the readings connection.test.mjs owns.
test('a check that names its own result broken fails with what it found, and one that names nothing is recorded', async t => {
  let faults: string[] = [];
  const finish = await debugTests(t, async (run, io) => { io.part(run.part); io.measurements({ phases:[], faults }); return []; });
  const body = {check:'connection',part:'cable',platform:'headset',app:'bundled:ui-kit'};
  faults = ['Stays Connected while plugged in: no.', 'Asleep only when asleep: no.'];
  const broken = await finish(body);
  assert.deepEqual([broken.saved.outcome, broken.report.outcome, broken.report.reason], ['failed', 'failed', 'Stays Connected while plugged in: no. Asleep only when asleep: no.']);
  faults = [];
  const clean = await finish(body);
  assert.deepEqual([clean.saved.outcome, clean.report.reason], ['recorded', undefined]);
});

// XR2-979 review, and the documented rule that a result the run never got leaves it incomplete: a Video part that still finds a recorder running at teardown is failed with that reason, and one whose library could not be read is incomplete.
test('the selected Video part saves a failed outcome with its teardown reason, and an unread library leaves it incomplete', async t => {
  let outcome: { faults?: string[]; missing?: string[] } = { faults:['Video teardown: the recorder is still recording.'] };
  const finish = await debugTests(t, async (run, io) => { io.part(run.part); io.measurements({ phases:[], ...outcome }); return []; });
  const body = {check:'recordings',part:'video',platform:'desktop',app:'bundled:launcher'}, broken = await finish(body);
  assert.deepEqual([broken.saved.outcome, broken.report.outcome, broken.report.reason], ['failed', 'failed', 'Video teardown: the recorder is still recording.']);
  outcome = { missing:['Video teardown: the library could not be read.'] };
  const gap = await finish(body);
  assert.deepEqual([gap.saved.outcome, gap.report.outcome, gap.report.reason], ['incomplete', 'incomplete', 'Video teardown: the library could not be read.']);

  // Each Video result the check could not observe leaves the run incomplete; each it observed wrong fails it; a run with neither stays recorded.
  for (const [result, saved, reason] of [
    [{ missing:['Video: this PC records no video format.'] }, 'incomplete', 'Video: this PC records no video format.'],
    [{ missing:['Video 2D: the display cannot switch to 2D.', 'Video 3D: the display cannot switch to 3D.'] }, 'incomplete', 'Video 2D: the display cannot switch to 2D. Video 3D: the display cannot switch to 3D.'],
    [{ missing:['Video H.264 3D: the panel did not name the host program to decode with.'] }, 'incomplete', 'Video H.264 3D: the panel did not name the host program to decode with.'],
    [{ missing:['Video resize: the display kept its mode and size, so the clip was not resized.'] }, 'incomplete', 'Video resize: the display kept its mode and size, so the clip was not resized.'],
    [{ faults:['Video H.264 2D: not listed in Recordings after it stopped.'] }, 'failed', 'Video H.264 2D: not listed in Recordings after it stopped.'],
    [{ faults:['Video app end: the clip was not saved after the app closed.'] }, 'failed', 'Video app end: the clip was not saved after the app closed.'],
    [{ faults:['Video HEVC 3D: stored as h264, not the hevc that was asked for.'] }, 'failed', 'Video HEVC 3D: stored as h264, not the hevc that was asked for.'],
    [{}, 'recorded', undefined],
  ] as const) {
    outcome = { ...result };
    const finished = await finish(body);
    assert.deepEqual([finished.saved.outcome, finished.report.outcome, finished.report.reason], [saved, saved, reason], saved);
  }
});

// The ask (XR2-1238): a run that took no valid reading reads incomplete, with what was not valid as its reason, and a broken
// result still fails it. A check names those readings as its measurements' missing; these are what the Headset stereo photos
// test gives for a mono fallback photo and a VR photo with neither box seen (eyes-check.test.mjs owns that it does).
test('a check that names readings that are not valid reads incomplete with them, and failed when it also names a broken result', async t => {
  let outcome: { faults?: string[]; missing?: string[] } = {};
  const finish = await debugTests(t, async (run, io) => { io.part(run.part); io.measurements({ phases:[], ...outcome }); return []; });
  const body = {check:'eyes',part:'cable',platform:'headset',app:'bundled:ui-kit'};
  const missing = ['Cable MR: Mono photo.', 'Cable VR (back): No box seen.'];
  outcome = { missing };
  const gap = await finish(body);
  assert.deepEqual([gap.saved.outcome, gap.report.outcome, gap.report.reason], ['incomplete', 'incomplete', 'Cable MR: Mono photo. Cable VR (back): No box seen.']);
  outcome = { missing, faults:['Cable VR (at start): One view drawn twice.'] };
  const broken = await finish(body);
  assert.deepEqual([broken.saved.outcome, broken.report.reason], ['failed', 'Cable VR (at start): One view drawn twice.']);
  outcome = {};
  const clean = await finish(body);
  assert.deepEqual([clean.saved.outcome, clean.report.reason], ['recorded', undefined]);
});

test('a failed headset package keeps redacted job lines in its run log and failure archive', async t => {
  const finish = await debugTests(t, async (run, io) => {
    io.part('library');
    const log = io.createLog(path.join(run.out, 'pc-check-headset-package-2027-01-01-120000.txt'));
    log.record('Package job line: [package stderr] failed at C:/Users/Example/private');
    log.record('Package job line: last build line');
    throw new Error('Package failed');
  });
  const { saved, archive } = await finish({ check:'headset-package', part:'library', platform:'headset', app:'bundled:ui-kit' });
  const log = saved.files.find(file => file.name.endsWith('.txt'))!;
  assert.ok(log, 'the run log is included as a result');
  const shared = await archive.file(saved.id, log.id, false, true);
  const text = await fs.readFile(shared.full, 'utf8');
  assert.match(text, /Package job line: \[package stderr\] failed at \[path omitted\]/);
  assert.match(text, /last build line/);
  assert.doesNotMatch(text, /Example|private/);
  const { text: output, folder } = await archive.output(saved.id);
  assert.ok(output.indexOf(`===== ${log.name} =====`) >= 0 && output.indexOf(`===== ${log.name} =====`) < output.indexOf('===== report.json ====='), 'the log comes before the report');
  assert.match(output, /Package job line: \[package stderr\] failed at \[path omitted\]/);
  assert.doesNotMatch(output, /Example|private/);
  assert.equal(folder, saved.id);
});

test('a long run log pastes whole in Output and a file that is not text is listed by name and size', async t => {
  const lines = Array.from({ length: 11000 }, (_, index) => `Sample ${String(index).padStart(5, '0')}: frame 11.1 ms, hands tracked, controllers idle, 72 fps held steady`);
  const finish = await debugTests(t, async (run, io) => {
    io.part('library');
    const log = io.createLog(path.join(run.out, 'pc-check-headset-package-2027-01-01-120000.txt'));
    for (const line of lines) log.record(line);
    await fs.writeFile(path.join(run.out, 'photo-1.png'), Buffer.alloc(3000));
    throw new Error('Package failed');
  });
  const { saved, archive } = await finish({ check:'headset-package', part:'library', platform:'headset', app:'bundled:ui-kit' });
  const { text } = await archive.output(saved.id);
  assert.ok(Buffer.byteLength(lines.join('\n')) > 800 * 1024, 'the log is close to the largest a run writes');
  for (const line of [lines[0], lines[5500], lines.at(-1)!]) assert.ok(text.includes(line), 'the whole log is pasted');
  assert.match(text, /===== Not included; attach these files from the run's folder \(folder icon below\) =====\nphoto-1\.png \(2\.9 KB\)/);
});

test('on All steps a Video gap marks only Video incomplete and a Video fault only Video failed, with Photo and Hands done', async t => {
  let video: { faults?: { part: string; text: string }[]; missing?: { part: string; text: string }[] } = {};
  const finish = await debugTests(t, async (run, io) => { io.part('capture'); io.reading(photo); io.reading(takes.opened); io.part('video'); io.measurements({ phases:[], ...video }); return []; });
  const body = {check:'recordings',part:'all',platform:'desktop',app:'bundled:launcher'};
  const note = { part:'video', text:'Video H.264 2D: the stored clip could not be fetched.' };
  for (const [found, step, outcome, reason] of [[{ missing:[note] }, 'incomplete', 'incomplete', note.text], [{ faults:[note] }, 'failed', 'failed', note.text], [{}, 'recorded', 'recorded', undefined]] as const) {
    video = found;
    const { saved, report } = await finish(body);
    assert.deepEqual([saved.steps, saved.outcome], [{ capture:'recorded', video:step }, outcome], step);
    assert.deepEqual([report.steps, report.outcome, report.reason], [{ capture:'recorded', video:step }, outcome, reason], `${step} in the archived report`);
  }
});
