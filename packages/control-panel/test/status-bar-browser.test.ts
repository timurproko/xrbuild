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

test('Jobs counts are smaller and bold; console tabs fit their content without changing bar height', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 45000}, async t => {
  const root = await temporaryDirectory(t, {prefix:'console-count'});
  const panel = createServer({ repo:root, workspace:path.join(root,'workspace'), port:await freePort() });
  await new Promise<void>(resolve => panel.server.listen(panel.port,'127.0.0.1',resolve));
  onTeardown(t,()=>panel.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await navigate(`${panel.url}calibration/`, `!!document.querySelector('[data-console-item=jobs]') && !!document.xrbConsole`);
    await evaluate(`document.querySelector('footer').querySelectorAll('[data-console-item]').forEach(e=>e.style.transition='none')`);
    for (const zoom of [1,1.5,2]) {
      await evaluate(`document.body.style.zoom=${zoom}`);
      let idleLabels: number[] | undefined;
      for (const n of [0,1,4,6,8,9,12,123,0]) {
        await evaluate(`(() => {
          const consoleView=document.xrbConsole;
          consoleView.jobs.clear();
          for (let i=0;i<${n};i++) consoleView.jobs.set(i+100,{id:i+100,state:'running',kind:'fixture',title:'Fixture job'});
          consoleView.jobsChanged();
        })()`);
        const expected = n ? String(n) : '';
        for (let i=0;i<60 && await evaluate(`document.querySelector('.ds-console-count')?.textContent ?? ''`) !== expected;i++) await sleep(20);
        const sample = await evaluate(`(() => {
          const [jobs,logs,debug]=['jobs','log','debug'].map(id=>document.querySelector('[data-console-item='+id+']'));
          const count=jobs.querySelector('.ds-console-count'), dot=logs.querySelector('.ds-console-alert');dot.hidden=${n === 0};
          const box=e=>e.getBoundingClientRect(), center=r=>r.top+r.height/2;
          const digits=document.createRange();
          if (count) digits.selectNodeContents(count);
          const logEnd=dot.hidden ? logs.firstElementChild : dot;
          return { text:count?.textContent ?? null,label:jobs.getAttribute('aria-label'),
            countWidths:count && [box(count).width,box(digits).width],
            logPadding:[box(logs.firstElementChild).left-box(logs).left,box(logs).right-box(logEnd).right],
            stroke:count && getComputedStyle(count).webkitTextStrokeWidth,
            type:count && [count,count.previousElementSibling].map(e=>[getComputedStyle(e).fontSize,getComputedStyle(e).lineHeight,Number(getComputedStyle(e).fontWeight)]),
            labels:[jobs,logs,debug].map(item=>box(item.firstElementChild).left), itemGaps:[box(logs).left-box(jobs).right, box(debug).left-box(logs).right],
            labelGaps:[[jobs,logs],[logs,debug]].map(([a,b])=>box(b.firstElementChild).left-box(a.firstElementChild).right),
            centers:count && [count,count.previousElementSibling,dot].map(e=>center(box(e))),
            gaps:count && [box(count).left-box(count.previousElementSibling).right,box(dot).left-box(dot.previousElementSibling).right],
            height:box(jobs.closest('footer')).height };
        })()`);
        assert.equal(sample.label,n ? `Jobs (${n} active)` : 'Jobs');
        assert.equal(sample.itemGaps[0], sample.itemGaps[1]);
        assert.deepEqual(sample.logPadding,[8*zoom,8*zoom],'Logs keeps equal padding with or without a dot');
        if (n) {
          assert.equal(sample.text,String(n));
          assert.equal(sample.countWidths[0],sample.countWidths[1],'the count takes exactly the width of its digits');
          assert.equal(sample.stroke,'0px');
          assert.ok(Math.abs(parseFloat(sample.type[1][0])-parseFloat(sample.type[0][0])-.96)<.05);
          assert.equal(sample.type[0][2],700);
          assert.ok(Math.abs(sample.centers[0]-sample.centers[1])<.05);
          assert.ok(Math.abs(sample.centers[0]-sample.centers[2])<.55*zoom,'digit and dot share an optical center');
          assert.deepEqual(sample.gaps,[6*zoom,6*zoom]);
        } else {
          idleLabels ??= sample.labels;
          assert.deepEqual(sample.labels,idleLabels,'clearing Jobs restores the idle layout');
        }
        if ([1,12].includes(n)) t.diagnostic(JSON.stringify({zoom,n,type:sample.type,centers:sample.centers,gaps:sample.gaps}));
        assert.equal(sample.height,30*zoom);
        if ([0,1,12,123].includes(n)) {
          const paint = `(() => {
            const el=document.querySelector('[data-console-item=jobs]'), label=el.firstElementChild, last=el.lastElementChild;
            const box=el.getBoundingClientRect();
            return {padding:[label.getBoundingClientRect().left-box.left, box.right-last.getBoundingClientRect().right],
              x:box.left+box.width/2,y:box.top+box.height/2, fill:getComputedStyle(el).backgroundColor};
          })()`;
          await send('Input.dispatchMouseEvent',{ type:'mouseMoved',x:1,y:1 });
          const normal = await evaluate(paint);
          if (!n) {
            assert.equal(sample.text,null,'no count element or slot while idle');
            assert.equal(sample.labelGaps[0],sample.labelGaps[1],'idle labels have equal spacing');
          }
          assert.deepEqual(normal.padding,[8*zoom,8*zoom]);
          await send('Input.dispatchMouseEvent',{ type:'mouseMoved',x:normal.x,y:normal.y });
          const hover = await evaluate(paint);
          assert.deepEqual(hover.padding,normal.padding);
          assert.notEqual(hover.fill,normal.fill);
          if (process.env.XRB_STATUS_COUNT_PROOF && process.env.XRB_TEST_ROOT) {
            const clip = await evaluate(`(()=>{const box=document.querySelector('footer').getBoundingClientRect();return {x:Math.max(0,box.x),y:box.y,width:Math.min(box.width,310*${zoom}),height:box.height,scale:1};})()`);
            const image = await send('Page.captureScreenshot',{format:'png',clip});
            await fs.writeFile(path.join(process.env.XRB_TEST_ROOT,`${process.env.XRB_STATUS_COUNT_PROOF}-${zoom}-${n}.png`),Buffer.from(image.data,'base64'));
          }
          await send('Input.dispatchMouseEvent',{ type:'mouseMoved',x:1,y:1 });
          const selected = await evaluate(`(() => {
            const el=document.querySelector('[data-console-item=jobs]'), before=el.getAttribute('aria-selected');
            el.setAttribute('aria-selected','true'); const sample=${paint};
            if (before===null) el.removeAttribute('aria-selected'); else el.setAttribute('aria-selected',before);
            return sample;
          })()`);
          assert.deepEqual(selected.padding,normal.padding);
          assert.notEqual(selected.fill,normal.fill);
        }
      }
    }
  });
});

test('shared maintenance keeps Restart in More and shows only Update inline and no Rebuild item', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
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
      await navigate(new URL(page,panel.url).href,`document.querySelectorAll('[data-status-item]').length===2`,{loading:true});
      assert.deepEqual((await evaluate(items)).map((item:string)=>item.split(':')[0]),['restart','update'],`${page}: in order`);
      assert.equal(await evaluate(`!!document.querySelector('[data-status-item="rebuild"], [data-maintenance], #host-rebuild, #panel-restart, #panel-update')`),false,`${page}: not in the header or the menu`);
    }
    // Needed states come from the status routes. Stand in for them before the page loads: a read of the real routes still in
    // flight would land after the states this test sets and undo them.
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`{const original=fetch;window.fetch=(url,init)=>{const route=new URL(url,location.href).pathname;
      if(route==='/api/panel')return Promise.resolve(Response.json({outdated:false}));
      if(route==='/api/host')return Promise.resolve(Response.json({exists:true,outdated:true,newestSource:'native/host/src/main.cpp'}));
      if(route==='/api/update/available')return Promise.resolve(Response.json({available:true,core:{available:true,branch:'main'}}));
      if(route==='/api/update/incoming')return Promise.resolve(Response.json({ready:true,checkedMs:Date.now(),repositories:[
        {role:'core',roles:['core'],state:'ok',error:null,defaultBranch:'main',changes:[{sha:'a'.repeat(40),name:'One',body:'',at:new Date().toISOString(),pull:null},{sha:'b'.repeat(40),name:'Two',body:'',at:new Date().toISOString(),pull:null}]},
        {role:'workspace',roles:['workspace'],state:'ok',error:null,defaultBranch:'main',changes:[{sha:'c'.repeat(40),name:'Three',body:'',at:new Date().toISOString(),pull:null}]}]}));
      return original(url,init);};}`});
    // A page without its own maintenance logic (Apps pushes its own states too), so only the bar's reads decide.
    await navigate(new URL('/calibration/',panel.url).href,`document.querySelectorAll('[data-status-item]').length===2 && !!document.xrbConsole`,{loading:true});
    await until(`${items}.join()==='restart:false,update:true'`);
    // Asked for: Update's tooltip says what its dialog's header does, the new changes on Core and Workspace together.
    await until(`document.querySelector('[data-status-item="update"]').dataset.tooltip!=='Checking for updates'`);
    assert.equal(await evaluate(`document.querySelector('[data-status-item="update"]').dataset.tooltip`),'3 new changes','the dialog header shows on hover');
    const state = `[...document.querySelectorAll('[data-status-item]')].map(b=>[b.dataset.statusItem,b.hidden?'hidden':b.getAttribute('aria-disabled')==='true'?'disabled':'enabled',b.dataset.tooltip])`;
    const shown = async () => (await evaluate(state)).map((item: string[]) => item[1]);
    // With no stale panel code, Update shows; a stale host source asks for nothing, the keeper rebuilds it.
    assert.deepEqual(await evaluate(state), [['restart', 'enabled', ''], ['update', 'enabled', '3 new changes']]);
    const colour=(id:string)=>evaluate(`getComputedStyle(document.querySelector('[data-status-item="${id}"]')).color`);
    // Only the shown, runnable item can be clicked.
    await evaluate(`window.ran=[];document.xrbStatusBar.configure({actions:{restart:()=>ran.push('restart'),update:()=>ran.push('update')}});for(const b of document.querySelectorAll('[data-status-item]'))b.click();`);
    assert.deepEqual(await evaluate('ran'),['update']);
    // No inline maintenance is needed. Restart stays available in More, and console items keep their place.
    await evaluate(`ran.length=0;for(const id of ['restart','update'])document.xrbStatusBar.set(id,{needed:false})`);
    assert.deepEqual(await shown(), ['enabled', 'hidden']);
    // More stays first on the left; Panels comes before the two maintenance actions.
    assert.equal(await evaluate(`(()=>{const more=document.querySelector('.ds-status-bar > :first-child');return more.dataset.statusMenu+':'+more.hidden+':'+more.getAttribute('aria-label')})()`), 'more:false:More actions');
    await evaluate(`window.ran=[];document.xrbStatusBar.configure({actions:{rebuildAll:()=>ran.push('rebuild-all')}});document.querySelector('[data-status-menu="more"]').click()`);
    assert.deepEqual(await evaluate(`[document.querySelector('.ds-status-more-menu').hidden,[...document.querySelectorAll('.ds-status-more-menu [role=menuitem]:not([hidden])')].map(i=>i.textContent)]`), [false, ['Rebuild', 'Restart']]);
    assert.deepEqual(await evaluate(`[...document.querySelector('.ds-status-more-menu').children].map(el=>el.matches('[role="group"]')?el.querySelector('.label').textContent:el.tagName==='HR'?'separator':el.textContent)`), ['Panels', 'separator', 'Rebuild', 'Restart']);
    // Asked for: "i dont need these tooltips" of Rebuild's "Rebuild everything from zero" and Restart's "Restart the panel".
    // A tooltip shows 250 ms after the pointer rests (tooltips.js), so only a longer rest shows that none comes.
    for (const selector of ['[data-status-more="rebuildAll"]', '[data-status-item="restart"]']) {
      const at = await evaluate(`(()=>{const r=document.querySelector('${selector}').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
      await sleep(400);
      assert.equal(await evaluate(`[...document.querySelectorAll('.ds-tooltip')].filter(t=>t.isConnected).map(t=>t.textContent).join()`), '', `${selector}: no tooltip on hover`);
    }
    await evaluate(`document.xrbConsole.jobs.set(9991,{id:9991,kind:'publication',state:'running',title:'Fixture job'});document.xrbConsole.jobsChanged()`);
    await until(`document.querySelector('[data-status-item="restart"]').getAttribute('aria-disabled')==='true'`);
    await evaluate(`(() => { const restart = document.querySelector('[data-status-item="restart"]'); restart.click(); restart.focus(); })()`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    assert.deepEqual(await evaluate(`[ran, document.querySelector('.ds-status-more-menu').hidden]`), [[], false], 'disabled Restart does not run or close More by pointer or key');
    // Asked for: Restart "need to be avaliable allways as rebuild". With nothing needed it runs from More and closes it.
    await evaluate(`document.xrbConsole.jobs.delete(9991);document.xrbConsole.jobsChanged()`);
    await until(`document.querySelector('[data-status-item="restart"]').getAttribute('aria-disabled')==='false'`);
    await evaluate(`document.querySelector('[data-status-item="restart"]').click()`);
    assert.deepEqual(await evaluate(`[ran.splice(0), document.querySelector('.ds-status-more-menu').hidden]`), [['restart'], true], 'an idle Restart runs and closes More');
    await evaluate(`document.querySelector('[data-status-menu="more"]').click();document.querySelector('[data-status-more="rebuildAll"]').click()`);
    assert.deepEqual(await evaluate(`[ran, document.querySelector('.ds-status-more-menu').hidden]`), [['rebuild-all'], true], 'Rebuild runs and the menu closes');
    await evaluate(`ran.length=0;document.xrbConsole.jobs.set(9990,{id:9990,kind:'update',state:'running',title:'Update'});document.xrbConsole.jobsChanged();document.xrbStatusBar.syncBlocked();document.querySelector('[data-status-menu="more"]').click();document.querySelector('[data-status-more="rebuildAll"]').click()`);
    assert.deepEqual(await evaluate(`[ran,document.querySelector('[data-status-more="rebuildAll"]').getAttribute('aria-disabled'),document.querySelector('[data-status-more="rebuildAll"]').dataset.tooltip]`), [[], 'true', 'Update in progress'], 'blocked while another maintenance job runs, with its reason');
    await evaluate(`document.xrbConsole.jobs.delete(9990);document.xrbConsole.jobsChanged();document.xrbStatusBar.syncBlocked();document.body.click()`);
    assert.equal(await evaluate(`document.querySelector('.ds-status-more-menu').hidden`), true, 'a click outside closes the menu');
    assert.ok(await evaluate(`(()=>{const bar=document.querySelector('.ds-status-bar').getBoundingClientRect(),more=document.querySelector('[data-status-menu="more"]').getBoundingClientRect(),jobs=document.querySelector('[data-console-item="jobs"]').getBoundingClientRect();return bar.height===30&&jobs.left-more.right<12})()`), 'the bar keeps its height and the console items on the left, right after More');
    // The bar keeps its top line. Where the page fade covers it, the fade draws the same line (its own test below).
    assert.deepEqual(await evaluate(`(()=>{const style=getComputedStyle(document.querySelector('.ds-status-bar'));return [style.borderTopWidth,style.borderTopStyle]})()`), ['1px', 'solid']);
    // A needed Restart stays in More and does not displace Update.
    await evaluate(`document.xrbStatusBar.set('restart',{needed:true,reason:'Panel code changed'})`);
    assert.deepEqual(await evaluate(state), [['restart', 'enabled', 'Panel code changed'], ['update', 'hidden', 'Core and workspace are up to date']], 'the needed manual action is available');
    await evaluate(`document.xrbStatusBar.set('update',{needed:true,reason:'New commits on core'})`);
    assert.deepEqual(await shown(), ['enabled', 'enabled'], 'both actions can be available in their own places');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.ds-status-bar [data-status-item]:not([hidden])')].map(item=>item.textContent)`), ['Update'], 'Restart is never an inline chip');
    await evaluate(`if(document.querySelector('.ds-status-more-menu').hidden)document.querySelector('[data-status-menu="more"]').click();document.querySelector('[data-status-item="restart"]').click()`);
    assert.deepEqual(await evaluate('ran.splice(0)'), ['restart'], 'Restart does not invoke Update');
    await evaluate(`document.querySelector('[data-status-menu="more"]').click()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.ds-status-more-menu [role=menuitem]:not([hidden])')].map(i=>i.textContent)`), ['Rebuild', 'Restart'], 'manual Restart is last in More');
    for (const [kind, reason] of [['publication', 'Publication in progress'], ['packager-setup', 'Install in progress']]) {
      await evaluate(`document.xrbConsole.jobs.set(9992,{id:9992,kind:${JSON.stringify(kind)},state:'running',title:'Fixture job'});document.xrbConsole.jobsChanged()`);
      await until(`document.querySelector('[data-status-item="restart"]').dataset.tooltip === ${JSON.stringify(reason)}`);
      assert.deepEqual((await evaluate(state))[0], ['restart', 'disabled', reason]);
    }
    await evaluate(`document.xrbConsole.jobs.delete(9992);document.xrbConsole.jobsChanged();document.xrbStatusBar.syncBlocked();document.body.click()`);
    // A failed Update does not add another chip or hide the available retry.
    await evaluate(`document.xrbConsole.jobs.set(9998,{id:9998,kind:'update',state:'failed',title:'Update'});document.xrbConsole.jobsChanged()`);
    assert.deepEqual(await shown(), ['enabled', 'enabled'], 'a failed Update still leaves Update inline');
    await evaluate(`document.xrbStatusBar.set('restart',{needed:false})`);
    assert.deepEqual(await shown(), ['enabled', 'enabled'], 'with Restart satisfied, it stays available and Update can still be retried');
    // A new Restart need is visible but disabled while a retry is active.
    await evaluate(`document.xrbConsole.jobs.set(9999,{id:9999,kind:'update',state:'queued',title:'Update'});document.xrbConsole.jobsChanged();document.xrbStatusBar.set('restart',{needed:true,reason:'Panel code changed'})`);
    await until(`document.querySelector('[data-status-item="restart"]').dataset.tooltip==='Update in progress'`);
    await evaluate(`document.xrbStatusBar.set('update',{needed:true,reason:'New commits on core'})`);
    assert.deepEqual(await evaluate(state), [['restart', 'disabled', 'Update in progress'], ['update', 'hidden', 'New commits on core']]);
    await evaluate(`document.xrbConsole.jobs.set(9999,{id:9999,kind:'update',state:'running',title:'Update'});document.xrbConsole.jobsChanged();if(document.querySelector('.ds-status-more-menu').hidden)document.querySelector('[data-status-menu="more"]').click();document.querySelector('[data-status-item="restart"]').click()`);
    assert.deepEqual(await evaluate('ran'), [], 'a running Update cannot be interrupted by Restart');
    await evaluate(`document.xrbConsole.jobs.delete(9998);document.xrbConsole.jobs.delete(9999);document.xrbConsole.jobsChanged()`);
    await until(`document.querySelector('[data-status-item="restart"]').getAttribute('aria-disabled')==='false'`);
    // Work that blocks an action disables it with the short reason, and it comes back when the work ends.
    await evaluate(`document.xrbStatusBar.set('update',{needed:false});document.xrbConsole.jobs.set(9997,{id:9997,kind:'desktop-setup',state:'running',title:'Desktop setup'});document.xrbConsole.jobsChanged()`);
    await until(`document.querySelector('[data-status-item="restart"]').dataset.tooltip==='Desktop setup in progress'`);
    await evaluate(`document.xrbStatusBar.set('update',{needed:true})`);
    assert.deepEqual(await evaluate(`(()=>{const l=document.querySelector('[data-status-working]');return [l.textContent.trim(), l.tagName, !!l.querySelector('.ds-status-reloading-spinner'), document.querySelector('[data-status-item="update"]').hidden]})()`), ['Setting up', 'SPAN', true, true]);
    assert.deepEqual((await evaluate(state))[0], ['restart', 'disabled', 'Desktop setup in progress'], 'blocking work shows the needed Restart disabled with why');
    assert.deepEqual(await evaluate(`(()=>{if(document.querySelector('.ds-status-more-menu').hidden)document.querySelector('[data-status-menu="more"]').click();document.querySelector('[data-status-item="restart"]').click();return ran.length})()`), 0, 'a blocked item does nothing');
    await evaluate(`document.xrbConsole.jobs.delete(9997);document.xrbConsole.jobsChanged()`);
    await until(`document.querySelector('[data-status-item="restart"]').getAttribute('aria-disabled')==='false'`);
    // A page can force a blocker it knows first.
    await evaluate(`document.xrbStatusBar.set('restart',{needed:false});document.xrbStatusBar.set('update',{needed:true,reason:'New commits',disabled:true,disabledReason:'Read-only workspace'})`);
    assert.deepEqual((await evaluate(state))[1], ['update', 'disabled', 'Read-only workspace']);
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
        const {rebuildHostInPlace}=await import('/features/console/rebuild-dialog.ts');await rebuildHostInPlace(location.origin);})()`);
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

test('More uses all the opening-side space and only scrolls in a low window', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 45000}, async t => {
  const root = await temporaryDirectory(t,{prefix:'status-more-fit'}), workspace = path.join(root,'workspace');
  const repo = path.resolve(import.meta.dirname,'../../..'), port = await freePort(), panel = createServer({ repo, workspace, port });
  await new Promise<void>(r=>panel.server.listen(port,'127.0.0.1',r));
  onTeardown(t,()=>panel.close());
  await withBrowser(async ({ navigate,evaluate,send }) => {
    const states = [];
    for (const zoom of [1,1.5]) for (const low of [false,true]) {
      await send('Emulation.setDeviceMetricsOverride',{width:Math.floor(1280/zoom),height:low?170:720,deviceScaleFactor:zoom,mobile:false});
      await navigate(panel.url,`!!document.xrbConsole && !!document.querySelector('[data-status-menu=more]')`);
      // The read counts every row, so it waits for the Screenshots and plugin tabs that register after the page loads;
      // a tab that arrives while More is open is the next test's case.
      await evaluate(`document.xrbStatusBar.refreshExtensions().then(()=>true)`);
      await evaluate(`document.xrbStatusBar.set('restart',{needed:true});document.querySelector('[data-status-menu=more]').click()`);
      const shape = await evaluate(`(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const m=document.querySelector('.ds-status-more-menu');
        const box=m.getBoundingClientRect(), button=document.querySelector('[data-status-menu=more]').getBoundingClientRect();
        const labels=[...m.querySelectorAll('[data-status-show],[data-status-more],[data-status-item]')].map(e=>e.textContent.trim());
        return {labels,scroll:m.scrollHeight>m.clientHeight,gutter:m.hasAttribute('data-ds-menu-scroll'),top:box.top,bottom:box.bottom,anchor:button.top};})()`);
      const last = await evaluate(`(()=>{const m=document.querySelector('.ds-status-more-menu');m.scrollTop=m.scrollHeight;const end=m.lastElementChild.getBoundingClientRect(),r=m.getBoundingClientRect();return end.top>=r.top && end.bottom<=r.bottom;})()`);
      if (process.env.XRB_MENU_FIT_PROOF && process.env.XRB_TEST_ROOT) {
        const image=await send('Page.captureScreenshot',{format:'png'});
        await fs.writeFile(path.join(process.env.XRB_TEST_ROOT,`${process.env.XRB_MENU_FIT_PROOF}-${low?'low':'normal'}-${zoom*100}.png`),Buffer.from(image.data,'base64'));
      }
      states.push({zoom,low,shape,last});
    }
    for (const {low,shape,last} of states) {
      t.diagnostic(JSON.stringify({low,shape,last}));
      assert.deepEqual(shape.labels.slice(-2),['Rebuild','Restart']);
      assert.ok(shape.labels.length>=6);
      assert.deepEqual([shape.scroll,shape.gutter,last],[low,low,true]);
      assert.ok(shape.top>=8 && shape.bottom<=shape.anchor-5);
    }
  });
});

// Seen on CI: More was placed while a console tab had not yet registered, and its row then grew the open menu down past
// the button. The frame after a row arrives already shows the menu placed again, still ending above More.
test('an open More menu is placed again above its button when a console tab arrives', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 30000}, async t => {
  const root = await temporaryDirectory(t,{prefix:'status-more-late'}), workspace = path.join(root,'workspace');
  const repo = path.resolve(import.meta.dirname,'../../..'), port = await freePort(), panel = createServer({ repo, workspace, port });
  await new Promise<void>(r=>panel.server.listen(port,'127.0.0.1',r));
  onTeardown(t,()=>panel.close());
  await withBrowser(async ({ navigate,evaluate,send }) => {
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
    await navigate(panel.url,`!!document.xrbConsole && !!document.querySelector('[data-status-menu=more]')`);
    await evaluate(`document.xrbStatusBar.refreshExtensions().then(()=>true)`);
    // Two frames on: what the first frame after the change painted.
    const read = `(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const m=document.querySelector('.ds-status-more-menu'),box=m.getBoundingClientRect();
      return {open:!m.hidden,labels:[...m.querySelectorAll('[data-status-show]')].map(e=>e.textContent.trim()),top:box.top,bottom:box.bottom,
        anchor:document.querySelector('[data-status-menu=more]').getBoundingClientRect().top};})()`;
    await evaluate(`document.querySelector('[data-status-menu=more]').click()`);
    const before = await evaluate(read);
    await evaluate(`document.xrbConsole.registerTab({id:'hand-capture',label:'Hand capture'});true`);
    const after = await evaluate(read);
    t.diagnostic(JSON.stringify({before,after}));
    assert.deepEqual([before.open,after.open],[true,true]);
    assert.deepEqual([...after.labels].sort(),[...before.labels,'Hand capture'].sort(),'the tab\'s row arrived in the open menu');
    assert.ok(after.top<before.top,'the menu grew up');
    assert.ok(Math.abs(after.bottom-before.bottom)<0.5 && after.bottom<=after.anchor-5,'and still ends just above More');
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
    await navigate(new URL('/',panel.url).href,`document.querySelectorAll('[data-status-item]').length===2 && !!document.xrbConsole`,{loading:true});
    await evaluate(`document.xrbStatusBar.set('restart',{needed:true,reason:'Panel code changed'});document.xrbConsole.jobs.set(9996,{id:9996,kind:'host-rebuild',state:'running',title:'Background: native',background:true});document.xrbConsole.jobsChanged()`);
    await sleep(300);
    await evaluate(`document.xrbStatusBar.set('restart',{needed:true,reason:'Panel code changed'});document.xrbStatusBar.syncBlocked()`);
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
  });
});

// Bug: while a Debug test prepared, before its app launched, the bar's Restart, Rebuild and Update could be pressed and cut
// the test. The test holds the host as a running app does, on every page, until it ends, fails or is stopped.
test('a Debug test blocks Restart and Rebuild and queues Update as a running app does, on every page, until it ends', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const root=await temporaryDirectory(t,{prefix:'status-bar-test-hold'}),repo=path.join(root,'core'),workspace=path.join(root,'workspace');
  await fs.mkdir(repo);await fs.mkdir(workspace);
  const port=await freePort(),panel=createServer({repo,workspace,port});
  await new Promise<void>(resolve=>panel.server.listen(port,'127.0.0.1',resolve));
  onTeardown(t,()=>panel.close());
  await withBrowser(async({navigate,evaluate})=>{
    // What keeps Restart and Rebuild from running now: the disabled item's reason, or 'available'.
    const blockers=`(()=>{if(document.querySelector('.ds-status-more-menu').hidden)document.querySelector('[data-status-menu="more"]').click();
      return ['[data-status-item="restart"]','[data-status-more="rebuildAll"]'].map(selector=>{const item=document.querySelector(selector);return item.getAttribute('aria-disabled')==='true'?item.dataset.tooltip:'available';}).join(' / ')})()`;
    const held='Stop the running app first / Stop the running app first';
    const idle=(seen:string)=>seen==='available / available';
    const until=async(test:(seen:string)=>boolean,message:string)=>{let seen='';for(let i=0;i<100;i++){seen=await evaluate(blockers);if(test(seen))return;await sleep(30);}assert.fail(`${message}: ${seen}`);};
    const ready=`!!document.xrbConsole && !!document.querySelector('[data-status-menu="more"]')`;
    await navigate(new URL('/calibration/',panel.url).href,ready,{loading:true});
    await until(idle,'Restart and Rebuild start available');
    // The hold Debug Tests takes for each test from its preparation on (server.ts passes it as its hold).
    const release=panel.panel.acquireTestCapture();
    onTeardown(t,release);
    await until(seen=>seen===held,'a Debug test blocks them with the running app\'s words');
    // Update pressed now is queued by the panel, so it opens no dialog, not even before the panel answers. The incoming
    // changes review is answered as by a panel without it, so the press posts at once; its own Update closes the same way.
    await evaluate(`window.__updatePosted=false;const realFetch=window.fetch;window.fetch=(url,init)=>{const route=new URL(url,location.href).pathname;
      if(route==='/api/update/incoming')return Promise.resolve(Response.json({error:'This test drives the queued Update, not the review'},{status:404}));
      if(route==='/api/update/conflict')return Promise.resolve(Response.json({error:'No held update'},{status:404}));
      if(route==='/api/host/setup')return Promise.resolve(Response.json({canBuild:true}));
      if(route==='/api/update'&&init?.method==='POST'){__updatePosted=true;return new Promise(()=>{});}
      return realFetch(url,init);};
      void import('/features/console/rebuild-dialog.ts').then(({updateInPlace})=>updateInPlace(location.origin));`);
    for(let i=0;i<100&&!await evaluate('window.__updatePosted');i++)await sleep(30);
    assert.equal(await evaluate('window.__updatePosted'),true,'Update reached the panel');
    assert.equal(await evaluate(`document.querySelector('dialog[open]')?.className ?? ''`),'','Update opens no dialog while the test holds the host');
    // A page loaded during the test reads the hold when its stream connects; Apps listens on its own stream.
    await navigate(new URL('/',panel.url).href,ready,{loading:true});
    await until(seen=>seen===held,'a page loaded during the test shows them blocked');
    release();
    await until(idle,'the end of the test makes them available again');
  });
});

// Asked for: "make restart allways avaliable in case user need gray out is not good design since it is more option for edge cases
// need to be avaliable allways as rebuild". A launch that never gets past starting is such a case: it must not block Restart.
test('More offers Restart to an up-to-date panel and during a starting launch, and choosing it restarts the panel', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const root=await temporaryDirectory(t,{prefix:'status-bar-idle-restart'}),repo=path.join(root,'core'),workspace=path.join(root,'workspace');
  await fs.mkdir(repo);await fs.mkdir(workspace);
  const port=await freePort(),panel=createServer({repo,workspace,port});
  await new Promise<void>(resolve=>panel.server.listen(port,'127.0.0.1',resolve));
  onTeardown(t,()=>panel.close());
  let restarts=0;
  panel.panel.onRestart=()=>{restarts++;};
  // The run state the panel reports, as fakeRun in app-debug-panel-browser.test.ts sets it: no host is started.
  const phase=(next:'idle'|'starting'|'running')=>{const run={...panel.panel.runner.state(),projectId:next==='idle'?null:'sample',phase:next};(panel.panel.runner as any).s=run;panel.hub.send('run',run);};
  await withBrowser(async({navigate,evaluate})=>{
    const blockers=`(()=>{if(document.querySelector('.ds-status-more-menu').hidden)document.querySelector('[data-status-menu="more"]').click();
      return ['[data-status-item="restart"]','[data-status-more="rebuildAll"]'].map(selector=>{const item=document.querySelector(selector);return item.getAttribute('aria-disabled')==='true'?item.dataset.tooltip:'available';}).join(' / ')})()`;
    const until=async(expected:string,message:string)=>{let seen='';for(let i=0;i<100;i++){seen=await evaluate(blockers);if(seen===expected)return;await sleep(30);}assert.fail(`${message}: ${seen}`);};
    await navigate(new URL('/calibration/',panel.url).href,`!!document.xrbConsole && !!document.querySelector('[data-status-menu="more"]')`,{loading:true});
    await until('available / available','an up-to-date panel offers Restart as it offers Rebuild');
    phase('starting');
    await until('available / Stop the running app first','a launch still starting leaves Restart available');
    phase('running');
    await until('Stop the running app first / Stop the running app first','a started app blocks Restart with the reason');
    phase('idle');
    await until('available / available','Restart is available again once the app ends');
    await evaluate(`document.querySelector('[data-status-item="restart"]').click()`);
    for(let i=0;i<100&&!restarts;i++)await sleep(30);
    assert.equal(restarts,1,'the panel restarts although nothing asked for it');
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

// Restarting ends where Update did, with the spinner on the dot's line.
test('the Restarting label takes the Update item\'s place at the right end: spinner on the dot\'s line, text ending where the label ends', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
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
    await until(`(()=>{const r=document.querySelector('[data-status-reloading]');return !r.hidden&&r.textContent==='Restarting'&&document.querySelector('[data-status-item="update"]').hidden;})()`);
    const reloading=await place('[data-status-reloading] .ds-status-reloading-spinner','[data-status-reloading] .ds-status-reloading-spinner + span');
    // Within a quarter pixel: layout rounds to its own sub-pixel units.
    for(const key of ['markY','textRight'] as const)assert.ok(Math.abs(reloading[key]-update[key])<=.25,`${key}: the spinner is on the dot's line and Restarting ends where Update did ${JSON.stringify({update,reloading})}`);
    assert.ok(update.inset<60,`Update and Restarting sit at the bar's right end ${JSON.stringify(update)}`);
  });
});
