import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { test } from 'node:test';
import path from 'node:path';
import fs from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { TestArchive } from '../src/debug-test-archive.ts';
import { inspectZip } from '../src/artifact-zip.ts';
import { DebugTests } from '../src/debug-tests.ts';
import { HttpError, sendJson } from '../src/http.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import type { CheckRun, TestState } from '../ui/shared/models/debug-tests.ts';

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
    await io.answer('Is the newly opened app visible and drawing?', ['Visible'], io.signal);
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
      const custom = check==='pointer-input' ? (end==='stop' ? String.raw`At C:\Users\Field\notes.txt` : 'Right model flickers near the edge') : null;
      const savedAnswer = custom && end==='stop' ? 'At [path omitted]' : custom ?? answer;
      assert.equal((await post('/answer',{run:id,prompt:prompt.id,answer:custom ?? answer})).status,200);
      const nextPrompt = await until(s=>s.active?.id===id && s.active.prompt?.id !== prompt.id ? s.active.prompt ?? undefined : undefined);
      assert.equal((await post('/answer',{run:id,prompt:nextPrompt.id,answer:'Visible'})).status,200);
      if (end==='next') await until(s=>s.active?.canAdvance ? true : undefined);
      assert.equal((await post(`/${end}`,{run:id})).status,200);
      await until(s=>!s.active && s.history.find(run=>run.id===id) || undefined);
      const { text } = await archive.file(id,'report',true,true);
      const report = JSON.parse(text!);
      assert.deepEqual(report.observations,[{part:part==='all'?null:part,attempt:1,question,answer:savedAnswer},{part:part==='all'?null:part,attempt:1,question:'Is the newly opened app visible and drawing?',answer:'Visible'}],`${check} after ${end}`);
      await assert.rejects(fs.stat(path.join(archive.folder({id,check}),'observations.txt')),{code:'ENOENT'});
      if (custom) {
        const zip = await archive.file(id,'archive',false,true), entries = new Map<string,string>();
        await inspectZip(zip.full,async (name,stream) => {
          const chunks:Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
          entries.set(name,Buffer.concat(chunks).toString('utf8'));
        });
        const zipped = JSON.parse(entries.get('report.json')!);
        assert.equal(zipped.observations[0].answer,savedAnswer);
        if (end==='stop') assert.ok(!entries.get('report.json')!.includes('Field'));
      }

    }
  }
});

test('Debug Tests reports preserve package and unknown diagnostics', async t => {
  const archive = new TestArchive(await temporaryDirectory(t,{prefix:'debug-test-diagnostics'}));
  const reasons = [
    'POST /api/projects/pc-headset-package-43a8e41f-e45a-4da0-8c8d-a5a2cac4daf1/package answered 409: The workspace packages no longer match its lockfile.',
    'Unexpected preparation failure',
  ];
  for (const diagnostic of reasons) {
    const run: CheckRun = {id:crypto.randomUUID(),check:'headset-package',part:'offline',platform:'headset',app:'bundled:ui-kit',build:'test',start:Date.now(),status:'Running',outcome:'running',current:null,completed:[],prompt:null,instruction:diagnostic,diagnostic,attempt:1,files:[]};
    const lock = await archive.lock();
    try { await archive.begin(run); await archive.finish({...run,status:'Done',outcome:'failed'},[],[]); }
    finally { await lock.release(); }
    const {text} = await archive.file(run.id,'report',true,true);
    assert.equal(JSON.parse(text!).diagnostic,diagnostic);
  }
});
