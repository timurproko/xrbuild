import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {serveStatic} from '../src/http.ts';
import {createServer} from '../src/server.ts';
import {freePort} from '../src/host-runner.ts';
import {withBrowser,sleep} from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import {onTeardown,temporaryDirectory} from '@xr-build/test-runner/temp';

test('shared maintenance keeps Restart in More and shows only Rebuild or Update inline', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const root=await temporaryDirectory(t,{prefix:'status-bar'}),repo=path.join(root,'core'),workspace=path.join(root,'workspace'),project=path.join(workspace,'projects/unsorted/sample');
  await fs.mkdir(repo);await fs.mkdir(project,{recursive:true});
  await fs.writeFile(path.join(project,'xrb-project.json'),JSON.stringify({name:'Sample',kind:'app',entry:'dist'}));
  const port=await freePort(),panel=createServer({repo,workspace,port});
  await new Promise<void>(resolve=>panel.server.listen(port,'127.0.0.1',resolve));
  onTeardown(t,()=>panel.close());
  await withBrowser(async({send,navigate,evaluate})=>{
    const until=async(expr:string)=>{for(let i=0;i<100;i++){if(await evaluate(expr))return;await sleep(30);}assert.fail(expr);};
    const items=`[...document.querySelectorAll('[data-status-item]')].map(b=>b.dataset.statusItem+':'+b.dataset.needed)`;
    for(const page of ['/','/hands/']){
      await navigate(new URL(page,panel.url).href,`document.querySelectorAll('[data-status-item]').length===3`,{loading:true});
      assert.deepEqual((await evaluate(items)).map((item:string)=>item.split(':')[0]),['restart','rebuild','update'],`${page}: in order`);
      assert.equal(await evaluate(`!!document.querySelector('[data-maintenance], #host-rebuild, #panel-restart, #panel-update')`),false,`${page}: not in the header or the menu`);
    }
    // Needed states come from the status routes. Stand in for them before the page loads: a read of the real routes still in
    // flight would land after the states this test sets and undo them.
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`{const original=fetch;window.fetch=(url,init)=>{const route=new URL(url,location.href).pathname;
      if(route==='/api/panel')return Promise.resolve(Response.json({outdated:false}));
      if(route==='/api/host')return Promise.resolve(Response.json({exists:true,outdated:true,newestSource:'native/host/src/main.cpp'}));
      if(route==='/api/update/available')return Promise.resolve(Response.json({available:true,core:{available:true,branch:'main'}}));
      return original(url,init);};}`});
    // A page without its own maintenance logic (Apps pushes its own states too), so only the bar's reads decide.
    await navigate(new URL('/calibration/',panel.url).href,`document.querySelectorAll('[data-status-item]').length===3 && !!document.xrbConsole`,{loading:true});
    await until(`${items}.join()==='restart:false,rebuild:true,update:true'`);
    assert.equal(await evaluate(`document.querySelector('[data-status-item="rebuild"]').dataset.tooltip`),'Host sources changed','a short reason shows on hover');
    const state = `[...document.querySelectorAll('[data-status-item]')].map(b=>[b.dataset.statusItem,b.hidden?'hidden':b.getAttribute('aria-disabled')==='true'?'disabled':'enabled',b.dataset.tooltip])`;
    const shown = async () => (await evaluate(state)).map((item: string[]) => item[1]);
    // With no stale panel code, only Rebuild shows even when remote commits are available.
    assert.deepEqual(await evaluate(state), [['restart', 'hidden', 'Panel is up to date'], ['rebuild', 'enabled', 'Host sources changed'], ['update', 'hidden', 'New commits on core']]);
    const colour=(id:string)=>evaluate(`getComputedStyle(document.querySelector('[data-status-item="${id}"]')).color`);
    // Only the shown, runnable item can be clicked.
    await evaluate(`window.ran=[];document.xrbStatusBar.configure({actions:{restart:()=>ran.push('restart'),rebuild:()=>ran.push('rebuild'),update:()=>ran.push('update')}});for(const b of document.querySelectorAll('[data-status-item]'))b.click();`);
    assert.deepEqual(await evaluate('ran'),['rebuild']);
    // Not needed: not shown at all; with nothing needed the left side is empty and the console items keep their place.
    await evaluate(`ran.length=0;for(const id of ['restart','rebuild','update'])document.xrbStatusBar.set(id,{needed:false})`);
    assert.deepEqual(await shown(), ['hidden', 'hidden', 'hidden']);
    // More stays first on the left even with nothing needed: its menu offers Rebuild all, greyed while Rebuild is blocked.
    assert.equal(await evaluate(`(()=>{const more=document.querySelector('.ds-status-bar > :first-child');return more.dataset.statusMenu+':'+more.hidden+':'+more.getAttribute('aria-label')})()`), 'more:false:More actions');
    await evaluate(`window.ran=[];document.xrbStatusBar.configure({actions:{rebuildAll:()=>ran.push('rebuild-all')}});document.querySelector('[data-status-menu="more"]').click()`);
    assert.deepEqual(await evaluate(`[document.querySelector('.ds-status-more-menu').hidden,[...document.querySelectorAll('.ds-status-more-menu [role=menuitem]:not([hidden])')].map(i=>i.textContent)]`), [false, ['Rebuild all']]);
    await evaluate(`document.querySelector('[data-status-more="rebuildAll"]').click()`);
    assert.deepEqual(await evaluate(`[ran, document.querySelector('.ds-status-more-menu').hidden]`), [['rebuild-all'], true], 'Rebuild all runs and the menu closes');
    await evaluate(`ran.length=0;document.xrbStatusBar.set('rebuild',{needed:false,disabled:true,disabledReason:'Stop the running app first'});document.querySelector('[data-status-menu="more"]').click();document.querySelector('[data-status-more="rebuildAll"]').click()`);
    assert.deepEqual(await evaluate(`[ran,document.querySelector('[data-status-more="rebuildAll"]').getAttribute('aria-disabled'),document.querySelector('[data-status-more="rebuildAll"]').dataset.tooltip]`), [[], 'true', 'Stop the running app first'], 'blocked like Rebuild, with its reason');
    await evaluate(`document.xrbStatusBar.set('rebuild',{needed:false,disabled:null});document.body.click()`);
    assert.equal(await evaluate(`document.querySelector('.ds-status-more-menu').hidden`), true, 'a click outside closes the menu');
    assert.ok(await evaluate(`(()=>{const bar=document.querySelector('.ds-status-bar').getBoundingClientRect(),more=document.querySelector('[data-status-menu="more"]').getBoundingClientRect(),jobs=document.querySelector('[data-console-item="jobs"]').getBoundingClientRect();return bar.height===30&&jobs.left-more.right<12})()`), 'the bar keeps its height and the console items on the left, right after More');
    // The bar keeps its top line. Where the page fade covers it, the fade draws the same line (its own test below).
    assert.deepEqual(await evaluate(`(()=>{const style=getComputedStyle(document.querySelector('.ds-status-bar'));return [style.borderTopWidth,style.borderTopStyle]})()`), ['1px', 'solid']);
    // Local Restart takes priority over both Rebuild and Update.
    await evaluate(`document.xrbStatusBar.set('restart',{needed:true,reason:'Panel code changed'})`);
    assert.deepEqual(await evaluate(state), [['restart', 'enabled', 'Panel code changed'], ['rebuild', 'hidden', 'Host is up to date'], ['update', 'hidden', 'Core and workspace are up to date']], 'the needed manual action is available');
    await evaluate(`document.xrbStatusBar.set('rebuild',{needed:true,reason:'Host sources changed'});document.xrbStatusBar.set('update',{needed:true,reason:'New commits on core'})`);
    assert.deepEqual(await shown(), ['enabled', 'hidden', 'hidden'], 'Restart takes priority over both inline chips');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.ds-status-bar [data-status-item]:not([hidden])')].map(item=>item.textContent)`), [], 'Restart is never an inline chip');
    await evaluate(`if(document.querySelector('.ds-status-more-menu').hidden)document.querySelector('[data-status-menu="more"]').click();document.querySelector('[data-status-item="restart"]').click()`);
    assert.deepEqual(await evaluate('ran.splice(0)'), ['restart'], 'Restart does not invoke Rebuild or Update');
    await evaluate(`document.querySelector('[data-status-menu="more"]').click()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.ds-status-more-menu [role=menuitem]:not([hidden])')].map(i=>i.textContent)`), ['Restart', 'Rebuild all'], 'manual Restart is only in More');
    await evaluate(`document.body.click()`);
    // A failed Update does not change the order or add another chip. Clearing each need exposes the next one.
    await evaluate(`document.xrbConsole.jobs.set(9998,{id:9998,kind:'update',state:'failed',title:'Update'});document.xrbConsole.jobsChanged()`);
    assert.deepEqual(await shown(), ['enabled', 'hidden', 'hidden'], 'a failed Update leaves Restart first');
    await evaluate(`document.xrbStatusBar.set('restart',{needed:false})`);
    assert.deepEqual(await shown(), ['hidden', 'enabled', 'hidden'], 'once Restart is satisfied, only Rebuild shows');
    const rebuildColour = await colour('rebuild');
    await evaluate(`document.xrbStatusBar.set('rebuild',{needed:false})`);
    assert.deepEqual(await shown(), ['hidden', 'hidden', 'enabled'], 'with no local steps left, Update can be retried');
    assert.notEqual(rebuildColour, await colour('update'), 'inline items use distinct colors');
    // A new Restart need is visible but disabled while a retry is active.
    await evaluate(`document.xrbConsole.jobs.set(9999,{id:9999,kind:'update',state:'queued',title:'Update'});document.xrbConsole.jobsChanged();document.xrbStatusBar.set('restart',{needed:true,reason:'Panel code changed'})`);
    await until(`document.querySelector('[data-status-item="restart"]').dataset.tooltip==='Update in progress'`);
    await evaluate(`document.xrbStatusBar.set('update',{needed:true,reason:'New commits on core'})`);
    assert.deepEqual(await evaluate(state), [['restart', 'disabled', 'Update in progress'], ['rebuild', 'hidden', 'Update in progress'], ['update', 'hidden', 'New commits on core']]);
    await evaluate(`document.xrbConsole.jobs.set(9999,{id:9999,kind:'update',state:'running',title:'Update'});document.xrbConsole.jobsChanged();if(document.querySelector('.ds-status-more-menu').hidden)document.querySelector('[data-status-menu="more"]').click();document.querySelector('[data-status-item="restart"]').click()`);
    assert.deepEqual(await evaluate('ran'), [], 'a running Update cannot be interrupted by Restart');
    await evaluate(`document.xrbConsole.jobs.delete(9998);document.xrbConsole.jobs.delete(9999);document.xrbConsole.jobsChanged()`);
    await until(`document.querySelector('[data-status-item="restart"]').getAttribute('aria-disabled')==='false'`);
    // Work that blocks an action disables it with the short reason, and it comes back when the work ends.
    await evaluate(`document.xrbStatusBar.set('update',{needed:false});document.xrbConsole.jobs.set(9997,{id:9997,kind:'desktop-setup',state:'running',title:'Desktop setup'});document.xrbConsole.jobsChanged()`);
    await until(`document.querySelector('[data-status-item="restart"]').dataset.tooltip==='Desktop setup in progress'`);
    await evaluate(`document.xrbStatusBar.set('update',{needed:false})`);
    assert.deepEqual((await evaluate(state))[0], ['restart', 'disabled', 'Desktop setup in progress'], 'blocking work shows the needed Restart disabled with why');
    assert.deepEqual(await evaluate(`(()=>{if(document.querySelector('.ds-status-more-menu').hidden)document.querySelector('[data-status-menu="more"]').click();document.querySelector('[data-status-item="restart"]').click();return ran.length})()`), 0, 'a blocked item does nothing');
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
        const {rebuildHostInPlace}=await import('/features/console/rebuild-dialog.js');await rebuildHostInPlace(location.origin);})()`);
      for (let i = 0; i < 60 && (await evaluate(`__restarts.length`)) < expected; i++) await sleep(50);
      await sleep(200);
      assert.deepEqual(await evaluate(`__restarts`), expected ? [{ confirm: false, ifIdle: true, expectedInstanceId: panel.panel.instanceId }] : [], `rebuild ${JSON.stringify(result)} with the panel ${outdated ? 'outdated' : 'current'}`);
      // (Closing a finished Rebuild that asked for a restart restarts too, asynchronously: let it settle so the next case begins without a restart under way.)
      await evaluate(`document.querySelector('[data-ds-rebuild-dialog]')?.close()`); await sleep(600);
      assert.equal(await evaluate(`!!document.xrbPanelRestarting`), false, 'no restart is being followed before the next case');
    }
    await evaluate(`window.fetch=window.__fetch0`);
    // Shared by every mount: releasing one mount keeps the bar for the others.
    assert.equal(await evaluate(`import('/features/console/status-bar.js').then(({mountStatusBar})=>{const extra=mountStatusBar(document);extra.dispose();extra.dispose();return document.querySelectorAll('.ds-status-bar').length;})`),1,'one bar, still there');
  });
});

// XR2-693 part 2 (the captain's "not bothered with labels and modals"): a background rebuild shows no label and blocks nothing.
test('a background rebuild shows no Rebuilding label and blocks no action, while a person\'s rebuild still does', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const root=await temporaryDirectory(t,{prefix:'status-bar-background'}),repo=path.join(root,'core'),workspace=path.join(root,'workspace'),project=path.join(workspace,'projects/unsorted/sample');
  await fs.mkdir(repo);await fs.mkdir(project,{recursive:true});
  await fs.writeFile(path.join(project,'xrb-project.json'),JSON.stringify({name:'Sample',kind:'app',entry:'dist'}));
  const port=await freePort(),panel=createServer({repo,workspace,port});
  await new Promise<void>(resolve=>panel.server.listen(port,'127.0.0.1',resolve));
  onTeardown(t,()=>panel.close());
  await withBrowser(async({navigate,evaluate})=>{
    const until=async(expr:string)=>{for(let i=0;i<100;i++){if(await evaluate(expr))return;await sleep(30);}assert.fail(expr);};
    await navigate(new URL('/',panel.url).href,`document.querySelectorAll('[data-status-item]').length===3`,{loading:true});
    await evaluate(`document.xrbStatusBar.set('restart',{needed:true,reason:'Panel code changed'});document.xrbConsole.jobs.set(9996,{id:9996,kind:'host-rebuild',state:'running',title:'Background: native',background:true});document.xrbConsole.jobsChanged()`);
    await sleep(300);
    const shown=`[...document.xrbStatusBar.bar.querySelectorAll('*')].some(el=>el.children.length===0&&el.textContent.includes('Rebuilding')&&!el.closest('[hidden]')&&el.getClientRects().length>0)`;
    assert.equal(await evaluate(shown),false,'no Rebuilding label for a background job');
    assert.equal(await evaluate(`document.querySelector('[data-status-item="restart"]').getAttribute('aria-disabled')`),'false','a background job blocks no action');
    await evaluate(`document.xrbConsole.jobs.set(9996,{id:9996,kind:'host-rebuild',state:'running',title:'Rebuild'});document.xrbConsole.jobsChanged()`);
    await until(shown);
    // The Apps page reads the same job state: maintenance and the project tools menu ignore a background job.
    const apps=await evaluate(`(async()=>{
      const {state}=await import('/features/apps/core.js'),{maintenanceRunning}=await import('/features/apps/live-events.js'),{openProjectTools}=await import('/features/apps/detail/project-tools.js');
      const project=state.projects?.[0]??{id:'sample',manifest:{kind:'app'},origin:'workspace',dir:'x'},button=document.querySelector('#project-tools'),menu=document.querySelector('#project-tools-menu');
      const probe=job=>{state.jobs.clear();if(job)state.jobs.set(job.id,job);if(!menu.hidden)menu.hidden=true;openProjectTools(button,project);const disabled=[...menu.querySelectorAll('button,[role=menuitem]')].map(b=>b.disabled||b.getAttribute('aria-disabled')==='true');menu.hidden=true;return {maintenance:maintenanceRunning(),disabled};};
      return JSON.stringify({background:probe({id:1,kind:'host-rebuild',state:'running',background:true}),person:probe({id:2,kind:'host-rebuild',state:'running'})});
    })()`);
    const seen=JSON.parse(apps);
    assert.equal(seen.background.maintenance,false,'a background job is no maintenance on the Apps page');
    assert.equal(seen.person.maintenance,true,'a person\'s rebuild is');
    assert.ok(seen.person.disabled.some(Boolean),'the project tools menu disables its actions while a person\'s job runs: '+apps);
    assert.ok(seen.background.disabled.length>0&&!seen.background.disabled.some(Boolean),'and keeps them while a background job runs: '+apps);
    // A project read answered during the background job's service reload says the services are absent or pending: Build and
    // Publish read that through servicesWait and must stay available, so a press can make the job give way.
    const waits=JSON.parse(await evaluate(`(async()=>{
      const {state}=await import('/features/apps/core.js'),{servicesWait}=await import('/features/apps/loading.js');
      const read={pluginServicesAbsent:true},pending={componentsNeedRebuild:true};
      const probe=job=>{state.jobs.clear();if(job)state.jobs.set(job.id,job);return [servicesWait(read),servicesWait(pending)];};
      return JSON.stringify({background:probe({id:1,kind:'host-rebuild',state:'running',background:true}),person:probe({id:2,kind:'host-rebuild',state:'running'}),none:probe(null)});
    })()`));
    assert.deepEqual(waits.background,[null,null],'a background service reload locks no action');
    assert.deepEqual(waits.person,['refreshing','rebuild'],'a person\'s job keeps the ordinary wait');
    assert.deepEqual(waits.none,['refreshing','rebuild'],'so does a reload with no job');
    // The rendered side: the Rebuild needed notice follows the action wait, and Build's press reaches its request while the
    // setup check cannot finish.
    const felt=JSON.parse(await evaluate(`(async()=>{
      const {state}=await import('/features/apps/core.js'),{waitsForRebuild}=await import('/features/apps/workflow/card.js');
      const {workflowActions}=await import('/features/apps/workflow.js'),{setupKey}=await import('/features/apps/detail/package-setup.js');
      const p={id:'pressed',manifest:{name:'Pressed',kind:'app'},componentsNeedRebuild:true,packaging:{platform:'web',setupSupported:true}};
      const jobs=job=>{state.jobs.clear();if(job)state.jobs.set(job.id,job);};
      jobs({id:1,kind:'host-rebuild',state:'running',background:true});
      const background=waitsForRebuild(p,'build');
      jobs({id:2,kind:'host-rebuild',state:'running'});
      const person=waitsForRebuild(p,'build');
      jobs({id:3,kind:'host-rebuild',state:'running',background:true});
      Object.assign(state.workflowCtx,{p,surface:'build'});state.packageSetup.set(setupKey(p),{state:'checking'});
      const seen=[],real=window.fetch;
      window.fetch=(url,init)=>{seen.push((init?.method??'GET')+' '+String(url));return Promise.resolve(new Response(JSON.stringify({receipt:'r',settings:{},id:9}),{status:200,headers:{'content-type':'application/json'}}));};
      const pressed=workflowActions.build();
      await new Promise(r=>setTimeout(r,1500));
      window.fetch=real;
      // A notice already on screen when a background rebuild starts goes away with the job event's redraw.
      const {syncRebuildToast,refreshWorkflow}=await import('/features/apps/workflow/card.js'),{statusBar}=await import('/features/apps/api.js');
      const sample=state.projects[0];sample.componentsNeedRebuild=true;state.selected=sample.id;jobs(null);const {surfaceKey}=await import('/features/apps/detail.js');localStorage.setItem(surfaceKey(),'build');
      const shows=statusBar.shows;statusBar.shows=()=>true;
      syncRebuildToast(sample,true);
      const opened=!!document.querySelector('[data-toast-id="components-rebuild"]');
      jobs({id:4,kind:'host-rebuild',state:'running',background:true});refreshWorkflow();
      await new Promise(r=>setTimeout(r,300));
      const stays=!!document.querySelector('[data-toast-id="components-rebuild"]');
      // The job ends while the host and project reads are still pending: the cached facts still say a rebuild is needed.
      jobs({id:4,kind:'host-rebuild',state:'done',background:true});refreshWorkflow();
      await new Promise(r=>setTimeout(r,300));
      const reopened=!!document.querySelector('[data-toast-id="components-rebuild"]');
      statusBar.shows=shows;
      return JSON.stringify({background,person,seen,pressed:!!pressed,opened,stays,reopened});
    })()`));
    assert.equal(felt.background,false,'no Rebuild needed notice for a background service reload');
    assert.equal(felt.person,true,'a person\'s rebuild still asks for it');
    assert.equal(felt.opened,true,'the notice was on screen before the background job');
    assert.equal(felt.stays,false,'the background job\'s redraw closes it');
    assert.equal(felt.reopened,false,'its successful end does not reopen it from the cached status')
    assert.ok(felt.seen.some((line:string)=>/^POST \S*\/projects\/pressed\/package$/.test(line)),'Build sent the request that makes background work give way within 1.5 s, with the setup check pending: '+JSON.stringify(felt.seen))
  });
});

// Reported on a display at 187.5%: a part-row of page content showed along the status bar's top line. The fade above the bar
// ended on the line's top edge, so at fractional scales the row they shared was only partly covered.
test('the fade above the status bar reaches over its top line and draws that line itself', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const ui=path.resolve(import.meta.dirname,'../ui');
  const html=`<!doctype html><html data-theme="dark"><head><link rel="stylesheet" href="/design-system/design-system.css"></head><body class="ds-has-status-bar"><div style="height:200vh;background:#fff"></div><footer class="ds-status-bar"></footer></body></html>`;
  const server=http.createServer((req,res)=>{if(req.url==='/'){res.setHeader('content-type','text/html');res.end(html);}else {try{serveStatic(res,ui,req.url!);}catch{res.writeHead(404);res.end();}}});
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));const port=(server.address() as {port:number}).port;
  t.after(async()=>{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));});
  await withBrowser(async({send,navigate,evaluate})=>{
    await send('Emulation.setDeviceMetricsOverride',{width:1400,height:600,deviceScaleFactor:1,mobile:false});
    await navigate(`http://127.0.0.1:${port}/`,`!!document.querySelector('.ds-status-bar')&&getComputedStyle(document.querySelector('.ds-status-bar')).position==='fixed'`);
    // The fade is placed against the bar's padding box, which starts below the line and ends at the bar's bottom.
    const bar=JSON.parse(await evaluate(`(()=>{const bar=document.querySelector('.ds-status-bar'),top=bar.getBoundingClientRect().top,fade=getComputedStyle(bar,'::before');
      const probe=document.body.appendChild(document.createElement('i'));probe.style.color='var(--line)';const line=getComputedStyle(probe).color;probe.remove();
      return JSON.stringify({lineTop:top,lineBottom:top+bar.clientTop,fadeBottom:top+bar.clientTop+bar.clientHeight-parseFloat(fade.bottom),line:line.match(/\\d+/g).map(Number)});})()`));
    assert.ok(bar.fadeBottom>=bar.lineBottom,`the fade reaches down over the whole status bar line, leaving no row of page content between them ${JSON.stringify(bar)}`);
    const {data}=await send('Page.captureScreenshot',{format:'png',clip:{x:100,y:bar.lineTop,width:400,height:1,scale:1}});
    const off=await evaluate(`(async()=>{const bitmap=await createImageBitmap(await (await fetch('data:image/png;base64,${data}')).blob());
      const context=new OffscreenCanvas(bitmap.width,bitmap.height).getContext('2d');context.drawImage(bitmap,0,0);const pixels=context.getImageData(0,0,bitmap.width,bitmap.height).data,line=${JSON.stringify(bar.line)};
      let off=0;for(let i=0;i<pixels.length;i+=4)for(let k=0;k<3;k++)off=Math.max(off,Math.abs(pixels[i+k]-line[k]));return off;})()`);
    assert.ok(off<=2,`the status bar line still shows in the line colour over the white page (largest channel difference ${off})`);
  });
});

// Asked for: while the panel reloads, Reloading takes the Update label's place. With the maintenance items at the bar's right
// end (asked for later), the swap keeps that end: Reloading ends where Update did, its spinner on the dot's line.
test('the Reloading label takes the Update item\'s place at the right end: spinner on the dot\'s line, text ending where the label ends', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const root=await temporaryDirectory(t,{prefix:'status-reloading'}),repo=path.join(root,'core'),workspace=path.join(root,'workspace');
  await fs.mkdir(repo);await fs.mkdir(path.join(workspace,'projects'),{recursive:true});
  const port=await freePort(),panel=createServer({repo,workspace,port});
  await new Promise<void>(resolve=>panel.server.listen(port,'127.0.0.1',resolve));
  onTeardown(t,()=>panel.close());
  await withBrowser(async({send,navigate,evaluate})=>{
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`{const original=fetch;window.fetch=(url,init)=>{const route=new URL(url,location.href).pathname;
      if(route==='/api/panel')return Promise.resolve(Response.json({outdated:false}));
      if(route==='/api/host')return Promise.resolve(Response.json({exists:true,outdated:false}));
      if(route==='/api/update/available')return Promise.resolve(Response.json({available:true,core:{available:true,branch:'main'}}));
      return original(url,init);};}`});
    const until=async(expr:string)=>{for(let i=0;i<100;i++){if(await evaluate(expr))return;await sleep(30);}assert.fail(expr);};
    await navigate(new URL('/calibration/',panel.url).href,`!!document.xrbStatusBar && !!document.xrbConsole`,{loading:true});
    await until(`(()=>{const u=document.querySelector('[data-status-item="update"]');return !!u&&!u.hidden&&u.dataset.needed==='true';})()`);
    const place=(mark:string,text:string)=>evaluate(`(()=>{const m=document.querySelector(${JSON.stringify(mark)}).getBoundingClientRect(),l=document.querySelector(${JSON.stringify(text)}).getBoundingClientRect();
      return {markY:(m.top+m.bottom)/2,textRight:l.right,inset:document.documentElement.clientWidth-l.right};})()`);
    const update=await place('[data-status-item="update"] .ds-status-item-dot','[data-status-item="update"] .ds-status-item-dot + span');
    await evaluate(`import('/features/shell/panel-away.js').then(m=>m.beginAway(document))`);
    await until(`(()=>{const r=document.querySelector('[data-status-reloading]');return !r.hidden&&r.textContent==='Reloading'&&document.querySelector('[data-status-item="update"]').hidden;})()`);
    const reloading=await place('[data-status-reloading] .ds-status-reloading-spinner','[data-status-reloading] .ds-status-reloading-spinner + span');
    // Within a quarter pixel: layout rounds to its own sub-pixel units.
    for(const key of ['markY','textRight'] as const)assert.ok(Math.abs(reloading[key]-update[key])<=.25,`${key}: the spinner is on the dot's line and Reloading ends where Update did ${JSON.stringify({update,reloading})}`);
    assert.ok(update.inset<60,`Update and Reloading sit at the bar's right end ${JSON.stringify(update)}`);
  });
});
