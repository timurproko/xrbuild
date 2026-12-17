import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer} from '../src/server.ts';
import {freePort} from '../src/host-runner.ts';
import {withBrowser,sleep} from './browser-fixture.ts';
import {onTeardown,temporaryDirectory} from '@xr-build/test-runner/temp';

test('shared maintenance shows only Restart, else Rebuild, else Update, and explains blockers', {skip:!process.env.XRB_TEST_BROWSER,timeout:60000},async t=>{
  const root=await temporaryDirectory(t,{prefix:'status-bar'}),repo=path.join(root,'core'),workspace=path.join(root,'workspace'),project=path.join(workspace,'projects/unsorted/sample');
  await fs.mkdir(repo);await fs.mkdir(project,{recursive:true});
  await fs.writeFile(path.join(project,'xrb-project.json'),JSON.stringify({name:'Sample',kind:'app',entry:'dist'}));
  const port=await freePort(),panel=createServer({repo,workspace,port});
  await new Promise<void>(resolve=>panel.server.listen(port,'127.0.0.1',resolve));
  onTeardown(t,()=>panel.close());
  await withBrowser(async({navigate,evaluate})=>{
    const until=async(expr:string)=>{for(let i=0;i<100;i++){if(await evaluate(expr))return;await sleep(30);}assert.fail(expr);};
    const items=`[...document.querySelectorAll('.xrb-status-bar [data-status-item]')].map(b=>b.dataset.statusItem+':'+b.dataset.needed)`;
    for(const page of ['/','/hands/']){
      await navigate(new URL(page,panel.url).href,`document.querySelectorAll('.xrb-status-bar [data-status-item]').length===3`,{loading:true});
      assert.deepEqual((await evaluate(items)).map((item:string)=>item.split(':')[0]),['restart','rebuild','update'],`${page}: in order`);
      assert.equal(await evaluate(`!!document.querySelector('[data-maintenance], #host-rebuild, #panel-restart, #panel-update')`),false,`${page}: not in the header or the menu`);
    }
    // A page without its own maintenance logic (Apps pushes its own states too), so only the bar's reads decide.
    await navigate(new URL('/calibration/',panel.url).href,`document.querySelectorAll('.xrb-status-bar [data-status-item]').length===3 && !!document.xrbConsole`,{loading:true});
    // Needed states come from the status routes; stand in for them and refresh.
    await evaluate(`{const original=fetch;window.fetch=(url,init)=>{const route=new URL(url,location.href).pathname;
      if(route==='/api/panel')return Promise.resolve(Response.json({outdated:false}));
      if(route==='/api/host')return Promise.resolve(Response.json({exists:true,outdated:true,newestSource:'native/host/src/main.cpp'}));
      if(route==='/api/update/available')return Promise.resolve(Response.json({available:true,core:{available:true,branch:'main'}}));
      return original(url,init);};document.xrbStatusBar.refresh();}`);
    // (A status read already in flight from before the stand-in may land late: read again until the stand-in wins.)
    await until(`(void document.xrbStatusBar.refresh(), ${items}.join()==='restart:false,rebuild:true,update:true')`);
    assert.equal(await evaluate(`document.querySelector('[data-status-item="rebuild"]').dataset.tooltip`),'Host sources changed','a short reason shows on hover');
    const state = `[...document.querySelectorAll('.xrb-status-bar [data-status-item]')].map(b=>[b.dataset.statusItem,b.hidden?'hidden':b.getAttribute('aria-disabled')==='true'?'disabled':'enabled',b.dataset.tooltip])`;
    const shown = async () => (await evaluate(state)).map((item: string[]) => item[1]);
    // With no stale panel code, only Rebuild shows even when remote commits are available.
    assert.deepEqual(await evaluate(state), [['restart', 'hidden', 'Panel is up to date'], ['rebuild', 'enabled', 'Host sources changed'], ['update', 'hidden', 'New commits on core']]);
    const colour=(id:string)=>evaluate(`getComputedStyle(document.querySelector('[data-status-item="${id}"]')).color`);
    // Only the shown, runnable item can be clicked.
    await evaluate(`window.ran=[];document.xrbStatusBar.configure({actions:{restart:()=>ran.push('restart'),rebuild:()=>ran.push('rebuild'),update:()=>ran.push('update')}});for(const b of document.querySelectorAll('.xrb-status-bar [data-status-item]'))b.click();`);
    assert.deepEqual(await evaluate('ran'),['rebuild']);
    // Not needed: not shown at all; with nothing needed the left side is empty and the console items keep their place.
    await evaluate(`ran.length=0;for(const id of ['restart','rebuild','update'])document.xrbStatusBar.set(id,{needed:false})`);
    assert.deepEqual(await shown(), ['hidden', 'hidden', 'hidden']);
    // More stays first on the left even with nothing needed: its menu offers Rebuild all, greyed while Rebuild is blocked.
    assert.equal(await evaluate(`(()=>{const more=document.querySelector('.xrb-status-bar > :first-child');return more.dataset.statusMenu+':'+more.hidden+':'+more.getAttribute('aria-label')})()`), 'more:false:More actions');
    await evaluate(`window.ran=[];document.xrbStatusBar.configure({actions:{rebuildAll:()=>ran.push('rebuild-all')}});document.querySelector('[data-status-menu="more"]').click()`);
    assert.deepEqual(await evaluate(`[document.querySelector('.xrb-status-more-menu').hidden,[...document.querySelectorAll('.xrb-status-more-menu [role=menuitem]')].map(i=>i.textContent)]`), [false, ['Rebuild all']]);
    await evaluate(`document.querySelector('[data-status-more="rebuildAll"]').click()`);
    assert.deepEqual(await evaluate(`[ran, document.querySelector('.xrb-status-more-menu').hidden]`), [['rebuild-all'], true], 'Rebuild all runs and the menu closes');
    await evaluate(`ran.length=0;document.xrbStatusBar.set('rebuild',{needed:false,disabled:true,disabledReason:'Stop the running app first'});document.querySelector('[data-status-menu="more"]').click();document.querySelector('[data-status-more="rebuildAll"]').click()`);
    assert.deepEqual(await evaluate(`[ran,document.querySelector('[data-status-more="rebuildAll"]').getAttribute('aria-disabled'),document.querySelector('[data-status-more="rebuildAll"]').dataset.tooltip]`), [[], 'true', 'Stop the running app first'], 'blocked like Rebuild, with its reason');
    await evaluate(`document.xrbStatusBar.set('rebuild',{needed:false,disabled:null});document.body.click()`);
    assert.equal(await evaluate(`document.querySelector('.xrb-status-more-menu').hidden`), true, 'a click outside closes the menu');
    assert.ok(await evaluate(`(()=>{const bar=document.querySelector('.xrb-status-bar').getBoundingClientRect(),d=document.querySelector('[data-console-item="debug"]').getBoundingClientRect();return bar.height===30&&bar.right-d.right<60})()`), 'the bar keeps its height and the console items on the right');
    // The bar's top line stays visible: the page's bottom fade ends above the border instead of painting over it.
    assert.deepEqual(await evaluate(`(()=>{const bar=document.querySelector('.xrb-status-bar'),style=getComputedStyle(bar),fade=getComputedStyle(bar,'::before');return [style.borderTopWidth,style.borderTopStyle,parseFloat(fade.bottom)>=bar.offsetHeight]})()`), ['1px', 'solid', true]);
    // Local Restart takes priority over both Rebuild and Update.
    await evaluate(`document.xrbStatusBar.set('restart',{needed:true,reason:'Panel code changed'})`);
    assert.deepEqual(await evaluate(state), [['restart', 'enabled', 'Panel code changed'], ['rebuild', 'hidden', 'Host is up to date'], ['update', 'hidden', 'Core and workspace are up to date']], 'a needed Restart shows alone, enabled');
    await evaluate(`document.xrbStatusBar.set('rebuild',{needed:true,reason:'Host sources changed'});document.xrbStatusBar.set('update',{needed:true,reason:'New commits on core'})`);
    assert.deepEqual(await shown(), ['enabled', 'hidden', 'hidden'], 'Restart wins as the only chip');
    const restartColour = await colour('restart');
    await evaluate(`document.querySelector('[data-status-item="restart"]').click()`);
    assert.deepEqual(await evaluate('ran.splice(0)'), ['restart'], 'Restart does not invoke Rebuild or Update');
    await evaluate(`document.querySelector('[data-status-menu="more"]').click()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.xrb-status-more-menu [role=menuitem]')].map(i=>i.textContent)`), ['Rebuild all'], 'no duplicate Restart in More');
    await evaluate(`document.body.click()`);
    // A failed Update does not change the order or add another chip. Clearing each need exposes the next one.
    await evaluate(`document.xrbConsole.jobs.set(9998,{id:9998,kind:'update',state:'failed',title:'Update'});document.xrbConsole.jobsChanged()`);
    assert.deepEqual(await shown(), ['enabled', 'hidden', 'hidden'], 'a failed Update leaves Restart first');
    await evaluate(`document.xrbStatusBar.set('restart',{needed:false})`);
    assert.deepEqual(await shown(), ['hidden', 'enabled', 'hidden'], 'once Restart is satisfied, only Rebuild shows');
    await evaluate(`document.xrbStatusBar.set('rebuild',{needed:false})`);
    assert.deepEqual(await shown(), ['hidden', 'hidden', 'enabled'], 'with no local steps left, Update can be retried');
    assert.notEqual(restartColour, await colour('update'), 'each needed item has its own colour');
    // A new Restart need is visible but disabled while a retry is active.
    await evaluate(`document.xrbConsole.jobs.set(9999,{id:9999,kind:'update',state:'queued',title:'Update'});document.xrbConsole.jobsChanged();document.xrbStatusBar.set('restart',{needed:true,reason:'Panel code changed'})`);
    await until(`document.querySelector('[data-status-item="restart"]').dataset.tooltip==='Update in progress'`);
    await evaluate(`document.xrbStatusBar.set('update',{needed:true,reason:'New commits on core'})`);
    assert.deepEqual(await evaluate(state), [['restart', 'disabled', 'Update in progress'], ['rebuild', 'hidden', 'Update in progress'], ['update', 'hidden', 'New commits on core']]);
    await evaluate(`document.xrbConsole.jobs.set(9999,{id:9999,kind:'update',state:'running',title:'Update'});document.xrbConsole.jobsChanged();document.querySelector('[data-status-item="restart"]').click()`);
    assert.deepEqual(await evaluate('ran'), [], 'a running Update cannot be interrupted by Restart');
    await evaluate(`document.xrbConsole.jobs.delete(9998);document.xrbConsole.jobs.delete(9999);document.xrbConsole.jobsChanged()`);
    await until(`document.querySelector('[data-status-item="restart"]').getAttribute('aria-disabled')==='false'`);
    // Work that blocks an action disables it with the short reason, and it comes back when the work ends.
    await evaluate(`document.xrbStatusBar.set('update',{needed:false});document.xrbConsole.jobs.set(9997,{id:9997,kind:'desktop-setup',state:'running',title:'Desktop setup'});document.xrbConsole.jobsChanged()`);
    await until(`document.querySelector('[data-status-item="restart"]').dataset.tooltip==='Desktop setup in progress'`);
    await evaluate(`document.xrbStatusBar.set('update',{needed:false})`);
    assert.deepEqual((await evaluate(state))[0], ['restart', 'disabled', 'Desktop setup in progress'], 'blocking work shows the needed Restart disabled with why');
    assert.deepEqual(await evaluate(`(()=>{document.querySelector('[data-status-item="restart"]').click();return ran.length})()`), 0, 'a blocked item does nothing');
    await evaluate(`document.xrbConsole.jobs.delete(9997);document.xrbConsole.jobsChanged()`);
    await until(`document.querySelector('[data-status-item="restart"]').getAttribute('aria-disabled')==='false'`);
    // A page can force a blocker it knows first.
    await evaluate(`document.xrbStatusBar.set('restart',{needed:false});document.xrbStatusBar.set('update',{needed:true,reason:'New commits',disabled:true,disabledReason:'Read-only workspace'})`);
    assert.deepEqual((await evaluate(state))[2], ['update', 'disabled', 'Read-only workspace']);
    // A failed Rebuild can be fixed by pulling first. Keep /api/host's stale need rather than clearing it by hand.
    const recovery = await evaluate(`(()=>{
      const bar=document.xrbStatusBar, consoleUi=document.xrbConsole, snapshots=[];
      const visible=()=>[...bar.bar.querySelectorAll('[data-status-item]:not([hidden])')].map(button=>button.dataset.statusItem);
      bar.set('rebuild',{needed:true,reason:'Host sources changed'});
      consoleUi.jobs.set(10000,{id:10000,kind:'host-rebuild',state:'failed',title:'Rebuild'}); consoleUi.jobsChanged();
      snapshots.push(visible());
      bar.set('update',{needed:true,disabled:null}); snapshots.push(visible());
      consoleUi.jobs.set(10001,{id:10001,kind:'update',state:'failed',title:'Update'}); bar.syncBlocked();
      snapshots.push(visible());
      consoleUi.jobs.delete(10000); consoleUi.jobs.delete(10001); consoleUi.jobsChanged();
      return snapshots;
    })()`);
    assert.deepEqual(recovery, [['rebuild'], ['update'], ['rebuild']], 'only a runnable Update replaces a failed Rebuild');
    // A successful Rebuild restarts the panel when a restart is needed (never forcing), and not otherwise.
    for (const [result, outdated, expected] of [[{ restart: true }, false, 1], [{}, true, 1], [{}, false, 0]] as const) {
      await evaluate(`(async()=>{window.__restarts=[];const original=window.__fetch0??=window.fetch;
        window.fetch=(url,init={})=>{const route=new URL(url,location.href).pathname;
          if(route==='/api/host/setup')return Promise.resolve(Response.json({canBuild:true}));
          if(route==='/api/host/rebuild')return Promise.resolve(Response.json({id:4242,kind:'host-rebuild',state:'running',lines:[]},{status:202}));
          if(route==='/api/jobs')return Promise.resolve(Response.json({jobs:[{id:4242,kind:'host-rebuild',state:'done',lines:['Rebuild complete.'],result:${JSON.stringify(result)}}]}));
          if(route==='/api/panel')return Promise.resolve(Response.json({outdated:${outdated}}));
          if(route==='/api/restart'){__restarts.push(JSON.parse(init.body));return Promise.resolve(Response.json({error:'busy'},{status:409}));}
          return original(url,init);};
        const {rebuildHostInPlace}=await import('/rebuild-dialog.js');await rebuildHostInPlace(location.origin);})()`);
      for (let i = 0; i < 60 && (await evaluate(`__restarts.length`)) < expected; i++) await sleep(50);
      await sleep(200);
      assert.deepEqual(await evaluate(`__restarts`), expected ? [{ confirm: false, ifIdle: true, expectedInstanceId: panel.panel.instanceId }] : [], `rebuild ${JSON.stringify(result)} with the panel ${outdated ? 'outdated' : 'current'}`);
      // (Closing a finished Rebuild that asked for a restart restarts too, asynchronously: let that restart's dialog open and
      // settle, then close it. Maintenance never starts while a restart dialog is up, so the next case must begin without one.)
      await evaluate(`document.querySelector('[data-xrb-rebuild-dialog]')?.close()`); await sleep(600);
      await evaluate(`document.querySelector('[data-xrb-restart-dialog]')?.close()`);
      assert.equal(await evaluate(`!!document.xrbPanelRestarting`), false, 'no restart is being followed before the next case');
    }
    await evaluate(`window.fetch=window.__fetch0`);
    // Shared by every mount: releasing one mount keeps the bar for the others.
    assert.equal(await evaluate(`import('/status-bar.js').then(({mountStatusBar})=>{const extra=mountStatusBar(document);extra.dispose();extra.dispose();return document.querySelectorAll('.xrb-status-bar').length;})`),1,'one bar, still there');
  });
});
