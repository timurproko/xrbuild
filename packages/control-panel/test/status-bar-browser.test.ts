import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer} from '../src/server.ts';
import {freePort} from '../src/host-runner.ts';
import {withBrowser,sleep} from './browser-fixture.ts';

test('the status bar holds Restart, Rebuild and Update on every page: grey until needed, coloured when needed, always clickable', {skip:!process.env.XRB_TEST_BROWSER,timeout:60000},async t=>{
  const artifacts=path.resolve(import.meta.dirname,'../../../.artifacts');await fs.mkdir(artifacts,{recursive:true});
  const root=await fs.mkdtemp(path.join(artifacts,'status-bar-')),repo=path.join(root,'core'),workspace=path.join(root,'workspace'),project=path.join(workspace,'projects/unsorted/sample');
  await fs.mkdir(repo);await fs.mkdir(project,{recursive:true});
  await fs.writeFile(path.join(project,'xrb-project.json'),JSON.stringify({name:'Sample',kind:'app',entry:'dist'}));
  const port=await freePort(),panel=createServer({repo,workspace,port});
  await new Promise<void>(resolve=>panel.server.listen(port,'127.0.0.1',resolve));
  t.after(async()=>{await panel.close();await fs.rm(root,{recursive:true,force:true});});
  await withBrowser(async({navigate,evaluate})=>{
    const until=async(expr:string)=>{for(let i=0;i<100;i++){if(await evaluate(expr))return;await sleep(30);}assert.fail(expr);};
    const items=`[...document.querySelectorAll('.xrb-status-bar [data-status-item]')].map(b=>b.dataset.statusItem+':'+b.dataset.needed)`;
    for(const page of ['/','/hands/']){
      await navigate(new URL(page,panel.url).href,`document.querySelectorAll('.xrb-status-bar [data-status-item]').length===3`,{loading:true});
      assert.deepEqual((await evaluate(items)).map((item:string)=>item.split(':')[0]),['restart','rebuild','update'],`${page}: in order`);
      assert.equal(await evaluate(`!!document.querySelector('[data-maintenance], #host-rebuild, #panel-restart, #panel-update')`),false,`${page}: not in the header or the menu`);
    }
    await navigate(panel.url,`document.querySelectorAll('.xrb-status-bar [data-status-item]').length===3`);
    // Needed states come from the status routes; stand in for them and refresh.
    await evaluate(`{const original=fetch;window.fetch=(url,init)=>{const route=new URL(url,location.href).pathname;
      if(route==='/api/panel')return Promise.resolve(Response.json({outdated:false}));
      if(route==='/api/host')return Promise.resolve(Response.json({exists:true,outdated:true,newestSource:'native/host/src/main.cpp'}));
      if(route==='/api/update/available')return Promise.resolve(Response.json({available:true,core:{available:true,branch:'main'}}));
      return original(url,init);};document.xrbStatusBar.refresh();}`);
    await until(`${items}.join()==='restart:false,rebuild:true,update:true'`);
    assert.equal(await evaluate(`document.querySelector('[data-status-item="rebuild"]').dataset.tooltip`),'Host sources changed','a short reason shows on hover');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.xrb-status-bar [data-status-item]')].filter(b=>b.dataset.needed==='false').map(b=>b.dataset.tooltip)`),['Restart the panel'],'an idle item names its action briefly');
    const colour=(id:string)=>evaluate(`getComputedStyle(document.querySelector('[data-status-item="${id}"]')).color`);
    assert.notEqual(await colour('rebuild'),await colour('restart'),'a needed item is coloured, an idle one grey');
    // Clicking runs the action whether grey or coloured.
    await evaluate(`window.ran=[];document.xrbStatusBar.configure({actions:{restart:()=>ran.push('restart'),rebuild:()=>ran.push('rebuild'),update:()=>ran.push('update')}});for(const b of document.querySelectorAll('.xrb-status-bar [data-status-item]'))b.click();`);
    assert.deepEqual(await evaluate('ran'),['restart','rebuild','update']);
    // Shared by every mount: releasing one mount keeps the bar for the others.
    assert.equal(await evaluate(`import('/status-bar.js').then(({mountStatusBar})=>{const extra=mountStatusBar(document);extra.dispose();extra.dispose();return document.querySelectorAll('.xrb-status-bar').length;})`),1,'one bar, still there');
  });
});
