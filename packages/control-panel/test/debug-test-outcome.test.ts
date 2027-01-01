import assert from 'node:assert/strict';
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
    return { saved, report: JSON.parse((await archive.file(id,'report',true,true)).text!) };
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

// XR2-979 review: a Video part that still finds a recorder running at teardown is saved failed with that reason; an unobserved one is recorded.
test('the selected Video part saves a failed outcome with its teardown reason, and an unobserved part stays recorded', async t => {
  let faults = ['Video teardown: the recorder is still recording.'];
  const finish = await debugTests(t, async (run, io) => { io.part(run.part); io.measurements({ phases:[], faults }); return []; });
  const body = {check:'recordings',part:'video',platform:'desktop',app:'bundled:launcher'}, broken = await finish(body);
  assert.deepEqual([broken.saved.outcome, broken.report.outcome, broken.report.reason], ['failed', 'failed', faults[0]]);
  faults = [];
  assert.equal((await finish(body)).saved.outcome, 'recorded');
});
