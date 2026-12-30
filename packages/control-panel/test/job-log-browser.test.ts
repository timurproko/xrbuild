import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('progress and Jobs copy full retained logs, while failed Update copies its error details', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const root=path.resolve(import.meta.dirname,'../../..');
  const workspace=await temporaryDirectory(t,{prefix:'job-copy'}),port=await freePort(),panel=createServer({repo:root,workspace,port,developerMode:true});
  onTeardown(t,()=>panel.close());
  panel.panel.remoteUpdates.git=async()=>({code:1,output:''});
  const lines=Array.from({length:500},(_,i)=>`build line ${i}`);
  const job=panel.panel.jobs.start('web-build',null,'Copy fixture',async ctx=>{for(const line of lines)ctx.line(line);});
  await new Promise<void>(resolve=>setImmediate(resolve));
  await new Promise<void>(resolve=>panel.server.listen(port,'127.0.0.1',resolve));
    const list=await (await fetch(panel.url+'api/jobs')).json() as any;
    assert.equal(list.jobs[0].lines.length,200);
    const full=await (await fetch(panel.url+`api/jobs/${job.id}`)).json() as any;
    assert.deepEqual(full.lines,lines);
    assert.equal((await fetch(panel.url+'api/jobs/9999')).status,404);
    await withBrowser(async({navigate,evaluate,send})=>{
      await navigate(panel.url,`!!document.querySelector('#jobs')`);
      await evaluate(`(async()=>{
        Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{if(window.denyCopy)throw new Error('denied');window.copiedLog=text;}}});
        const {rebuildProgressDialog}=await import('/features/console/rebuild-dialog.ts'),{readJobLog}=await import('/design-system/enhancers/job-log.js');
        window.copyProgress=rebuildProgressDialog();copyProgress.setLogReader((job,fallback)=>readJobLog(location.origin,job,fallback));
      })()`);
      for(const kind of ['host-rebuild','update','desktop-setup','run','preview-run'])for(const state of ['running','done','failed']){
        const failedUpdate=kind==='update'&&state==='failed';
        const result=failedUpdate?{repositories:[{role:'core',state:'failed',step:'fetch',error:'Remote repository is unavailable.'}]}:undefined;
        await evaluate(`copiedLog=null;copyProgress.show({id:${job.id},instance:${JSON.stringify(job.instance)},kind:'${kind}',state:'${state}',error:'Compile failed.',lines:${JSON.stringify(lines.slice(-200))},result:${JSON.stringify(result)}})`);
        const copy=failedUpdate?'[data-error-copy]':'[data-ds-rebuild-copy]';
        const output=failedUpdate?'[data-error-details]':'[data-ds-rebuild-output]';
        if(failedUpdate){
          assert.equal(await evaluate(`copyProgress.element.open`),false);
          assert.equal(await evaluate(`document.querySelector('[data-ds-error-dialog][open] [data-error-title]')?.textContent`),'Update needs attention');
        }
        const geometry=await evaluate(`(()=>{const control=document.querySelector('${copy}'),button=control.getBoundingClientRect(),box=document.querySelector('${output}').getBoundingClientRect();return {top:button.top-box.top,right:box.right-button.right,shown:!control.hidden};})()`);
        assert.deepEqual(geometry,{top:4,right:6,shown:true},`${kind}/${state}: Copy is at the top right`);
        await evaluate(`document.querySelector('${copy}').click()`);
        for(let n=0;n<100&&await evaluate('copiedLog')===null;n++)await sleep(20);
        assert.equal(await evaluate('copiedLog'),failedUpdate?'Core: unknown → unknown; Remote repository is unavailable.':lines.join('\n'),`${kind}/${state}: copy the full text for the visible dialog`);
        if(failedUpdate)await evaluate(`document.querySelector('[data-error-close]').click()`);
      }
      await evaluate(`copiedLog=null;copyProgress.show({id:${job.id},instance:'old-panel-job',kind:'host-rebuild',state:'failed',error:'The old job failed.',lines:['This is the old job output.']});document.querySelector('[data-ds-rebuild-copy]').click()`);
      for(let n=0;n<50&&await evaluate('copiedLog')===null;n++)await sleep(20);
      assert.equal(await evaluate('copiedLog'),'This is the old job output.', 'a reused numeric ID never copies a different job from the current panel');
      await evaluate(`copyProgress.show(null,'The job could not start: network unavailable.');document.querySelector('[data-ds-rebuild-copy]').click()`);
      for(let n=0;n<50&&!String(await evaluate('copiedLog')).includes('could not start');n++)await sleep(20);
      assert.match(await evaluate('copiedLog'),/could not start/);
      await evaluate(`denyCopy=true;document.querySelector('[data-ds-rebuild-copy]').click()`);await sleep(50);
      assert.equal(await evaluate(`copyProgress.element.open`),true);
      assert.equal(await evaluate(`document.querySelector('[data-ds-rebuild-copy]').parentElement.querySelector('.ds-copy-pill.is-shown.err')?.textContent`),'Copy failed','the shared copy pill reports a failed copy');
      await evaluate(`denyCopy=false;copyProgress.close();document.querySelector('#job-progress-output').textContent='Package diagnostic';document.querySelector('#job-progress').showModal();document.querySelector('#job-progress-copy').click()`);
      for(let n=0;n<50&&await evaluate('copiedLog')!=='Package diagnostic';n++)await sleep(20);
      assert.equal(await evaluate('copiedLog'),'Package diagnostic');
      await evaluate(`document.querySelector('#job-progress').close();document.querySelector('#activity-jobs-tab').click();document.querySelector('details[data-job="${job.id}"]').open=true;document.querySelector('details[data-job="${job.id}"] .job-copy').click()`);
      for(let n=0;n<100&&await evaluate('copiedLog')!==lines.join('\n');n++)await sleep(20);
      assert.equal(await evaluate('copiedLog'),lines.join('\n'),'Jobs shares the same complete-log source');
    });
});
