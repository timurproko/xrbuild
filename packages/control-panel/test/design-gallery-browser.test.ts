import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {createServer} from '../src/server.ts';
import {withBrowser, sleep} from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import {onTeardown, temporaryDirectory} from '@xr-build/test-runner/temp';
import {navigationItems} from '../ui/features/shell/navigation.js';
import {prerequisiteSetupFixture} from '../ui/gallery/prerequisite-setup-fixture.js';

async function fixture(t: {after: (fn: () => Promise<void>) => void}, developerMode=false) {
  const repo=path.resolve(import.meta.dirname,'../../..'),artifacts=process.env.XRB_TEST_ROOT??path.join(repo,'.artifacts');
  await fs.mkdir(artifacts,{recursive:true});
  const root=await temporaryDirectory(t,{prefix:'design-gallery'}),workspace=path.join(root,'absent');
  const reserve=http.createServer();
  await new Promise<void>(resolve=>reserve.listen(0,'127.0.0.1',resolve));
  const port=(reserve.address() as {port:number}).port;
  await new Promise<void>(resolve=>reserve.close(()=>resolve()));
  const panel=createServer({repo,workspace,port,developerMode});
  await new Promise<void>(resolve=>panel.server.listen(port,'127.0.0.1',resolve));
  const apiRequests: string[]=[];
  panel.server.on('request',req=>{if(req.url?.startsWith('/api/'))apiRequests.push(`${req.method} ${req.url}`);});
  onTeardown(t,()=>panel.close());
  return {panel,workspace,url:`http://127.0.0.1:${port}/`,apiRequests,artifacts};
}
async function until(evaluate: (expression: string) => Promise<any>, expression: string) {
  for(let i=0;i<160;i++){if(await evaluate(expression))return;await sleep(50);}assert.fail(expression);
}
const frameReady=`!document.querySelector('[data-page-pending]')&&(document.body?.dataset.case==='main' ? document.querySelector('#design-main')?.dataset.fixtureReady==='true' : document.querySelector('#preview')?.contentDocument?.documentElement?.dataset.fixtureReady==='true')`;
// Read-only shell requests: navigation discovery, the running app, the status bar's Restart/Rebuild/Update polling and
// the console's jobs, run log, activity history and live events.
// The shell's own reads, never a case's: /api/ping with /api/preparing is the status bar's session check when a slow read or
// stream drop needs it.
const SHELL_READS=['GET /api/ping','GET /api/preparing','GET /api/navigation','GET /api/update/available','GET /api/run/state','GET /api/panel','GET /api/host','GET /api/jobs','GET /api/run','GET /api/activity','GET /api/events'];
// /settings and /plugins replace themselves with /settings/ and /plugins/ while app.js is still running. Chrome drops a
// readiness evaluate queued behind that script with "Inspected target navigated or closed" once the replacement commits,
// so these tests open the final routes.
const palette=`(()=>{const s=getComputedStyle(document.documentElement);return Object.fromEntries(['--bg','--surface','--surface-2','--fg','--muted','--line','--accent','--test','--ok','--warn','--rebuild','--err','--scrim','--on-accent','--log-bg','--xrb-glyph-filter','--xrb-glyph-detail-filter','--c-blue','color-scheme'].map(key=>[key,s.getPropertyValue(key).trim()]));})()`;

test('core Theme overrides System immediately, persists across routes and frames without workspace/runtime writes', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000}, async t=>{
  const f=await fixture(t);
  // This case starts an ordinary panel with discovery already settled; the next case tests a late inventory.
  await f.panel.panel.loadInitialServices();
  await withBrowser(async({navigate,evaluate,send})=>{
    // CSS media changes may precede the JS identity listener on a busy runner.
    // Exercise that ordering deterministically, without delaying explicit Theme actions.
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`
      const addMediaListener=MediaQueryList.prototype.addEventListener;
      MediaQueryList.prototype.addEventListener=function(type,listener,options){
        if(type==='change'&&typeof listener==='function'&&listener.name==='syncPanelIdentity')
          return addMediaListener.call(this,type,event=>setTimeout(()=>listener.call(this,event),250),options);
        return addMediaListener.call(this,type,listener,options);
      };
    `});
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]});
    const settings=`${f.url}settings/?module=control-panel`;
    await navigate(settings,`!!document.querySelector('#panel-appearance [name=theme]')`);
    assert.equal(await evaluate(`document.querySelector('#panel-appearance [name=theme]').value`),'system');
    assert.equal(await evaluate(`!!document.querySelector('#panel-menu [data-navigation="design-system"]')`),false,'ordinary user menu hides the gallery');
    const iconMatchesPalette=`(()=>{const href=document.querySelector('link[rel=icon]')?.href??'',filter=getComputedStyle(document.documentElement).getPropertyValue('--xrb-glyph-filter').trim();return href.startsWith('data:image/svg+xml,')&&decodeURIComponent(href.slice(href.indexOf(',')+1)).includes('style="filter:'+filter+'"');})()`;
    await until(evaluate,iconMatchesPalette);
    const light=await evaluate(palette);
    const systemTheme=async(dark:boolean)=>{
      await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:dark?'dark':'light'}]});
      await until(evaluate,`matchMedia('(prefers-color-scheme: dark)').matches===${dark}&&${iconMatchesPalette}`);
    };
    const choose=async(theme:string)=>{
      await evaluate(`document.querySelector('#panel-appearance .dropdown-btn').click()`);
      await evaluate(`[...document.querySelectorAll('[role=option]')].find(option=>option.textContent===${JSON.stringify(theme)}).click()`);
      assert.equal(await evaluate(`document.activeElement===document.querySelector('#panel-appearance .dropdown-btn')`),true);
    };
    await systemTheme(true);
    const dark=await evaluate(palette),darkIcon=await evaluate(`document.querySelector('link[rel=icon]').href`);
    assert.notDeepEqual(light,dark);
    await choose('Light');assert.deepEqual(await evaluate(palette),light);
    assert.notEqual(await evaluate(`document.querySelector('link[rel=icon]').href`),darkIcon);
    await systemTheme(false);
    assert.deepEqual(await evaluate(palette),light);
    await choose('Dark');assert.deepEqual(await evaluate(palette),dark);
    assert.equal(await evaluate(`document.querySelector('link[rel=icon]').href`),darkIcon);
    await navigate(`${f.url}plugins/`,`!!document.body && !document.body.classList.contains('workspace-pending')`);
    assert.equal(await evaluate(`document.documentElement.dataset.theme`),'dark');assert.deepEqual(await evaluate(palette),dark);
    await navigate(settings,`document.querySelector('#panel-appearance [name=theme]')?.value==='dark'`);
    await choose('System');assert.equal(await evaluate(`localStorage.getItem('panel.theme')`),null);
    await systemTheme(true);
    assert.deepEqual(await evaluate(palette),dark);
    await choose('Dark');
    await navigate(`${f.url}design`,frameReady);
    assert.equal(await evaluate(`document.documentElement.dataset.theme`),'dark');
    await evaluate(`window.xrbTheme.set('light')`);
    await until(evaluate,`document.documentElement.dataset.theme==='light'`);
    await navigate(settings,`document.querySelector('#panel-appearance [name=theme]')?.value==='light'`);
    await evaluate(`localStorage.setItem('panel.theme','invalid-theme')`);
    await navigate(settings,`document.querySelector('#panel-appearance [name=theme]')?.value==='system'`);
    assert.deepEqual(await evaluate(palette),dark);
    assert.equal(await evaluate(`localStorage.getItem('panel.theme')`),'invalid-theme','loading does not rewrite invalid preferences');
    assert.equal(await evaluate(`!!document.querySelector('#app-preferences, [name=cursor]')`),false,'Cursor is a per-app setting, not on the Settings page');
  });
  assert.deepEqual(f.apiRequests.filter(request=>!request.startsWith('GET ')),[]);
  await assert.rejects(fs.stat(f.workspace),{code:'ENOENT'});
  assert.equal(f.panel.panel.jobs.list().length,0);
});

test('a late plugin inventory keeps the open Settings Theme dropdown and its focus', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000}, async t=>{
  const f=await fixture(t);
  // On Settings the host read, which then refreshes the plugin inventory, runs after the page is ready: hold it until the dropdown is open.
  let holding=true;const held:(()=>void)[]=[],listeners=f.panel.server.listeners('request') as ((req:http.IncomingMessage,res:http.ServerResponse)=>void)[];
  f.panel.server.removeAllListeners('request');
  f.panel.server.on('request',(req,res)=>{const serve=()=>listeners.forEach(listener=>listener.call(f.panel.server,req,res));if(holding&&req.url==='/api/host')held.push(serve);else serve();});
  await withBrowser(async({navigate,evaluate,send})=>{
    // Set once the inventory's answer has been handled, including any redraw it causes.
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`
      window.__pluginsHandled=false;
      const fetchOriginal=window.fetch;
      window.fetch=async(...args)=>{
        const response=await fetchOriginal(...args);
        if(new URL(String(args[0]),location.href).pathname==='/api/plugins'){const json=response.json.bind(response);response.json=async()=>{const value=await json();setTimeout(()=>{window.__pluginsHandled=true;});return value;};}
        return response;
      };
    `});
    await navigate(`${f.url}settings/?module=control-panel`,`!!document.querySelector('#panel-appearance .dropdown-btn')`);
    assert.equal(await evaluate(`window.__pluginsHandled`),false,'the plugin inventory is still pending');
    await evaluate(`document.querySelector('#panel-appearance .dropdown-btn').click()`);
    holding=false;held.splice(0).forEach(serve=>serve());
    await until(evaluate,`window.__pluginsHandled`);
    assert.equal(await evaluate(`document.querySelector('#panel-appearance .dropdown-btn').getAttribute('aria-expanded')==='true'&&document.activeElement?.closest('[role=listbox]')?.isConnected===true`),true,'the open list keeps its owner and focus');
    await evaluate(`[...document.querySelectorAll('[role=option]')].find(option=>option.textContent==='Dark').click()`);
    assert.equal(await evaluate(`document.activeElement===document.querySelector('#panel-appearance .dropdown-btn')`),true);
    assert.equal(await evaluate(`document.documentElement.dataset.theme`),'dark');
  });
});

// A late inventory on Settings redrew the page just after a Theme choice and left keyboard focus on the page body.
test('a Settings redraw from a new plugin inventory keeps keyboard focus on the chosen Theme button', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000}, async t=>{
  const f=await fixture(t);
  await f.panel.panel.loadInitialServices();
  await withBrowser(async({navigate,evaluate})=>{
    await navigate(`${f.url}settings/?module=control-panel`,`!!document.querySelector('#panel-appearance .dropdown-btn')`);
    await evaluate(`document.querySelector('#panel-appearance .dropdown-btn').click()`);
    await evaluate(`[...document.querySelectorAll('[role=option]')].find(option=>option.textContent==='Dark').click()`);
    await evaluate(`void(window.chosenThemeButton=document.querySelector('#panel-appearance .dropdown-btn'))`);
    // The page reads the inventory again on this event; it can only hear it once its event stream is open.
    for(let i=0;i<160&&!f.panel.hub.size;i++)await sleep(50);
    assert.ok(f.panel.hub.size>0,'the page listens for panel events');
    f.panel.hub.send('plugins-changed',{});
    await until(evaluate,`!window.chosenThemeButton.isConnected`);
    assert.equal(await evaluate(`document.activeElement===document.querySelector('#panel-appearance .dropdown-btn')`),true);
  });
});

test('registered tool navigation discovers the full Dev menu and retains links when discovery fails', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    await navigate(`${f.url}design`,frameReady);
    await evaluate(`(async()=>{
      const {mountToolNavigation}=await import('/features/shell/navigation.js');
      const button=document.createElement('button'),menu=document.createElement('div');menu.id='discovery-menu';
      document.body.append(button,menu);
      window.__disposeTool=mountToolNavigation(button,menu,{origin:location.origin,tools:[],current:'projects'});
    })()`);
    await until(evaluate,`!!document.querySelector('#discovery-menu [data-navigation="design-system"]')`);
    assert.equal(await evaluate(`document.querySelector('#discovery-menu [data-navigation="design-system"]').previousElementSibling.dataset.navigation`),'calibration');
    assert.equal(await evaluate(`document.querySelector('#discovery-menu').lastElementChild.dataset.navigation`),'design-system','Design ends the menu: Rebuild all is in the status bar\'s More menu, with Rebuild and Update beside it');
    assert.equal(await evaluate(`!!document.querySelector('#discovery-menu [role=separator],#discovery-menu [data-navigation="rebuild-all"]')`),false);
    assert.equal(await evaluate(`!!document.querySelector('#discovery-menu [data-navigation="restart"],#discovery-menu [data-navigation="rebuild"],#discovery-menu [data-navigation="update"]')`),false);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.xrb-status-bar [data-status-item]')].map(item=>item.dataset.statusItem)`),['rebuild','update'],'maintenance lives in the status bar');
    await evaluate(`window.__disposeTool()`);
    assert.equal(await evaluate(`document.querySelector('#discovery-menu').children.length`),0);
    await evaluate(`(async()=>{
      const {mountToolNavigation}=await import('/features/shell/navigation.js');
      const original=window.fetch;window.fetch=async()=>{throw new TypeError('Synthetic network error')};
      const button=document.createElement('button');document.body.append(button);
      window.__disposeTool=mountToolNavigation(button,document.querySelector('#discovery-menu'),{origin:location.origin,tools:[],current:'projects'});
      window.fetch=original;
    })()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#discovery-menu [data-navigation]')].map(item=>item.dataset.navigation)`),['projects','hands','plugins','settings','calibration']);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.xrb-status-bar [data-status-item]')].map(item=>item.dataset.statusItem)`),['rebuild','update'],'the status bar survives failed discovery');
    await evaluate(`window.__disposeTool()`);
  });
  assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[]);
  assert.equal(f.panel.panel.jobs.list().length,0);
});

test('separate-origin gallery maintenance follows panel links rather than sending cross-origin requests', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true),other='http://127.0.0.1:59999';
  await withBrowser(async({navigate,evaluate})=>{
    await navigate(`${f.url}design?xrbuildPanel=${encodeURIComponent(other)}`,frameReady);
    await evaluate(`window.__maintenanceRequests=[];
      window.fetch=async(...args)=>{window.__maintenanceRequests.push(String(args[0]));throw new Error('No external request authorized');};
      document.querySelector('#panel-menu-button').click();`);
    await sleep(100);
    // A separate-origin gallery never mounts the panel's status bar (it would have to poll or post across origins), and
    // the menu holds no maintenance entries: Restart is in More; Rebuild and Update are reached on the bar.
    assert.equal(await evaluate(`!!document.querySelector('.xrb-status-bar')||document.body.classList.contains('xrb-has-status-bar')`),false);
    assert.equal(await evaluate(`!!document.querySelector('#panel-menu [data-navigation="restart"],#panel-menu [data-navigation="rebuild"],#panel-menu [data-navigation="rebuild-all"],#panel-menu [role=separator],#panel-restart,#host-rebuild,#host-rebuild-all,#panel-update')`),false);
    assert.ok(await evaluate(`[...document.querySelectorAll('#panel-menu [data-navigation]')].every(item=>item.href.startsWith(${JSON.stringify(other+'/')}))`),'menu links point at the panel origin');
    assert.deepEqual(await evaluate(`window.__maintenanceRequests`),[]);
    assert.equal(await evaluate(`!!document.querySelector('body > [data-xrb-rebuild-dialog]')`),false);
  });
  assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[]);
  assert.equal(f.panel.panel.jobs.list().length,0);
});

// A hosted publication test read Restart hidden on /design: the page remounted its navigation when discovery answered,
// which replaced the status bar with one that had not yet read /api/panel.
test('Design keeps its status bar and Restart when navigation discovery answers late', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  const freshness=f.panel.panel.panelFreshness();
  t.mock.method(f.panel.panel,'panelFreshness',()=>({...freshness,outdated:true,newestSource:'packages/control-panel/src/panel.ts'}));
  await withBrowser(async({navigate,evaluate,send})=>{
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`if(window===top){
      const held=new Promise(resolve=>{window.__releaseNavigation=resolve;}),original=window.fetch;
      window.fetch=function(input,init){return String(input)==='/api/navigation'?held.then(()=>original.call(this,input,init)):original.call(this,input,init);};
    }`});
    const restart=`document.querySelector('[data-status-item="restart"]')`;
    await navigate(`${f.url}design`,`${frameReady}&&${restart}&&!${restart}.hidden`);
    const after=await evaluate(`new Promise(resolve=>{
      const bar=document.querySelector('.xrb-status-bar'),menu=document.querySelector('#panel-menu'),item=menu.querySelector('[data-navigation]');
      const observer=new MutationObserver(()=>{
        if(item.isConnected)return;
        observer.disconnect();
        const now=${restart};
        resolve({sameBar:document.querySelector('.xrb-status-bar')===bar,restartHidden:!now||now.hidden});
      });
      observer.observe(menu,{childList:true,subtree:true});
      window.__releaseNavigation();
    })`);
    assert.deepEqual(after,{sameBar:true,restartHidden:false});
  });
});

test('Design Main collects shared primitives with interactive local-only examples', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate,send})=>{
    await navigate(`${f.url}design`,frameReady);
    await send('Page.bringToFront');
    assert.equal(await evaluate(`document.querySelector('#case').value`),'main');
    assert.equal(await evaluate(`!!document.querySelector('.component-catalog > header')`),false,'no redundant Main title or description');
    assert.equal(await evaluate(`document.querySelector('#preview').parentElement.hidden`),true,'Main has no iframe scroll context');
    assert.equal(await evaluate(`(()=>{const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);return ids.length===new Set(ids).size;})()`),true,'inline examples retain unique accessible IDs');
    const within=(body:string)=>evaluate(`(()=>{const doc=document;${body}})()`);
    assert.deepEqual(await within(`return [...doc.querySelectorAll('[data-component-section]')].map(section=>section.id)`),['typography','actions','fields','navigation','status','layout','media']);
    for(const selector of ['.xrb-card','.xrb-help.field-error','.xrb-supporting-text','.xrb-inline-edit','.xrb-path','.xrb-glyph-detail','button.primary','button.danger','button.ghost','button:disabled','.xrb-tool-button','.xrb-icon-button','button.small','.xrb-number-control','.xrb-native-select','.dropdown[data-multi]','.dropdown[data-marks]','.xrb-switch','.xrb-toggle-pill','.xrb-range','.xrb-segmented','.xrb-swatch','.xrb-tab-toolbar','.xrb-tabs','.xrb-tab-count','.xrb-search-input','.xrb-choice-list','.state','.chip','.xrb-filter-chip','.xrb-spinner','.xrb-error-banner','.warning','.stats-dock','.metrics','.facts','.xrb-field-grid','.xrb-stack','.xrb-control-group','.xrb-toggle-grid','.xrb-section-divider','.xrb-key-value-list','.xrb-disclosure','.xrb-sidebar-section','.xrb-media-stage','.xrb-empty-state','.checker','.xrb-copy-block','.xrb-code-block','.console','.list','.menu'])assert.equal(await within(`return !!doc.querySelector(${JSON.stringify(selector)})`),true,selector);
    assert.equal(await within(`const sample=getComputedStyle(doc.querySelector('#example-text'));return [...doc.querySelectorAll('#fields input:not([type=hidden]):not([type=checkbox]):not([type=range]),#fields .dropdown-btn')].filter(element=>!element.closest('.xrb-select-compact')).every(element=>{const style=getComputedStyle(element);return ['fontFamily','fontSize','fontWeight','lineHeight'].every(key=>style[key]===sample[key]);});`),true,'normal, disabled, read-only and dropdown fields share font metrics');
    assert.deepEqual(await within(`const primary=doc.querySelector('#actions .primary'),row=primary.parentElement,tool=doc.querySelector('.xrb-tool-button'),icon=tool.querySelector('[data-app-icon]').getBoundingClientRect(),label=tool.lastElementChild.getBoundingClientRect(),warning=getComputedStyle(doc.querySelector('.warning')),error=getComputedStyle(doc.querySelector('.xrb-error-banner'));return {hierarchy:[...doc.querySelectorAll('#typography > h1,#typography > h3')].map(element=>element.tagName),intrinsic:primary.getBoundingClientRect().width<row.getBoundingClientRect().width/2,noCompact:!doc.querySelector('.xrb-controls-compact'),aligned:Math.abs((icon.top+icon.bottom-label.top-label.bottom)/2)<0.1,banners:['paddingTop','paddingRight','paddingBottom','paddingLeft','fontFamily','fontSize','fontWeight','lineHeight','borderRadius'].every(key=>warning[key]===error[key])};`),{hierarchy:['H3','H1'],intrinsic:true,noCompact:true,aligned:true,banners:true});
    // Four distinct switch states. Every thumb is white, so on and off read plainly even when disabled: on has the accent
    // track and the thumb moved right, off the grey track and the thumb left. A disabled switch fades uniformly, loses
    // the thumb shadow, mutes its label and keeps the default cursor, as a disabled slider does; a usable one is opaque with a pointer.
    const switchLook=(id:string)=>within(`const input=doc.querySelector('#${id}'),thumb=getComputedStyle(input,'::before'),box=getComputedStyle(input),label=getComputedStyle(input.closest('.xrb-switch')),root=getComputedStyle(doc.documentElement);
      const probe=doc.createElement('span');probe.style.color=root.getPropertyValue('--accent');doc.body.append(probe);const accent=getComputedStyle(probe).color;probe.remove();
      return {thumb:thumb.backgroundColor,accentTrack:box.backgroundColor===accent,moved:thumb.transform!=='none',shadow:thumb.boxShadow!=='none',opacity:box.opacity,cursor:label.cursor,inputCursor:box.cursor};`) as Promise<any>;
    const looks={on:await switchLook('example-switch-on'),off:await switchLook('example-switch-off'),offDisabled:await switchLook('example-switch-disabled'),onDisabled:await switchLook('example-switch-on-disabled')};
    const white='rgb(255, 255, 255)';
    assert.deepEqual(looks.on,{thumb:white,accentTrack:true,moved:true,shadow:true,opacity:'1',cursor:'pointer',inputCursor:looks.on.inputCursor},'on: accent track, white thumb right');
    assert.deepEqual(looks.off,{thumb:white,accentTrack:false,moved:false,shadow:true,opacity:'1',cursor:'pointer',inputCursor:looks.off.inputCursor},'off: grey track, white thumb left');
    assert.deepEqual(looks.onDisabled,{thumb:white,accentTrack:true,moved:true,shadow:false,opacity:'0.45',cursor:'default',inputCursor:'default'},'on + disabled: still plainly on (accent track, white thumb right), faded, with the default cursor a disabled slider has');
    assert.deepEqual(looks.offDisabled,{thumb:white,accentTrack:false,moved:false,shadow:false,opacity:'0.45',cursor:'default',inputCursor:'default'},'off + disabled: still plainly off, faded, with the default cursor a disabled slider has');
    await within(`doc.querySelector('#example-range').focus()`);
    assert.equal(await within(`return getComputedStyle(doc.querySelector('#example-range')).outlineStyle`),'none');
    assert.deepEqual(await within(`const b=doc.querySelector('#example-compact-select').closest('.dropdown').querySelector('button'),r=b.getBoundingClientRect();return [r.height,getComputedStyle(b).fontSize,doc.querySelector('select[data-xrb-compact][disabled]').closest('.dropdown').querySelector('button').disabled]`),[28,'12.48px',true],'compact dropdown is a shared 28px enabled/disabled variant');
    await within(`doc.querySelector('#example-select').closest('.dropdown').querySelector('button').click();[...doc.querySelectorAll('[role=option]')].find(option=>option.textContent==='Second').click()`);
    assert.equal(await within(`return doc.querySelector('#example-select').value`),'Second');
    await within(`doc.querySelector('#example-number').closest('.xrb-number-control').querySelector('[data-number-step=up]').click()`);
    assert.equal(await within(`return doc.querySelector('#example-number').value`),'3');
    await within(`doc.querySelector('#example-tab-two').click()`);
    assert.equal(await within(`return doc.querySelector('#example-panel').textContent`),'Details panel');
    assert.deepEqual(await within(`const list=doc.querySelector('#sidebar-list-demo > .xrb-sidebar-list');return [...list.querySelectorAll('.xrb-sidebar-list-label')].map(e=>e.textContent);`),['Examples','New items']);
    assert.equal(await within(`return doc.querySelector('#sidebar-list-demo .xrb-sidebar-list-empty').textContent`),'No new items yet.');
    await within(`doc.querySelector('[data-example-item="Viewer"]').click()`);
    assert.deepEqual(await within(`return [...doc.querySelectorAll('#sidebar-list-demo [aria-pressed="true"]')].map(e=>e.textContent)`),['Viewer']);
    await within(`doc.querySelector('#sidebar-list-demo .xrb-add-action').click()`);
    assert.deepEqual(await within(`const active=doc.activeElement;return [active.textContent,active.getAttribute('aria-pressed'),!!doc.querySelector('#sidebar-list-demo .xrb-sidebar-list-empty')];`),['Example 1','true',false]);
    await within(`doc.querySelector('#example-tooltip').scrollIntoView()`);await sleep(100);
    // Focus hints follow keyboard navigation.
    await within(`doc.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true}));doc.querySelector('#example-tooltip').focus({preventScroll:true})`);
    await until(evaluate,`!!document.querySelector('.xrb-tooltip')`);
    await evaluate(`document.querySelector('[data-state=fields]').click()`);
    await until(evaluate,`${frameReady}&&document.querySelector('#example-select')&&document.querySelector('#design-main').dataset.state==='fields'`);
    assert.ok(await evaluate(`scrollY`)>0);
    for(const theme of ['light','dark'])for(const width of [1280,900]){
      await evaluate(`window.xrbTheme.set('${theme}')`);await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
      await until(evaluate,`document.documentElement.dataset.theme==='${theme}'`);
      assert.equal(await within(`return doc.documentElement.scrollWidth<=doc.defaultView.innerWidth+1`),true,`${theme}/${width}: `+JSON.stringify(await within(`return [...doc.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,12).map(e=>({tag:e.tagName,id:e.id,cls:e.className,right:e.getBoundingClientRect().right}));`)));
      if(width===1280){await within(`doc.defaultView.scrollTo(0,0)`);await sleep(200);const image=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(f.artifacts,`design-main-${theme}.png`),Buffer.from(image.data,'base64'));}
    }
    assert.equal(await evaluate(`fetch('/api/navigation').then(response=>response.ok)`),true,'inline Main never replaces shell networking with a mock');
  });
  assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[]);
  assert.equal(f.panel.panel.jobs.list().length,0);
});

// The busy spinner is centred on its row's buttons and sits the row's own gap after the last one, also when a button
// and its spinner are wrapped together for a tooltip (Checking…).
test('the busy spinner is centred on the buttons with the row gap after the last one', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    await navigate(`${f.url}design`,frameReady);
    const measure=(selector:string)=>evaluate(`(()=>{const example=document.querySelector(${JSON.stringify(selector)}),spinner=example.querySelector('.xrb-busy-after'),buttons=[...example.querySelectorAll('button')];
      const s=spinner.getBoundingClientRect(),b=buttons.at(-1).getBoundingClientRect(),row=spinner.parentElement.matches('.xrb-busy-group')?spinner.parentElement.parentElement:spinner.parentElement;
      return {gap:s.left-b.right,rowGap:parseFloat(getComputedStyle(row).columnGap),between:buttons.length>1?buttons[1].getBoundingClientRect().left-buttons[0].getBoundingClientRect().right:null,
        offset:Math.abs((s.top+s.height/2)-(b.top+b.height/2))};})()`) as Promise<{gap:number,rowGap:number,between:number|null,offset:number}>;
    const row=await measure('[data-busy-example]');
    assert.ok(Math.abs(row.gap-row.between!)<0.5,`the spinner follows the last button by the gap between two buttons (${row.gap} vs ${row.between})`);
    assert.ok(row.offset<0.5,`the spinner is centred on the buttons (${row.offset}px off)`);
    const group=await measure('[data-busy-group-example]');
    assert.ok(group.gap>0&&Math.abs(group.gap-group.rowGap)<0.5,`a wrapped spinner keeps the row gap (${group.gap} vs ${group.rowGap})`);
    assert.ok(group.offset<0.5,`a wrapped spinner is centred on its button (${group.offset}px off)`);
  });
});

test('field titles stay aligned with controls during validation and checkbox/color spacing is consistent', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate,send})=>{
    await navigate(`${f.url}design?case=main&state=fields`,frameReady);
    const within=(body:string)=>evaluate(`(()=>{const doc=document;${body}})()`);
    for(const theme of ['light','dark'])for(const width of [1280,900]){
      await evaluate(`window.xrbTheme.set('${theme}')`);
      await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
      await until(evaluate,`document.documentElement.dataset.theme==='${theme}'`);
      const geometry=()=>within(`const grid=doc.querySelector('#fields .xrb-field-grid'),input=doc.querySelector('#example-invalid'),marked=grid.querySelector('.dropdown[data-marks]'),label=marked.closest('label'),style=getComputedStyle(label),r=doc.createRange();r.selectNodeContents(label.firstChild);return {gap:marked.getBoundingClientRect().top-r.getBoundingClientRect().bottom,expectedGap:parseFloat(style.rowGap)+(parseFloat(style.lineHeight)-r.getBoundingClientRect().height)/2,offset:marked.getBoundingClientRect().top-label.getBoundingClientRect().top,inputOffset:input.getBoundingClientRect().top-input.closest('label').getBoundingClientRect().top,controlTop:marked.getBoundingClientRect().top-grid.getBoundingClientRect().top,inputTop:input.getBoundingClientRect().top-grid.getBoundingClientRect().top,columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length};`);
      const before=await geometry();
      assert.ok(Math.abs(before.offset-(await within(`const style=getComputedStyle(doc.querySelector('#fields .dropdown[data-marks]').closest('label'));return parseFloat(style.lineHeight)+parseFloat(style.rowGap);`)))<0.2,`${theme}/${width}: one title line plus the standard field gap ${JSON.stringify(before)}`);
      assert.ok(Math.abs(before.offset-before.inputOffset)<0.2,'marked dropdown and validation input have matching title-to-control spacing');
      if(before.columns===2)assert.ok(Math.abs(before.controlTop-before.inputTop)<0.2,'adjacent controls start at the same top despite error help');
      await within(`doc.querySelector('#example-invalid').closest('label').querySelector('.field-error').hidden=true`);
      const without=await geometry();
      assert.ok(Math.abs(without.offset-before.offset)<0.2,'removing error help does not redistribute the dropdown title gap');
      if(before.columns===2)assert.ok(Math.abs(without.controlTop-before.controlTop)<0.2,'adjacent dropdown does not jump when help disappears');
      await within(`const error=doc.querySelector('#example-invalid').closest('label').querySelector('.field-error');error.hidden=false;error.textContent='Choose a valid value. This longer validation detail wraps onto additional lines on narrow displays.'`);
      const longer=await geometry();
      assert.ok(Math.abs(longer.offset-before.offset)<0.2,'wrapped error does not stretch title/control gap');
      if(before.columns===2)assert.ok(Math.abs(longer.controlTop-before.controlTop)<0.2,'adjacent dropdown does not jump when help wraps');
      const spacing=await within(`const grid=doc.querySelector('#fields .xrb-toggle-grid'),labels=[...grid.querySelectorAll('label')],a=labels[0].getBoundingClientRect(),next=labels.find(label=>label.getBoundingClientRect().top>a.top+1).getBoundingClientRect();return {rowGap:next.top-a.bottom,columnGap:parseFloat(getComputedStyle(grid).columnGap),swatchBorder:parseFloat(getComputedStyle(doc.querySelector('#example-swatches')).borderTopWidth)};`);
      assert.ok(spacing.rowGap>=8,'checkbox rows have breathing room');assert.ok(spacing.columnGap>=12);assert.equal(spacing.swatchBorder,0,'no divider before colors');
    }
  });
  assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[]);
});

test('Design system offers dependency cases on the normal page background with simulated-only actions', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  const navigation=await fetch(`${f.url}api/navigation`).then(response=>response.json());
  const expectedMenu=navigationItems(f.url,navigation.tools,'design-system').map(item=>item.label??'separator');
  await withBrowser(async({navigate,evaluate,send})=>{
    await navigate(f.url,`!!document.querySelector('#panel-menu [data-navigation="design-system"]')`);
    assert.equal(await evaluate(`document.querySelector('#design-system-open').previousElementSibling.dataset.navigation`),'calibration');
    assert.equal(await evaluate(`document.querySelector('#panel-menu').lastElementChild.id`),'design-system-open','the Dev entry ends the menu; Rebuild all is in the status bar\'s More menu');
    await evaluate(`document.querySelector('#panel-menu-button').click();document.querySelector('#panel-menu [data-navigation="design-system"]').click()`);
    await until(evaluate,frameReady);
    f.apiRequests.length=0;
    assert.equal(await evaluate(`document.title`),'XR Build · Design');
    assert.equal(await evaluate(`document.querySelector('h1').textContent.trim()`),'XR Build Design');
    assert.equal(await evaluate(`location.pathname`),'/design');
    await evaluate(`document.querySelector('#case').value='install-dependencies';document.querySelector('#case').dispatchEvent(new Event('change',{bubbles:true}))`);
    await until(evaluate,`!!document.querySelector('#preview')?.contentDocument?.querySelector('[data-desktop-setup]')?.open && ${frameReady}`);
    assert.equal(await evaluate(`document.querySelector('#panel-menu-button').classList.contains('xrb-product-menu')`),true);
    assert.equal(await evaluate(`!!document.querySelector('.design-toolbar label,.design-toolbar .xrb-help')`),false,'no visible Cases label or simulation subtitle');
    assert.equal(await evaluate(`document.querySelector('#case').getAttribute('aria-label')`),'Design case');
    assert.equal(await evaluate(`(()=>{const row=document.querySelector('#states [data-state="missing"]'),s=getComputedStyle(row);return row.matches('.xrb-sidebar-list .xrb-sidebar-list-item[aria-pressed="false"]')&&s.borderTopWidth==='1px'&&s.backgroundColor!=='rgba(0, 0, 0, 0)';})()`),true,'sidebar choices use the shared item cards');
    await evaluate(`document.querySelector('#panel-menu-button').click()`);
    await until(evaluate,`document.querySelectorAll('#panel-menu > *').length===${expectedMenu.length}`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#panel-menu > *')].map(item=>item.getAttribute('role')==='separator'?'separator':item.textContent)`),expectedMenu);
    assert.equal(await evaluate(`document.querySelectorAll('#panel-menu [data-navigation="restart"],#panel-menu [data-navigation="rebuild"],#panel-menu [data-navigation="update"],#panel-menu .menu-dot').length`),0,'maintenance is not in the menu');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.xrb-status-bar [data-status-item]')].map(item=>item.dataset.statusItem+':'+item.textContent)`),['rebuild:Rebuild','update:Update'],'the Design shell carries the shared status bar');
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown'});
    assert.equal(await evaluate(`document.activeElement.dataset.navigation`),'projects','keyboard wraps from the last entry (Design) to the first');
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});
    assert.equal(await evaluate(`document.querySelector('#panel-menu').hidden&&document.activeElement.id==='panel-menu-button'`),true);
    assert.equal(await evaluate(`document.querySelector('#case').value`),'install-dependencies');
    assert.equal(await evaluate(`!!document.querySelector('#case[data-xrb-select]')`),true);
    assert.equal(await evaluate(`!!document.querySelector('#view,#theme,#width,#reload')`),false);
    await evaluate(`document.querySelector('#case').closest('.dropdown').querySelector('button').click()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[role=option]')].map(option=>option.textContent)`),['Main','Dialogs','Prerequisite setup','Publisher account','Controller map','Design tokens','Install dependencies','React blocks','Composites (React)','Runtime and Application cards (React)','Workflow card (React)']);
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});
    const select=async(state:string)=>{
      await evaluate(`document.querySelector('[data-state="${state}"]').click()`);
      await until(evaluate,`new URL(document.querySelector('#preview').contentWindow.location.href).searchParams.get('state')==='${state}' && ${frameReady}`);
    };
    for(const state of ['missing','libraries-ready','partial','installing','ready','complete','failed','restart','blocked','connection']){
      await select(state);
      assert.equal(await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-desktop-setup]').open`),true,state);
      assert.equal(await evaluate(`(()=>{const doc=document.querySelector('#preview').contentDocument,dialog=doc.querySelector('[data-desktop-setup]'),message=doc.querySelector('#desktop-setup-message'),reference=doc.querySelector('[data-xrb-rebuild-message]'),icon=dialog.querySelector('.xrb-progress-status-icon'),a=getComputedStyle(message),b=getComputedStyle(reference),size=icon.querySelector('svg').getBoundingClientRect();return ['fontFamily','fontSize','fontWeight','lineHeight','color'].every(key=>a[key]===b[key])&&!message.classList.contains('xrb-help')&&icon.getAttribute('aria-hidden')==='true'&&size.width===28&&size.height===28&&dialog.getAttribute('aria-describedby')===message.id;})()`),true,'setup shares progress description typography and a decorative full-size icon');
      assert.equal(await evaluate(`[...document.querySelector('#preview').contentDocument.body.children].every(node=>node.tagName==='DIALOG'||node.id==='case-error')`),true,'background contains no sample app or header');
      if(state==='partial')assert.equal(await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-desktop-install=toolchain]').textContent`),'Repair');
      if(state==='blocked')assert.match(await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-desktop-error]').textContent`),/access permissions/);
      if(state==='connection')await until(evaluate,`document.querySelector('#preview').contentDocument.querySelector('[data-desktop-error]').textContent==='Connection lost. Refresh to reconnect.'`);
    }
    await select('missing');
    await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-desktop-install="native-deps"]').click()`);
    await until(evaluate,`!!document.querySelector('#preview').contentDocument.querySelector('[data-desktop-step="native-deps"] .state.ok')`);
    await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-desktop-refresh]').click()`);
    assert.equal(await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-desktop-refresh]').getAttribute('aria-label')`),'Checking...');
    await until(evaluate,`document.querySelector('#preview').contentDocument.querySelector('[data-desktop-refresh]').getAttribute('aria-label')==='Refresh'`);
    assert.equal(await evaluate(`new Promise(resolve=>{const frame=document.querySelector('#preview'),request=new frame.contentWindow.XMLHttpRequest();request.open('GET','/api/host/setup');request.onload=()=>resolve(false);request.onerror=()=>resolve(true);request.send();})`),true,'case CSP blocks real API requests independently of the fetch mock');
    for(const theme of ['light','dark']){
      await evaluate(`window.xrbTheme.set('${theme}')`);
      await until(evaluate,`document.querySelector('#preview').contentDocument.documentElement.dataset.theme==='${theme}'`);
      for(const width of [1280,900]){
        await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
        assert.equal(await evaluate(`(()=>{const frame=document.querySelector('#preview'),doc=frame.contentDocument,dialog=doc.querySelector('[data-desktop-setup]');return document.documentElement.scrollWidth<=innerWidth+1&&dialog.scrollWidth<=dialog.clientWidth+1&&getComputedStyle(dialog,'::backdrop').backgroundColor==='rgba(0, 0, 0, 0)';})()`),true,`${theme}/${width}`);
        if(width===1280){await sleep(200);const image=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(f.artifacts,`design-system-${theme}.png`),Buffer.from(image.data,'base64'));}
      }
    }
    assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[],'only the shell reads navigation, maintenance status and the running app; case APIs are simulated');
    await evaluate(`window.__maintenanceCalls=[];window.__originalFetch=window.fetch;window.fetch=async(input,options={})=>{
      const route=new URL(input,location.href).pathname;window.__maintenanceCalls.push([route,options.method??'GET']);
      if(route==='/api/host/setup')return new Response(JSON.stringify({canBuild:true}),{status:200});
      return new Response(JSON.stringify({error:'Synthetic maintenance refusal'}),{status:409});
    }`);
    const visibleMaintenance = `[...document.querySelectorAll('.xrb-status-bar [data-status-item]:not([hidden])')].map(item=>item.textContent)`;
    // Keep the injected maintenance state and the click in one browser turn; the real shell also polls that state.
    const maintenance = await evaluate(`(() => {
      document.xrbStatusBar.set('update', {needed:true});
      document.xrbStatusBar.set('rebuild', {needed:true});
      document.xrbStatusBar.set('restart', {needed:true, reason:'Panel code changed'});
      document.querySelector('[data-status-menu="more"]').click();
      const menu = document.querySelector('.xrb-status-more-menu');
      const items = [...menu.querySelectorAll('[role=menuitem]:not([hidden])')];
      const result = { inline: ${visibleMaintenance}, more: menu.hidden ? [] : items.map(item => item.textContent) };
      items.find(item => item.textContent === 'Restart')?.click();
      return result;
    })()`);
    assert.deepEqual(maintenance, { inline: [], more: ['Rebuild all', 'Restart'] });
    await until(evaluate,`document.querySelector('[data-toast-id="panel-restart-failed"]')?.textContent.includes('Synthetic maintenance refusal')&&!document.querySelector('dialog[open]')`);
    assert.equal(await evaluate(`[...document.querySelectorAll('[data-toast-id="panel-restart-failed"] button')].map(b=>b.textContent).join()`),'Restart,Close');
    // Once panel code is current, Rebuild alone is the next action even though Update is still needed.
    const nextMaintenance = await evaluate(`(() => {
      [...document.querySelectorAll('[data-toast-id="panel-restart-failed"] button')].find(button => button.textContent === 'Close').click();
      document.xrbStatusBar.set('restart', {needed:false});
      document.xrbStatusBar.set('rebuild', {needed:true});
      const visible = ${visibleMaintenance};
      document.querySelector('.xrb-status-bar [data-status-item="rebuild"]').click();
      return visible;
    })()`);
    assert.deepEqual(nextMaintenance, ['Rebuild']);
    await until(evaluate,`document.querySelector('body > [data-xrb-rebuild-dialog]')?.open&&document.querySelector('body > [data-xrb-rebuild-dialog] [data-xrb-rebuild-title]').textContent==='Rebuild failed'`);
    assert.deepEqual(await evaluate(`window.__maintenanceCalls.filter(([route,method])=>!(method==='GET'&&['/api/panel','/api/host','/api/update/available','/api/navigation','/api/run/state'].includes(route)))`),[['/api/restart','POST'],['/api/host/setup','GET'],['/api/host/rebuild','POST']],'gallery status bar uses the shared explicit maintenance flow');
    assert.equal(await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-desktop-setup]').open`),true,'preview remains isolated from shell maintenance');
    await evaluate(`document.querySelector('body > [data-xrb-rebuild-dialog] [data-xrb-rebuild-close]').click();window.fetch=window.__originalFetch`);
    assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[],'maintenance validation never reached the backend');
    await evaluate(`document.querySelector('#panel-menu-button').click();document.querySelector('#panel-home').click()`);
    await until(evaluate,`location.pathname==='/'&&!!document.querySelector('#design-system-open')`);
    assert.equal(await evaluate(`document.querySelector('#design-system-open').previousElementSibling.dataset.navigation`),'calibration','Apps round-trip keeps the Dev entry directly after Cameras');
  });
  assert.equal(f.panel.panel.jobs.list().length,0);
  await assert.rejects(fs.stat(f.workspace),{code:'ENOENT'});
});

// The panel sizing request uses Updating's Cancel as the reference for standard actions, not compact controls.
test('standard panel actions match Update Cancel without widening compact controls', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await fixture(t, true);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await navigate(`${f.url}design`, frameReady);
    await evaluate(`(async () => {
      const { rebuildProgressDialog } = await import('/features/console/rebuild-dialog.js');
      window.progress = rebuildProgressDialog();
      progress.show({ id: 1, kind: 'update', state: 'running', lines: [] });
    })()`);
    const width = (selector: string) => evaluate(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().width`);
    const cancel = await width('[data-xrb-rebuild-cancel]');
    assert.equal(cancel, 96);
    await evaluate('progress.close({ restart: false })');
    for (const selector of ['#actions .primary', '#actions .danger', '#actions .ghost']) {
      assert.equal(await width(selector), cancel, selector);
    }
    assert.ok(await width('#example-reveal') > cancel, 'a longer label grows beyond the minimum');
    for (const selector of ['#actions .small', '#actions [aria-label="Open folder"]', '#example-tab-one', '.xrb-segmented > button']) {
      assert.ok(await width(selector) < cancel, `${selector} retains its component size`);
    }

    await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: false });
    await evaluate(`(async () => {
      const { showErrorDialog } = await import('/design-system/enhancers/error-dialog.js');
      const { updateFailureNotice } = await import('/features/console/rebuild-dialog.js');
      showErrorDialog({ ...updateFailureNotice(null, 'Wait for the panel restart before changing runtime files'), retry() {}, restart() {} });
    })()`);
    await until(evaluate, `!!document.querySelector('link[href$="design-system/enhancers/error-dialog.css"]')?.sheet`);
    const footer = await evaluate(`(() => {
      const row = document.querySelector('.xrb-error-dialog .xrb-dialog-actions');
      const outer = row.getBoundingClientRect();
      const buttons = [...row.querySelectorAll('button')].map(button => button.getBoundingClientRect());
      return { widths: buttons.map(b => b.width), contained: buttons.every(b => b.left >= outer.left && b.right <= outer.right), rows: new Set(buttons.map(b => b.top)).size };
    })()`);
    assert.deepEqual(footer, { widths: [cancel, cancel, cancel], contained: true, rows: 2 });
  });
});

test('Dialogs case shows each shared dialog template on its own, without any request', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    const frame=(expression:string)=>evaluate(`(()=>{const doc=document.querySelector('#preview').contentDocument;return ${expression};})()`);
    await navigate(`${f.url}design?case=dialogs&state=confirmation`,frameReady);
    f.apiRequests.length=0;
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#states [data-state]')].map(button=>button.dataset.state)`),['confirmation','question','message','error','loading','progress','success','failure']);
    assert.equal(await evaluate(`[...document.querySelectorAll('#design-main [data-component-section]')].some(section=>section.id==='dialogs')`),false,'Main no longer carries the dialogs');
    const open=async(state:string)=>{await evaluate(`document.querySelector('#states [data-state="${state}"]').click()`);await until(evaluate,`new URL(document.querySelector('#preview').contentWindow.location.href).searchParams.get('state')==='${state}' && ${frameReady}`);};
    for(const [state,title,field] of [['confirmation','Confirmation',true],['question','Question',false],['message','Message',true]] as const){
      await open(state);
      assert.deepEqual(await frame(`[doc.querySelector('#example-dialog').open,doc.querySelector('#example-dialog-title').textContent,doc.querySelector('#example-dialog-field').hidden]`),[true,title,field],state);
    }
    await open('error');
    assert.deepEqual(await frame(`[...doc.querySelectorAll('dialog[open] h3')].map(e=>e.textContent)`), ['Update needs attention']);
    assert.match(await frame(`doc.querySelector('[data-error-details]').textContent`), /Core:[\s\S]*Workspace:[\s\S]*Pending:/);
    assert.deepEqual(await frame(`[...doc.querySelectorAll('[data-xrb-error-dialog] button:not([hidden])')].map(e=>e.getAttribute('aria-label')||e.textContent)`), ['Copy error details', 'Close', 'Retry']);
    await open('loading');
    assert.deepEqual(await frame(`[doc.querySelector('.xrb-loading-card h3').textContent,doc.querySelector('.xrb-loading-card p').textContent]`),['Preparing workspace (3/4)','Compile the host and selected plugins.']);
    for(const [state,title,icon] of [['progress','Installing desktop prerequisites','running'],['success','Setup complete','done'],['failure','Setup failed','failed']] as const){
      await open(state);
      assert.deepEqual(await frame(`[doc.querySelector('[data-xrb-rebuild-dialog]').open,doc.querySelector('[data-xrb-rebuild-title]').textContent,doc.querySelector('[data-xrb-rebuild-status]').dataset.state]`),[true,title,icon],state);
    }
  });
  assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[],'the case sends nothing');
});

test('Prerequisite setup registers five actual shared-view states with isolated local preview data', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  const data={label:'Local model file (archive.zip)',status:'Choose your local archive.',details:'Local details.\n\nNo data is uploaded.',fileName:'archive.zip',helpLink:{text:'Download here',url:'https://example.org/models'}};
  const fragment='#'+new URLSearchParams({fixture:JSON.stringify(data)});
  await withBrowser(async({navigate,evaluate,send})=>{
    await send('Emulation.setDeviceMetricsOverride',{width:1200,height:900,deviceScaleFactor:1,mobile:false});
    await navigate(`${f.url}design?case=prerequisite-setup&state=first-start${fragment}`,frameReady);
    assert.equal(await evaluate(`document.querySelector('#case').value`),'prerequisite-setup');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#states [data-state]')].map(e=>e.dataset.state)`),['first-start','file-chosen','installing','done','failed']);
    for(const theme of ['light','dark']){
      await evaluate(`window.xrbTheme.set('${theme}')`);
      await until(evaluate,`document.querySelector('#preview').contentDocument.documentElement.dataset.theme==='${theme}'`);
      for(const state of ['first-start','file-chosen','installing','done','failed']){
        await evaluate(`document.querySelector('#states [data-state="${state}"]').click()`);
        await until(evaluate,`document.querySelector('#preview').contentWindow.location.search.includes('state=${state}')&&${frameReady}`);
        const result=await evaluate(`(()=>{const d=document.querySelector('#preview').contentDocument;return {label:d.querySelector('[data-setup-file-label]').textContent,fileHidden:d.querySelector('[data-setup-file]').hidden,installHidden:d.querySelector('[data-setup-install]').hidden,installDisabled:d.querySelector('[data-setup-install]').disabled,statusState:d.querySelector('.xrb-progress-status-icon').dataset.state,cancelHidden:d.querySelector('[data-setup-cancel]').hidden,name:d.querySelector('[data-setup-file-name]').textContent,theme:d.documentElement.dataset.theme,status:d.querySelector('[data-setup-message]').textContent}})()`);
        assert.equal(result.label,data.label);assert.equal(result.theme,theme);
        assert.equal(await evaluate(`location.hash`),fragment);
        assert.equal(result.fileHidden,state==='done');
        if(state==='installing'){assert.equal(result.cancelHidden,true);assert.equal(result.installHidden,false);assert.equal(result.installDisabled,true);}
        if(state==='failed'){assert.equal(result.statusState,'failed');assert.equal(result.installDisabled,false);}
        if(state==='file-chosen')assert.match(result.name,/^archive\.zip · 175\.4 MB$/);
        if(state==='first-start')assert.equal(result.status,data.status);
      }
    }
    await evaluate(`document.querySelector('#states [data-state="first-start"]').click()`);await until(evaluate,frameReady);
    await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-setup-help]').click()`);
    assert.equal(await evaluate(`document.querySelector('#preview').contentDocument.documentElement.dataset.simulatedHelp`),'true');
    assert.equal(await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-setup-help]').hasAttribute('href')`),false);
    await evaluate(`(async()=>{try{await document.querySelector('#preview').contentWindow.fetch('/api/host/rebuild',{method:'POST'})}catch{}})()`);
    assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[],'case actions and attempted fetch never reach the server');
    await navigate(`${f.url}design?case=prerequisite-setup&state=done`,frameReady);
    assert.equal(await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-setup-file]').hidden`),true,'built-in defaults render Done too');
  });
  assert.equal(f.panel.panel.jobs.list().length,0);
  await assert.rejects(fs.stat(f.workspace),{code:'ENOENT'});
});

test('dialog preview hosts fill available height without clipping, dimming or duplicate modals; product backdrops remain intact', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate,send})=>{
    for(const [width,height]of [[1280,800],[1850,2000]])for(const theme of ['light','dark']){
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      let reference: unknown;
      for(const [group,states]of [['install-dependencies',['ready','restart']],['prerequisite-setup',['first-start','file-chosen','installing','done','failed']]] as const)for(const state of states){
        await navigate(`${f.url}design?case=${group}&state=${state}&geometryTheme=${theme}&geometryWidth=${width}`,frameReady);
        await evaluate(`window.xrbTheme.set('${theme}')`);
        await until(evaluate,`document.querySelector('#preview').contentDocument.documentElement.dataset.theme==='${theme}'`);
        const geometry=await evaluate(`(()=>{
          const frame=document.querySelector('#preview'),doc=frame.contentDocument,win=frame.contentWindow,fr=frame.getBoundingClientRect();
          const dialogs=[...doc.querySelectorAll('dialog')].filter(e=>e.checkVisibility()),dialog=dialogs[0],r=dialog.getBoundingClientRect();
          const footer=document.querySelector('.xrb-status-bar').getBoundingClientRect(),padding=parseFloat(getComputedStyle(document.querySelector('.design-layout')).paddingBottom);
          const rows=[...dialog.querySelectorAll('[data-setup-choose],[data-setup-install],[data-setup-cancel],.xrb-copy-block,[data-setup-file-label]')].filter(e=>e.checkVisibility());
          return {frame:{x:fr.x,y:fr.y,w:fr.width,h:fr.height},oneDialog:dialogs.length===1,full:r.top>=0&&r.left>=0&&r.bottom<=win.innerHeight&&r.right<=win.innerWidth,
            top:Math.abs(r.x+r.width/2-win.innerWidth/2)<1&&Math.abs(r.top)<1,
            noClip:rows.every(e=>{const b=e.getBoundingClientRect();return b.top>=r.top&&b.bottom<=r.bottom&&b.left>=r.left&&b.right<=r.right}),
            noScroll:dialog.scrollHeight<=dialog.clientHeight&&dialog.scrollWidth<=dialog.clientWidth&&doc.documentElement.scrollHeight<=win.innerHeight,
            fillsToFooter:Math.abs(footer.top-fr.bottom-padding)<1,background:getComputedStyle(doc.body).backgroundColor===getComputedStyle(document.body).backgroundColor,
            backdrop:win.getComputedStyle(dialog,'::backdrop').backgroundColor};})()`);
        for(const key of ['oneDialog','full','top','noClip','noScroll','fillsToFooter','background'])assert.equal(geometry[key],true,`${group}/${state}/${theme}/${width} ${key}: ${JSON.stringify(geometry)}`);
        assert.equal(geometry.backdrop,'rgba(0, 0, 0, 0)');
        if(reference)assert.deepEqual(geometry.frame,reference,'both groups use the same full-height host');else reference=geometry.frame;
      }
    }
    // The host override is not a product-dialog restyle, even on the gallery's serving document.
    await evaluate(`(async()=>{const {openSetupView}=await import('/features/hands/mesh-setup-view.js');void openSetupView({adapter:{plan:async()=>({message:'Product view',output:'Details'}),error:()=>({})}})})()`);
    assert.notEqual(await evaluate(`getComputedStyle(document.querySelector('body > dialog'),'::backdrop').backgroundColor`),'rgba(0, 0, 0, 0)','ordinary product modal retains its scrim');
    await evaluate(`document.querySelector('body > dialog [data-setup-x]').click()`);
  });
  assert.equal(f.panel.panel.jobs.list().length,0);
});

test('approved Design caption, gaps, log font and external help match their existing references', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true),opened:string[]=[];
  f.panel.panel.openSetupHelp=async url=>{opened.push(url);};
  await withBrowser(async({navigate,evaluate,send})=>{
    const states=['first-start','file-chosen','installing','done','failed'];
    const waitForPreview=async(kind:string,state:string,theme:string)=>{
      // A prior frame can still report ready, and Chrome can expose the next URL before creating its root element.
      await until(evaluate,`(()=>{const d=document.querySelector('#preview')?.contentDocument,q=new URLSearchParams(d?.location?.search);return q.get('case')==='${kind}'&&q.get('state')==='${state}'&&d?.documentElement?.dataset.theme==='${theme}'&&(${frameReady});})()`);
      await evaluate(`document.querySelector('#preview').contentDocument.fonts.ready`);
    };
    const chooseCase=async(kind:string,defaultState:string,theme:string)=>{
      await evaluate(`(()=>{const picker=document.querySelector('#case');picker.value='${kind}';picker.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await waitForPreview(kind,defaultState,theme);
    };
    const chooseState=async(kind:string,state:string,theme:string)=>{
      await evaluate(`document.querySelector('#states [data-state="${state}"]').click()`);
      await waitForPreview(kind,state,theme);
    };
    const logStyle=`(()=>{const d=document.querySelector('#preview').contentDocument,s=d.defaultView.getComputedStyle(d.querySelector('pre.log'));return Object.fromEntries(['font-family','font-size','font-weight','line-height','letter-spacing','color','white-space'].map(k=>[k,s.getPropertyValue(k)]));})()`;
    // Keep the gallery shell mounted so preview changes do not reload its scripts and assets.
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
    await navigate(`${f.url}design?case=install-dependencies&state=blocked`,frameReady);
    for(const [width,height]of [[1280,800],[1850,2000]])for(const theme of ['light','dark']){
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      await evaluate(`window.xrbTheme.set('${theme}')`);
      if(await evaluate(`document.querySelector('#case').value`)!=='install-dependencies'){
        await chooseCase('install-dependencies','ready',theme);
        await chooseState('install-dependencies','blocked',theme);
      }else await waitForPreview('install-dependencies','blocked',theme);
      const reference=await evaluate(`(()=>{const d=document.querySelector('#preview').contentDocument,w=d.defaultView,e=d.querySelector('[data-desktop-error]'),card=d.querySelector('[data-desktop-group="toolchain"]'),buttons=d.querySelector('.xrb-dialog-actions'),s=w.getComputedStyle(e);return{above:e.getBoundingClientRect().top-card.getBoundingClientRect().bottom,below:buttons.getBoundingClientRect().top-e.getBoundingClientRect().bottom,font:[s.fontSize,s.fontWeight,s.lineHeight]}})()`);
      await chooseCase('dialogs','confirmation',theme);
      await chooseState('dialogs','progress',theme);
      const log=await evaluate(logStyle);
      const standardFaces=await evaluate(`[...document.querySelector('#preview').contentDocument.fonts].map(f=>[f.family,f.weight]).sort()`);
      await chooseCase('prerequisite-setup','first-start',theme);
      for(const state of states){
        if(state!=='first-start')await chooseState('prerequisite-setup',state,theme);
        const actual=await evaluate(`(()=>{const d=document.querySelector('#preview').contentDocument,w=d.defaultView,line=d.querySelector('.hands-mesh-setup-label-line'),row=d.querySelector('.hands-mesh-setup-file-row'),block=d.querySelector('.xrb-copy-block');return{above:line.getBoundingClientRect().top-block.getBoundingClientRect().bottom,below:row.getBoundingClientRect().top-line.getBoundingClientRect().bottom,fonts:[...line.children].map(e=>{const s=w.getComputedStyle(e);return[s.fontSize,s.fontWeight,s.lineHeight]}),tops:[...line.children].map(e=>e.getBoundingClientRect().top),label:d.querySelector('[data-setup-file-label]').textContent,file:d.querySelector('[data-setup-file-name]').textContent,details:d.querySelector('pre.log').textContent,state:d.querySelector('.xrb-progress-status-icon').dataset.state,cancel:d.querySelector('[data-setup-cancel]').hidden,installDisabled:d.querySelector('[data-setup-install]').disabled}})()`);
        if(state!=='done'){
          assert.equal(actual.above,reference.above);assert.equal(actual.below,reference.below);
          actual.fonts.forEach((font:unknown)=>assert.deepEqual(font,reference.font));
          actual.tops.forEach((top:number)=>assert.equal(top,actual.tops[0],`label, separator and link share a baseline/line box: ${width}/${theme}/${state} ${JSON.stringify(actual)}`));
        }
        assert.deepEqual(await evaluate(logStyle),log,'the shared log properties are identical');
        assert.deepEqual(await evaluate(`[...document.querySelector('#preview').contentDocument.fonts].map(f=>[f.family,f.weight]).sort()`),standardFaces,'the same real font faces are enrolled, not a different fallback');
        assert.equal(actual.label,prerequisiteSetupFixture.label);
        if(['first-start','file-chosen','installing','done'].includes(state))assert.equal(actual.details,prerequisiteSetupFixture.details);
        if(state==='file-chosen')assert.equal(actual.file,`${prerequisiteSetupFixture.fileName} · 175.4 MB`);
        if(state==='installing'){assert.equal(actual.state,'running');assert.equal(actual.cancel,true);assert.equal(actual.installDisabled,true);}
        if(state==='failed'){assert.equal(actual.state,'failed');assert.equal(actual.installDisabled,false);}
      }
      t.diagnostic(`${path.basename(process.env.XRB_TEST_BROWSER!)} ${width}×${height} ${theme}: ${states.join(', ')}`);
    }
    await chooseState('prerequisite-setup','first-start','dark');
    assert.equal(await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-setup-help]').title`),prerequisiteSetupFixture.helpLink.url);
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('#preview').contentDocument.querySelector('[data-setup-help]')).cursor`),'pointer');
    const before=await evaluate('location.href');
    await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-setup-help]').click()`);
    await until(evaluate,`document.querySelector('#preview').contentDocument.documentElement.dataset.externalHelpOpened==='true'`);
    assert.deepEqual(opened,[prerequisiteSetupFixture.helpLink.url],'real panel help route uses the injected opener with only the declared default target');
    assert.equal(await evaluate('location.href'),before);
    const headers={'content-type':'application/json',origin:f.url.slice(0,-1)};
    assert.equal((await fetch(`${f.url}api/hands/postprocessing/setup-help`,{method:'POST',headers,body:JSON.stringify({owner:'design:prerequisite-setup',url:'https://example.org/forged'})})).status,400);
    assert.deepEqual(opened,[prerequisiteSetupFixture.helpLink.url]);
  });
  const ordinary=await fixture(t,false);
  ordinary.panel.panel.openSetupHelp=async()=>{throw new Error('ordinary launch must not open development help');};
  assert.equal((await fetch(`${ordinary.url}api/hands/postprocessing/setup-help`,{method:'POST',headers:{'content-type':'application/json',origin:ordinary.url.slice(0,-1)},body:JSON.stringify({owner:'design:prerequisite-setup'})})).status,404);
});

test('React cases draw the Settings card sections and the building blocks with working controls', {skip:!process.env.XRB_TEST_BROWSER,timeout:90000},async t=>{
  // Intent (the task's gallery requirement): /design shows the React blocks and the Settings sections.
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    const frame=(expression:string)=>evaluate(`(()=>{const doc=document.querySelector('#preview').contentDocument,win=document.querySelector('#preview').contentWindow;return ${expression};})()`);
    const open=async(kind:string,state:string)=>{
      await navigate(`${f.url}design?case=${kind}&state=${state}`,frameReady);
      await until(evaluate,`document.querySelector('#preview').contentDocument?.documentElement.dataset.fixtureReady==='true'`);
    };
    await open('react-settings','full');
    assert.deepEqual(await frame(`[...doc.querySelectorAll('.settings-section-tabs [role=tab]')].map(tab=>tab.textContent.trim())`),['Display','Mouse','Hands','Debug','Render','Controllers']);
    assert.equal(await frame(`doc.querySelectorAll('#settings-sections > [data-settings-section]:not([hidden])').length`),6,'expanded: every section shows');
    assert.equal(await frame(`!!doc.querySelector('.component-settings-card + .app-settings-card')`),true,'App is the card after Settings');
    assert.equal(await frame(`doc.querySelector('[data-settings-section="hands"] .dropdown-btn').textContent.trim()`),'Studio');
    await open('react-settings','compact');
    assert.equal(await frame(`doc.querySelectorAll('#settings-sections > [data-settings-section]:not([hidden])').length`),1,'compact: the selected section alone');
    await frame(`doc.querySelector('#settings-tab-debug').click()`);
    assert.equal(await frame(`doc.querySelector('[data-settings-section="debug"]').hidden`),false);
    assert.equal(await frame(`doc.querySelector('[data-settings-section="general"]').hidden`),true);
    await open('react-settings','attention');
    assert.equal(await frame(`doc.querySelector('#settings-tab-hands').dataset.dot`),'warning','a Hands preset needing a prerequisite marks its tab');
    await open('react-settings','minimal');
    assert.deepEqual(await frame(`[...doc.querySelectorAll('.settings-section-tabs [role=tab]')].map(tab=>tab.textContent.trim())`),['Display']);
    await open('react-workflow','run');
    assert.deepEqual(await frame(`[...doc.querySelectorAll('.project-workflow-tabs [role=tab]')].map(tab=>tab.textContent.trim())`),['Run','Publish','Build']);
    await open('react-workflow','locked-run');
    assert.equal(await frame(`!!doc.querySelector('[data-locked-by-run]')`),true,'a running app locks the card');
    await open('react-workflow','locked-rebuild');
    assert.equal(await frame(`!!doc.querySelector('[data-locked-by-rebuild]')`),true,'a pending rebuild replaces the fields');
    await open('react-workflow','publish-warning');
    assert.equal(await frame(`doc.querySelector('.publication-result.warn .publication-result-head').textContent.trim()`),'Publisher not configured');
    await open('react-workflow','build-error');
    assert.equal(await frame(`doc.querySelector('#act-version').getAttribute('aria-invalid')`),'true');
    await open('react-blocks','fields');
    assert.equal(await frame(`doc.querySelector('[name="sample-select"]').closest('.dropdown').querySelector('.dropdown-btn').textContent.trim()`),'Two','the dropdown button is drawn from its value');
    await frame(`doc.querySelector('[name="sample-select"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
    assert.deepEqual(await frame(`[...doc.querySelectorAll('.dropdown-list [role=option]')].map(o=>o.textContent.trim())`),['One','Two','Three']);
    await frame(`[...doc.querySelectorAll('.dropdown-list [role=option]')].find(o=>o.textContent.trim()==='Three').click()`);
    assert.equal(await frame(`doc.querySelector('[name="sample-select"]').value`),'three');
    await open('react-blocks','controls');
    assert.equal(await frame(`(()=>{const input=doc.querySelector('[name="sample-number"]');doc.querySelector('[data-number-step="up"]').click();return input.value;})()`),'5','the number steppers step the field');
  });
});

test('Controller map case draws both controllers with one field per slot and no leader lines', {skip:!process.env.XRB_TEST_BROWSER,timeout:90000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate,send})=>{
    const frame=(expression:string)=>evaluate(`(()=>{const doc=document.querySelector('#preview').contentDocument,win=document.querySelector('#preview').contentWindow;return ${expression};})()`);
    await navigate(`${f.url}design?case=controller-map&state=user`,frameReady);
    f.apiRequests.length=0;
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#states [data-state]')].map(button=>button.dataset.state)`),['user','built-in','warnings']);
    // Each slot: one field with a menu; the stick axes share the stick drawing; the right system button is a disabled field.
    const slots=await frame(`[...doc.querySelectorAll('.xrb-controller-callout')].map(c=>[c.dataset.slot,doc.querySelectorAll('.xrb-controller-art [data-input="'+c.dataset.slot.replace(/stick-(vertical|horizontal)$/,'stick-press')+'"]').length,!!c.querySelector('.dropdown'),c.querySelector('.dropdown-btn').disabled])`);
    assert.equal(slots.length,16);
    for(const [slot,elements,menu,disabled] of slots){assert.equal(elements,1,slot);assert.equal(menu,true,slot);assert.equal(disabled,slot==='right.system',slot);}
    assert.match(await frame(`doc.querySelector('[data-slot="right.system"]').textContent`),/Reserved by the system/);
    assert.equal(await frame(`doc.querySelector('[data-slot="right.face-lower"] .dropdown-btn').getAttribute('aria-label')`),'Right A button');
    // The approved artwork has no leader lines at any width (1a96bf1f).
    const sized=async(width:number)=>{await evaluate(`Object.assign(document.querySelector('#preview').style,{width:'${width}px',flex:'none'})`);await sleep(300);};
    for(const width of [1150,800,620,420]){await sized(width);assert.equal(await frame(`doc.querySelectorAll('.xrb-controller-line').length`),0,`no lines at ${width}`);assert.equal(await frame(`doc.querySelectorAll('.xrb-controller-art').length`),2,`both controllers at ${width}`);}
    await evaluate(`document.querySelector('#preview').style.cssText=''`);
    await sleep(300);
    // Menus offer only choices of the slot's kind, None first (PR #182 item 14), the app's actions under their own group.
    await frame(`doc.querySelector('[data-slot="right.face-lower"] .dropdown-btn').click()`);
    assert.deepEqual(await frame(`[...doc.querySelectorAll('.dropdown-list [role=option], .dropdown-list .xrb-option-group')].map(o=>o.classList.contains('xrb-option-group')?'#'+o.textContent:o.textContent.trim())`),
      ['None','Press / drag','Grab','Step value up','Step value down','Recenter panel','#App actions','Fire','Reload']);
    await frame(`[...doc.querySelectorAll('.dropdown-list [role=option]')].find(o=>o.textContent.trim()==='Reload').click()`);
    assert.equal(await frame(`doc.querySelector('[data-slot="right.face-lower"] input').value`),'reload');
    await frame(`doc.querySelector('[data-slot="right.stick-vertical"] .dropdown-btn').click()`);
    assert.deepEqual(await frame(`[...doc.querySelectorAll('.dropdown-list [role=option]')].map(o=>o.textContent.trim())`),['None','Step value','Panel nearer / farther','Zoom']);
    // Clicking the drawn input opens its menu; hovering a callout highlights its input.
    await frame(`doc.body.click()`);
    await frame(`doc.querySelector('.xrb-controller-art [data-input="left.trigger"]').dispatchEvent(new win.MouseEvent('click',{bubbles:true}))`);
    assert.equal(await frame(`doc.querySelector('[data-slot="left.trigger"] .dropdown-btn').getAttribute('aria-expanded')`),'true');
    await frame(`doc.querySelector('[data-slot="left.squeeze"]').dispatchEvent(new win.MouseEvent('mouseover',{bubbles:true}))`);
    assert.equal(await frame(`doc.querySelector('.xrb-controller-art [data-input="left.squeeze"]').classList.contains('is-active')`),true);
    // A built-in shows its values read-only; undeclared and mixed values are marked.
    await evaluate(`document.querySelector('#states [data-state="built-in"]').click()`);
    await until(evaluate,`new URL(document.querySelector('#preview').contentWindow.location.href).searchParams.get('state')==='built-in' && ${frameReady}`);
    assert.equal(await frame(`[...doc.querySelectorAll('.xrb-controller-menu .dropdown-btn')].every(b=>b.disabled)`),true);
    assert.equal(await frame(`doc.querySelector('[data-slot="right.stick-vertical"] .dropdown-btn').textContent.trim()`),'Panel nearer / farther');
    await evaluate(`document.querySelector('#states [data-state="warnings"]').click()`);
    await until(evaluate,`new URL(document.querySelector('#preview').contentWindow.location.href).searchParams.get('state')==='warnings' && ${frameReady}`);
    assert.match(await frame(`doc.querySelector('[data-slot="right.trigger"] .dropdown-btn').textContent`),/jump.*Not declared by this app/);
    assert.match(await frame(`doc.querySelector('[data-slot="right.face-lower"] .dropdown-btn').textContent`),/Zoom.*Axis action/);
    assert.match(await frame(`doc.querySelector('[data-slot="left.stick-vertical"] .dropdown-btn').textContent`),/Mixed/);
    for(const theme of ['light','dark']){
      await evaluate(`document.documentElement.dataset.theme='${theme}'`);
      await frame(`doc.documentElement.dataset.theme='${theme}'`);
      const [stroke,surface]=await frame(`(()=>{const s=win.getComputedStyle(doc.querySelector('[data-input="left.trigger"]').matches('path,rect,ellipse,circle,polygon')?doc.querySelector('[data-input="left.trigger"]'):doc.querySelector('[data-input="left.trigger"] :is(path,rect,ellipse,circle,polygon)'));return [s.stroke,win.getComputedStyle(doc.documentElement).getPropertyValue('--accent').trim()];})()`);
      assert.ok(stroke && stroke!=='none',`${theme}: the trigger is drawn in its colour`);
    }
  });
  assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[],'the case sends nothing');
});
