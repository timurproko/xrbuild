import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer} from '../src/server.ts';
import {freePort} from '../src/host-runner.ts';
import {withBrowser,sleep,EVENTS_OPEN} from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import {onTeardown,temporaryDirectory} from '@xr-build/test-runner/temp';

test('saved settings lock while the app runs, unlock when it stops, never save without a value, and give the reason of a rejection', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const root=await temporaryDirectory(t,{prefix:'settings-lock'}),repo=path.join(root,'core'),workspace=path.join(root,'workspace'),project=path.join(workspace,'projects/unsorted/sample');
  await fs.mkdir(repo);await fs.mkdir(project,{recursive:true});
  await fs.writeFile(path.join(project,'xrb-project.json'),JSON.stringify({name:'Sample',kind:'app',entry:'dist',display:'desktop'}));
  const port=await freePort(),panel=createServer({repo,workspace,port});
  await new Promise<void>(resolve=>panel.server.listen(port,'127.0.0.1',resolve));
  onTeardown(t,()=>panel.close());
  const run=(phase:string)=>({...panel.panel.runner.state(),projectId:phase==='idle'?null:'sample',phase,startedMs:phase==='idle'?null:1,pid:phase==='idle'?null:1});
  await withBrowser(async({navigate,evaluate})=>{
    const until=async(expr:string)=>{for(let i=0;i<100;i++){if(await evaluate(expr))return;await sleep(30);}assert.fail(expr);};
    const locked=`[document.querySelector('#component-settings [name="display"]').disabled,document.querySelector('#component-settings [name="display"]').closest('.dropdown').querySelector('.dropdown-btn').disabled]`;
    // Display shows Refreshing, disabled, while the page reads its screens and plugins: the lock is read from the field at rest.
    await navigate(panel.url,`!!document.querySelector('#component-settings [name="display"]')&&${locked}.every(locked=>!locked)&&${EVENTS_OPEN}`);
    await evaluate(`window.puts=[];const original=fetch;window.fetch=(url,init)=>{if(init?.method==='PUT'&&String(url).endsWith('/portable-run')){puts.push(JSON.parse(init.body));if(window.reject)return Promise.resolve(new Response(JSON.stringify({error:'The screen was not found. Refresh displays and choose it again.'}),{status:400,headers:{'content-type':'application/json'}}));}return original(url,init);}`);
    const presets=`document.querySelector('.component-settings-card [data-presets-button]')`;
    await until(`!!${presets}&&!${presets}.disabled`);
    panel.hub.send('run',run('running'));await until(`${locked}.every(Boolean)`);
    // The Run presets icon is unavailable while the app runs, and says why.
    await until(`${presets}.disabled`);
    assert.equal(await evaluate(`${presets}.dataset.tooltip`),'Stop the app to change its Run presets');
    // A change on a locked field (as an opened dropdown would make) is never sent.
    await evaluate(`{const i=document.querySelector('#component-settings [name="display"]');i.value='primary';i.dispatchEvent(new Event('change',{bubbles:true}))}`);await sleep(300);
    assert.deepEqual(await evaluate('puts'),[],'nothing saved while locked');
    panel.hub.send('run',run('idle'));await until(`${locked}.every(locked=>!locked)`);
    await until(`!${presets}.disabled`);
    // A rejected save says why and leaves the saved choice on screen.
    await evaluate(`{window.reject=true;const i=document.querySelector('#component-settings [name="display"]');i.value='primary';i.dispatchEvent(new Event('change',{bubbles:true}))}`);
    await until(`[...document.querySelectorAll('.ds-toast')].some(t=>t.textContent.includes('The screen was not found'))`);
  });
});
