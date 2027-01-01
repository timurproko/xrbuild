import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { TestArchive } from '../src/debug-test-archive.ts';
import { inspectZip } from '../src/artifact-zip.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import type { CheckRun, TestState } from '../ui/shared/models/debug-tests.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('Debug Tests saves an Other answer (typed in What did you see?) from the dialog in the displayed and zipped JSON', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS+60000}, async t => {
  const workspace=await temporaryDirectory(t,{prefix:'debug-test-other'}), diagnosticsDir=path.join(workspace,'diagnostics');
  const question='Is the newly opened app visible and drawing?', answer='Flickers at the edge';
  const server=createServer({repo:REPO,workspace,diagnosticsDir,port:await freePort(),debugTestRunner:async (_run,io)=>{
    io.part('open'); await io.answer(question,['Yes','No','Other'],io.signal);
    await new Promise<void>((_,reject)=>io.signal.addEventListener('abort',()=>reject(new Error('Stopped')),{once:true}));
    return [];
  }});
  await new Promise<void>(resolve=>server.server.listen(server.port,'127.0.0.1',resolve)); t.after(()=>server.close());
  const post=(route:string,body:object)=>fetch(server.url+'api/debug/tests/'+route,{method:'POST',headers:{origin:new URL(server.url).origin,'content-type':'application/json'},body:JSON.stringify(body)});
  const started=await post('start',{check:'launch',part:'open',platform:'browser',app:'bundled:ui-kit'}); assert.equal(started.status,202);
  const {id}=await started.json() as CheckRun;
  const wait=async(evaluate:(value:string)=>Promise<unknown>,condition:string)=>{for(const end=Date.now()+20000;Date.now()<end;){if(await evaluate(condition))return;await sleep(50);}assert.fail(condition);};
  await withBrowser(async({navigate,evaluate,send})=>{
    await navigate(server.url+'debug/#test',`!!document.querySelector('dialog[open]')`);
    await wait(evaluate,`[...document.querySelectorAll('dialog button')].some(b=>b.textContent.trim()==='Other')`);
    await evaluate(`[...document.querySelectorAll('dialog button')].find(b=>b.textContent.trim()==='Other').click()`);
    await wait(evaluate,`!!document.querySelector('input[aria-label="What did you see?"]')`);
    await evaluate(`document.querySelector('input[aria-label="What did you see?"]').focus()`);
    await send('Input.insertText',{text:answer});
    await evaluate(`[...document.querySelectorAll('dialog button')].find(b=>b.textContent.trim()==='Record').click()`);
    await wait(evaluate,`!document.querySelector('input[aria-label="What did you see?"]')`);
    assert.equal((await post('stop',{run:id})).status,200);
    await wait(evaluate,`!document.querySelector('dialog[aria-labelledby="test-run-title"]')`);
    await evaluate(`[...document.querySelectorAll('[role=tab]')].find(b=>b.textContent.includes('Results')).click()`);
    await wait(evaluate,`!!document.querySelector('[data-run="${id}"] summary')`);
    await evaluate(`document.querySelector('[data-run="${id}"] summary').click()`);
    await wait(evaluate,`!!document.querySelector('[data-run="${id}"] pre.log')`);
    const shown=JSON.parse(await evaluate(`document.querySelector('[data-run="${id}"] pre.log').textContent`));
    assert.deepEqual(shown.observations,[{part:'open',attempt:1,question,answer}]);
  });
  const archive=new TestArchive(diagnosticsDir), zip=await archive.file(id,'archive',false,true), entries=new Map<string,string>();
  await inspectZip(zip.full,async(name,stream)=>{const chunks:Buffer[]=[];for await(const chunk of stream)chunks.push(Buffer.from(chunk));entries.set(name,Buffer.concat(chunks).toString('utf8'));});
  assert.deepEqual(JSON.parse(entries.get('report.json')!).observations,[{part:'open',attempt:1,question,answer}]);
});
