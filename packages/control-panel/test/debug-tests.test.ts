import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import fs from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import type { CheckRun, TestState } from '../ui/shared/models/debug-tests.ts';
import { resolveReport } from '../../../tools/pc-checks/reports.mjs';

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
  assert.equal((await post('stop',{run:'another-run'})).status,409);
  assert.equal((await post('start',selection)).status,409);
  assert.equal((await post('stop',{run:id})).status,200);
  const completed=(await until(s=>s.history.some(r=>r.id===id))).history.find(r=>r.id===id)!;
  assert.equal(completed.outcome,'stopped'); assert.deepEqual(completed.completed,[]);
  assert.equal(app.panel.runner.state().phase,'idle'); assert.equal(app.panel.jobs.list().length,0);
  const artifact=completed.files.find(f=>f.reference)!, raw=completed.files.find(f=>!f.reference)!;
  assert.ok(raw.name.endsWith('.txt')); assert.equal((await post('file',{run:id,artifact:raw.id})).status,500);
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
});
