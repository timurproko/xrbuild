import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { test } from 'node:test';
import path from 'node:path';
import fs from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { TestArchive } from '../src/debug-test-archive.ts';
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
      assert.deepEqual(report.observations,[{part:part==='all'?null:part,attempt:1,question,answer:custom ?? answer}],`${check} after ${end}`);
      await assert.rejects(fs.stat(path.join(archive.folder(id),'observations.txt')),{code:'ENOENT'});

    }
  }
});

