import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer as createHttpServer, type RequestListener } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import { executeCheck } from '@xr-build/pc-checks/engine';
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
async function debugTests(t: TestContext, check: Check, options: { playMs?: number; ports?: Partial<ConstructorParameters<typeof DebugTests>[0]>; app?: RequestListener } = {}) {
  const archive = new TestArchive(await temporaryDirectory(t,{prefix:'debug-test-outcome'})), port = await freePort();
  const publish = archive.finish.bind(archive);
  let publishedAt = 0;
  archive.finish = async (...args) => { await publish(...args); publishedAt = performance.now(); };
  const tests = new DebugTests({ core:REPO, port, archive, busy:()=>false, changed:()=>{}, log:()=>{}, available:async()=>true, hold:()=>()=>{}, playMs:options.playMs, ...options.ports }, check);
  const server = createHttpServer((req,res) => {
    if (req.url?.startsWith('/api/')) return options.app?.(req,res);
    void tests.handle(req,res,req.url==='/'?'':req.url ?? '').catch(error => sendJson(res,error instanceof HttpError ? error.status : 500,{error:String(error)}));
  });
  await new Promise<void>(resolve => server.listen(port,'127.0.0.1',resolve));
  t.after(async () => { await tests.close(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
  const base = `http://127.0.0.1:${port}`;
  const post = (route: string, body: Record<string, unknown>) => fetch(base+route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const finish = async (body: Record<string, string>) => {
    const started = performance.now(), start = await post('/start', body);
    assert.equal(start.status,202,await start.clone().text());
    const {id} = await start.json() as CheckRun;
    let saved: CheckRun | undefined;
    for (const deadline = Date.now()+45_000; !saved; await wait(20)) {
      const state = await (await fetch(base)).json() as TestState;
      saved = state.active ? undefined : state.history.find(row => row.id === id);
      if (Date.now() > deadline) assert.fail('the run was not finalized');
    }
    const elapsed = publishedAt - started;
    return { saved, elapsed, report: JSON.parse((await archive.file(id,'report',true,true)).text!), archive };
  };
  return Object.assign(finish, { post, base, archive });
}

// The ask (XR2-1204): Desktop > Recorder photo and Hands fails, rather than reading incomplete, when a photo or Hands take it
// stored cannot be opened again, and stays incomplete when the run ended before it stored one. The readings are the ones the
// recordings check gives for a real run against its Recorder (tools/pc-checks/pc-checks.test.mjs owns that they are): a
// 2048-byte 1920x1080 photo, and a 5.0633 s take that the closed Recorder would not open again.
const photo = { label:'Photo', stored:true, opened:true, bytes:2048, width:1920, height:1080, layout:'single', platform:'desktop' };
const takes = {
  opened: { label:'Hands recording', stored:true, opened:true, seconds:5.0633, platform:'desktop', previewSamples:48 },
  unopened: { label:'Hands recording', stored:true, opened:false, seconds:5.0633, platform:'desktop', reason:'POST /api/panel-extensions/bundled%3Ahand-recorder/skeleton answered 409: Recorder is closed' },
  unread: { label:'Hands recording', stored:true, opened:null, reason:'Read answered 503' },
  'ended early': { label:'Hands recording', stored:false, opened:false, reason:'The recording ended before it was stopped.' },
};
const expected = {
  opened: { outcome:'recorded', reason:undefined },
  unopened: { outcome:'failed', reason:'Hands take did not open again.' },
  unread: { outcome:'incomplete', reason:'Required observations are missing.' },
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

const app = 'bundled:launcher', projectId = 'debug-copy', selection = { app, platform:'desktop' };
const photoTest = { ...selection, check:'recordings', part:'capture' }, videoTest = { ...selection, check:'recorder-video', part:'video' };
const realRunner: Check = (run, io) => executeCheck({ ...run, prepared: { copy:{ id:projectId, dir:run.out, folder:run.out, label:'Test app' } } }, io);
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64');

test('Prerequisites can take longer than Play; admission and settling share the Play deadline and still save a result', async t => {
  const playMs = 4500;
  let lag = playMs + 300, runs = 0, unsettled = false;
  const unexpected = async () => { throw new Error('Prerequisite preparation is not part of Play'); };
  const finish = await debugTests(t, async (run, io) => { runs++; io.part(run.part); await wait(1000); return []; }, {
    playMs, ports:{
      requester:async () => { await wait(lag); return null; },
      prerequisites: { setup:unexpected, install:unexpected, headset:unexpected, installRuntime:unexpected, wait:unexpected,
        presets:async () => { await wait(lag); return 2; } },
      endCaptures:async () => { if (unsettled) await wait(4000); },
    },
  });
  const body = { ...selection, check:'handpresets', part:'first' };
  const rows = await finish.post('/prerequisites',body);
  assert.equal(rows.status,200);
  assert.ok((await rows.json()).items.every((item: { state: string }) => item.state === 'ready'));
  lag = 0;
  assert.equal((await finish(body)).report.outcome,'recorded');
  lag = playMs + 300;
  const admission = await finish(body);
  assert.equal(runs,1,'an expired admission must not launch');
  assert.match(admission.report.reason,/time limit/);
  assert.equal(admission.report.outcome,'incomplete');
  lag = 1200; unsettled = true;
  const settled = await finish(body);
  assert.match(settled.report.reason,/cleanup/i);
  assert.equal(settled.report.outcome,'incomplete');
  for (const { elapsed } of [admission, settled]) assert.ok(elapsed > 0 && elapsed <= playMs, `saved after ${elapsed.toFixed(0)} ms`);
});

test('the real Photo and Hands check saves a failed or incomplete result based on the actual readback', async t => {
  let imageStatus = 200, handsStatus = 200, takePhase = 'idle', invalidPhoto = false, invalidHands = false;
  const entry = { id:'take-1', duration:5, platform:'desktop' }, shot = { id:'photo-1', width:1, height:1, platform:'desktop' };
  const finish = await debugTests(t, realRunner, { app: recorderPanel((route, req, res) => {
    const capture = { phase:takePhase, take:takePhase === 'idle' ? null : entry, targets:[{ eligible:true, headerId:'h', targetEpoch:'e' }] };
    if (route.endsWith('/capture-start')) { takePhase = 'recording'; return sendJson(res,200,{ ...capture, phase:takePhase, take:entry }); }
    if (route.endsWith('/capture-stop')) { takePhase = 'saved'; return sendJson(res,200,{}); }
    if (route.endsWith('hand-recorder/state')) return sendJson(res,200,{ capture, entries:takePhase === 'saved' ? [entry] : [] });
    if (route.endsWith('/skeleton')) return sendJson(res,handsStatus,{ id:entry.id, count:1, entries:0, times:invalidHands ? '' : 'AAAAAAAAAAA=', offsets:'AAAAAAAAAAA=', ids:'', joints:'', durationMs:5000 });
    if (route.endsWith('/capture')) return sendJson(res,200,shot);
    if (route.endsWith('/list')) return sendJson(res,200,{ screenshots:[shot] });
    if (route.endsWith('/image')) { res.writeHead(imageStatus,{'content-type':'image/png'}); return res.end(invalidPhoto ? Buffer.from('broken') : pixel); }
  }) });
  for (const mode of ['opened', 'Photo missing', 'Hands missing', 'Photo broken', 'Hands broken']) {
    takePhase = 'idle'; imageStatus = mode === 'Photo missing' ? 503 : 200; handsStatus = mode === 'Hands missing' ? 503 : 200;
    invalidPhoto = mode === 'Photo broken'; invalidHands = mode === 'Hands broken';
    const { saved, report } = await finish(photoTest);
    const outcome = mode === 'opened' ? 'recorded' : mode.endsWith('missing') ? 'incomplete' : 'failed';
    assert.deepEqual([saved.outcome, report.outcome], [outcome, outcome], mode);
    if (outcome !== 'recorded') assert.match(report.reason,new RegExp(mode.split(' ')[0]));
  }
});

test('an unidentified late Video Start saves Incomplete and only stops the owned app', async t => {
  let held: import('node:http').ServerResponse | undefined;
  const stops: string[] = [], playMs = 7500;
  let delayLaunch = false;
  const finish = await debugTests(t, realRunner, { playMs, app:recorderPanel((route, req, res) => {
    if (delayLaunch && route === `/api/projects/${projectId}/run`) { held = res; return res.flushHeaders(); }
    if (route === '/api/run/stop-owned') { held?.end(JSON.stringify({ id:'late' })); stops.push(route); }
    if (route.endsWith('/list')) return sendJson(res,200,{ video:{ phase:'idle', id:null }, videos:[] });
    if (route.endsWith('/video-formats')) return sendJson(res,200,{ formats:['h264'] });
    if (route.endsWith('/video-start')) { held = res; return res.flushHeaders(); }
    if (route.endsWith('/video-stop')) stops.push(route);
  }) });
  const { saved, report } = await finish(videoTest);
  assert.ok(held,'Start reached the Recorder');
  assert.deepEqual(stops,['/api/run/stop-owned']);
  assert.equal(saved.outcome,'incomplete');
  assert.equal(report.outcome,'incomplete');
  assert.match(report.reason,/time limit/i);
  assert.ok(report.finalized - report.start <= playMs);
  delayLaunch = true; held = undefined; stops.length = 0;
  const launch = await finish(photoTest);
  assert.ok(held,'the app launch reached the panel');
  assert.equal(launch.report.outcome,'incomplete');
  assert.match(launch.report.reason,/time limit/i);
  assert.deepEqual(stops,['/api/run/stop-owned']);
  assert.ok(launch.elapsed > 0 && launch.elapsed <= playMs);
});

function recorderPanel(answer: (route: string, ...args: Parameters<RequestListener>) => void): RequestListener {
  let running = false, stereo = false;
  return (req,res) => {
    const route = new URL(req.url!, 'http://localhost').pathname;
    if (route === `/api/projects/${projectId}/run`) running = true;
    answer(route,req,res);
    if (res.headersSent) return;
    if (route === '/api/ping') return sendJson(res,200,{ app:'ds-control-panel', repo:null, workspace:'fixture' });
    if (route === '/api/projects') return sendJson(res,200,{ projects:[{ id:app, name:'Test app' }] });
    if (route === `/api/projects/${encodeURIComponent(app)}/portable-run/platform/desktop`) return sendJson(res,200,{ values:{} });
    if (route === `/api/projects/${projectId}/portable-run`) return sendJson(res,200,{ platform:'desktop', receipt:'ok', values:{} });
    if (route === `/api/projects/${projectId}/run`) return sendJson(res,200,{});
    if (route === '/api/run/state') return sendJson(res,200,running ? { phase:'running', projectId, startedMs:1, status:{ stereo, eyeW:320, eyeH:120, pageFps:60 } } : { phase:'idle' });
    if (route === '/api/run/view') {
      void (async () => { const chunks = []; for await (const chunk of req) chunks.push(chunk); stereo = !JSON.parse(Buffer.concat(chunks).toString()).flat; sendJson(res,200,{}); })();
      return;
    }
    if (route === '/api/run/stop-owned') { running = false; return sendJson(res,200,{}); }
    sendJson(res,404,{ error:route });
  };
}

test('Video reads each settled clip and reports transient readback separately from broken stored data', async t => {
  const kept = new Map<string, { id: string; state: string; reason?: string; width: number; height: number; durationMs: number }>();
  const clip = await fs.readFile(path.join(import.meta.dirname,'fixtures','video','sbs-red-blue.mp4'));
  let id = '', views = 0, broken = false, downloaded = new Set<string>();
  const settle = (reason?: string) => {
    if (!id) return;
    kept.set(id,{ id, width:320, height:120, durationMs:2000, state:reason ? 'partial' : 'saved', reason }); id = '';
  };
  const finish = await debugTests(t, realRunner, { app:recorderPanel((route,req,res) => {
    if (route === '/api/run/view' && ++views === 3) settle('Size changed');
    if (route === '/api/run/stop-owned') settle();
    if (route.endsWith('/list')) return sendJson(res,200,{ video:{ phase:id ? 'recording' : 'idle', id:id || null }, videos:[...kept.values()] });
    if (route.endsWith('/video-formats')) return sendJson(res,200,{ formats:['h264'] });
    if (route.endsWith('/video-start')) { id = `clip-${kept.size + 1}`; return sendJson(res,200,{ id }); }
    if (route.endsWith('/video-stop')) { settle(); return sendJson(res,200,{}); }
    if (route.endsWith('/video')) {
      const take = new URL(req.url!, 'http://localhost').searchParams.get('id')!;
      if (take === 'clip-1') { res.writeHead(broken ? 404 : 503); return res.end(); }
      downloaded.add(take);
      res.writeHead(req.headers.range ? 206 : 200); return res.end(req.headers.range ? clip.subarray(0,1024) : clip);
    }
  }) });
  for (broken of [false, true]) {
    kept.clear(); downloaded = new Set(); views = 0;
    const { saved, report } = await finish(videoTest);
    assert.deepEqual([saved.outcome, report.outcome], broken ? ['failed','failed'] : ['incomplete','incomplete']);
    assert.match(report.reason,broken ? /clip download: Read answered 404/ : /clip download: Read answered 503/);
    assert.deepEqual([...downloaded],['clip-2','clip-3','clip-4']);
    assert.equal(kept.get('clip-3')?.reason,'Size changed');
  }
});

// A video probe the test started is ended before the result closes, and what it did reaches the saved log itself: the engine's
// own request is rejected on Stop, so the log would otherwise say only Stopped.
const probeBody = { ...selection, check:'eyes', part:'cable', platform:'headset', app:'bundled:ui-kit' };
const hangingCheck: Check = async (run, io) => {
  io.part(run.part);
  io.createLog(path.join(run.out, 'pc-check-eyes-2027-01-01-120000.txt')).record('Cable MR clip: started');
  await new Promise((_, reject) => io.signal.addEventListener('abort', () => reject(new Error('The check stopped.')), { once: true }));
  return [];
};
async function stopped(finish: Awaited<ReturnType<typeof debugTests>>) {
  const start = await finish.post('/start', probeBody), { id } = await start.json() as CheckRun;
  await wait(200);
  await finish.post('/stop', { run: id });
  let saved: CheckRun | undefined;
  for (const deadline = Date.now() + 20_000; !saved; await wait(20)) {
    const state = await (await fetch(finish.base)).json() as TestState;
    saved = state.active ? undefined : state.history.find(row => row.id === id);
    if (Date.now() > deadline) assert.fail('the run was not finalized');
  }
  return { saved, text: (await finish.archive.output(id)).text };
}

test('Stop during a video probe saves whether its recording was confirmed stopped and which clip stays on the Quest', async t => {
  let settled = 0;
  const finish = await debugTests(t, hangingCheck, { ports: { settle: async () => { settled++; await wait(150); return { lines: ['Video probe: The test ended during the recording; its recording was stopped and the clip is left on the headset', 'Video probe file left on the Quest: Video-1.mp4 in Oculus/VideoShots on internal storage'], unconfirmed: false }; } } });
  const { saved, text } = await stopped(finish);
  assert.equal(settled, 1);
  assert.equal(saved.outcome, 'stopped');
  assert.match(text, /Video probe: The test ended during the recording; its recording was stopped/);
  assert.match(text, /Video probe file left on the Quest: Video-1\.mp4 in Oculus\/VideoShots on internal storage/);
});

test('a probe whose recording was not confirmed stopped is named in the saved log, and a recorded run reads incomplete', async t => {
  const finish = await debugTests(t, async (run, io) => { io.part(run.part); io.createLog(path.join(run.out, 'pc-check-eyes-2027-01-01-120000.txt')).record('Cable MR clip: done'); io.measurements({ phases:[] }); return []; },
    { ports: { settle: async () => ({ lines: ['Video probe: the recorder was not confirmed stopped'], unconfirmed: true }) } });
  const { saved, report } = await finish(probeBody);
  assert.equal(saved.outcome, 'incomplete');
  assert.match(report.reason, /not confirmed stopped/);
  assert.match((await finish.archive.output(saved.id)).text, /Video probe: the recorder was not confirmed stopped/);
});

test('a probe that cannot finish its cleanup does not hold Results past the Play deadline, and the log says so', async t => {
  const playMs = 4500;
  const finish = await debugTests(t, hangingCheck, { playMs, ports: { settle: () => new Promise(() => {}) } });
  const started = performance.now();
  const { saved, text } = await stopped(finish);
  assert.ok(performance.now() - started <= playMs + 1500, `saved after ${(performance.now() - started).toFixed(0)} ms`);
  assert.match(text, /Video probe: cleanup not confirmed before the time limit; its recording may still be running/);
  assert.notEqual(saved.outcome, 'recorded');
});
