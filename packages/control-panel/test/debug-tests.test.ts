import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer as createHttpServer } from 'node:http';
import { test } from 'node:test';
import path from 'node:path';
import fs from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { TestArchive } from '../src/debug-test-archive.ts';
import { DebugTests } from '../src/debug-tests.ts';
import { HttpError, sendJson } from '../src/http.ts';
import { inspectZip } from '../src/artifact-zip.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import type { CheckRun, TestState } from '../ui/shared/models/debug-tests.ts';
import { resolveReport } from '@xr-build/pc-checks/reports';

test('Debug Test: an offline package part without Headset Setup can stop and publish only its own failed preparation', async t => {
  const workspace = await temporaryDirectory(t,{prefix:'test-preparation'}), diagnosticsDir = path.join(workspace,'diagnostics');
  const app = createServer({ repo:REPO, workspace, diagnosticsDir, port:await freePort() });
  await new Promise<void>(resolve=>app.server.listen(app.port,'127.0.0.1',resolve));
  t.after(()=>app.close());
  const post = (route:string,body:object) => fetch(`${app.url}api/debug/tests/${route}`, {method:'POST',headers:{origin:new URL(app.url).origin,'content-type':'application/json'},body:JSON.stringify(body)});
  const state = async () => (await (await fetch(app.url+'api/debug/tests')).json()) as TestState;
  const until = async (condition:(s:TestState)=>boolean) => {
    const deadline=Date.now()+30000;
    for (;;) { const current=await state(); if(condition(current))return current; if(Date.now()>deadline)assert.fail(`Test did not reach expected state: ${current.active?.instruction}`); await pause(30); }
  };
  const selection = {check:'headset-package',part:'offline',platform:'headset',app:'bundled:ui-kit'};
  assert.equal((await post('start',{...selection,platform:'browser'})).status,400);
  const started=await post('start',selection); assert.equal(started.status,202);
  const {id}=await started.json() as CheckRun;
  const failed=(await until(s=>s.active?.prompt?.recovery===true)).active!;
  assert.match(failed.instruction,/Headset Setup/); assert.equal(failed.current,null); assert.deepEqual(failed.completed,[]);
  // A test still preparing holds the host as a running app does: Restart and Rebuild wait and Update queues.
  assert.equal(app.panel.debugTestHeld,true,'a preparing test holds the host');
  assert.equal((await post('stop',{run:'another-run'})).status,409);
  assert.equal((await post('start',selection)).status,409);
  // The approved Results rows offer Delete only for finished runs; the server refuses the running one too.
  assert.equal((await post('delete',{run:id})).status,409);
  assert.equal((await post('stop',{run:id})).status,200);
  const completed=(await until(s=>s.history.some(r=>r.id===id))).history.find(r=>r.id===id)!;
  assert.equal(completed.outcome,'stopped'); assert.deepEqual(completed.completed,[]);
  // The report is saved before the run lets go of its archive lease and then of the host.
  for (const deadline=Date.now()+30000; app.panel.debugTestHeld && Date.now()<deadline;) await pause(30);
  assert.equal(app.panel.debugTestHeld,false,'stopping the test releases the host');
  assert.ok(completed.finalized! >= completed.start, 'a result row shows how long its run took');
  assert.equal(app.panel.runner.state().phase,'idle'); assert.equal(app.panel.jobs.list().length,0);
  const artifact=completed.files.find(f=>f.reference)!, raw=completed.files.find(f=>f.name.endsWith('.txt'))!;
  assert.ok(raw.name.endsWith('.txt')); assert.equal((await post('file',{run:id,artifact:raw.id})).status,403);
  const read=(key:string)=>fs.readFile(path.join(diagnosticsDir,'test-runs',key));
  const bytes=await resolveReport(read,artifact.reference), report=JSON.parse(bytes.toString());
  assert.equal(report.run,id);assert.equal(report.scope,'offline');assert.equal(report.outcome,'stopped');
  assert.ok(!bytes.toString().includes(workspace)); assert.deepEqual(report.completed,[]);
  const request={source:report.source,check:report.check,app:report.app,scope:report.scope,platform:report.platform,build:report.build,after:report.start,seen:[]};
  assert.deepEqual(await resolveReport(read,request),bytes);
  await assert.rejects(resolveReport(read,{...request,seen:[id]}),/No matching/);
  await assert.rejects(resolveReport(read,{...request,build:'different'}),/No matching/);
  await assert.rejects(resolveReport(read,artifact.reference!.replace(/\/report$/,'/'+raw.id)),/Invalid/);
  await fs.appendFile(path.join(diagnosticsDir,'test-runs',id,'report.json'),' ');
  await assert.rejects(resolveReport(read,artifact.reference),/manifest/);
  assert.equal((await post('file',{run:id,artifact:'report'})).status,409);
  // Deleting a result removes its report and its local captures, as retention does, and then its row.
  assert.equal((await post('delete',{run:id})).status,200);
  assert.ok(!(await state()).history.some(r=>r.id===id));
  for (const directory of [path.join(diagnosticsDir,'test-runs',id),path.join(diagnosticsDir,'test-captures',id)]) await assert.rejects(fs.stat(directory),{code:'ENOENT'});
  assert.equal((await post('delete',{run:id})).status,404);
});

function admission(): CheckRun {
  return {id:randomUUID(),check:'headset',part:'wifi',platform:'headset',app:'bundled:ui-kit',start:Date.now(),build:'unavailable',status:'Running',outcome:'running',current:null,completed:[],instruction:'Preparing',attempt:1,prompt:null,files:[]};
}

test('Debug Test recovery retains the admitted selection when the last journal is torn and removes only its reserved copy', async t=>{
  const workspace=await temporaryDirectory(t,{prefix:'debug-test-restart'}), diagnosticsDir=path.join(workspace,'diagnostics');
  for (const replace of [false,true]) {
    const run=admission(), archive=new TestArchive(diagnosticsDir,{projects:workspace,recycle:async()=>assert.fail('first panel did not restart')});
    const lease=await archive.lock();
    try {
      await archive.begin(run);
      const directory=path.join(workspace,'projects','apps',`pc-headset-${run.id}`);
      await fs.mkdir(directory,{recursive:true}); await archive.reserveCopy(run.id,directory);
      if (replace) { await fs.rename(directory,directory+'-moved'); await fs.mkdir(directory); }
      await fs.writeFile(path.join(archive.folder(run.id),'journal.json'),'{');
    } finally {await lease.release();}
    const panel=createServer({repo:REPO,workspace,diagnosticsDir,port:await freePort()});
    await new Promise<void>(resolve=>panel.server.listen(panel.port,'127.0.0.1',resolve));
    try {
      const response=await fetch(panel.url+'api/debug/tests');assert.equal(response.status,200);
      const {history}=await response.json() as TestState, recovered=history.find(row=>row.id===run.id);
      assert.ok(recovered); assert.equal(recovered.outcome,'interrupted'); assert.equal(recovered.part,'wifi'); assert.deepEqual(recovered.completed,[]);
      const copy=path.join(workspace,'projects','apps',`pc-headset-${run.id}`);
      if (replace) assert.ok((await fs.stat(copy)).isDirectory()); else await assert.rejects(fs.stat(copy),{code:'ENOENT'});
    } finally {await panel.close();}
  }
});

test('Debug Test points to an existing owner workspace but finalizes an interrupted test once its workspace moves', async t=>{
  const root=await temporaryDirectory(t,{prefix:'debug-test-owner'}), original=path.join(root,'original'), workspace=path.join(root,'other'), diagnosticsDir=path.join(root,'diagnostics');
  const archive=new TestArchive(diagnosticsDir,{projects:original,recycle:async()=>assert.fail('the original panel is not recovering')}), run=admission();
  const relative=path.join('projects','apps',`pc-headset-${run.id}`);
  await fs.mkdir(path.join(original,relative),{recursive:true}); await fs.mkdir(workspace);
  const lease=await archive.lock();
  try { await archive.begin(run); await archive.reserveCopy(run.id,path.join(original,relative)); } finally { await lease.release(); }
  const other=createServer({repo:REPO,workspace,diagnosticsDir,port:await freePort()});
  await new Promise<void>(resolve=>other.server.listen(other.port,'127.0.0.1',resolve)); t.after(()=>other.close());
  const state=async()=>await (await fetch(other.url+'api/debug/tests')).json() as TestState;
  const held=await state(); assert.equal(held.busy,true); assert.match(held.error ?? '',/Open the workspace that owns the interrupted test/);
  const moved=path.join(root,'moved'); await fs.rename(original,moved);
  const recovered=await state(); assert.equal(recovered.busy,false); assert.equal(recovered.error,null);
  assert.equal(recovered.history.find(row=>row.id===run.id)?.outcome,'interrupted');
  assert.ok((await fs.stat(path.join(moved,relative))).isDirectory());
  await assert.rejects(fs.stat(path.join(archive.folder(run.id),'copy.json')),{code:'ENOENT'});
});

test('Debug Test retention expires the published report and private capture together',async t=>{
  const root=await temporaryDirectory(t,{prefix:'debug-test-expiry'}), archive=new TestArchive(root), run=admission();
  const lease=await archive.lock();
  try { await archive.begin(run); run.status='Done';run.outcome='stopped';await archive.finish(run,[],[]); }
  finally {await lease.release();}
  const captured=path.join(archive.folder(run.id),'recording');await fs.mkdir(captured);await fs.writeFile(path.join(captured,'camera.frames'),'private');
  t.mock.timers.enable({apis:['Date'],now:Date.now()+31*86400000});
  await archive.recoverIfIdle(); assert.deepEqual(await archive.index(),[]);
  for (const directory of [archive.folder(run.id),path.join(archive.publicRoot,run.id)]) await assert.rejects(fs.stat(directory),{code:'ENOENT'});
});

test('Debug Test keeps its catalog on a report-save failure and retries recovery on the next read',async t=>{
  const workspace=await temporaryDirectory(t,{prefix:'debug-test-save'}), root=path.join(workspace,'diagnostics');
  const archive=new TestArchive(root), run=admission(), lock=await archive.lock();
  try {await archive.begin(run);} finally {await lock.release();}
  const blocked=path.join(archive.publicRoot,run.id,'report.json'); await fs.mkdir(blocked,{recursive:true});
  const panel=createServer({repo:REPO,workspace,diagnosticsDir:root,port:await freePort()});
  await new Promise<void>(resolve=>panel.server.listen(panel.port,'127.0.0.1',resolve)); t.after(()=>panel.close());
  const read=async()=>{const r=await fetch(panel.url+'api/debug/tests');assert.equal(r.status,200);return await r.json() as TestState;};
  const failure=await read();assert.match(failure.error??'',/recover the last report/);assert.ok(failure.catalog.some(c=>c.id===run.check));assert.deepEqual(failure.history,[]);
  await fs.rmdir(blocked);
  const restored=await read();assert.equal(restored.error,null);assert.equal(restored.history.find(r=>r.id===run.id)?.outcome,'interrupted');
});

// The file-copy request is limited to a finalized run's report and test log; paired readers still get its manifested report.
test('Debug Tests downloads one saved artifact by ID without exposing raw captures or the paths in a legacy log', async t => {
  const workspace = await temporaryDirectory(t,{prefix:'debug-test-share'}), diagnosticsDir = path.join(workspace,'diagnostics');
  const archive = new TestArchive(diagnosticsDir), run = { ...admission(), check:'inputs', part:'all', current:'controllers', completed:['hands'] };
  const logName = 'pc-check-inputs-2026-12-31-181724-Controller input.txt';
  const log = String.raw`Open C:\Users\Field Tester\Documents\controller-check.txt`+'\nControls responded on the first attempt.\n';
  const reason = 'POST /api/projects/pc-headset-package-43a8e41f-e45a-4da0-8c8d-a5a2cac4daf1/package answered 409: The workspace packages no longer match its lockfile, so plugin packagers may not load. Press Rebuild to install them.';
  const lease = await archive.lock();
  try {
    await archive.begin(run);
    await fs.writeFile(path.join(archive.folder(run.id),logName),log);
    await fs.writeFile(path.join(archive.folder(run.id),'pc-check-inputs-2026-12-31-181724-hand-timeline.json'),'[]');
    await archive.finish({...run,status:'Done',outcome:'failed',instruction:reason,diagnostic:reason},[],[{at:run.start,stage:'part:hands'},{at:run.start,stage:'part:controllers'}]);
  } finally { await lease.release(); }
  const files=(await archive.history())[0].files, artifact=files.find(file=>file.name===logName)!.id;
  const raw=files.find(file=>file.name.endsWith('timeline.json'))!.id;
  const panel=createServer({repo:REPO,workspace,diagnosticsDir,port:await freePort()});
  await new Promise<void>(resolve=>panel.server.listen(panel.port,'127.0.0.1',resolve)); t.after(()=>panel.close());
  const call=(route:string,body:object,extra:Record<string,string>={})=>fetch(`${panel.url}api/debug/tests/${route}`,{
    method:'POST',headers:{origin:new URL(panel.url).origin,'content-type':'application/json',...extra},body:JSON.stringify(body),
  });
  const selected={run:run.id,artifact};
  const remote=await call('copy-file',selected,{'x-forwarded-for':'192.0.2.16'});
  assert.equal(remote.status,409);
  assert.deepEqual(await remote.json(),{error:'Copy file is available only on the computer running the panel.'});
  assert.equal((await call('download-file',{run:randomUUID(),artifact})).status,404);
  assert.equal((await call('download-file',{...selected,artifact:logName,path:path.join(workspace,logName)})).status,404);
  assert.equal((await call('download-file',{...selected,artifact:raw})).status,403);
  const downloaded=await call('download-file',selected);
  assert.equal(downloaded.status,200);
  assert.equal(downloaded.headers.get('content-disposition'),`attachment; filename="${logName}"`);
  assert.equal(await downloaded.text(),'Open [path omitted]\nControls responded on the first attempt.\n');
  assert.equal(await fs.readFile(path.join(archive.folder(run.id),logName),'utf8'),log,'the private original is unchanged');
  const receipt=await call('download-file',{...selected,artifact:'report'});
  assert.equal(receipt.status,200);
  const bytes=Buffer.from(await receipt.arrayBuffer()), report=JSON.parse(bytes.toString());
  assert.deepEqual(report.steps,[{name:'Hands only',outcome:'recorded'},{name:'Controllers only',outcome:'failed'},{name:'Both',outcome:'not run'}]);
  assert.equal(report.during,'Controllers only'); assert.equal(report.reason,reason);
  const read=(key:string)=>fs.readFile(path.join(archive.publicRoot,key));
  assert.deepEqual(await resolveReport(read,report.reference),bytes);
});

// The requested JSON-only result: these real prompts exercise the same answer boundary used by the hardware drivers.
// The driver stops at that boundary, so each case can be checked without launching an app or borrowing a headset.
test('Debug Tests keeps accepted questions and answers in JSON through Next and Stop, without writing new observations.txt', async t => {
  const fixtures = [
    ['wake','cable','headset','Is the headset off your head with its screen dark?','Ready to press Play'],
    ['connection','cable','headset','Put the headset back on. Continue when you see the home view.','Home view'],
    ['headset-package','library','headset','Open from library: is the app immersive with hands?','Yes'],
    ['pointer-input','pointer','headset','Controller Off: the controller models should go, leaving their rays. When did it change?','Within a second'],

    ['handlook','vr','headset','Touch a button with your left hand. Did it respond?','Responded'],
    ['inputs','both','headset','Raise your hands, then press a controller trigger. What worked?','Controller also worked'],
    ['mode','all','headset',"Cable: was the room visible in MR and the app's own background in VR?",'Yes, both'],
    ['headset','wifi','headset','Unplug the cable, then continue.','Continue'],
    ['launch','open','browser','Is the newly opened app visible and drawing?','Visible'],
    ['webxr-hands','browser','headset','Is the newly opened app visible and drawing?','Visible'],
    ['eyewidth','visual','desktop','Look at thin edges, small text and your hand at Panel. What changed?','No difference'],
  ];
  const workspace = await temporaryDirectory(t,{prefix:'debug-test-answers'}), archive = new TestArchive(workspace), port = await freePort();
  const pointerDisplay = {question:'When do the models disappear?', settings:'Controller: Off'};
  let notify = () => {};
  const tests = new DebugTests({ core:REPO, port, archive, busy:()=>false, changed:()=>notify(), log:()=>{}, available:async()=>true, hold:()=>()=>{} }, async (run, io) => {
    const fixture = fixtures.find(([check]) => check === run.check)!;
    if (run.part !== 'all') io.part(run.part);
    await io.answer(fixture[3], [fixture[4]], io.signal, run.check==='pointer-input' ? pointerDisplay : undefined);
    io.signal.throwIfAborted();
    const next = io.advance!();
    try { await pause(60_000, undefined, { signal:AbortSignal.any([io.signal,next.signal]) }); }
    catch (error) { if (!next.signal.aborted) throw error; }
    finally { next.end(); }
    return [];
  });
  const server = createHttpServer((req,res) => void tests.handle(req,res,req.url==='/'?'':req.url ?? '').catch(error => sendJson(res,error instanceof HttpError ? error.status : 500,{error:String(error)})));
  await new Promise<void>(resolve => server.listen(port,'127.0.0.1',resolve));
  t.after(async () => { await tests.close(); await new Promise<void>(resolve => server.close(() => resolve())); });
  const base = `http://127.0.0.1:${port}`;
  const post = (route:string,body:object) => fetch(base+route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const state = async () => await (await fetch(base)).json() as TestState;
  async function until<T>(read:(s:TestState)=>T|undefined): Promise<T> {
    const end = AbortSignal.timeout(10_000);
    for (;;) {
      const changed = Promise.withResolvers<void>(); notify = () => changed.resolve();
      const value = read(await state()); if (value !== undefined) return value;
      if (end.aborted) assert.fail('Debug Tests did not reach the expected run state');
      await new Promise<void>((resolve,reject) => {
        const expired = () => reject(new Error('Debug Tests did not reach the expected run state'));
        end.addEventListener('abort',expired,{once:true});
        void changed.promise.then(() => { end.removeEventListener('abort',expired); resolve(); });
      });
    }
  }
  for (const [check,part,platform,question,answer] of fixtures) {
    for (const end of ['next','stop']) {
      const start = await post('/start',{check,part,platform,app:'bundled:ui-kit'});
      assert.equal(start.status,202,`${check}: ${await start.clone().text()}`);
      const {id} = await start.json() as CheckRun;
      const prompt = await until(s=>s.active?.id===id ? s.active.prompt ?? undefined : undefined);
      // The short setting and wearer cue belong only in the dialog; the following report assertion owns the original question.
      assert.deepEqual({question:prompt.question, settings:prompt.settings}, check==='pointer-input' ? {question:'When do the models disappear?', settings:'Controller: Off'} : {question, settings:undefined});
      const custom = check==='pointer-input' && end==='stop' ? 'Right model flickers near the edge' : null;
      assert.equal((await post('/answer',{run:id,prompt:prompt.id,answer:custom ?? answer})).status,200);
      if (end==='next') await until(s=>s.active?.canAdvance ? true : undefined);
      assert.equal((await post(`/${end}`,{run:id})).status,200);
      await until(s=>!s.active && s.history.find(run=>run.id===id) || undefined);
      const { text } = await archive.file(id,'report',true,true);
      const report = JSON.parse(text!);
      assert.deepEqual(report.observations,[{part:part==='all'?null:part,attempt:1,question,answer:custom?'Custom observation (local only)':answer}],`${check} after ${end}`);
      await assert.rejects(fs.stat(path.join(archive.folder(id),'observations.txt')),{code:'ENOENT'});
      if (custom) {
        const evidence = JSON.parse(await fs.readFile(path.join(archive.folder(id),'evidence.json'),'utf8'));
        assert.deepEqual(evidence.privateAnswers,[{observation:0,answer:custom}]);
        assert.ok(!text!.includes(custom));
      }
    }
  }
});

// The archive request covers exactly the downloadable rows, including privacy-filtered legacy rows and no capture.
test('Debug Tests ZIP matches every listed file for recorded, stopped and older results', async t => {
  const workspace = await temporaryDirectory(t,{prefix:'debug-test-zip'}), diagnosticsDir = path.join(workspace,'diagnostics');
  const archive = new TestArchive(diagnosticsDir), panel = createServer({ repo:REPO, workspace, diagnosticsDir, port:await freePort() });
  await new Promise<void>(resolve=>panel.server.listen(panel.port,'127.0.0.1',resolve)); t.after(()=>panel.close());
  const call = (route:string,run:string,artifact?:string) => fetch(`${panel.url}api/debug/tests/${route}`,{
    method:'POST',headers:{origin:new URL(panel.url).origin,'content-type':'application/json'},body:JSON.stringify({run,artifact}),
  });
  const question = 'Where is the dot when you point at a button?', answer = 'On target';
  const log = 'pc-check-pointer-input-2026-12-31-183627-Live Pointer.txt';
  const cases = [{ outcome:'recorded', legacy:false }, { outcome:'stopped', legacy:false }, { outcome:'recorded', legacy:true }] as const;
  for (const {outcome,legacy} of cases) {
    const run = { ...admission(), check:'pointer-input', part:'pointer', current:'pointer', shareableLog:!legacy };
    const lock = await archive.lock();
    try {
      await archive.begin(run);
      await fs.writeFile(path.join(archive.folder(run.id),log),legacy ? String.raw`Read C:\Users\Field Tester\Documents\pointer-check.txt` : 'Controller models and rays were visible.');
      await fs.writeFile(path.join(archive.folder(run.id),'pc-check-pointer-input-2026-12-31-183627-hand-timeline.json'),'[]');
      if (legacy) await fs.writeFile(path.join(archive.folder(run.id),'observations.txt'),`${question}\nPrivate wearer note\n`);
      await archive.finish({...run,status:'Done',outcome},[{part:'pointer',attempt:1,question,answer}],[]);
    } finally { await lock.release(); }
    const saved = (await archive.history()).find(item=>item.id===run.id)!;
    const bundle = await call('download-file',run.id,'archive');
    assert.equal(bundle.status,200); assert.match(bundle.headers.get('content-disposition')!,/^attachment; filename="pc-check-pointer-input-\d{4}-\d{2}-\d{2}-\d{6}\.zip"$/);
    const file = path.join(workspace,`${run.id}.zip`); await fs.writeFile(file,Buffer.from(await bundle.arrayBuffer()));
    const names = ['report.json',log,...legacy?['observations.txt']:[]];
    const entries = new Map<string,Buffer>();
    await inspectZip(file,async (name,stream) => {
      const chunks:Buffer[]=[];
      for await (const chunk of stream) chunks.push(Buffer.from(chunk));
      entries.set(name,Buffer.concat(chunks));
    });
    assert.deepEqual([...entries.keys()].sort(),names.sort());
    for (const name of names) {
      const individual = await call('download-file',run.id,saved.files.find(item=>item.name===name)!.id);
      assert.equal(individual.status,200);
      assert.deepEqual(entries.get(name),Buffer.from(await individual.arrayBuffer()),`${outcome}${legacy?' legacy':''}: ${name}`);
    }
    if (legacy) {
      assert.equal(entries.get('observations.txt')!.toString(),`${question}\n${answer}\n`);
      assert.equal(entries.get(log)!.toString(),'Read [path omitted]');
      assert.equal(await fs.readFile(path.join(archive.folder(run.id),'observations.txt'),'utf8'),`${question}\nPrivate wearer note\n`);
    }
    assert.equal((await call('delete',run.id)).status,200);
    await assert.rejects(fs.stat(path.join(archive.folder(run.id),saved.files[0].name)),{code:'ENOENT'});
  }
});
