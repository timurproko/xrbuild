import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer} from '../src/server.ts';
import {freePort} from '../src/host-runner.ts';
import {withBrowser,sleep} from './browser-fixture.ts';

test('saved settings lock while the app runs, unlock when it stops, never save without a value, and explain a rejection in one line', {skip:!process.env.XRB_TEST_BROWSER,timeout:60000},async t=>{
  const artifacts=path.resolve(import.meta.dirname,'../../../.artifacts');await fs.mkdir(artifacts,{recursive:true});
  const root=await fs.mkdtemp(path.join(artifacts,'settings-lock-')),repo=path.join(root,'core'),workspace=path.join(root,'workspace'),project=path.join(workspace,'projects/unsorted/sample');
  await fs.mkdir(repo);await fs.mkdir(project,{recursive:true});
  await fs.writeFile(path.join(project,'xrb-project.json'),JSON.stringify({name:'Sample',kind:'app',entry:'dist',display:'desktop'}));
  const port=await freePort(),panel=createServer({repo,workspace,port});
  await new Promise<void>(resolve=>panel.server.listen(port,'127.0.0.1',resolve));
  t.after(async()=>{await panel.close();await fs.rm(root,{recursive:true,force:true});});
  const run=(phase:string)=>({...panel.panel.runner.state(),projectId:phase==='idle'?null:'sample',phase,startedMs:phase==='idle'?null:1,pid:phase==='idle'?null:1});
  await withBrowser(async({navigate,evaluate})=>{
    const until=async(expr:string)=>{for(let i=0;i<100;i++){if(await evaluate(expr))return;await sleep(30);}assert.fail(expr);};
    await navigate(panel.url,`!!document.querySelector('#settings [name="display"]')`);
    await evaluate(`window.puts=[];const original=fetch;window.fetch=(url,init)=>{if(init?.method==='PUT'&&String(url).endsWith('/manifest')){puts.push(JSON.parse(init.body).manifest);if(window.reject)return Promise.resolve(new Response(JSON.stringify({error:'invalid settings',fields:[{field:'display',message:'display must be a provider name (lower case letters, digits, dashes)'}]}),{status:400,headers:{'content-type':'application/json'}}));}return original(url,init);}`);
    const locked=`[document.querySelector('#settings [name="display"]').disabled,document.querySelector('#settings [name="display"]').closest('.dropdown').querySelector('.dropdown-btn').disabled]`;
    panel.hub.send('run',run('running'));await until(`${locked}.every(Boolean)`);
    // A change on a locked field (as an opened dropdown would make) is never sent.
    await evaluate(`{const i=document.querySelector('#settings [name="display"]');i.value='desktop:1';i.dispatchEvent(new Event('change',{bubbles:true}))}`);await sleep(300);
    assert.deepEqual(await evaluate('puts'),[],'nothing saved while locked');
    panel.hub.send('run',run('idle'));await until(`${locked}.every(locked=>!locked)`);
    // A rejected save says which setting and why, in one sentence.
    await evaluate(`{window.reject=true;const i=document.querySelector('#settings [name="display"]');i.value='desktop:0';i.dispatchEvent(new Event('change',{bubbles:true}))}`);
    await until(`[...document.querySelectorAll('.xrb-toast')].some(t=>t.textContent.includes('Display must be a provider name'))`);
    assert.equal(await evaluate(`[...document.querySelectorAll('.xrb-toast')].some(t=>t.textContent.includes('invalid settings'))`),false,'no bare "invalid settings"');
  });
});
