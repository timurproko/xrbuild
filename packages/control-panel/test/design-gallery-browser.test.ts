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
import {prerequisiteSetupFixture} from '../ui/gallery/fixtures/prerequisite-setup-fixture.js';
import {PAGES, SECTIONS, groupsOf, pageById} from '../ui/gallery/pages.ts';

async function fixture(t: {after: (fn: () => Promise<void>) => void}, developerMode=false) {
  const repo=path.resolve(import.meta.dirname,'../../..'),artifacts=process.env.XRB_TEST_ROOT??path.join(repo,'.artifacts');
  await fs.mkdir(artifacts,{recursive:true});
  const root=await temporaryDirectory(t,{prefix:'design-gallery'}),workspace=path.join(root,'absent');
  const reserve=http.createServer();
  await new Promise<void>(resolve=>reserve.listen(0,'127.0.0.1',resolve));
  const port=(reserve.address() as {port:number}).port;
  await new Promise<void>(resolve=>reserve.close(()=>resolve()));
  const panel=createServer({repo,workspace,port,developerMode});
  // No question to origin: a checkout behind it would offer Update, and the status bar would then read its list.
  panel.panel.remoteUpdates.git=async()=>({code:1,output:''});
  await new Promise<void>(resolve=>panel.server.listen(port,'127.0.0.1',resolve));
  const apiRequests: string[]=[];
  // The console's event stream names the revision of its jobs read (`?jobs=`), so it is recorded by its path.
  panel.server.on('request',req=>{if(req.url?.startsWith('/api/'))apiRequests.push(`${req.method} ${req.url.startsWith('/api/events?')?'/api/events':req.url}`);});
  onTeardown(t,()=>panel.close());
  return {panel,workspace,url:`http://127.0.0.1:${port}/`,apiRequests,artifacts};
}
async function until(evaluate: (expression: string) => Promise<any>, expression: string) {
  for(let i=0;i<160;i++){if(await evaluate(expression))return;await sleep(50);}assert.fail(expression);
}
const frameReady=`!document.querySelector('[data-page-pending]')&&!!document.querySelector('.design-page')`;
// Read-only shell requests: navigation discovery, the running app, the status bar's Restart/Rebuild/Update polling and
// the console's jobs, run log, activity history and live events.
// The shell's own reads, never a case's: /api/ping with /api/preparing is the status bar's session check when a slow read or
// stream drop needs it.
const SHELL_READS=['GET /api/ping','GET /api/preparing','GET /api/navigation','GET /api/update/available','GET /api/run/state','GET /api/panel','GET /api/host','GET /api/jobs','GET /api/run','GET /api/activity','GET /api/events'];
// /settings and /plugins replace themselves with /settings/ and /plugins/ while app.js is still running. Chrome drops a
// readiness evaluate queued behind that script with "Inspected target navigated or closed" once the replacement commits,
// so these tests open the final routes.
const palette=`(()=>{const s=getComputedStyle(document.documentElement);return Object.fromEntries(['--bg','--surface','--surface-2','--fg','--muted','--line','--accent','--test','--ok','--warn','--rebuild','--err','--scrim','--on-accent','--log-bg','--ds-glyph-filter','--ds-glyph-detail-filter','--c-blue','color-scheme'].map(key=>[key,s.getPropertyValue(key).trim()]));})()`;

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
    const iconMatchesPalette=`(()=>{const href=document.querySelector('link[rel=icon]')?.href??'',filter=getComputedStyle(document.documentElement).getPropertyValue('--ds-glyph-filter').trim();return href.startsWith('data:image/svg+xml,')&&decodeURIComponent(href.slice(href.indexOf(',')+1)).includes('style="filter:'+filter+'"');})()`;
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
    assert.equal(await evaluate(`document.querySelector('#discovery-menu').lastElementChild.dataset.navigation`),'design-system','Design ends the menu: Rebuild is in the status bar\'s More menu');
    assert.equal(await evaluate(`!!document.querySelector('#discovery-menu [role=separator],#discovery-menu [data-navigation="rebuild-all"]')`),false);
    assert.equal(await evaluate(`!!document.querySelector('#discovery-menu [data-navigation="restart"],#discovery-menu [data-navigation="rebuild"],#discovery-menu [data-navigation="update"]')`),false);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.ds-status-bar [data-status-item]')].map(item=>item.dataset.statusItem)`),['update'],'Update is the status bar’s only inline action');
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
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.ds-status-bar [data-status-item]')].map(item=>item.dataset.statusItem)`),['update'],'the status bar survives failed discovery');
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
    assert.equal(await evaluate(`!!document.querySelector('.ds-status-bar')||document.body.classList.contains('ds-has-status-bar')`),false);
    assert.equal(await evaluate(`!!document.querySelector('#panel-menu [data-navigation="restart"],#panel-menu [data-navigation="rebuild"],#panel-menu [data-navigation="rebuild-all"],#panel-menu [role=separator],#panel-restart,#host-rebuild,#host-rebuild-all,#panel-update')`),false);
    assert.ok(await evaluate(`[...document.querySelectorAll('#panel-menu [data-navigation]')].every(item=>item.href.startsWith(${JSON.stringify(other+'/')}))`),'menu links point at the panel origin');
    assert.deepEqual(await evaluate(`window.__maintenanceRequests`),[]);
    assert.equal(await evaluate(`!!document.querySelector('body > [data-ds-rebuild-dialog]')`),false);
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
    await navigate(`${f.url}design`,`${frameReady}&&${restart}?.getAttribute('aria-disabled')==='false'`);
    const after=await evaluate(`new Promise(resolve=>{
      const bar=document.querySelector('.ds-status-bar'),menu=document.querySelector('#panel-menu'),item=menu.querySelector('[data-navigation]');
      const observer=new MutationObserver(()=>{
        if(item.isConnected)return;
        observer.disconnect();
        const now=${restart};
        resolve({sameBar:document.querySelector('.ds-status-bar')===bar,restartAvailable:now?.getAttribute('aria-disabled')==='false'});
      });
      observer.observe(menu,{childList:true,subtree:true});
      window.__releaseNavigation();
    })`);
    assert.deepEqual(after,{sameBar:true,restartAvailable:true});
  });
});

// Intent: the Design page is one component library (the task's brief): a sidebar with a tab per section listing that
// section's pages by group, each drawn by the code it documents, addressed by /design?page=<id>.
// Asked later by the owner: two tabs, Components and Samples, with the tokens as the first group of Components; the search
// is a button at the end of the tab row, as in the Apps sidebar, not a box under it; a page starts at its title, with no
// group line above it, and holds its blocks in one card of tabs (Variants, Tokens, Usage), leaving out a tab it has
// nothing for.
const sidebarNames=`[...document.querySelectorAll('#design-nav [data-page]')].map(item=>item.textContent.trim())`;
const groupLabels=`[...document.querySelectorAll('#design-nav .ds-sidebar-list-label')].map(e=>e.textContent.trim())`;
const sectionPages=(section:string)=>PAGES.filter(page=>page.section===section);
// A page's row is drawn only while its section's tab is chosen, so a click picks the tab first.
async function openSection(evaluate:(expression:string)=>Promise<any>,section:string){
  await evaluate(`document.querySelector('#design-nav [data-section="${section}"]').click()`);
  await until(evaluate,`document.querySelector('#design-nav [data-section="${section}"]').getAttribute('aria-selected')==='true'`);
}
async function openPage(evaluate:(expression:string)=>Promise<any>,id:string){
  await openSection(evaluate,pageById(id)!.section);
  await evaluate(`document.querySelector('#design-nav [data-page="${id}"]').click()`);
}

test('Design groups its pages under Components and Samples with short, unique names', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    await navigate(`${f.url}design`,frameReady);
    assert.equal(await evaluate(`document.querySelector('#case,#states,#preview,#design-main,.design-toolbar select')`),null,'the case picker and its states are gone');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#design-nav [role=tab]')].map(tab=>[tab.textContent.trim(),tab.getAttribute('aria-selected')])`),[['Components','true'],['Samples','false']]);
    assert.deepEqual(await evaluate(`[...document.querySelector('#design-nav [role=tablist]').children].filter(e=>e.tagName==='BUTTON').map(b=>b.getAttribute('aria-label')??b.textContent.trim())`),['Components','Samples','Search'],'the search button closes the tab row');
    assert.deepEqual(await evaluate(`(()=>{const nav=document.querySelector('#design-nav'),row=nav.querySelector('[role=tablist]');return {first:nav.firstElementChild===row,next:row.nextElementSibling.classList.contains('ds-sidebar-list')};})()`),{first:true,next:true},'the list follows the tab row, with no search box between them');
    assert.equal(await evaluate(`document.querySelector('#design-nav [data-page="colors"]').getAttribute('aria-current')`),'true','Colors is the first page');
    assert.equal(await evaluate(`!!document.querySelector('#design-nav .ds-sidebar-list--compact')`),true,'sidebar rows are the compact rows');
    const names:string[]=[];
    for(const section of SECTIONS){
      await openSection(evaluate,section);
      const groups=groupsOf(section);
      assert.deepEqual(await evaluate(groupLabels),groups,`${section}: its groups`);
      if(section==='Components')assert.deepEqual(groups.slice(0,2),['Tokens','Actions'],'the tokens are the first group of Components');
      const shown=await evaluate(sidebarNames) as string[];
      assert.deepEqual(shown,sectionPages(section).map(page=>page.name),`${section}: only its own pages`);
      assert.equal(await evaluate(`[...document.querySelectorAll('#design-nav [data-page]')].some(item=>item.querySelector('.ds-badge,.chip,.state,[data-plan]'))`),false,'rows carry names only, no status or plan tags');
      names.push(...shown);
    }
    assert.equal(new Set(names).size,names.length,'every page has its own name');
    for(const name of names){assert.ok(name.split(/\s+/).length<=2,`${name} is one or two words`);assert.doesNotMatch(name,/react/i,name);}
    assert.equal(await evaluate(`/react/i.test(document.body.innerText)`),false,'no visible label or heading says React');
  });
  assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[]);
});

test('the sidebar search opens from its button, filters every section, opens the first match on Enter and closes on Escape or the X', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate,send})=>{
    await navigate(`${f.url}design`,frameReady);
    const type=async(text:string)=>{await evaluate(`(()=>{const input=document.querySelector('#design-nav input[type=search],#design-nav .ds-search-bar input');input.focus();const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(input,${JSON.stringify(text)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);};
    const key=(name:string)=>send('Input.dispatchKeyEvent',{type:'keyDown',key:name,code:name,windowsVirtualKeyCode:name==='Escape'?27:13});
    assert.equal(await evaluate(`!!document.querySelector('#design-nav .ds-search-bar')`),false,'search starts closed');
    await evaluate(`document.querySelector('#search-open').click()`);
    await until(evaluate,`!!document.querySelector('#design-nav .ds-search-bar input')`);
    assert.equal(await evaluate(`document.activeElement===document.querySelector('#design-nav .ds-search-bar input')`),true,'the field takes focus');
    await type('switch');
    assert.deepEqual(await evaluate(sidebarNames),['Switch']);
    await type('dialog');
    assert.deepEqual(await evaluate(sidebarNames),['Dialog','Progress dialog','Ask dialog','Error dialog'],'matches come from every section');
    assert.deepEqual(await evaluate(groupLabels),['Overlays','Modals'],'each match sits under its group');
    await type('zzzz');
    assert.equal(await evaluate(`document.querySelector('#design-nav .ds-sidebar-list-empty').textContent`),'No component matches.');
    await type('slider');
    assert.deepEqual(await evaluate(sidebarNames),['Slider','Number slider']);
    await key('Enter');
    await until(evaluate,`new URL(location.href).searchParams.get('page')==='slider'&&document.querySelector('#design-page-title')?.textContent==='Slider'`);
    assert.equal(await evaluate(`!!document.querySelector('#design-nav .ds-search-bar')`),false,'Enter closes the search');
    assert.deepEqual(await evaluate(sidebarNames),sectionPages('Components').map(page=>page.name),'closing shows the opened page\'s section');
    assert.equal(await evaluate(`document.querySelector('#design-nav [data-section="Components"]').getAttribute('aria-selected')`),'true');
    await evaluate(`document.querySelector('#search-open').click()`);
    await until(evaluate,`!!document.querySelector('#design-nav .ds-search-bar input')`);
    await key('Escape');
    await until(evaluate,`!document.querySelector('#design-nav .ds-search-bar')`);
    await evaluate(`document.querySelector('#search-open').click()`);
    await until(evaluate,`!!document.querySelector('#design-nav .ds-search-bar input')`);
    await evaluate(`document.querySelector('#design-nav .ds-search-bar button').click()`);
    await until(evaluate,`!document.querySelector('#design-nav .ds-search-bar')`);
  });
});

test('a page opens from /design?page=<id> on its section\'s tab, a sidebar click updates the address, and old ?case= links open the nearest page', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    const title=()=>evaluate(`document.querySelector('#design-page-title')?.textContent`);
    await navigate(`${f.url}design?page=tabs`,frameReady);
    assert.equal(await title(),'Tabs');
    assert.equal(await evaluate(`document.querySelector('#design-nav [aria-current="true"]').dataset.page`),'tabs');
    assert.equal(await evaluate(`document.querySelector('#design-nav [data-section="Components"]').getAttribute('aria-selected')`),'true','the page opens on its own section');
    await openPage(evaluate,'ask-dialog');
    await until(evaluate,`location.search==='?page=ask-dialog'&&document.querySelector('#design-page-title')?.textContent==='Ask dialog'&&document.querySelector('#design-nav [data-section="Samples"]').getAttribute('aria-selected')==='true'`);
    await evaluate(`history.back()`);
    await until(evaluate,`document.querySelector('#design-page-title')?.textContent==='Tabs'&&document.querySelector('#design-nav [data-section="Components"]').getAttribute('aria-selected')==='true'`);
    for(const [legacy,page] of [['dialogs&state=progress','job-progress'],['dialogs&state=confirmation','ask-dialog'],['install-dependencies','dependencies'],['prerequisite-setup&state=done','prerequisites'],['publisher-account','publisher'],['controller-map','controller-map'],['react-settings','tabs'],['react-workflow','workflow-card'],['tokens','colors'],['main&state=fields','field']]){
      await navigate(`${f.url}design?case=${legacy}`,frameReady);
      assert.equal(await evaluate(`document.querySelector('#design-nav [aria-current="true"]').dataset.page`),page,legacy);
    }
  });
});

// The tabs each page of the Tokens group shows; every other page has Variants and Usage.
const TOKEN_PAGE_TABS:Record<string,string[]>={colors:['Tokens','Usage'],typography:['Variants','Tokens','Usage'],spacing:['Tokens','Usage'],radius:['Tokens','Usage'],shadows:['Tokens','Usage'],sizes:['Tokens','Usage'],motion:['Variants','Tokens','Usage']};

test('every library page starts at its title, describes itself and holds labelled tiles and a Usage block in one card of tabs, only the tabs it has content for, with unique ids; together they show every component and every token once', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 240000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    await navigate(`${f.url}design`,frameReady);
    const usages:string[]=[],tokens:string[]=[];
    for(const {id,name} of PAGES){
      await openPage(evaluate,id);
      await until(evaluate,`document.querySelector('#design-page-title')?.textContent===${JSON.stringify(name)}&&!document.querySelector('[data-page-pending]')&&!document.querySelector('[data-page-error]')`);
      const page=await evaluate(`(()=>{const view=document.querySelector('.design-page'),ids=[...document.querySelectorAll('[id]')].map(e=>e.id);const card=view.querySelector(':scope > .card'),block=name=>card.querySelector(':scope > [role=tabpanel][data-block="'+name+'"]'),tiles=name=>block(name)?.querySelectorAll('.design-tile').length??0;return {head:[...view.querySelector('.design-page-head').children].map(e=>e.tagName),parts:[...view.children].map(e=>e.tagName),tabs:[...card.querySelectorAll(':scope > [role=tablist] > [role=tab]')].map(tab=>tab.textContent.trim()),shown:[...card.querySelectorAll(':scope > [role=tabpanel]')].filter(panel=>panel.getBoundingClientRect().height>0).map(panel=>panel.dataset.block),selected:card.querySelector(':scope > [role=tablist] > [role=tab][aria-selected="true"]').dataset.tab,description:view.querySelector('.design-page-description')?.textContent.trim().length>0,variants:tiles('variants'),tables:tiles('tokens'),loose:view.querySelectorAll('.design-tile').length-tiles('variants')-tiles('tokens'),labels:[...view.querySelectorAll('.design-tile-label')].every(l=>l.textContent.trim()&&l.textContent.trim().length<=24),usage:block('usage').querySelector('.design-usage-code')?.textContent??'',tokens:[...(block('tokens')?.querySelectorAll('.design-tile [data-token]')??[])].map(row=>row.dataset.token),strayTables:(block('variants')?.querySelectorAll('[data-token]').length??0),duplicate:ids.filter((id,i)=>ids.indexOf(id)!==i)};})()`) as any;
      assert.deepEqual(page.head,['H1','P','P'],`${id}: the title, the description and where it is used, with no group line`);
      assert.deepEqual(page.parts,['HEADER','SECTION'],`${id}: one card under the header`);
      const tabs=TOKEN_PAGE_TABS[id]??['Variants','Usage'];
      assert.deepEqual(page.tabs,tabs,`${id}: its tabs`);
      assert.equal(page.selected,tabs[0]!.toLowerCase(),`${id}: opens on its first tab`);
      assert.deepEqual(page.shown,[tabs[0]!.toLowerCase()],`${id}: only the first tab's block shows`);
      assert.equal(page.description,true,`${id}: description`);
      assert.equal(page.variants>=1,tabs.includes('Variants'),`${id}: a Variants tab holds at least one tile, and is left out with none`);
      assert.equal(page.tables>=1,tabs.includes('Tokens'),`${id}: a Tokens tab holds at least one table, and is left out with none`);
      assert.equal(page.loose,0,`${id}: every tile sits in the Variants or the Tokens block`);
      assert.equal(page.strayTables,0,`${id}: token tables sit in the Tokens block`);
      assert.equal(page.labels,true,`${id}: short tile labels`);
      assert.match(page.usage,/\bimport\b/,`${id}: usage import`);
      if(pageById(id)!.section==='Components')usages.push(page.usage);tokens.push(...page.tokens);
      assert.deepEqual(page.duplicate,[],`${id}: unique ids`);
    }
    // Each component the design system exports (an alias counts with the name it repeats) is imported by the Usage of a Components page; a Samples page does not document it.
    const components=await evaluate(`(async()=>{const names=new Map();for(const path of ['/design-system/components/index.ts','/design-system/composites/index.ts'])for(const [name,value] of Object.entries(await import(path)))if(/^[A-Z]/.test(name))names.set(value,[...(names.get(value)??[]),name]);return [...names.values()];})()`) as string[][];
    const imported=new Set(usages.flatMap(code=>[...code.matchAll(/import \{([^}]*)\} from '\/design-system\/(?:components|composites)\/index\.ts'/g)].flatMap(match=>match[1]!.split(',').map(name=>name.trim()))));
    assert.ok(components.length>=60,`read ${components.length} components`);
    for(const names of components)assert.ok(names.some(name=>imported.has(name)),`${names.join(' = ')} has a Components page whose Usage imports it`);
    // Each custom property a :root rule of the stylesheets declares is listed on exactly one Tokens page.
    const declared=await evaluate(`(()=>{const names=new Set(),walk=rules=>{for(const rule of rules){if(rule.styleSheet)walk(rule.styleSheet.cssRules);else if(rule instanceof CSSStyleRule){if(/:(root|host)\\b/.test(rule.selectorText))for(const name of rule.style)if(name.startsWith('--'))names.add(name);}else if(rule.cssRules)walk(rule.cssRules);}};for(const sheet of document.styleSheets){try{walk(sheet.cssRules);}catch{}}return [...names].sort();})()`) as string[];
    assert.ok(declared.length>=150,`read ${declared.length} tokens`);
    assert.deepEqual([...new Set(tokens)].sort(),declared,'the Tokens pages list exactly the declared tokens');
    assert.deepEqual(tokens.filter((name,i)=>tokens.indexOf(name)!==i),[],'no token is listed twice');
  });
  assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[],'pages send nothing but the shell reads');
});

test('a page\'s card shows one block at a time: a click on Tokens or Usage swaps the block under the tab row, and the next page opens on its own first tab', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    const card=()=>evaluate(`(()=>{const card=document.querySelector('.design-page > .card'),tabs=card.querySelector(':scope > [role=tablist]').getBoundingClientRect();return {selected:[...card.querySelectorAll(':scope > [role=tablist] > [role=tab]')].filter(tab=>tab.getAttribute('aria-selected')==='true').map(tab=>tab.textContent.trim()),shown:[...card.querySelectorAll(':scope > [role=tabpanel]')].filter(panel=>panel.getBoundingClientRect().height>0).map(panel=>[panel.dataset.block,panel.getAttribute('aria-labelledby')===card.querySelector(':scope > [role=tablist] > [role=tab][data-tab="'+panel.dataset.block+'"]').id,panel.getBoundingClientRect().top>=tabs.bottom]),cards:document.querySelectorAll('.design-page > .card').length};})()`);
    const own=(tab:string)=>`document.querySelector('.design-page > .card > [role=tablist] > [role=tab][data-tab="${tab}"]')`;
    const pick=async(tab:string)=>{await evaluate(`${own(tab)}.click()`);await until(evaluate,`${own(tab)}.getAttribute('aria-selected')==='true'`);};
    await navigate(`${f.url}design?page=typography`,frameReady);
    assert.deepEqual(await card(),{selected:['Variants'],shown:[['variants',true,true]],cards:1});
    assert.equal(await evaluate(`document.querySelector('[data-block="variants"] .design-tile[data-variant="Body"]').getBoundingClientRect().height>0`),true,'the Body tile shows on Variants');
    await pick('tokens');
    assert.deepEqual(await card(),{selected:['Tokens'],shown:[['tokens',true,true]],cards:1});
    assert.equal(await evaluate(`document.querySelector('[data-block="tokens"] [data-token="--ds-font-size-base"] code').getBoundingClientRect().height>0`),true,'the font size token shows on Tokens');
    assert.equal(await evaluate(`document.querySelector('[data-block="variants"] .design-tile[data-variant="Body"]').getBoundingClientRect().height`),0,'the Body tile is out of sight on Tokens');
    await pick('usage');
    assert.deepEqual(await card(),{selected:['Usage'],shown:[['usage',true,true]],cards:1});
    assert.match(await evaluate(`document.querySelector('[data-block="usage"] .design-usage-code').innerText`),/import \{ Text, Help \}/,'the code shows on Usage');
    await openPage(evaluate,'spacing');
    await until(evaluate,`document.querySelector('#design-page-title')?.textContent==='Spacing'&&!document.querySelector('[data-page-pending]')`);
    assert.deepEqual(await card(),{selected:['Tokens'],shown:[['tokens',true,true]],cards:1},'a page with no variants opens on Tokens, whatever tab the page before showed');
    await openPage(evaluate,'field');
    await until(evaluate,`document.querySelector('#design-page-title')?.textContent==='Field'&&!document.querySelector('[data-page-pending]')`);
    assert.deepEqual(await card(),{selected:['Variants'],shown:[['variants',true,true]],cards:1});
    await pick('usage');
    assert.deepEqual(await card(),{selected:['Usage'],shown:[['usage',true,true]],cards:1});
    assert.equal(await evaluate(`document.querySelector('[data-block="usage"] .design-usage-live input').getBoundingClientRect().height>0`),true,'the live example shows on Usage');
  });
});

test('Button variants keep the shared width, and the busy spinner is centred on the button with the row gap after it', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate,send})=>{
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
    await navigate(`${f.url}design?page=button`,frameReady);
    const tile=(label:string)=>`[...document.querySelectorAll('.design-tile')].find(t=>t.querySelector('.design-tile-label').textContent==='${label}')`;
    const width=(label:string)=>evaluate(`${tile(label)}.querySelector('button').getBoundingClientRect().width`) as Promise<number>;
    await evaluate(`(async()=>{const {rebuildProgressDialog}=await import('/features/console/rebuild-dialog.ts');window.progress=rebuildProgressDialog();progress.show({id:1,kind:'update',state:'running',lines:[]});})()`);
    const cancel=await evaluate(`document.querySelector('[data-ds-rebuild-cancel]').getBoundingClientRect().width`) as number;
    assert.equal(cancel,96);
    await evaluate('progress.close({restart:false})');
    for(const label of ['Primary','Danger','Ghost'])assert.equal(await width(label),cancel,`${label} matches Update's Cancel`);
    assert.ok(await width('Small')<cancel,'Small keeps its component size');
    const spin=await evaluate(`(()=>{const example=${tile('Busy')},spinner=example.querySelector('.ds-busy-after'),b=example.querySelector('button').getBoundingClientRect(),s=spinner.getBoundingClientRect(),row=spinner.parentElement;return {gap:s.left-b.right,rowGap:parseFloat(getComputedStyle(row).columnGap),offset:Math.abs((s.top+s.height/2)-(b.top+b.height/2))};})()`) as {gap:number,rowGap:number,offset:number};
    assert.ok(spin.gap>0&&Math.abs(spin.gap-spin.rowGap)<0.5,`the spinner keeps the row gap (${spin.gap} vs ${spin.rowGap})`);
    assert.ok(spin.offset<0.5,`the spinner is centred on the button (${spin.offset}px off)`);
  });
});

test('Input with a trailing action shares field focus styling and gives the action its own ring', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate,send})=>{
    await navigate(`${f.url}design?page=input`,frameReady);
    const look = (selector: string, focus = false) => evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (${focus}) el.focus();
      const s = getComputedStyle(el);
      return { focused: document.activeElement === el, outline: s.outline, outlineStyle: s.outlineStyle,
        offset: s.outlineOffset, border: s.border, radius: s.borderRadius, shadow: s.boxShadow, opacity: s.opacity };
    })()`);
    const ink = (selector: string) => evaluate(`(() => {
      const s = getComputedStyle(document.querySelector(${JSON.stringify(selector)}));
      return [s.outlineStyle, s.borderStyle, s.boxShadow];
    })()`);
    const noInk = ['none', 'none', 'none'];
    for (const [state, plain, action] of [
      ['valid', '#example-text', '#sample-input-action'],
      ['invalid', '[name="sample-input-invalid"]', '#sample-input-action-invalid'],
      ['disabled', '[name="sample-input-disabled"]', '#sample-input-action-disabled'],
    ]) {
      const normal = await look(plain, true);
      assert.equal(normal.focused, state !== 'disabled', state);
      assert.deepEqual(await look(action, true), normal, `focus appearance: ${state}`);
      assert.deepEqual(await ink(`.ds-input-with-action:has(> ${action})`), noInk, `wrapper: ${state}`);
      if (state === 'valid') assert.ok(normal.outlineStyle === 'none' && normal.shadow !== 'none', 'the shared field ring is visible');
      if (state === 'invalid') assert.equal(normal.outlineStyle, 'solid', 'the invalid field retains its usual keyboard ring');
      if (state === 'disabled') assert.ok(await evaluate(`document.querySelector('.ds-input-with-action:has(#sample-input-action-disabled) button').disabled`));
    }
    const input = '#sample-input-action', button = `.ds-input-with-action:has(> ${input}) button`;
    await evaluate(`document.querySelector('${input}').blur()`);
    const idle = await look(input);
    await look(input, true);
    await send('Input.dispatchKeyEvent', {type:'rawKeyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
    await send('Input.dispatchKeyEvent', {type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
    const eye = await look(button);
    assert.equal(eye.focused, true);
    assert.equal(eye.outlineStyle, 'solid');
    assert.deepEqual(await look(input), idle, 'the field appears unfocused while its button has keyboard focus');
    assert.deepEqual(await ink(`.ds-input-with-action:has(> ${input})`), noInk);
  });
});

test('every Toast tile keeps its card and close button inside the tile',{skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate,send})=>{
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:800,deviceScaleFactor:1,mobile:false});
    await navigate(`${f.url}design?page=toast`,frameReady);
    const out=await evaluate(`[...document.querySelectorAll('.design-tile')].map(tile=>{const body=tile.querySelector('.design-tile-body').getBoundingClientRect(),close=tile.querySelector('.ds-toast-close'),r=close.getBoundingClientRect(),title=tile.querySelector('.ds-toast strong'),text=title.getBoundingClientRect();return {label:tile.querySelector('.design-tile-label').textContent,dismiss:close.getAttribute('aria-label'),inside:r.right<=body.right+0.5&&r.left>=text.right,wrap:text.height>parseFloat(getComputedStyle(title).lineHeight)*1.5,actions:[...tile.querySelectorAll('.ds-toast button:not(.ds-toast-close)')].map(b=>b.matches('.ds-toast-action.small:not(.primary)'))};})`) as {label:string,dismiss:string,inside:boolean,wrap:boolean,actions:boolean[]}[];
    assert.equal(out.length,6);
    for(const tile of out){assert.equal(tile.dismiss,'Dismiss');assert.ok(tile.inside,`${tile.label}: dismissal and title each have room`);assert.ok(tile.actions.length<=1&&tile.actions.every(Boolean));}
    assert.equal(out.find(tile=>tile.label==='Wrapping title')?.wrap,true);
    if(process.env.XRB_TEST_ROOT){const png=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(process.env.XRB_TEST_ROOT,'133-after-toast-gallery.png'),Buffer.from(png.data,'base64'));}
  });
});

test('Switch variants look distinct: on and off tracks, white thumb, disabled fades with the default cursor', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    await navigate(`${f.url}design?page=switch`,frameReady);
    const look=(name:string)=>evaluate(`(()=>{const input=document.querySelector('.design-tile-body [name="${name}"]'),thumb=getComputedStyle(input,'::before'),box=getComputedStyle(input),probe=document.createElement('span');probe.style.color=getComputedStyle(document.documentElement).getPropertyValue('--accent');document.body.append(probe);const accent=getComputedStyle(probe).color;probe.remove();return {thumb:thumb.backgroundColor,accentTrack:box.backgroundColor===accent,moved:thumb.transform!=='none',shadow:thumb.boxShadow!=='none',opacity:box.opacity,cursor:box.cursor};})()`) as Promise<any>;
    const white='rgb(255, 255, 255)';
    assert.deepEqual(await look('sample-switch'),{thumb:white,accentTrack:true,moved:true,shadow:true,opacity:'1',cursor:'pointer'},'on');
    assert.deepEqual(await look('sample-switch-off'),{thumb:white,accentTrack:false,moved:false,shadow:true,opacity:'1',cursor:'pointer'},'off');
    assert.deepEqual(await look('sample-switch-disabled'),{thumb:white,accentTrack:true,moved:true,shadow:false,opacity:'0.45',cursor:'default'},'on and disabled');
  });
});

test('a command picker can mute already-added options; unavailable and disabled multi-select choices stay muted', {skip:!process.env.XRB_TEST_BROWSER,timeout:60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    await openFixture('workflow-card','state=run',navigate,f.url);
    for (const [mode, bright] of [['checked', true], ['muted', false], ['unavailable', false], ['multi', false]]) {
      const shape = await evaluate(`(() => {
        const mode = ${JSON.stringify(mode)}, previous=document.querySelector('#marked-test'); previous?.remove();
        const owner = document.createElement('div'); owner.className='dropdown'; owner.id='marked-test'; owner.style.width='240px';
        owner.dataset.options='a|b'; owner.dataset.labels=JSON.stringify({a: mode==='unavailable'?'One (unavailable)':'One',b:'Two'});
        owner.dataset.disabled='a'; if(mode==='multi')owner.dataset.multi='1';
        if(mode!=='multi')owner.dataset.checked='a'; if(mode==='muted')owner.dataset.disabledCheckTone='muted';
        owner.innerHTML='<input type="hidden"><button class="dropdown-btn" type="button">Pick</button>';
        owner.firstElementChild.value=mode==='multi'?'["a"]':''; document.body.prepend(owner); owner.lastElementChild.click();
        const row=document.querySelector('.dropdown-list [role=option]'), probe=document.createElement('span'); probe.style.color='var(--ds-interactive)'; row.append(probe);
        const checked=getComputedStyle(row).color===getComputedStyle(probe).color;
        const state=[checked,row.disabled,row.getAttribute('aria-selected'),row.hasAttribute('data-already-chosen')]; document.body.click();return state;
      })()`);
      assert.deepEqual(shape, [bright, true, 'true', bright], String(mode));
    }
  });
});

test('single-choice checks keep their inset: below chevrons on short lists and beside the gutter when scrolling', {skip:!process.env.XRB_TEST_BROWSER,timeout:60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    await openFixture('workflow-card','state=run',navigate,f.url);
    let checkInset = 0;
    for (const mode of ['normal','compact','pill','wider','scrollbar','grouped']) {
      const shape = await evaluate(`(async () => {
        const mode = ${JSON.stringify(mode)}, previous=document.querySelector('#align-test'); previous?.remove();
        const owner=document.createElement('div'); owner.className='dropdown'; owner.id='align-test'; owner.style.width='235px';
        if(mode==='compact'||mode==='pill')owner.classList.add('ds-select','ds-select-'+mode);
        const values=mode==='scrollbar'?Array.from({length:35},(_,i)=>'o'+i):['o0','o1'];
        owner.dataset.options=values.join('|');owner.dataset.labels=JSON.stringify({o0:'Chosen',o1:mode==='wider'?'An intentionally much longer unselected caption to widen the menu':'Other'});
        if(mode==='grouped')owner.dataset.groups=JSON.stringify({o0:'First group',o1:'Second group'});
        owner.innerHTML='<input type="hidden" value="o0"><button type="button" class="dropdown-btn">Choose</button>'; document.body.prepend(owner);
        const button=owner.lastElementChild; button.click();
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        const list=document.querySelector('.dropdown-list'), option=list.querySelector('[aria-selected=true]');
        const n=(style,key)=>parseFloat(style[key])||0, rect=e=>e.getBoundingClientRect();
        const r=getComputedStyle(option),a=getComputedStyle(button,'::after'),c=getComputedStyle(option,'::after'),b=getComputedStyle(button);
        const chevron=rect(button).right-n(b,'borderRightWidth')-n(a,'right')-(n(a,'width')+n(a,'borderRightWidth'))/2;
        const check=rect(option).right-n(r,'borderRightWidth')-n(c,'right');
        const result={delta:check-(mode==='wider'?rect(list).right-rect(button).right+chevron:chevron), wider:rect(list).width>rect(button).width+1,
          scroll:list.scrollHeight>list.clientHeight, group:!!list.querySelector('.ds-option-group'), textInset:rect(option.querySelector('.ds-option-label')).left-rect(option).left,
          checkInset:rect(option).right-check, gutter:!!list.hasAttribute('data-ds-menu-scroll')};
        document.body.click();return result;
      })()`);
      if (mode === 'normal') checkInset = shape.checkInset;
      if (mode === 'scrollbar') assert.deepEqual([shape.gutter,shape.checkInset],[true,checkInset]);
      else assert.ok(Math.abs(shape.delta) < .1, `${mode}: ${JSON.stringify(shape)}`);
      assert.equal(shape.wider, mode==='wider', mode);
      assert.equal(shape.scroll, mode==='scrollbar', mode);
      assert.equal(shape.group, mode==='grouped', mode);
      assert.equal(shape.textInset, 12, mode);
    }
    // Intent: a menu row that picks a value (Capture, Sort, a preset, a display, the page in the navigation menu) shows its
    // choice as a dropdown does: the same check, inset and colour. A disabled choice keeps its disabled colour, and a row of
    // several choices (the status bar's Panels) ticks the multiple dropdown's box.
    const menus = await evaluate(`(async () => {
      const open = async multi => { document.querySelector('#align-test')?.remove(); const owner=document.createElement('div'); owner.className='dropdown'; owner.id='align-test'; owner.style.width='235px';
        owner.dataset.options='o0|o1'; owner.dataset.labels=JSON.stringify({o0:'Chosen',o1:'Other'}); if(multi)owner.dataset.multi='1';
        owner.innerHTML='<input type="hidden"><button type="button" class="dropdown-btn">Choose</button>'; owner.firstElementChild.value=multi?JSON.stringify(['o0']):'o0'; document.body.prepend(owner);
        owner.lastElementChild.click(); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))); return document.querySelector('.dropdown-list [aria-selected=true]'); };
      const look=row=>{const s=getComputedStyle(row),a=getComputedStyle(row,'::after');return {color:s.color,check:[a.content,a.width,a.height,a.borderLeftWidth,a.borderBottomWidth,a.borderLeftColor,a.transform].join(' '),inset:(parseFloat(s.borderRightWidth)||0)+parseFloat(a.right)};};
      const box=row=>{const b=getComputedStyle(row,'::before'),a=getComputedStyle(row,'::after');return [b.width,b.height,b.borderTopWidth,b.borderTopColor,b.backgroundColor,b.borderRadius,a.width,a.height,a.borderLeftColor,a.transform,getComputedStyle(row).color].join(' ');};
      const chosen=look(await open(false)); document.body.click();
      const several=box(await open(true)); document.body.click(); document.querySelector('#align-test').remove();
      const menu=document.createElement('div'); menu.className='menu ds-menu'; menu.setAttribute('role','menu'); menu.style.cssText='position:fixed;left:400px;top:40px';
      menu.innerHTML='<button type="button" role="menuitemradio" aria-checked="true">Photo</button><button type="button" role="menuitemcheckbox" aria-checked="true">Studio</button><a role="menuitem" aria-current="page" href="#">Apps</a>'
        +'<button type="button" role="menuitemradio" aria-checked="true" disabled>Hands</button><button type="button" role="menuitemcheckbox" class="ds-status-show" aria-checked="true">Jobs</button>';
      document.body.append(menu);
      const rows=[...menu.children], result={chosen, several, rows:rows.slice(0,3).map(look), disabled:getComputedStyle(rows[3]).color, panels:box(rows[4])};
      menu.remove(); return result;
    })()`);
    for (const row of menus.rows) assert.deepEqual(row, menus.chosen, `a menu choice is checked as a dropdown's is (${JSON.stringify(menus)})`);
    assert.notEqual(menus.disabled, menus.chosen.color, 'a disabled choice keeps its disabled colour');
    assert.equal(menus.panels, menus.several, 'a row of several choices ticks the multiple dropdown\'s box');
  });
});

test('Field titles stay aligned with their controls with a hint or an error, and Select, Number and Tabs respond', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    await navigate(`${f.url}design?page=field`,frameReady);
    const offsets=await evaluate(`[...document.querySelectorAll('.design-tile')].filter(t=>['Label','Hint','Error'].includes(t.querySelector('.design-tile-label').textContent)).map(t=>{const label=t.querySelector('label'),input=t.querySelector('input');return input.getBoundingClientRect().top-label.getBoundingClientRect().top;})`) as number[];
    assert.equal(offsets.length,3);
    for(const offset of offsets)assert.ok(Math.abs(offset-offsets[0])<0.2,`the control sits the same distance below its title: ${offsets}`);
    await navigate(`${f.url}design?page=select`,frameReady);
    // The captain asked for a dropdown left alone on the last row of a field grid to keep one column, half the grid, as
    // every other dropdown does, rather than run the full width.
    const alone=await evaluate(`(()=>{const grid=document.querySelector('[data-case-row="select-grid"]');return {grid:grid.getBoundingClientRect().width,cells:[...grid.querySelectorAll(':scope > .ds-field-label > .dropdown')].map(d=>d.getBoundingClientRect().width)};})()`) as {grid:number;cells:number[]};
    assert.equal(alone.cells.length,3);
    assert.ok(alone.cells[0]===alone.cells[1] && alone.cells[0]<alone.grid/2,`a pair shares its row: ${JSON.stringify(alone)}`);
    assert.equal(alone.cells[2],alone.cells[0],'the dropdown alone on the last row keeps one column, as wide as a paired one');
    await evaluate(`document.querySelector('[name="sample-select"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].map(o=>o.textContent.trim())`),['One','Two','Three']);
    await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].find(o=>o.textContent.trim()==='Three').click()`);
    assert.equal(await evaluate(`document.querySelector('[name="sample-select"]').value`),'three');
    const pill = (name:string) => `document.querySelector('[name="sample-pill${name}"]').closest('.dropdown').querySelector('.dropdown-btn')`;
    const look = (name:string) => evaluate(`(() => { const button = ${pill(name)}, css = getComputedStyle(button); return [button.hasAttribute('data-has-choice'), css.backgroundColor, css.color, getComputedStyle(button, '::after').borderRightColor]; })()`) as Promise<[boolean, string, string, string]>;
    const [active, accentFill, accentText, accentChevron] = await look('');
    assert.equal(active, true);
    assert.equal(accentChevron, accentText);
    for (const suffix of ['-unset', '-disabled', '-loading']) {
      const [hasChoice, fill, text, chevron] = await look(suffix);
      assert.equal(hasChoice, false, suffix);
      assert.notEqual(fill, accentFill, suffix);
      assert.notEqual(text, accentText, suffix);
      assert.notEqual(chevron, accentChevron, suffix);
    }
    await evaluate(`${pill('-unset')}.click()`);
    await evaluate(`document.querySelector('.dropdown-list [role=option]').click()`);
    const [chosen, , chosenText, chosenChevron] = await look('-unset');
    assert.deepEqual([chosen, chosenText, chosenChevron], [true, accentText, accentChevron], 'the pill accents as soon as a choice is made');
    await navigate(`${f.url}design?page=number`,frameReady);
    assert.equal(await evaluate(`(()=>{const input=document.querySelector('[name="sample-number"]');input.closest('.ds-number-control').querySelector('[data-number-step=up]').click();return input.value;})()`),'5');
    const number=`document.querySelector('[name="sample-number"]')`, wrapper=`${number}.closest('.ds-number-control')`;
    await evaluate(`${number}.disabled=true`);
    await until(evaluate,`[...${wrapper}.querySelectorAll('button')].every(b=>b.disabled)`);
    assert.deepEqual(await evaluate(`[getComputedStyle(${wrapper}).opacity,getComputedStyle(${number}).opacity]`),['0.45','1']);
    await evaluate(`${wrapper}.querySelector('[data-number-step=up]').click()`);
    assert.equal(await evaluate(`${number}.value`),'5');
    await evaluate(`${number}.disabled=false`);
    await until(evaluate,`[...${wrapper}.querySelectorAll('button')].every(b=>!b.disabled)`);
  });
});

// Intent (the task's gallery requirement): the dependency, dialog and setup documents stay as isolated fixtures the
// library draws in frames; they are opened here on their own, as the frames do.
const openFixture=(file:string,query:string,navigate:(url:string,ready:string)=>Promise<unknown>,base:string)=>navigate(`${base}gallery/fixtures/${file}.html?${query}`,`document.documentElement.dataset.fixtureReady==='true'`);

test('Design offers the shell menu and status bar, keeps maintenance explicit and simulates every action', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  const navigation=await fetch(`${f.url}api/navigation`).then(response=>response.json());
  const expectedMenu=navigationItems(f.url,navigation.tools,'design-system').map(item=>item.label??'separator');
  await withBrowser(async({navigate,evaluate,send})=>{
    await navigate(f.url,`!!document.querySelector('#panel-menu [data-navigation="design-system"]')`);
    assert.equal(await evaluate(`document.querySelector('#design-system-open').previousElementSibling.dataset.navigation`),'calibration');
    assert.equal(await evaluate(`document.querySelector('#panel-menu').lastElementChild.id`),'design-system-open','the Dev entry ends the menu; Rebuild is in the status bar\'s More menu');
    await evaluate(`document.querySelector('#panel-menu-button').click();document.querySelector('#panel-menu [data-navigation="design-system"]').click()`);
    await until(evaluate,frameReady);
    f.apiRequests.length=0;
    assert.equal(await evaluate(`document.title`),'XR Build · Design');
    assert.equal(await evaluate(`document.querySelector('h1').textContent.trim()`),'XR Build Design');
    assert.equal(await evaluate(`location.pathname`),'/design');
    assert.equal(await evaluate(`document.querySelector('#panel-menu-button').classList.contains('ds-product-menu')`),true);
    await evaluate(`document.querySelector('#panel-menu-button').click()`);
    await until(evaluate,`document.querySelectorAll('#panel-menu > *').length===${expectedMenu.length}`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#panel-menu > *')].map(item=>item.getAttribute('role')==='separator'?'separator':item.textContent)`),expectedMenu);
    assert.equal(await evaluate(`document.querySelectorAll('#panel-menu [data-navigation="restart"],#panel-menu [data-navigation="rebuild"],#panel-menu [data-navigation="update"],#panel-menu .menu-dot').length`),0,'maintenance is not in the menu');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.ds-status-bar [data-status-item]')].map(item=>item.dataset.statusItem+':'+item.textContent)`),['update:Update'],'the Design shell carries the shared status bar');
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown'});
    assert.equal(await evaluate(`document.activeElement.dataset.navigation`),'projects','keyboard wraps from the last entry (Design) to the first');
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});
    await until(evaluate, `document.querySelector('#panel-menu').hidden&&document.activeElement.id==='panel-menu-button'`);
    await openPage(evaluate,'dependencies');
    await until(evaluate,`!!document.querySelector('iframe[data-fixture="install-dependencies"]')?.contentDocument?.querySelector('[data-desktop-setup]')?.open`);
    assert.equal(await evaluate(`new Promise(resolve=>{const frame=document.querySelector('iframe[data-fixture="install-dependencies"]'),request=new frame.contentWindow.XMLHttpRequest();request.open('GET','/api/host/setup');request.onload=()=>resolve(false);request.onerror=()=>resolve(true);request.send();})`),true,'the fixture CSP blocks real API requests independently of the fetch mock');
    assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[],'only the shell reads navigation, maintenance status and the running app; fixture APIs are simulated');
    await evaluate(`window.__maintenanceCalls=[];window.__originalFetch=window.fetch;window.fetch=async(input,options={})=>{
      const route=new URL(input,location.href).pathname;window.__maintenanceCalls.push([route,options.method??'GET']);
      if(route==='/api/host/setup')return new Response(JSON.stringify({canBuild:true}),{status:200});
      return new Response(JSON.stringify({error:'Synthetic maintenance refusal'}),{status:409});
    }`);
    const visibleMaintenance = `[...document.querySelectorAll('.ds-status-bar [data-status-item]:not([hidden])')].map(item=>item.textContent)`;
    const maintenance = await evaluate(`(() => {
      document.xrbStatusBar.set('update', {needed:true});
      document.xrbStatusBar.set('restart', {needed:true, reason:'Panel code changed'});
      document.querySelector('[data-status-menu="more"]').click();
      const menu = document.querySelector('.ds-status-more-menu');
      const items = [...menu.querySelectorAll('[role=menuitem]:not([hidden])')];
      const result = { inline: ${visibleMaintenance}, more: menu.hidden ? [] : items.map(item => item.textContent) };
      items.find(item => item.textContent === 'Restart')?.click();
      return result;
    })()`);
    assert.deepEqual(maintenance, { inline: ['Update'], more: ['Rebuild', 'Restart'] });
    await until(evaluate,`document.querySelector('[data-toast-id="panel-restart-failed"]')?.textContent.includes('Synthetic maintenance refusal')&&!document.querySelector('dialog[open]')`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-toast-id="panel-restart-failed"] button')].map(b=>b.getAttribute('aria-label')||b.textContent.trim())`), ['Restart', 'Dismiss']);
    const nextMaintenance = await evaluate(`(() => {
      document.querySelector('[data-toast-id="panel-restart-failed"] button[aria-label="Dismiss"]').click();
      document.xrbStatusBar.set('restart', {needed:false});
      const visible = ${visibleMaintenance};
      document.querySelector('[data-status-menu="more"]').click();
      return visible;
    })()`);
    assert.deepEqual(nextMaintenance, ['Update'], 'with no stale host to ask for, only Update shows inline');
    await until(evaluate,`!!document.querySelector('[data-status-more="rebuildAll"]')`);
    await evaluate(`document.querySelector('[data-status-more="rebuildAll"]').click()`);
    await until(evaluate,`document.querySelector('body > [data-ds-rebuild-dialog]')?.open&&document.querySelector('body > [data-ds-rebuild-dialog] [data-ds-rebuild-title]').textContent==='Rebuild failed'`);
    assert.deepEqual(await evaluate(`window.__maintenanceCalls.filter(([route,method])=>!(method==='GET'&&['/api/panel','/api/host','/api/update/available','/api/navigation','/api/run/state'].includes(route)))`),[['/api/restart','POST'],['/api/host/setup','GET'],['/api/host/rebuild','POST']],'gallery status bar uses the shared explicit maintenance flow');
    assert.equal(await evaluate(`document.querySelector('iframe[data-fixture="install-dependencies"]').contentDocument.querySelector('[data-desktop-setup]').open`),true,'the fixture stays isolated from shell maintenance');
    await evaluate(`document.querySelector('body > [data-ds-rebuild-dialog] [data-ds-rebuild-close]').click();window.fetch=window.__originalFetch`);
    assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[],'maintenance validation never reached the backend');
    await evaluate(`document.querySelector('#panel-menu-button').click();document.querySelector('#panel-home').click()`);
    await until(evaluate,`location.pathname==='/'&&!!document.querySelector('#design-system-open')`);
    assert.equal(await evaluate(`document.querySelector('#design-system-open').previousElementSibling.dataset.navigation`),'calibration','Apps round-trip keeps the Dev entry directly after Cameras');
  });
  assert.equal(f.panel.panel.jobs.list().length,0);
  await assert.rejects(fs.stat(f.workspace),{code:'ENOENT'});
});

test('the gallery status bar shows Update or a read-only progress label, never a failure action', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await fixture(t, true);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    const samples = `document.querySelectorAll('.design-status-bar footer')`;
    await navigate(`${f.url}design?page=status-bar`, `${samples}.length >= 7`);
    assert.deepEqual(await evaluate(`[...${samples}].map(bar=>[...bar.querySelectorAll('[data-status-item]:not([hidden]),[data-status-working]:not([hidden]),[data-status-reloading]:not([hidden])')].map(e=>[e.textContent.trim(), e.tagName]))`),
      [[['Update', 'BUTTON']], [['Rebuilding', 'SPAN']], [], [], [], [['Restarting', 'SPAN']], [['Updating', 'SPAN']]]);
    assert.equal(await evaluate(`!!document.querySelector('[data-status-item="build-failed"]')`), false);
    if (process.env.XRB_STATUS_RULE_PROOF && process.env.XRB_TEST_ROOT) {
      const image = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, `${process.env.XRB_STATUS_RULE_PROOF}.png`), Buffer.from(image.data, 'base64'));
    }
  });
});

test('the Dependencies fixture draws every state on the normal page background with simulated-only actions', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate,send})=>{
    for(const state of ['missing','libraries-ready','partial','installing','ready','complete','failed','restart','blocked','connection']){
      await openFixture('install-dependencies',`state=${state}`,navigate,f.url);
      assert.equal(await evaluate(`document.querySelector('[data-desktop-setup]').open`),true,state);
      assert.equal(await evaluate(`(()=>{const dialog=document.querySelector('[data-desktop-setup]'),message=document.querySelector('#desktop-setup-message'),reference=document.querySelector('[data-ds-rebuild-message]'),icon=dialog.querySelector('.ds-progress-status-icon'),a=getComputedStyle(message),b=getComputedStyle(reference),size=icon.querySelector('svg').getBoundingClientRect();return ['fontFamily','fontSize','fontWeight','lineHeight','color'].every(key=>a[key]===b[key])&&!message.classList.contains('ds-help')&&icon.getAttribute('aria-hidden')==='true'&&size.width===28&&size.height===28&&dialog.getAttribute('aria-describedby')===message.id;})()`),true,'setup shares progress description typography and a decorative full-size icon');
      assert.equal(await evaluate(`[...document.body.children].every(node=>node.tagName==='DIALOG'||node.tagName==='SCRIPT'||node.id==='case-error'||node.matches('.ds-scrollbar-layer'))`),true,'background contains no sample app or header');
      if(state==='partial')assert.equal(await evaluate(`document.querySelector('[data-desktop-install=toolchain]').textContent`),'Repair');
      if(state==='blocked')assert.match(await evaluate(`document.querySelector('[data-desktop-error]').textContent`),/access permissions/);
      if(state==='connection')await until(evaluate,`document.querySelector('[data-desktop-error]').textContent==='Connection lost. Refresh to reconnect.'`);
    }
    await openFixture('install-dependencies','state=missing',navigate,f.url);
    await evaluate(`document.querySelector('[data-desktop-install="native-deps"]').click()`);
    await until(evaluate,`!!document.querySelector('[data-desktop-step="native-deps"] .state.ok')`);
    await evaluate(`document.querySelector('[data-desktop-refresh]').click()`);
    assert.equal(await evaluate(`document.querySelector('[data-desktop-refresh]').getAttribute('aria-label')`),'Checking...');
    await until(evaluate,`document.querySelector('[data-desktop-refresh]').getAttribute('aria-label')==='Refresh'`);
    assert.equal(await evaluate(`new Promise(resolve=>{const request=new XMLHttpRequest();request.open('GET','/api/host/setup');request.onload=()=>resolve(false);request.onerror=()=>resolve(true);request.send();})`),true,'the fixture CSP blocks real API requests independently of the fetch mock');
    for(const theme of ['light','dark'])for(const width of [1280,900]){
      await evaluate(`window.xrbTheme?.set?.('${theme}');document.documentElement.dataset.theme='${theme}'`);
      await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
      assert.equal(await evaluate(`(()=>{const dialog=document.querySelector('[data-desktop-setup]');return document.documentElement.scrollWidth<=innerWidth+1&&dialog.scrollWidth<=dialog.clientWidth+1&&getComputedStyle(dialog,'::backdrop').backgroundColor==='rgba(0, 0, 0, 0)';})()`),true,`${theme}/${width}`);
    }
  });
  assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[],'fixture APIs are simulated');
  assert.equal(f.panel.panel.jobs.list().length,0);
});

test('Modals pages open each of the panel\'s dialogs with the code the app runs, without any request', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    for(const [state,title,field] of [['confirmation','Rebuild needed',true],['danger','Delete package?',true],['question','New section',false],['address','Publish 1.2.0 version?',true],['message','Already live',true]] as const){
      await openFixture('dialogs',`state=${state}`,navigate,f.url);
      assert.deepEqual(await evaluate(`[document.querySelector('#ask').open,document.querySelector('#ask-title').textContent,document.querySelector('#ask-field').hidden]`),[true,title,field],state);
    }
    await openFixture('dialogs','state=message',navigate,f.url);
    assert.equal(await evaluate(`!!document.querySelector('#ask-close [data-app-icon] svg, #ask-close svg')`),true,'a close-only message draws its close icon');
    await openFixture('dialogs','state=error',navigate,f.url);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('dialog[open] h3')].map(e=>e.textContent)`),['Update needs attention']);
    assert.match(await evaluate(`document.querySelector('[data-error-details]').textContent`),/Core:[\s\S]*Workspace:[\s\S]*Pending:/);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-ds-error-dialog] button:not([hidden])')].map(e=>e.getAttribute('aria-label')||e.textContent)`),['Close','Copy error details','Close','Retry']);
    await openFixture('dialogs','state=loading',navigate,f.url);
    assert.deepEqual(await evaluate(`[document.querySelector('.ds-loading-card h3').textContent,document.querySelector('.ds-loading-card p').textContent]`),['Preparing workspace (3/4)','Compile the host and selected plugins.']);
    for(const [state,title,icon] of [['progress','Installing','running'],['success','Installed','done'],['failure','Install failed','failed']] as const){
      await openFixture('dialogs',`state=${state}`,navigate,f.url);
      assert.deepEqual(await evaluate(`[document.querySelector('[data-ds-rebuild-dialog]').open,document.querySelector('[data-ds-rebuild-title]').textContent,document.querySelector('[data-ds-rebuild-status]').dataset.state]`),[true,title,icon],state);
    }
    for(const [state,dialog,title] of [['extension','.ask','Stop the running app?'],['session-closed','.ds-progress-dialog','Session closed'],['agents-key','[data-agents-key-dialog]','Add key'],['agents-key-replace','[data-agents-key-dialog]','Replace “SHOWROOM_AI”'],['preset-save','.ds-preset-save','Save preset'],['widget-items','.debug-widget-items-dialog','Hands widget']] as const){
      await openFixture('dialogs',`state=${state}`,navigate,f.url);
      await until(evaluate,`!!document.querySelector('dialog[open]${dialog}')`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('dialog[open]')].map(d=>d.querySelector('h2,h3')?.textContent)`),[title],state);

    }
    await navigate(`${f.url}design?page=debug-test`,frameReady);
    const sample=(name:string)=>`document.querySelector('iframe[title="Debug test: ${name}"]')?.contentDocument`;
    // The run's own state is the status dot on the window's corner; badges are left to the preparation list.
    for (const [name,heading,dot,badges] of [['Blocked before its first step','Open the installed headset app and check that it still draws with Wi-Fi off','Blocked',[]],['Observation','Open from library','Waiting for you',[]]] as const) {
      const doc=sample(name); await until(evaluate,`!!${doc}?.querySelector('dialog[open]')`);
      assert.equal(await evaluate(`${doc}.querySelector('.ds-dialog-title').textContent`),heading);
      assert.equal(await evaluate(`${doc}.querySelector('dialog .ds-dialog-header .run-dot')?.getAttribute('aria-label')`),dot);
      assert.deepEqual(await evaluate(`Array.from(${doc}.querySelectorAll('dialog .state'),b=>[b.textContent,b.classList.contains('busy')])`),badges);
    }
    const blocked=sample('Blocked before its first step');
    await evaluate(`Array.from(${blocked}.querySelectorAll('button')).find(b=>b.textContent==='Try again').click()`);
    await until(evaluate,`${blocked}.querySelector('.ds-dialog-instruction')?.textContent==='Can you see the app and your hands?'`);
    await evaluate(`Array.from(${blocked}.querySelectorAll('dialog button')).find(b=>b.textContent==='Yes').click()`);
    await until(evaluate,`!${blocked}.querySelector('dialog[open]')`);
    await openFixture('dialogs','state=icon-studio',navigate,f.url);
    assert.deepEqual(await evaluate(`[document.querySelector('#studio').open,document.querySelector('#studio-title').textContent,document.querySelector('#studio-pick').hidden,document.querySelector('#studio-take').hidden]`),[true,'Upload image',false,true],'the studio opens in its upload mode');
  });
  assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[],'the fixture sends nothing');
});

test('Plugin icon specimens use shared sizing, tint and disabled treatment', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000}, async t => {
  const f = await fixture(t,true);
  await withBrowser(async ({ navigate,evaluate,send }) => {
    await send('Emulation.setDeviceMetricsOverride',{width:840,height:850,deviceScaleFactor:1,mobile:false});
    await openFixture('plugin-card','state=icons',navigate,f.url);
    await until(evaluate,`document.querySelectorAll('[data-specimen]').length===12`);
    const measured = await evaluate(`(async () => {
      await document.fonts.ready;
      document.documentElement.dataset.theme='dark';
      return [...document.querySelectorAll('[data-specimen]')].map(e=>{
        const well=e.querySelector('.plugin-symbol'), ink=well.firstElementChild, svg=ink.querySelector('svg');
        return [e.dataset.specimen,svg?.dataset.pluginArtwork ?? ink.textContent,svg?.getBoundingClientRect().width ?? parseFloat(getComputedStyle(ink).fontSize),getComputedStyle(well).opacity,getComputedStyle(ink).filter];
      });
    })()`);
    assert.deepEqual(measured.map((row: string[])=>row[1]),['👋','sunglasses','monitor','visor','cloud','globe','joystick','🧩','🤖','〽️','cloud','★']);
    assert.ok(measured.every((row: unknown[])=>row[2]===24));
    assert.equal(new Set(measured.filter((row: string[])=>row[0]!=='AI').map((row: string[])=>row[4])).size,1);
    assert.equal(measured[10][3],'0.45');
    if (process.env.XRB_ICON_PROOF && process.env.XRB_TEST_ROOT) {
      for (const [zoom, dpr, label] of [[1,1,'100'],[1.5,1,'150'],[1,4,'4x']] as const) {
        await send('Emulation.setDeviceMetricsOverride',{width:840,height:850,deviceScaleFactor:dpr,mobile:false});
        await evaluate(`document.documentElement.style.zoom=${zoom}`);
        const sample = await evaluate(`(() => {
          const box=e=>e.getBoundingClientRect(), grid=document.querySelector('[data-plugin-artwork-specimen]'), r=box(grid);
          const view = grid.querySelector('[data-specimen=Display]');
          return {clip:{x:r.x,y:r.y,width:r.width,height:r.height,scale:1},
            sizes:[...view.querySelectorAll('svg')].map(e=>[box(e).width,box(e).height]),
            antenna:[...view.querySelectorAll('svg')].map(e=>Number(e.querySelector('path').getAttribute('stroke-width')) * box(e).width/64)};
        })()`);
        assert.deepEqual(sample.sizes,[[24*zoom,24*zoom],[38*zoom,38*zoom]]);
        assert.ok(sample.antenna.every((w:number)=>w >= 1.5 * zoom));
        const image = await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:sample.clip});
        await fs.writeFile(path.join(process.env.XRB_TEST_ROOT,`plugin-icons-107-${label}.png`),Buffer.from(image.data,'base64'));
      }
    }
  });
});

test('Data tables use smaller body text while dates and row actions fit', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000}, async t => {
  const f = await fixture(t, true);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const query = 'table[aria-label="This PC saved keys"]';
    await openFixture('plugin-card','state=ai-keys',navigate,f.url);
    await until(evaluate, `!!document.querySelector('${query} .ds-help')`);
    for (const width of [700,325]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      const sample = await evaluate(`(async () => {
        await document.fonts.ready;
        const table=document.querySelector('${query}'), row=table.tBodies[0].rows[0];
        const cells=[...row.cells], h=[...row.querySelectorAll('.ds-help')].find(e=>e.textContent.startsWith('Last tested'));
        const lines=element=>{const r=document.createRange();r.selectNodeContents(element);return r.getClientRects().length;};
        const center=e=>{const r=e.getBoundingClientRect();return r.top+r.height/2;};
        const lineDepth=element=>Math.round(element.getBoundingClientRect().height/parseFloat(getComputedStyle(element).lineHeight));
        return { body:cells.map(e=>getComputedStyle(e).fontSize), head:getComputedStyle(table.querySelector('thead th')).fontSize,
          help:getComputedStyle(h).fontSize, fits:cells.every(e=>e.scrollWidth<=e.clientWidth), date:lines(cells[2]), notes:lineDepth(h), keyNameLines:(()=>{const r=document.createRange();const name=cells[0].firstChild;r.selectNodeContents(name);return r.getClientRects().length;})(),
          centers:[...row.querySelectorAll('input[role=switch],button[aria-label^=Actions]')].map(e=>Math.abs(center(e)-center(e.closest('td')))) };
      })()`);
      assert.deepEqual(sample.body, Array(7).fill('13.6px'));
      assert.equal(sample.head, '12.48px');
      assert.equal(sample.help, '11.52px');
      assert.ok(sample.fits);
      assert.equal(sample.keyNameLines, 1, 'a saved key name stays on one line at every width');
      assert.ok(sample.centers.length === 2 && sample.centers.every((value: number)=>value <= 1), JSON.stringify(sample));
      if (width === 700) assert.deepEqual([sample.date, sample.notes], [1, 1]);
      t.diagnostic(`${width}px: date ${sample.date} line(s), last tested ${sample.notes} line(s)`);
    }
  });
});

test('Searchable Select keeps focus, groups and the checked option while it filters', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000}, async t => {
  const f = await fixture(t,true);
  await withBrowser(async ({navigate,evaluate,send})=>{
    await send('Emulation.setDeviceMetricsOverride',{width:1000,height:740,deviceScaleFactor:1,mobile:false});
    await navigate(`${f.url}design?page=select`,frameReady);
    const list = `document.querySelector('.dropdown-list')`, button=`document.querySelector('[name=sample-search-model] + button')`, search=`${list}.querySelector('[role=combobox]')`;
    const key = async (key:string, code:number) => {
      await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key,code:key,windowsVirtualKeyCode:code});
      await send('Input.dispatchKeyEvent',{type:'keyUp',key,code:key,windowsVirtualKeyCode:code});
    };
    const type = (value:string) => evaluate(`(()=>{const e=${search};e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    const place = () => evaluate(`(()=>{const menu=${list}.getBoundingClientRect(), anchor=${button}.getBoundingClientRect();return [menu.width,menu.bottom<=anchor.top]})()`);
    const content = () => evaluate(`(()=>{const l=${list};return [[...l.querySelectorAll('.ds-option-group')].map(e=>e.textContent),[...l.querySelectorAll('[role=option]')].map(e=>e.textContent),l.querySelector('[role=status]').textContent]})()`);
    await evaluate(`${button}.focus()`);
    await key('ArrowDown',40);
    assert.equal(await evaluate(`document.activeElement===${search}`),true);
    assert.equal(await evaluate(`${list}.querySelector('[aria-selected=true]').textContent`),'Nova.2-Pro');
    assert.equal(await evaluate(`(()=>{const e=${list}.querySelector('[aria-selected=true]'),s=getComputedStyle(e,'::after');return s.content!=='none' && s.borderBottomWidth!=='0px';})()`),true);
    const initialPlace=await place();
    assert.equal(await evaluate(`(()=>{const l=${list},r=l.querySelector('[role=listbox]'),top=${search}.getBoundingClientRect().top;r.scrollTop=70;return r.scrollHeight>r.clientHeight && r.scrollTop>0 && top===${search}.getBoundingClientRect().top;})()`),true);
    await type('pRO 2_nOvA');
    assert.deepEqual(await content(),[['Nova'],['Nova.2-Pro'],'1 result']);
    assert.deepEqual(await place(),initialPlace,'filtering retains popup width and side');
    await type('vision_AURORA');
    assert.deepEqual(await content(),[['Aurora'],['Aurora_Vision'],'1 result']);
    await type('nova');
    await key('ArrowDown',40);
    assert.equal(await evaluate(`document.getElementById(${search}.getAttribute('aria-activedescendant')).textContent`),'Nova.2-Pro');
    await key('ArrowUp',38);
    await key('Enter',13);
    assert.equal(await evaluate(`${button}.textContent`),'Nova 1');
    await evaluate(`${button}.click()`);
    await type('no-name');
    assert.deepEqual(await content(),[[],[],'No models found']);
    assert.equal(await evaluate(`${list}.querySelector('.ds-dropdown-empty').textContent`),'No models found');
    await key('Escape',27);
    assert.equal(await evaluate(`${search}.value`),'');
    assert.equal(await evaluate(`${list}.querySelector('[role=option]').textContent`),'Provider default');
    await key('Escape',27);
    assert.equal(await evaluate(`!${list} && document.activeElement===${button}`),true);
    await evaluate(`${button}.click()`);
    await type('vega');
    await key('Tab',9);
    assert.equal(await evaluate(`!${list}`),true);
    await evaluate(`${button}.click()`);
    assert.equal(await evaluate(`${search}.value`),'');
    await key('Escape',27);
    await evaluate(`document.querySelector('[name=sample-search-short] + button').click()`);
    assert.equal(await evaluate(`!!${list}.querySelector('[role=combobox]')`),false);
  });
});

test('Select gallery popups reserve space only for scrolling and keep the search inset', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000}, async t => {
  const f = await fixture(t,true);
  await withBrowser(async ({ navigate,evaluate,send }) => {
    const measurements: Array<{ gap:number; pad:number; top:number; search:boolean; clear:boolean; over:boolean; rails:number; left:number; right:number; offset:number; focused:boolean }> = [];
    for (const zoom of [1,1.5]) {
      await send('Emulation.setDeviceMetricsOverride',{width:Math.floor(1300/zoom),height:Math.floor(1000/zoom),deviceScaleFactor:zoom,mobile:false});
      await navigate(`${f.url}design?page=select`,frameReady);
      const button = (name:string) => `document.querySelector('[name=${name}] + button')`;
      for (const kind of ['short','search','plain','multi','pill']) {
        const name = kind === 'short' ? 'sample-search-short' : kind === 'search' ? 'sample-search-model' : `sample-scroll-${kind}`;
        await evaluate(`(async()=>{${button(name)}.scrollIntoView({block:'center'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));${button(name)}.click()})()`);
        const list = `document.querySelector('.dropdown-list')`;
        const measure = async (label:string) => {
          await evaluate(`(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})()`);
          const layout = await evaluate(`(()=>{
            const l=${list}, s=l.querySelector('.ds-dropdown-search'), r=l.querySelector('.ds-dropdown-results')??l;
            const e=r.querySelector('[role=option],.ds-dropdown-empty'), a=r.querySelector('[aria-selected=true]')??e;
            const rail=[...document.querySelectorAll('.ds-scrollbar-y:not([hidden])')].find(x=>x.getAttribute('aria-controls')===r.id);
            const rect=x=>x.getBoundingClientRect(), box=rect(r), row=rect(e), br=rect(l), n=(x,key)=>parseFloat(getComputedStyle(x)[key])||0;
            return {gap:rail?rect(rail).left-rect(a).right:0,pad:n(l,'paddingLeft'),top:s?box.top-rect(s).bottom:0,search:!!s,
              clear:!!s?.querySelector('.ds-search-close').getClientRects().length,over:r.scrollHeight>r.clientHeight,rails:rail?1:0,
              left:row.left-br.left,right:br.right-row.right,offset:rail?box.right-rect(rail).right:0,focused:document.activeElement===s?.querySelector('input')};
          })()`);
          measurements.push(layout);
          if (process.env.XRB_DROPDOWN_PROOF && process.env.XRB_TEST_ROOT) {
            const image = await send('Page.captureScreenshot',{format:'png',fromSurface:true});
            await fs.writeFile(path.join(process.env.XRB_TEST_ROOT,`${process.env.XRB_DROPDOWN_PROOF}-${label}-${zoom*100}.png`),Buffer.from(image.data,'base64'));
          }
          return layout;
        };
        const first = await measure(kind);
        if (kind === 'search') {
          const input = `${list}.querySelector('input')`, type = (text:string) => evaluate(`(()=>{const e=${input};e.value=${JSON.stringify(text)};e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
          await type('nova'); const typed = await measure('search-text');
          await type('nothing-matches'); const empty = await measure('search-empty-results');
          assert.equal(await evaluate(`${list}.querySelector('.ds-dropdown-empty').textContent`),'No models found');
          await evaluate(`${list}.querySelector('.ds-search-close').click()`);
          const cleared = await measure('search-cleared');
          assert.equal(await evaluate(`${input}.value`),'');
          t.diagnostic(JSON.stringify({ zoom,first,typed,empty,cleared }));
        }
        await evaluate(`document.body.click()`);
      }
    }
    for (const row of measurements) {
      if (row.over) assert.ok(row.rails === 1 && row.gap > 1 && row.offset > 0, JSON.stringify(row));
      else assert.ok(row.rails === 0 && Math.abs(row.left-row.right) < .1, JSON.stringify(row));
      if (row.search) assert.ok(row.focused && row.top >= row.pad, JSON.stringify(row));
    }
    assert.deepEqual(measurements.filter(row=>row.search).map(row=>row.clear),[false,true,true,false,false,true,true,false]);
    await send('Emulation.setDeviceMetricsOverride',{width:1000,height:320,deviceScaleFactor:1,mobile:false});
    await navigate(`${f.url}design?page=menu`,frameReady);
    await evaluate(`(async()=>{const anchor=document.querySelector('[aria-label="Many actions"]');anchor.scrollIntoView({block:'center'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));anchor.click()})()`);
    const pop = `document.querySelector('[aria-label="Scrolling actions"]:not([hidden])')`;
    const bar = `document.querySelector('.ds-scrollbar-y[aria-controls="'+${pop}.id+'"]')`;
    await until(evaluate,`!!${pop}?.hasAttribute('data-ds-menu-scroll')`);
    assert.ok(await evaluate(`${bar}.getBoundingClientRect().left-${pop}.firstElementChild.getBoundingClientRect().right >= 3`));
    await evaluate(`${bar}.dispatchEvent(new PointerEvent('pointerdown',{button:-1,bubbles:true}))`);
    assert.equal(await evaluate(`!!${pop}`),true,'the menu tracks its own scrollbar as inside the popup');
  });
});

test('the focused dropdown search uses the same hairline as sidebar search', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 30000}, async t => {
  const f = await fixture(t,true);
  await withBrowser(async ({ navigate,evaluate,send }) => {
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:850,deviceScaleFactor:1,mobile:false});
    await navigate(`${f.url}design?page=select`,frameReady);
    await evaluate(`document.querySelector('#design-nav [aria-label="Search"]').click()`);
    await until(evaluate,`!!document.querySelector('#design-nav .ds-search-bar')`);
    await evaluate(`document.querySelector('[name=sample-search-model] + button').click()`);
    const lines = await evaluate(`(()=>{
      const a=document.querySelector('#design-nav .ds-search-bar'),b=document.querySelector('.ds-dropdown-search');
      const size=e=>{const s=getComputedStyle(e);return [s.borderBottomColor,s.borderBottomWidth,s.borderBottomStyle];};
      return {focused:b.contains(document.activeElement), sidebar:size(a), dropdown:size(b)};
    })()`);
    if (process.env.XRB_SEARCH_HAIRLINE_PROOF && process.env.XRB_TEST_ROOT) {
      const image = await send('Page.captureScreenshot',{format:'png'});
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT,`${process.env.XRB_SEARCH_HAIRLINE_PROOF}-search-lines.png`),Buffer.from(image.data,'base64'));
    }
    assert.equal(lines.focused,true);
    assert.deepEqual(lines.dropdown,lines.sidebar);
    assert.deepEqual(lines.dropdown.slice(1),['1px','solid']);
  });
});

test('floating dropdown thumbs reach both ends even over panel chrome', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 45000}, async t => {
  const f = await fixture(t,true);
  await withBrowser(async ({ navigate,evaluate,send }) => {
    await send('Emulation.setDeviceMetricsOverride',{width:1000,height:650,deviceScaleFactor:1,mobile:false});
    const proof: Array<{chrome:string;kind:string;start:number;end:number;cap:boolean}> = [];
    for (const chrome of ['status','console','clear']) for (const kind of ['plain','search']) {
      await navigate(`${f.url}design?page=select`,frameReady);
      await evaluate(`(()=>{
        document.body.style.minHeight='200vh';
        const owner=document.querySelector('[name=${kind==='plain'?'sample-scroll-plain':'sample-search-model'}]').closest('.dropdown');
        owner.style.cssText='position:fixed;left:380px;width:300px;top:80px;z-index:10';
        if('${chrome}'==='console') {const console=document.createElement('div');console.className='ds-console';console.style.cssText='display:block;position:fixed;bottom:30px;left:0;right:0;height:120px';document.body.append(console);}
        if('${chrome}'!=='clear') owner.style.top=innerHeight-266-owner.offsetHeight+'px';
        owner.querySelector('.dropdown-btn').click();
      })()`);
      const area = `(document.querySelector('.ds-dropdown-results')??document.querySelector('.dropdown-list'))`;
      const thumb = `document.querySelector('.ds-scrollbar-y[aria-controls="'+${area}.id+'"] .ds-scrollbar-thumb')`;
      await until(evaluate,`!!${thumb}`);
      const snap = async (side:string) => {
        const gap = await evaluate(`(async()=>{const r=${area}; r.scrollTop=${side==='start'?0:`r.scrollHeight`};
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const box=r.getBoundingClientRect(),th=${thumb}.getBoundingClientRect();return ${side==='start'?'th.top-box.top-r.clientTop':'box.top+r.clientTop+r.clientHeight-th.bottom'};})()`);
        if (process.env.XRB_SCROLL_CAP_PROOF && process.env.XRB_TEST_ROOT) {
          const png=await send('Page.captureScreenshot',{format:'png'});
          await fs.writeFile(path.join(process.env.XRB_TEST_ROOT,`${process.env.XRB_SCROLL_CAP_PROOF}-${chrome}-${kind}-${side}.png`),Buffer.from(png.data,'base64'));
        }
        return gap;
      };
      proof.push({chrome,kind,start:await snap('start'),end:await snap('end'),cap:await evaluate(`(()=>{const main=document.scrollingElement,bar=document.querySelector('.ds-scrollbar-y[aria-controls="'+main.id+'"]');const chrome=document.querySelector('${chrome==='console'?'.ds-console:not([hidden])':'.ds-status-bar'}');return !!bar && !!chrome && bar.getBoundingClientRect().bottom<=chrome.getBoundingClientRect().top;})()`)});
    }
    for (const sample of proof) {
      t.diagnostic(JSON.stringify(sample));
      assert.ok(Math.abs(sample.start - sample.end) < .1, JSON.stringify(sample));
      assert.equal(sample.cap,true,'document scrollbars still stay above chrome');
    }
  });
});

test('the previous Build lock and App AI off use identical EmptyState paint', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 30000}, async t => {
  const f = await fixture(t,true);
  await withBrowser(async ({ navigate,evaluate,send }) => {
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:850,deviceScaleFactor:1,mobile:false});
    await navigate(`${f.url}design?page=empty`,frameReady);
    const geometry = await evaluate(`(async()=>{await document.fonts.ready;return [...document.querySelectorAll('[data-empty-reference] p')].map(e=>{const s=getComputedStyle(e);return [e.className,e.getBoundingClientRect().height,s.padding,s.font,s.color,s.textAlign,s.justifyContent,s.borderStyle];})})()`);
    assert.equal(geometry.length,2);
    assert.deepEqual(geometry[0],geometry[1]);
    t.diagnostic(JSON.stringify(geometry[0]));
    if (process.env.XRB_AI_CARD_PROOF && process.env.XRB_TEST_ROOT) {
      const image = await send('Page.captureScreenshot',{format:'png'});
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT,'118-build-reference-vs-ai.png'),Buffer.from(image.data,'base64'));
    }
  });
});

test('Dialog corner actions keep the close glyph equally inset as titles wrap at 100% and 150%', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000}, async t => {
  const f = await fixture(t, true);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
    for (const [state, titleSelector] of [['confirmation','h3'],['extension','h3'],['error','h3'],['icon-studio','h1'],['progress','h3'],['desktop-setup','h3']]) {
      await openFixture(state === 'desktop-setup' ? 'install-dependencies' : 'dialogs', `state=${state === 'desktop-setup' ? 'missing' : state}`, navigate, f.url);
      await until(evaluate, `!!document.querySelector('dialog[open] .ds-dialog-close')`);
      for (const zoom of [1, 1.5]) {
        const sample = await evaluate(`(async () => {
          await document.fonts.ready;
          document.documentElement.style.zoom=${zoom};
          const dialog=document.querySelector('dialog[open]'), first=dialog.querySelector('.ds-dialog-close'), title=dialog.querySelector('${titleSelector}');
          const glyph=dialog.querySelector('.ds-dialog-close[aria-label="Close"] svg path');
          const rect=e=>e.getBoundingClientRect();
          return [1,2,3].map(lines => {
            title.style.whiteSpace='pre-line';
            title.textContent=Array(lines).fill('Working on this request').join('\\n');
            const range=document.createRange(); range.selectNodeContents(title);
            // The X has round stroke caps; the path's bounding box alone excludes their radius.
            const stroke=parseFloat(getComputedStyle(glyph).strokeWidth)*glyph.getScreenCTM().a/2;
            return { top:rect(glyph).top-rect(dialog).top-stroke, right:rect(dialog).right-rect(glyph).right-stroke,
              lines:[...new Set([...range.getClientRects()].filter(r=>r.width).map(r=>r.top))].length,
              fits:[...range.getClientRects()].every(r=>r.right<=rect(first).left) };
          });
        })()`);
        assert.deepEqual(sample.map((m: {lines:number}) => m.lines), [1,2,3], `${state} at ${zoom}`);
        for (const m of sample) {
          assert.ok(Math.abs(m.top - sample[0].top) < .05 && Math.abs(m.right - sample[0].right) < .05, `${state} at ${zoom}: ${JSON.stringify(sample)}`);
          assert.ok(Math.abs(m.top-m.right) < .1, `${state} at ${zoom}: ${JSON.stringify(m)}`);
          assert.ok(m.fits, `${state} title ends before the corner actions`);
        }
        if (state === 'confirmation' && zoom === 1) assert.ok(Math.abs(sample[0].right - 24.25) < .05);
      }
    }
  });
});

test('Cloudflare permission illustration stays white, static and full-width', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000}, async t => {
  const f = await fixture(t,true);
  await withBrowser(async ({navigate,evaluate,send})=>{
    await openFixture('dialogs','state=relay-permissions',navigate,f.url);
    await until(evaluate,`!!document.querySelector('.agents-permission-picture')`);
    for (const [width,zoom,theme] of [[660,1,'dark'],[660,1,'light'],[300,1.5,'dark']] as const) {
      await send('Emulation.setDeviceMetricsOverride',{width,height:750,deviceScaleFactor:1,mobile:false});
      const sample = await evaluate(`(async () => {
        await document.fonts.ready;
        document.documentElement.dataset.theme='${theme}';document.documentElement.style.zoom=${zoom};
        const box=e=>e.getBoundingClientRect(), dialog=document.querySelector('dialog[open]'), desc=dialog.querySelector('.ds-dialog-description'), picture=desc.nextElementSibling,
          toggle=picture.querySelector('.agents-permission-switch'), copy=picture.querySelector('.agents-permission-copy'), r=box(dialog);
        return {white:getComputedStyle(picture).backgroundColor, inert:getComputedStyle(picture).pointerEvents==='none' && picture.tabIndex===-1 && !picture.querySelector('input,button,[tabindex]'),
          label:picture.getAttribute('aria-label'), full:box(picture).width===box(desc).width, right:box(toggle).left>=box(copy).right,
          centered:Math.abs(box(copy).top+box(copy).height/2-box(toggle).top-box(toggle).height/2)<.1,
          fits:dialog.scrollWidth<=dialog.clientWidth, clip:{x:r.x,y:r.y,width:r.width,height:r.height,scale:1}};
      })()`);
      assert.deepEqual([sample.white,sample.inert,sample.label,sample.full,sample.right,sample.centered,sample.fits],
        ['rgb(255, 255, 255)',true,'On the Cloudflare page the switch Account API Tokens Write is on',true,true,true,true]);
      if (process.env.XRB_PERMISSION_PROOF && process.env.XRB_TEST_ROOT) {
        const image=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:sample.clip});
        await fs.writeFile(path.join(process.env.XRB_TEST_ROOT,`102-permission-${theme}-${zoom*100}.png`),Buffer.from(image.data,'base64'));
      }
    }
  });
});

test('Small dialogs share their frame, text wraps, and narrow actions wrap to the right', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000}, async t => {
  const f = await fixture(t, true);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const selector = 'dialog[open].ds-dialog-small';
    const frames = ['preset-save','preset-save-overwrite','agents-key','agents-key-replace','confirmation','danger','question','rename','address','message',
      'unpublish','sign-out','extension','relay-permissions','relay-permissions-long','error','error-plain','error-restart','widget-items'];
    const expect = (query: string) => until(evaluate, query);
    async function open(state: string) { await openFixture('dialogs', `state=${state}`, navigate, f.url); await expect(`!!document.querySelector('${selector}')`); }
    const frame = `(() => {
      const dialog = document.querySelector('${selector}'), box = dialog.getBoundingClientRect(), s = getComputedStyle(dialog);
      const layout = dialog.querySelector('.ds-dialog-frame'), head = layout.querySelector('.ds-dialog-header');
      const title = head.querySelector('h3'), close = head.querySelector('button:not([hidden])'), action = layout.querySelector('.ds-dialog-actions');
      const closeBox = close.getBoundingClientRect(), titleBox = title.getBoundingClientRect();
      const buttons = action ? [...action.querySelectorAll('button:not([hidden])')].filter(button => button.getClientRects().length) : [];
      return { bounds:[box.width,s.padding], text:[getComputedStyle(title).fontSize,getComputedStyle(title).fontWeight],
        close:[box.right-closeBox.right,closeBox.top-box.top,closeBox.width,closeBox.height],
        titleInset:[titleBox.left-box.left,titleBox.top-box.top],
        bodyGap:getComputedStyle(layout).rowGap, actionGap:action ? getComputedStyle(action).columnGap : null,
        buttons:buttons.map(b=>[b.getBoundingClientRect().height,b.getBoundingClientRect().width,b.textContent]),
        wraps:dialog.scrollWidth<=dialog.clientWidth };
    })()`;
    for (const state of frames) {
      await open(state);
      await evaluate(`(async()=>{await document.fonts.ready;document.querySelector('${selector}').scrollTop=0;})()`);
      const shape = await evaluate(frame);
      assert.deepEqual(shape.bounds, [420, '20px'], state);
      assert.deepEqual(shape.text, ['20.8px', '700'], state);
      assert.deepEqual(shape.close, [15,15,28,28], state);
      assert.deepEqual(shape.titleInset, [21,21], state);
      assert.ok(shape.wraps, state);
      assert.equal(shape.bodyGap, '12px', state);
      if (shape.buttons.length) {
        assert.equal(shape.actionGap, '10px', state);
        assert.ok(shape.buttons.every(([height, width]: number[]) => height === 34 && width >= 96), state);
      }
      if (state.startsWith('relay-permissions')) {
        const info = await evaluate(`(() => {
          const d = document.querySelector('${selector}'), p = d.querySelector('.ds-dialog-description');
          const css = getComputedStyle(p), buttons = [...d.querySelectorAll('.ds-dialog-actions > button')];
          return { lines:p.getBoundingClientRect().height/parseFloat(css.lineHeight), fits:p.scrollWidth<=p.clientWidth,
            buttons:buttons.map(b=>[b.textContent,b.classList.contains('primary'),b.classList.contains('danger-solid')]) };
        })()`);
        assert.deepEqual(info.buttons, [['Cancel',false,false],['Allow',true,false]]);
        assert.ok(info.fits && info.lines >= (state.endsWith('long') ? 5 : 2), JSON.stringify(info));
      }
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 240, height: 800, deviceScaleFactor: 1, mobile: false });
    await open('relay-permissions-long');
    // The focused Cancel can scroll a tall dialog to its footer. Measure at the top as above.
    await evaluate(`(async()=>{await document.fonts.ready;document.querySelector('${selector}').scrollTop=0;})()`);
    assert.deepEqual((await evaluate(frame)).close, [15,15,28,28], 'narrow dialog keeps the same corner');
    assert.deepEqual(await evaluate(`(() => {
      const d = document.querySelector('${selector}'), [cancel, allow] = [...d.querySelectorAll('.ds-dialog-actions button')].map(b=>b.getBoundingClientRect());
      return [d.getBoundingClientRect().width,d.scrollWidth<=d.clientWidth,allow.top-cancel.bottom,allow.right-cancel.right,document.activeElement?.textContent];
    })()`), [208,true,10,0,'Cancel']);
    await evaluate(`document.querySelector('${selector} .ds-dialog-close').click()`);
    await expect(`!document.querySelector('${selector}')`);
  });
});

test('Add and Replace key show the provider link and keep its address in the tooltip only', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    const dialog = "dialog[open][data-agents-key-dialog]", url = 'https://platform.openai.com/api-keys';
    for (const [state, hasKeyPage] of [['agents-key', true], ['agents-key-replace', true], ['agents-key-no-page', false], ['agents-key-replace-no-page', false]] as const) {
      await openFixture('dialogs',`state=${state}`,navigate,f.url);
      await until(evaluate,`!!document.querySelector('${dialog}')`);
      const description = await evaluate(`(() => {
        const p = document.querySelector('${dialog} p.muted'), a = p?.querySelector('a');
        return { copy: p?.textContent, link: a ? [a.textContent, a.getAttribute('aria-label'), a.href, a.target, a.rel] : null };
      })()`);
      assert.deepEqual(description, hasKeyPage
        ? {copy:'Paste your OpenAI key below. Get a key',link:['Get a key','Get a key at OpenAI',url,'_blank','noopener noreferrer']}
        : {copy:'Paste your OpenAI key below.',link:null}, state);
      if (hasKeyPage) {
        await evaluate(`document.querySelector('${dialog} p.muted a').dispatchEvent(new PointerEvent('pointerover', {bubbles:true,pointerType:'mouse'}))`);
        await until(evaluate,`document.querySelector('${dialog} [role="tooltip"]:popover-open')?.textContent === ${JSON.stringify(url)}`);
      }
    }
  });
  assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[],'the fixture sends nothing');
});

test('the Error dialog, Preset save, Preset menu and Context menu tiles are the app\'s own views in each state, and their controls answer',{skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 90000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    const read=(expression:string)=>evaluate(expression) as Promise<any>;
    const tile=(label:string)=>`[...document.querySelectorAll('figure.design-tile')].find(figure=>figure.querySelector('figcaption').textContent==='${label}').querySelector('iframe').contentDocument`;
    const inTile=async(page:string,label:string,ready:string)=>{
      await navigate(`${f.url}design?page=${page}`,frameReady);
      await until(evaluate,`(()=>{const d=${tile(label)};return d?.documentElement?.dataset.fixtureReady==='true'&&!!(${ready.replace(/\bdoc\b/g,'d')})})()`);
    };
    const inside=(label:string,expression:string)=>read(`(d=>${expression})(${tile(label)})`);
    await inTile('error-dialog','Restart',`d.querySelector('[data-ds-error-dialog][open]')`);
    assert.deepEqual(await inside('Restart',`[d.querySelector('[data-error-retry]').hidden,d.querySelector('[data-error-restart]').hidden]`),[true,false],'Restart is offered, Retry is not');
    await inTile('error-dialog','Message only',`d.querySelector('[data-ds-error-dialog][open]')`);
    assert.deepEqual(await inside('Message only',`[d.querySelector('[data-error-block]').hidden,d.querySelector('[data-error-retry]').hidden,d.querySelector('[data-error-restart]').hidden]`),[true,true,true],'a message-only notice has no details and no recovery button');
    await read(`${tile('Message only')}.querySelector('[data-error-close]').click()`);
    assert.equal(await inside('Message only',`!!d.querySelector('[data-ds-error-dialog][open]')`),false,'Close ends the notice');

    await inTile('preset-save','New preset',`d.querySelector('dialog[open] [data-preset-save-target]')`);
    assert.deepEqual(await inside('New preset',`[d.querySelector('[data-preset-save-target]').value,d.querySelector('[data-preset-save-name-field]').hidden,d.querySelector('[data-preset-save-ok]').disabled]`),['',false,true],'New preset asks for a name and cannot save without one');
    await read(`(d=>{const n=d.querySelector('[data-preset-save-name]');n.value='Mine';n.dispatchEvent(new Event('input',{bubbles:true}));})(${tile('New preset')})`);
    assert.equal(await inside('New preset',`d.querySelector('[data-preset-save-ok]').disabled`),false,'a typed name enables Save');
    await read(`${tile('New preset')}.querySelector('[data-preset-save-ok]').click()`);
    await until(evaluate,`!${tile('New preset')}.querySelector('dialog[open]')`);
    await read(`${tile('New preset')}.querySelector('[data-presets-button]').click()`);
    await until(evaluate,`${tile('New preset')}.querySelector('.ds-preset-menu:not([hidden])')?.textContent.includes('Mine')`);
    await inTile('preset-save','Overwrite',`d.querySelector('dialog[open] [data-preset-save-target]')`);
    assert.deepEqual(await inside('Overwrite',`[d.querySelector('[data-preset-save-target]').value,d.querySelector('[data-preset-save-name-field]').hidden,d.querySelector('[data-preset-save-ok]').disabled]`),['studio',true,false],'Overwrite names the preset and asks for no name');

    await read(`${tile('Overwrite')}.querySelector('[data-preset-save-ok]').click()`);
    await until(evaluate,`!${tile('Overwrite')}.querySelector('dialog[open]')`);
    const rows=`[...d.querySelectorAll('.ds-preset-menu:not([hidden]) [data-preset-id]')].map(e=>e.dataset.presetId)`;
    await inTile('preset-menu','Open',`d.querySelector('.ds-preset-menu:not([hidden]) [data-preset-id]')`);
    assert.deepEqual(await inside('Open',rows),['default','studio','lab']);
    await read(`${tile('Open')}.querySelector('.ds-preset-menu [data-preset-id="lab"]').click()`);
    await until(evaluate,`${tile('Open')}.querySelector('.ds-preset-menu').hidden`);
    await read(`${tile('Open')}.querySelector('[data-presets-button]').click()`);
    await until(evaluate,`${tile('Open')}.querySelector('.ds-preset-menu [data-preset-id="lab"]')?.getAttribute('aria-checked')==='true'`);
    await inTile('preset-menu','Open, custom values',`d.querySelector('.ds-preset-menu:not([hidden]) [data-preset-custom]')`);
    await inTile('preset-menu','Loading',`d.querySelector('.ds-preset-menu:not([hidden]) [role="status"]')`);
    assert.equal(await inside('Loading',`d.querySelector('.ds-preset-menu:not([hidden]) [role="status"]').textContent`),'Loading presets…');
    await inTile('preset-menu','Could not load',`d.querySelector('.ds-preset-menu:not([hidden]) [data-preset-retry]')`);
    await read(`${tile('Could not load')}.querySelector('[data-preset-retry]').click()`);
    await until(evaluate,`${tile('Could not load')}.querySelectorAll('.ds-preset-menu:not([hidden]) [data-preset-id]').length===3`);

    const checklist=`[...document.querySelectorAll('figure.design-tile')].find(figure=>figure.querySelector('figcaption').textContent==='Checklist').querySelector('.design-tile-body')`;
    await navigate(`${f.url}design?page=progress-dialog`,frameReady);
    await until(evaluate,`!!${checklist}.querySelector('[data-desktop-install="native-deps"]')`);
    await read(`${checklist}.querySelector('[data-desktop-install="native-deps"]').click()`);
    await until(evaluate,`${checklist}.textContent.includes('Installing native-deps')&&[...${checklist}.querySelectorAll('[data-desktop-install]')].every(b=>b.disabled)`);

    await inTile('context-menu','Preset row, locked',`d.querySelector('.ds-preset-context:not([hidden])')`);
    assert.deepEqual(await inside('Preset row, locked',`['rename','duplicate','delete'].map(a=>d.querySelector('.ds-preset-context [data-preset-action="'+a+'"]').hidden)`),[true,false,true],'a read-only preset can only be duplicated');
    await inTile('context-menu','Preset row, delete asked',`d.querySelector('.ds-preset-context [data-confirmed]')`);
    await read(`${tile('Preset row, delete asked')}.querySelector('.ds-preset-context [data-preset-action="delete"]').click()`);
    await until(evaluate,`${tile('Preset row, delete asked')}.querySelector('.ds-preset-context').hidden&&${tile('Preset row, delete asked')}.querySelector('.ds-preset-menu').hidden`);
    await read(`${tile('Preset row, delete asked')}.querySelector('[data-presets-button]').click()`);
    await until(evaluate,`(d=>d.querySelectorAll('.ds-preset-menu:not([hidden]) [data-preset-id]').length===2&&!d.querySelector('[data-preset-id="studio"]'))(${tile('Preset row, delete asked')})`);
    await inTile('context-menu','Hands view, no choice',`d.querySelector('.ds-fullscreen-screens:not([hidden])')`);
    assert.match(await inside('Hands view, no choice',`d.querySelector('.ds-fullscreen-screens:not([hidden])').textContent`),/This browser cannot choose a display/);
  });
  assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[],'the tiles send nothing');
});

test('Prerequisites fixture registers five actual shared-view states with isolated local preview data', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  const data={label:'Local model file (archive.zip)',status:'Choose your local archive.',details:'Local details.\n\nNo data is uploaded.',fileName:'archive.zip',helpLink:{text:'Download here',url:'https://example.org/models'}};
  const fragment='#'+new URLSearchParams({fixture:JSON.stringify(data)});
  await withBrowser(async({navigate,evaluate,send})=>{
    await send('Emulation.setDeviceMetricsOverride',{width:1200,height:900,deviceScaleFactor:1,mobile:false});
    for(const theme of ['light','dark'])for(const state of ['first-start','file-chosen','installing','done','failed']){
      await navigate(`${f.url}gallery/fixtures/prerequisite-setup.html?state=${state}${fragment}`,`document.documentElement.dataset.fixtureReady==='true'`);
      await evaluate(`document.documentElement.dataset.theme='${theme}'`);
      const result=await evaluate(`(()=>{const d=document;return {label:d.querySelector('[data-setup-file-label]').textContent,fileHidden:d.querySelector('[data-setup-file]').hidden,installHidden:d.querySelector('[data-setup-install]').hidden,installDisabled:d.querySelector('[data-setup-install]').disabled,statusState:d.querySelector('.ds-progress-status-icon').dataset.state,cancelHidden:d.querySelector('[data-setup-cancel]').hidden,name:d.querySelector('[data-setup-file-name]').textContent,status:d.querySelector('[data-setup-message]').textContent}})()`);
      assert.equal(result.label,data.label);
      assert.equal(result.fileHidden,state==='done');
      if(state==='installing'){assert.equal(result.cancelHidden,true);assert.equal(result.installHidden,false);assert.equal(result.installDisabled,true);}
      if(state==='failed'){assert.equal(result.statusState,'failed');assert.equal(result.installDisabled,false);}
      if(state==='file-chosen')assert.match(result.name,/^archive\.zip · 175\.4 MB$/);
      if(state==='first-start')assert.equal(result.status,data.status);
    }
    await navigate(`${f.url}gallery/fixtures/prerequisite-setup.html?state=first-start${fragment}`,`document.documentElement.dataset.fixtureReady==='true'`);
    await evaluate(`document.querySelector('[data-setup-help]').click()`);
    assert.equal(await evaluate(`document.documentElement.dataset.simulatedHelp`),'true');
    assert.equal(await evaluate(`document.querySelector('[data-setup-help]').hasAttribute('href')`),false);
    await evaluate(`(async()=>{try{await fetch('/api/host/rebuild',{method:'POST'})}catch{}})()`);
    assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[],'fixture actions and an attempted fetch never reach the server');
    await openFixture('prerequisite-setup','state=done',navigate,f.url);
    assert.equal(await evaluate(`document.querySelector('[data-setup-file]').hidden`),true,'built-in defaults render Done too');
  });
  assert.equal(f.panel.panel.jobs.list().length,0);
  await assert.rejects(fs.stat(f.workspace),{code:'ENOENT'});
});

test('the library draws the Prerequisites frames, and a frame\'s help opens through the panel with only its declared target', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true),opened:string[]=[];
  f.panel.panel.openSetupHelp=async url=>{opened.push(url);};
  await withBrowser(async({navigate,evaluate})=>{
    await navigate(`${f.url}design?page=prerequisites`,frameReady);
    const frames=await evaluate(`[...document.querySelectorAll('iframe[data-fixture="prerequisite-setup"]')].map(frame=>new URL(frame.src).searchParams.get('state'))`) as string[];
    assert.ok(frames.length>=1,'the page frames the fixture');
    await until(evaluate,`document.querySelector('iframe[data-fixture="prerequisite-setup"]').contentDocument?.documentElement?.dataset.fixtureReady==='true'`);
    assert.equal(await evaluate(`document.querySelector('iframe[data-fixture="prerequisite-setup"]').contentDocument.querySelector('[data-setup-help]').title`),prerequisiteSetupFixture.helpLink.url);
    const before=await evaluate('location.href');
    await evaluate(`document.querySelector('iframe[data-fixture="prerequisite-setup"]').contentDocument.querySelector('[data-setup-help]').click()`);
    await until(evaluate,`document.querySelector('iframe[data-fixture="prerequisite-setup"]').contentDocument.documentElement.dataset.externalHelpOpened==='true'`);
    assert.deepEqual(opened,[prerequisiteSetupFixture.helpLink.url],'the real panel help route uses the injected opener with only the declared default target');
    assert.equal(await evaluate('location.href'),before);
    const headers={'content-type':'application/json',origin:f.url.slice(0,-1)};
    assert.equal((await fetch(`${f.url}api/hands/postprocessing/setup-help`,{method:'POST',headers,body:JSON.stringify({owner:'design:prerequisite-setup',url:'https://example.org/forged'})})).status,400);
    assert.deepEqual(opened,[prerequisiteSetupFixture.helpLink.url]);
  });
  const ordinary=await fixture(t,false);
  ordinary.panel.panel.openSetupHelp=async()=>{throw new Error('ordinary launch must not open development help');};
  assert.equal((await fetch(`${ordinary.url}api/hands/postprocessing/setup-help`,{method:'POST',headers:{'content-type':'application/json',origin:ordinary.url.slice(0,-1)},body:JSON.stringify({owner:'design:prerequisite-setup'})})).status,404);
});

test('Dependencies, Progress dialog and Prerequisites share caption spacing, log font and font faces', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate,send})=>{
    const states=['first-start','file-chosen','installing','done','failed'];
    const logStyle=`(()=>{const s=getComputedStyle(document.querySelector('pre.log'));return Object.fromEntries(['font-family','font-size','font-weight','line-height','letter-spacing','color','white-space'].map(k=>[k,s.getPropertyValue(k)]));})()`;
    const faces=`[...document.fonts].map(f=>[f.family,f.weight]).sort()`;
    for(const [width,height]of [[1280,800],[1850,2000]])for(const theme of ['light','dark']){
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      const use=async(file:string,state:string)=>{await openFixture(file,`state=${state}`,navigate,f.url);await evaluate(`document.documentElement.dataset.theme='${theme}'`);await evaluate(`document.fonts.ready`);};
      await use('install-dependencies','blocked');
      const reference=await evaluate(`(()=>{const e=document.querySelector('[data-desktop-error]'),card=document.querySelector('[data-desktop-group="toolchain"]'),buttons=e.closest('dialog').querySelector('.ds-dialog-actions'),s=getComputedStyle(e);return{above:e.getBoundingClientRect().top-card.getBoundingClientRect().bottom,below:buttons.getBoundingClientRect().top-e.getBoundingClientRect().bottom,font:[s.fontSize,s.fontWeight,s.lineHeight]}})()`) as any;
      await use('dialogs','progress');
      const log=await evaluate(logStyle),standardFaces=await evaluate(faces);
      for(const state of states){
        await use('prerequisite-setup',state);
        const actual=await evaluate(`(()=>{const line=document.querySelector('.hands-mesh-setup-label-line'),row=document.querySelector('.hands-mesh-setup-file-row'),block=document.querySelector('.ds-copy-block');return{above:line.getBoundingClientRect().top-block.getBoundingClientRect().bottom,below:row.getBoundingClientRect().top-line.getBoundingClientRect().bottom,fonts:[...line.children].map(e=>{const s=getComputedStyle(e);return[s.fontSize,s.fontWeight,s.lineHeight]}),tops:[...line.children].map(e=>e.getBoundingClientRect().top),label:document.querySelector('[data-setup-file-label]').textContent,file:document.querySelector('[data-setup-file-name]').textContent,details:document.querySelector('pre.log').textContent,state:document.querySelector('.ds-progress-status-icon').dataset.state,cancel:document.querySelector('[data-setup-cancel]').hidden,installDisabled:document.querySelector('[data-setup-install]').disabled}})()`) as any;
        if(state!=='done'){
          assert.equal(actual.above,reference.above);assert.equal(actual.below,reference.below);
          actual.fonts.forEach((font:unknown)=>assert.deepEqual(font,reference.font));
          actual.tops.forEach((top:number)=>assert.equal(top,actual.tops[0],`label, separator and link share a baseline/line box: ${width}/${theme}/${state} ${JSON.stringify(actual)}`));
        }
        assert.deepEqual(await evaluate(logStyle),log,'the shared log properties are identical');
        assert.deepEqual(await evaluate(faces),standardFaces,'the same real font faces are enrolled, not a different fallback');
        assert.equal(actual.label,prerequisiteSetupFixture.label);
        if(['first-start','file-chosen','installing','done'].includes(state))assert.equal(actual.details,prerequisiteSetupFixture.details);
        if(state==='file-chosen')assert.equal(actual.file,`${prerequisiteSetupFixture.fileName} · 175.4 MB`);
        if(state==='installing'){assert.equal(actual.state,'running');assert.equal(actual.cancel,true);assert.equal(actual.installDisabled,true);}
        if(state==='failed'){assert.equal(actual.state,'failed');assert.equal(actual.installDisabled,false);}
      }
      t.diagnostic(`${path.basename(process.env.XRB_TEST_BROWSER!)} ${width}×${height} ${theme}`);
    }
  });
});

test('Workflow card fixture draws its sections and states', {skip:!process.env.XRB_TEST_BROWSER,timeout:90000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    const open=(file:string,state:string)=>openFixture(file,`state=${state}`,navigate,f.url);
    await open('workflow-card','run');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.project-workflow-tabs [role=tab]')].map(tab=>tab.textContent.trim())`),['Run','Publish','Build']);
    await open('workflow-card','locked-run');
    assert.equal(await evaluate(`!!document.querySelector('[data-locked-by-run]')`),true,'a running app locks the card');
    await open('workflow-card','build-preparing');
    assert.equal(await evaluate(`document.querySelector('#act-package').nextElementSibling?.textContent.trim()`),'Building','a Build over out-of-date components names its step after the button');
    await open('workflow-card','publish-warning');
    assert.equal(await evaluate(`document.querySelector('.publication-result.warn .publication-result-head').textContent.trim()`),'Publisher not configured');
    await open('workflow-card','build-error');
    assert.equal(await evaluate(`document.querySelector('#act-version').getAttribute('aria-invalid')`),'true');
  });
});

test('shared messages stay the height of a small action and grow when wrapping, without changing ordinary items', {skip:!process.env.XRB_TEST_BROWSER,timeout:60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    await openFixture('workflow-card','state=run-headset-adb',navigate,f.url);
    await until(evaluate,`!!document.querySelector('[data-headset-install]')`);
    const measurements=await evaluate(`(() => {
      const sample=document.querySelector('[data-headset-setup]'); const box=document.createElement('div'); document.body.append(box);
      const rows=width=>{ box.style.width=width+'px';return ['action','notice','wrapped','ordinary'].map(mode=>{
        const row=sample.cloneNode(true),copy=row.querySelector('.item-message');
        copy.textContent=mode==='wrapped'?'An intentionally long warning message that wraps onto multiple lines on a narrow panel.':'Set up to continue.';
        if(mode!=='action')row.querySelector('button').remove();if(mode==='ordinary')copy.className='title';box.replaceChildren(row);
        const r=row.getBoundingClientRect(),line=copy.getBoundingClientRect();return [r.height,Math.abs((r.top+r.bottom-line.top-line.bottom)/2)];
      });};const result=[rows(600),rows(240)];box.style.width='600px';
      const tones=['warn','info','err','neutral'].map(tone=>{
        const row=sample.cloneNode(true);row.classList.replace('tone-warn','tone-'+tone);row.querySelector('button').remove();box.replaceChildren(row);
        const stripe=row.querySelector('.stripe'),message=row.querySelector('.item-message');
        const swatch=name=>{const el=document.createElement('span');el.style.color='var('+name+')';box.append(el);const color=getComputedStyle(el).color;el.remove();return color;};
        return [row.getBoundingClientRect().height,getComputedStyle(message).color,getComputedStyle(stripe).backgroundColor,swatch(({warn:'--ds-warning',info:'--ds-interactive',err:'--ds-error',neutral:'--ds-text-secondary'})[tone])];
      });box.remove();return {result,tones};
    })()`);
    for (const [height, text, stripe, expected] of measurements.tones) assert.deepEqual([height,text,stripe],[46,measurements.tones[0][1],expected]);
    for (const [action, notice, wrapped, ordinary] of measurements.result) {
      assert.equal(action[0],46); assert.equal(notice[0],action[0]);
      assert.ok(action[1] < .1 && notice[1] < .1 && wrapped[1] < .1);
      assert.ok(ordinary[0] < notice[0]);
    }
    assert.ok(measurements.result[1][2][0] > 46, 'the narrow wrapped row can grow');
  });
});

test('Workflow notice spacing uses the same gaps around Run and Build rows', {skip:!process.env.XRB_TEST_BROWSER,timeout:90000}, async t => {
  const f = await fixture(t, true);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    for (const [state, selector, build] of [
      ['run-headset-adb', '[data-headset-setup]', false], ['build-unpublished', '[data-package-publication-text]', true],
      ['run-headset-browser-missing', '[data-headset-problem].tone-warn', false],
    ] as const) {
      await openFixture('workflow-card', `state=${state}`, navigate, f.url);
      await until(evaluate, `!!document.querySelector(${JSON.stringify(selector)})`);
      const spacing = await evaluate(`(() => {
        const row = document.querySelector(${JSON.stringify(selector)}), card = row.closest('.project-hero'), toolbar = card.querySelector('.settings-toolbar');
        const next = ${build} ? card.querySelector('.package-history') : card;
        return [row.getBoundingClientRect().top - toolbar.getBoundingClientRect().bottom,
          next.getBoundingClientRect()[${build} ? 'top' : 'bottom'] - row.getBoundingClientRect().bottom - (${build} ? 0 : parseFloat(getComputedStyle(card).borderBottomWidth))];
      })()`);
      t.diagnostic(`${state}: ${JSON.stringify(spacing)} CSS px`);
      assert.deepEqual(spacing, [16, 16], state);
      if (process.env.XRB_NOTICE_PROOF && process.env.XRB_TEST_ROOT && state === 'run-headset-adb') {
        const clip = await evaluate(`(() => {const e=document.querySelector('.project-hero'),r=e.getBoundingClientRect();return {x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1}})()`);
        const png = await send('Page.captureScreenshot', { format:'png', captureBeyondViewport:true, clip });
        await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, `${process.env.XRB_NOTICE_PROOF}-${state}.png`), Buffer.from(png.data, 'base64'));
      }
    }
  });
});

test('Workflow gallery previews each Headset Run state without device or restart requests', {skip:!process.env.XRB_TEST_BROWSER,timeout:90000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    const states = [
      ['run-headset', null, 'Connected', 'Meta Quest 3', null, false, 'Cable'],
      ['run-headset-asleep', null, 'Asleep', 'Meta Quest 3', null, false, 'Cable'],
      ['run-headset-cable', null, 'Disconnected', 'Refresh USB connection', null, false, 'Cable'],
      ['run-headset-wifi', null, 'Disconnected', 'Plug in the Quest with a USB cable once to turn on ADB over Wi-Fi', null, false, 'WiFi'],
      ['run-headset-wifi-waiting', null, 'Disconnected', 'The Quest is not answering over Wi-Fi. Play waits for it; keep it on the same network as this PC', null, false, 'WiFi'],
      ['run-headset-adb', 'Install Android tools on this PC to use a headset.', null, null, 'Install', false, null],
      ['run-headset-adb-unavailable', 'Install Android tools on this PC to use a headset. On the Build tab, press Setup and install Android platform-tools (adb).', null, null, null, false, null],
      ['run-headset-debugging', 'Put the headset on and allow USB debugging (it shows unauthorized)', 'Disconnected', 'Refresh USB connection', null, false, 'Cable'],
      ['run-headset-multiple', 'More than one Quest is connected; unplug the ones you do not want to run on', 'Disconnected', 'Refresh USB connection', null, false, 'Cable'],
      ['run-headset-browser-missing', 'Meta Browser is not available on the selected headset', 'Connected', 'Meta Quest 3', null, false, 'Cable'],
      ['run-headset-adb-installing', 'Install Android tools on this PC to use a headset.', null, null, 'Install', true, null],
    ] as const;
    await navigate(`${f.url}design?page=workflow-card`, `document.querySelectorAll('iframe[src*="run-headset"]').length === ${states.length}`);
    for (const [state, copy, badge, hint, action, busy, connection] of states) {
      await openFixture('workflow-card',`state=${state}`,navigate,f.url);
      const shown = `(() => {
        const row = document.querySelector('[data-headset-problem]'), badge = document.querySelector('[data-headset-status]'), button = row?.querySelector('button');
        const picker = document.querySelector('#act-wifi')?.closest('.dropdown').querySelector('.ds-option-label');
        return [(row?.querySelector('.item-message') ?? row)?.textContent.trim() ?? null, badge?.textContent ?? null,
          badge?.dataset.dsTooltipTitle ?? badge?.getAttribute('title') ?? null, button?.textContent ?? null,
          button?.getAttribute('aria-busy') === 'true' && button.disabled, picker?.textContent.trim() ?? null, !!document.querySelector('#act-dev')];
      })()`;
      const want = [copy, badge, hint, action, busy, connection, !!connection];
      await until(evaluate, `JSON.stringify(${shown}) === ${JSON.stringify(JSON.stringify(want))}`).catch(async () => assert.deepEqual(await evaluate(shown), want, state));
      assert.deepEqual(await evaluate(shown), want, state);
      if (action && !busy) {
        await evaluate(`document.querySelector('[data-headset-problem] button').click()`);
        assert.equal(await evaluate(`document.documentElement.dataset.pressed`), 'installHeadsetTools');
      }
    }
    assert.deepEqual(f.apiRequests.filter(request => /\/api\/(headset|restart)/.test(request)), []);
  });
});

test('Controller map page draws the app\'s Controller tab: Left and Right tabs, one field per slot, no leader lines', {skip:!process.env.XRB_TEST_BROWSER,timeout:90000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate,send})=>{
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
    await openFixture('controller-map','state=left',navigate,f.url);
    f.apiRequests.length=0;
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-settings-section="general"] .ds-field-label')].map(field => [field.firstChild.textContent.trim(), field.querySelector('.dropdown-btn').textContent.trim()])`),
      [['Output', 'MR'], ['Input', '2 selected']], 'the sample includes the current Headset Display controls before Controller');
    const shown=`[...document.querySelectorAll('[data-controller-settings][data-controller-hand]')].filter(e=>e.getClientRects().length)`;
    const chooseHand=async(label:string)=>{
      await evaluate(`[...document.querySelectorAll('.ds-secondary-tabs [role=tab]')].find(e=>e.textContent==='${label}').click()`);
      await until(evaluate,`${shown}.map(e=>e.dataset.controllerHand).join()==='${label.toLowerCase()}'`);
    };
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-settings-section="controllers"] .ds-secondary-tabs [role=tab]')].map(e=>[e.textContent,e.getAttribute('aria-selected')])`),[['Left','true'],['Right','false']],'Left and Right are tabs, as in the app');
    assert.equal(await evaluate(`document.querySelector('.controller-side-label, .ds-controller-half .ds-section-label')`),null,'the tab names the hand; no controller header band');
    for(const hand of ['left','right']){
      if(hand==='right') await chooseHand('Right');
      const slots=await evaluate(`${shown}.flatMap(hand=>[...hand.querySelectorAll('.ds-controller-callout')]).map(c=>[c.dataset.slot,document.querySelectorAll('.ds-controller-art [data-input="'+c.dataset.slot.replace(/stick-(vertical|horizontal)$/,'stick-press')+'"]').length,!!c.querySelector('.dropdown'),c.querySelector('.dropdown-btn').disabled])`) as [string,number,boolean,boolean][];
      assert.equal(slots.length,8,hand);
      for(const [slot,elements,menu,disabled] of slots){assert.ok(slot.startsWith(`${hand}.`),slot);assert.equal(elements,1,slot);assert.equal(menu,true,slot);assert.equal(disabled,slot==='right.system',slot);}
    }
    assert.match(await evaluate(`document.querySelector('[data-slot="right.system"]').textContent`),/Reserved by the system/);
    assert.equal(await evaluate(`document.querySelector('[data-slot="right.face-lower"] .dropdown-btn').getAttribute('aria-label')`),'Right A button');
    // The approved artwork has no leader lines at any width (1a96bf1f).
    for(const width of [1150,800,620,420]){
      await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
      assert.equal(await evaluate(`document.querySelectorAll('.ds-controller-line').length`),0,`no lines at ${width}`);
      assert.equal(await evaluate(`${shown}.flatMap(hand=>[...hand.querySelectorAll('.ds-controller-art')]).length`),1,`the chosen controller at ${width}`);
    }
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
    // A resize closes an open menu, so let the page take the new size before one opens.
    await evaluate(`new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))`);
    // Menus offer only choices of the slot's kind, None first (PR #182 item 14), the app's actions under their own group.
    await evaluate(`document.querySelector('[data-slot="right.face-lower"] .dropdown-btn').click()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option], .dropdown-list .ds-option-group')].map(o=>o.classList.contains('ds-option-group')?'#'+o.textContent:o.textContent.trim())`),
      ['None','Press / drag','Grab','Step value up','Step value down','Recenter panel','#App actions','Fire','Reload']);
    await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].find(o=>o.textContent.trim()==='Reload').click()`);
    await until(evaluate,`document.querySelector('[data-slot="right.face-lower"] input')?.value==='reload'`);
    await evaluate(`document.querySelector('[data-slot="right.stick-vertical"] .dropdown-btn').click()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].map(o=>o.textContent.trim())`),['None','Step value','Panel nearer / farther','Zoom']);
    await evaluate(`document.body.click()`);
    await chooseHand('Left');
    await evaluate(`document.querySelector('.ds-controller-art [data-input="left.trigger"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
    assert.equal(await evaluate(`document.querySelector('[data-slot="left.trigger"] .dropdown-btn').getAttribute('aria-expanded')`),'true');
    await evaluate(`document.querySelector('[data-slot="left.squeeze"]').dispatchEvent(new MouseEvent('mouseover',{bubbles:true}))`);
    assert.equal(await evaluate(`document.querySelector('.ds-controller-art [data-input="left.squeeze"]').classList.contains('is-active')`),true);
    await openFixture('controller-map','state=running',navigate,f.url);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-settings-section="general"] .dropdown-btn')].map(b=>b.disabled)`),[false,false],'Output and Input stay available while the app runs');
    assert.equal(await evaluate(`[...document.querySelectorAll('.ds-controller-menu .dropdown-btn')].every(b=>b.disabled)`),true,'a running app keeps its bindings read-only');
    await openFixture('controller-map','state=warnings',navigate,f.url);
    assert.equal(await evaluate(`document.querySelector('[data-settings-section="controllers"] [role=alert]')?.textContent.includes('Invalid controller mapping store')`),true);
    assert.match(await evaluate(`document.querySelector('[data-slot="left.stick-vertical"] .dropdown-btn').textContent`),/Mixed/);
    await chooseHand('Right');
    assert.match(await evaluate(`document.querySelector('[data-slot="right.trigger"] .dropdown-btn').textContent`),/jump.*Not declared by this app/);
    assert.match(await evaluate(`document.querySelector('[data-slot="right.face-lower"] .dropdown-btn').textContent`),/Zoom.*Axis action/);
  });
  assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[],'the fixture sends nothing');
});
