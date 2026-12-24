import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('standalone View job links still open retained jobs without holding up the destination shell', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 30000},async t=>{
  const root=path.resolve(import.meta.dirname,'../../..'),scratch=process.env.XRB_TEST_ROOT??path.join(root,'.artifacts');
  await fs.mkdir(scratch,{recursive:true});
  const workspace=await temporaryDirectory(t,{prefix:'view-job'}),port=await freePort();
  const panel=createServer({repo:root,workspace,port});
  onTeardown(t,()=>panel.close());
  panel.panel.remoteUpdates.git=async()=>({code:1,output:''});
  const job=panel.panel.jobs.start('web-build',null,'Retained job',async ctx=>{ctx.line('Retained output');});
  await panel.panel.jobs.wait(job);
  await new Promise<void>(resolve=>panel.server.listen(port,'127.0.0.1',resolve));
  try {await withBrowser(async({send,evaluate})=>{
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`
      localStorage.setItem('panel.activityTab','log');localStorage.setItem('panel.activityOpen','0');localStorage.setItem('panel.jobStates',JSON.stringify(['failed']));
      window.jobsWaiting=false;window.jobsReleased=false;const originalFetch=fetch;
      window.fetch=async(input,options)=>{if(new URL(input,location.href).pathname==='/api/jobs'){
        jobsWaiting=true;await new Promise(resolve=>window.releaseJobs=()=>{jobsReleased=true;resolve();});
      }return originalFetch(input,options);};`});
    for(const route of ['','plugins/']){
      // The shell shows (it is still loading) while the job list is withheld.
      // (The fixture's navigate also waits for the page to finish loading, which needs the job list: poll the shell instead.)
      await send('Page.navigate',{url:`${panel.url}${route}?job=${job.id}`});
      let shell=false;for(let n=0;n<100&&!shell;n++){await sleep(50);shell=await evaluate(`window.jobsWaiting===true && !!document.querySelector('.xrb-app-bar') && !!document.xrbConsole`).catch(()=>false);}
      assert.ok(shell,'the shell and console mount before the job list arrives');
      assert.equal(await evaluate('jobsReleased'),false,'job data is still withheld after shell readiness');
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('.xrb-app-bar')).visibility`),'visible');
      assert.equal(await evaluate(`document.querySelector('#xrb-console').hidden`),true,'the console waits for the job');
      await evaluate('releaseJobs()');
      await evaluate(`localStorage.setItem('panel.activityOpen','0')`);
      let opened=false;
      for(let n=0;n<100;n++){
        opened=await evaluate(`!document.querySelector('#xrb-console').hidden && document.querySelector('#activity-jobs-tab').getAttribute('aria-selected')==='true' && document.querySelector('details[data-job="${job.id}"]')?.open===true`);
        if(opened)break;await sleep(50);
      }
      assert.ok(opened,`${route||'Apps'} job navigation opens the console on the job when the delayed job list arrives`);
      assert.equal(await evaluate('location.pathname'),`/${route}`,'the console opens on the page the link names');
      assert.equal(await evaluate(`new URLSearchParams(location.search).has('job')`),false);
      assert.match(await evaluate(`document.querySelector('details[data-job="${job.id}"]').textContent`),/Retained output/);
      assert.equal(await evaluate(`!!document.querySelector('#job-progress-view-job')`),false,'job progress dialogs end with Retry/Close, no View job');
    }
    const image=await send('Page.captureScreenshot',{format:'png'});
    await fs.writeFile(path.join(scratch,'view-job-after.png'),Buffer.from(image.data,'base64'));
  });}finally{await panel.close();}
});
