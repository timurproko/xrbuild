import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer} from '../src/server.ts';
import {freePort} from '../src/host-runner.ts';
import {withBrowser,sleep} from './browser-fixture.ts';

test('header fps and Hz read – until a new run draws steadily, never showing the last run or warm-up values', {skip:!process.env.XRB_TEST_BROWSER,timeout:60000},async t=>{
  const artifacts=path.resolve(import.meta.dirname,'../../../.artifacts');await fs.mkdir(artifacts,{recursive:true});
  const root=await fs.mkdtemp(path.join(artifacts,'run-stats-')),repo=path.join(root,'core'),workspace=path.join(root,'workspace'),project=path.join(workspace,'projects/unsorted/sample');
  await fs.mkdir(repo);await fs.mkdir(project,{recursive:true});
  await fs.writeFile(path.join(project,'xrb-project.json'),JSON.stringify({name:'Sample',kind:'app',entry:'dist',target:'host'}));
  const port=await freePort(),panel=createServer({repo,workspace,port});
  await new Promise<void>(resolve=>panel.server.listen(port,'127.0.0.1',resolve));
  t.after(async()=>{await panel.close();await fs.rm(root,{recursive:true,force:true});});
  const run=(phase:string,startedMs:number|null)=>({...panel.panel.runner.state(),projectId:phase==='idle'?null:'sample',phase,startedMs,pid:phase==='idle'?null:1});
  const status=(pageFps:number|null,handsHz:number,handState:string)=>({uptimeS:1,pageFps,frameMs:pageFps?1000/pageFps:null,latencyMs:null,eyeW:null,eyeH:null,pageAgeMs:0,handsHz,handState,hands:0,clients:1});
  await withBrowser(async({navigate,evaluate})=>{
    await navigate(panel.url,`!!document.querySelector('#stats-dock')&&!document.querySelector('#stats-dock').hidden`);
    const meters=()=>evaluate(`[...document.querySelectorAll('#stats-dock [data-stat] b')].map(b=>b.textContent).join(' ')`);
    // The last run, steady, then stopped.
    panel.hub.send('run',run('running',1));panel.hub.send('status',status(59.9,54,'running'));await sleep(1200);panel.hub.send('status',status(59.9,54,'running'));
    for(let i=0;i<40&&await meters()!=='59.9 54';i++)await sleep(30);
    assert.equal(await meters(),'59.9 54','a settled run shows its rates');
    panel.hub.send('run',run('idle',null));for(let i=0;i<40&&await meters()!=='– –';i++)await sleep(30);
    // A new run: no leftovers, and its warm-up readings stay hidden.
    panel.hub.send('run',run('starting',2));await sleep(60);
    assert.equal(await meters(),'– –','nothing from the previous run');
    panel.hub.send('run',run('running',2));panel.hub.send('status',status(43.9,0,'waiting'));await sleep(150);
    assert.equal(await meters(),'– –','warm-up readings do not flash up');
    await sleep(1100);panel.hub.send('status',status(60,56,'running'));
    for(let i=0;i<40&&await meters()!=='60.0 56';i++)await sleep(30);
    assert.equal(await meters(),'60.0 56','steady rates show once the run has really started');
  });
});
