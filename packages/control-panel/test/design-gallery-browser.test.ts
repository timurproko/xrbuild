import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {createServer} from '../src/server.ts';
import {withBrowser, sleep, until, settleLayout} from './browser-fixture.ts';
import {navigationItems} from '../ui/navigation.js';
import {prerequisiteSetupFixture} from '../ui/design-system/prerequisite-setup-fixture.js';

async function fixture(t: {after: (fn: () => Promise<void>) => void}, developerMode=false) {
  const repo=path.resolve(import.meta.dirname,'../../..'),artifacts=process.env.XRB_TEST_ROOT??path.join(repo,'.artifacts');
  await fs.mkdir(artifacts,{recursive:true});
  const root=await fs.mkdtemp(path.join(artifacts,'design-gallery-')),workspace=path.join(root,'absent');
  const reserve=http.createServer();
  await new Promise<void>(resolve=>reserve.listen(0,'127.0.0.1',resolve));
  const port=(reserve.address() as {port:number}).port;
  await new Promise<void>(resolve=>reserve.close(()=>resolve()));
  const panel=createServer({repo,workspace,port,developerMode});
  await new Promise<void>(resolve=>panel.server.listen(port,'127.0.0.1',resolve));
  const apiRequests: string[]=[];
  panel.server.on('request',req=>{if(req.url?.startsWith('/api/'))apiRequests.push(`${req.method} ${req.url}`);});
  t.after(async()=>{await panel.close();await fs.rm(root,{recursive:true,force:true});});
  return {panel,workspace,url:`http://127.0.0.1:${port}/`,apiRequests,artifacts};
}
const frameReady=`!document.querySelector('[data-page-pending]')&&(document.body?.dataset.case==='main' ? document.querySelector('#design-main')?.dataset.fixtureReady==='true' : document.querySelector('#preview')?.contentDocument?.documentElement?.dataset.fixtureReady==='true')`;
// Read-only shell requests: navigation discovery, the running app, the status bar's Restart/Rebuild/Update polling and
// the console's jobs, run log, activity history and live events.
const SHELL_READS=['GET /api/navigation','GET /api/update/available','GET /api/run/state','GET /api/panel','GET /api/host','GET /api/jobs','GET /api/run','GET /api/activity','GET /api/events'];
const frameState=(group:string,state:string)=>`${frameReady}&&document.body.dataset.case==='${group}'&&document.querySelector('#preview')?.contentWindow.location.pathname==='/design-system/${group}.html'&&new URL(document.querySelector('#preview').contentWindow.location.href).searchParams.get('state')==='${state}'&&(!window.__previousPreview||document.querySelector('#preview').contentDocument!==window.__previousPreview)`;
const palette=`(()=>{const s=getComputedStyle(document.documentElement);return Object.fromEntries(['--bg','--surface','--surface-2','--fg','--muted','--line','--accent','--test','--ok','--warn','--rebuild','--err','--scrim','--on-accent','--log-bg','--xrb-glyph-filter','--xrb-glyph-detail-filter','--c-blue','color-scheme'].map(key=>[key,s.getPropertyValue(key).trim()]));})()`;

test('core Theme overrides System immediately, persists across routes and frames without workspace/runtime writes', {skip:!process.env.XRB_TEST_BROWSER,timeout:60000}, async t=>{
  const f=await fixture(t);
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
    const settings=`${f.url}settings?module=control-panel`;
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
      await until(evaluate,`document.activeElement===document.querySelector('#panel-appearance .dropdown-btn')`);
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
    await navigate(`${f.url}plugins`,`!!document.body && !document.body.classList.contains('workspace-pending')`);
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
    assert.equal(await evaluate(`document.querySelector('#app-preferences [name=cursor]').value`),'system');
  });
  assert.deepEqual(f.apiRequests.filter(request=>!request.startsWith('GET ')),[]);
  await assert.rejects(fs.stat(f.workspace),{code:'ENOENT'});
  assert.equal(f.panel.panel.jobs.list().length,0);
});

test('registered tool navigation discovers the full Dev menu and retains links when discovery fails', {skip:!process.env.XRB_TEST_BROWSER,timeout:60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate})=>{
    await navigate(`${f.url}design`,frameReady);
    await evaluate(`(async()=>{
      const {mountToolNavigation}=await import('/navigation.js');
      const button=document.createElement('button'),menu=document.createElement('div');menu.id='discovery-menu';
      document.body.append(button,menu);
      window.__disposeTool=mountToolNavigation(button,menu,{origin:location.origin,tools:[],current:'projects'});
    })()`);
    await until(evaluate,`!!document.querySelector('#discovery-menu [data-navigation="design-system"]')`);
    assert.equal(await evaluate(`document.querySelector('#discovery-menu [data-navigation="design-system"]').previousElementSibling.dataset.navigation`),'calibration');
    assert.equal(await evaluate(`document.querySelector('#discovery-menu').lastElementChild.dataset.navigation`),'design-system','the Dev entry ends the menu: no separator or maintenance entries follow');
    assert.equal(await evaluate(`!!document.querySelector('#discovery-menu [role=separator],#discovery-menu [data-navigation="restart"],#discovery-menu [data-navigation="rebuild"],#discovery-menu [data-navigation="update"]')`),false);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.xrb-status-bar [data-status-item]')].map(item=>item.dataset.statusItem)`),['restart','rebuild','update'],'maintenance lives in the status bar');
    await evaluate(`window.__disposeTool()`);
    assert.equal(await evaluate(`document.querySelector('#discovery-menu').children.length`),0);
    await evaluate(`(async()=>{
      const {mountToolNavigation}=await import('/navigation.js');
      const original=window.fetch;window.fetch=async()=>{throw new TypeError('Synthetic network error')};
      const button=document.createElement('button');document.body.append(button);
      window.__disposeTool=mountToolNavigation(button,document.querySelector('#discovery-menu'),{origin:location.origin,tools:[],current:'projects'});
      window.fetch=original;
    })()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#discovery-menu [data-navigation]')].map(item=>item.dataset.navigation)`),['projects','hands','plugins','settings','calibration']);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.xrb-status-bar [data-status-item]')].map(item=>item.dataset.statusItem)`),['restart','rebuild','update'],'the status bar survives failed discovery');
    await evaluate(`window.__disposeTool()`);
  });
  assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[]);
  assert.equal(f.panel.panel.jobs.list().length,0);
});

test('separate-origin gallery maintenance follows panel links rather than sending cross-origin requests', {skip:!process.env.XRB_TEST_BROWSER,timeout:60000},async t=>{
  const f=await fixture(t,true),other='http://127.0.0.1:59999';
  await withBrowser(async({navigate,evaluate})=>{
    await navigate(`${f.url}design?xrbuildPanel=${encodeURIComponent(other)}`,frameReady);
    await evaluate(`window.__maintenanceRequests=[];
      window.fetch=async(...args)=>{window.__maintenanceRequests.push(String(args[0]));throw new Error('No external request authorized');};
      document.querySelector('#panel-menu-button').click();`);
    await until(evaluate,`document.querySelector('#panel-menu').hidden===false`);
    // A separate-origin gallery never mounts the panel's status bar (it would have to poll or post across origins), and
    // the menu holds no maintenance entries: Restart, Rebuild and Update are reached on the panel itself.
    assert.equal(await evaluate(`!!document.querySelector('.xrb-status-bar')||document.body.classList.contains('xrb-has-status-bar')`),false);
    assert.equal(await evaluate(`!!document.querySelector('#panel-menu [data-navigation="restart"],#panel-menu [data-navigation="rebuild"],#panel-menu [data-navigation="update"],#panel-restart,#host-rebuild,#panel-update')`),false);
    assert.ok(await evaluate(`[...document.querySelectorAll('#panel-menu [data-navigation]')].every(item=>item.href.startsWith(${JSON.stringify(other+'/')}))`),'menu links point at the panel origin');
    assert.deepEqual(await evaluate(`window.__maintenanceRequests`),[]);
    assert.equal(await evaluate(`!!document.querySelector('body > [data-xrb-restart-dialog],body > [data-xrb-rebuild-dialog]')`),false);
  });
  assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[]);
  assert.equal(f.panel.panel.jobs.list().length,0);
});

test('Design Main collects shared primitives with interactive local-only examples', {skip:!process.env.XRB_TEST_BROWSER,timeout:60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate,send})=>{
    await navigate(`${f.url}design`,frameReady);
    await send('Page.bringToFront');
    assert.equal(await evaluate(`document.querySelector('#case').value`),'main');
    assert.equal(await evaluate(`!!document.querySelector('.component-catalog > header')`),false,'no redundant Main title or description');
    assert.equal(await evaluate(`document.querySelector('#preview').parentElement.hidden`),true,'Main has no iframe scroll context');
    assert.equal(await evaluate(`(()=>{const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);return ids.length===new Set(ids).size;})()`),true,'inline examples retain unique accessible IDs');
    const within=(body:string)=>evaluate(`(()=>{const doc=document;${body}})()`);
    assert.deepEqual(await within(`return [...doc.querySelectorAll('[data-component-section]')].map(section=>section.id)`),['typography','actions','fields','navigation','status','dialogs','layout','media']);
    for(const selector of ['.xrb-card','.xrb-help.field-error','.xrb-supporting-text','.xrb-inline-edit','.xrb-path','.xrb-glyph-detail','button.primary','button.danger','button.ghost','button:disabled','.xrb-tool-button','.xrb-icon-button','button.small','.xrb-number-control','.xrb-native-select','.dropdown[data-multi]','.dropdown[data-marks]','.xrb-switch','.xrb-toggle-pill','.xrb-range','.xrb-segmented','.xrb-swatch','.xrb-tab-toolbar','.xrb-tabs','.xrb-tab-count','.xrb-search-input','.xrb-choice-list','.state','.chip','.xrb-filter-chip','.xrb-spinner','.xrb-error-banner','.warning','.stats-dock','.metrics','.facts','.xrb-progress-status','.xrb-field-grid','.xrb-stack','.xrb-control-group','.xrb-toggle-grid','.xrb-section-divider','.xrb-key-value-list','.xrb-disclosure','.xrb-sidebar-section','.xrb-media-stage','.xrb-empty-state','.checker','.xrb-copy-block','.xrb-code-block','.console','.list','.menu','.xrb-dialog'])assert.equal(await within(`return !!doc.querySelector(${JSON.stringify(selector)})`),true,selector);
    assert.equal(await within(`const sample=getComputedStyle(doc.querySelector('#example-text'));return [...doc.querySelectorAll('#fields input:not([type=hidden]):not([type=checkbox]):not([type=range]),#fields .dropdown-btn')].filter(element=>!element.closest('.xrb-select-compact')).every(element=>{const style=getComputedStyle(element);return ['fontFamily','fontSize','fontWeight','lineHeight'].every(key=>style[key]===sample[key]);});`),true,'normal, disabled, read-only and dropdown fields share font metrics');
    assert.deepEqual(await within(`const primary=doc.querySelector('#actions .primary'),row=primary.parentElement,tool=doc.querySelector('.xrb-tool-button'),icon=tool.querySelector('[data-app-icon]').getBoundingClientRect(),label=tool.lastElementChild.getBoundingClientRect(),warning=getComputedStyle(doc.querySelector('.warning')),error=getComputedStyle(doc.querySelector('.xrb-error-banner'));return {hierarchy:[...doc.querySelectorAll('#typography > h1,#typography > h3')].map(element=>element.tagName),intrinsic:primary.getBoundingClientRect().width<row.getBoundingClientRect().width/2,noCompact:!doc.querySelector('.xrb-controls-compact'),aligned:Math.abs((icon.top+icon.bottom-label.top-label.bottom)/2)<0.1,banners:['paddingTop','paddingRight','paddingBottom','paddingLeft','fontFamily','fontSize','fontWeight','lineHeight','borderRadius'].every(key=>warning[key]===error[key])};`),{hierarchy:['H3','H1'],intrinsic:true,noCompact:true,aligned:true,banners:true});
    await within(`doc.querySelector('#example-range').focus()`);
    assert.equal(await within(`return getComputedStyle(doc.querySelector('#example-range')).outlineStyle`),'none');
    assert.deepEqual(await within(`const b=doc.querySelector('#example-compact-select').closest('.dropdown').querySelector('button'),r=b.getBoundingClientRect();return [r.height,getComputedStyle(b).fontSize,doc.querySelector('select[data-xrb-compact][disabled]').closest('.dropdown').querySelector('button').disabled]`),[28,'12.8px',true],'compact dropdown is a shared 28px enabled/disabled variant');
    await within(`doc.querySelector('#example-select').closest('.dropdown').querySelector('button').click();[...doc.querySelectorAll('[role=option]')].find(option=>option.textContent==='Second').click()`);
    assert.equal(await within(`return doc.querySelector('#example-select').value`),'Second');
    await within(`doc.querySelector('#example-number').closest('.xrb-number-control').querySelector('[data-number-step=up]').click()`);
    assert.equal(await within(`return doc.querySelector('#example-number').value`),'3');
    await within(`doc.querySelector('#example-tab-two').click()`);
    assert.equal(await within(`return doc.querySelector('#example-panel').textContent`),'Details panel');
    await within(`doc.querySelector('#example-tooltip').scrollIntoView()`);await settleLayout(evaluate);
    // Focus hints follow keyboard navigation.
    await within(`doc.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true}));doc.querySelector('#example-tooltip').focus({preventScroll:true})`);
    await until(evaluate,`!!document.querySelector('.xrb-tooltip')`);
    await within(`doc.querySelector('[data-demo-dialog=confirm]').click()`);
    assert.equal(await within(`return doc.querySelector('#example-dialog').open`),true);
    await within(`doc.querySelector('#example-dialog [data-close-dialog]').click();doc.querySelector('[data-demo-progress=running]').click()`);
    await until(evaluate,`document.querySelector('#design-main [data-xrb-rebuild-title]').textContent==='Setup complete'`);
    await within(`doc.querySelector('[data-xrb-rebuild-close]').click()`);
    await evaluate(`document.querySelector('[data-state=fields]').click()`);
    await until(evaluate,`${frameReady}&&document.querySelector('#example-select')&&document.querySelector('#design-main').dataset.state==='fields'&&scrollY>0`);
    assert.ok(await evaluate(`scrollY`)>0);
    for(const theme of ['light','dark'])for(const width of [1280,900]){
      await evaluate(`window.xrbTheme.set('${theme}')`);await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
      await until(evaluate,`document.documentElement.dataset.theme==='${theme}'&&innerWidth===${width}`);await settleLayout(evaluate);
      assert.equal(await within(`return doc.documentElement.scrollWidth<=doc.defaultView.innerWidth+1`),true,`${theme}/${width}: `+JSON.stringify(await within(`return [...doc.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,12).map(e=>({tag:e.tagName,id:e.id,cls:e.className,right:e.getBoundingClientRect().right}));`)));
      if(width===1280){await within(`doc.defaultView.scrollTo(0,0)`);await until(evaluate,`scrollY===0`);await settleLayout(evaluate);const image=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(f.artifacts,`design-main-${theme}.png`),Buffer.from(image.data,'base64'));}
    }
    assert.equal(await evaluate(`fetch('/api/navigation').then(response=>response.ok)`),true,'inline Main never replaces shell networking with a mock');
    assert.equal(await evaluate(`document.querySelector('#design-main [data-xrb-rebuild-title]').id===document.querySelector('#design-main [data-xrb-rebuild-dialog]').getAttribute('aria-labelledby')`),true,'mock progress has correctly scoped shared-dialog IDs');
  });
  assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[]);
  assert.equal(f.panel.panel.jobs.list().length,0);
});

test('field titles stay aligned with controls during validation and checkbox/color spacing is consistent', {skip:!process.env.XRB_TEST_BROWSER,timeout:60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate,send})=>{
    await navigate(`${f.url}design?case=main&state=fields`,frameReady);
    const within=(body:string)=>evaluate(`(()=>{const doc=document;${body}})()`);
    for(const theme of ['light','dark'])for(const width of [1280,900]){
      await evaluate(`window.xrbTheme.set('${theme}')`);
      await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
      await until(evaluate,`document.documentElement.dataset.theme==='${theme}'&&innerWidth===${width}`);await settleLayout(evaluate);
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

test('Design system offers dependency cases on the normal page background with simulated-only actions', {skip:!process.env.XRB_TEST_BROWSER,timeout:60000},async t=>{
  const f=await fixture(t,true);
  const navigation=await fetch(`${f.url}api/navigation`).then(response=>response.json());
  const expectedMenu=navigationItems(f.url,navigation.tools,'design-system').map(item=>item.label??'separator');
  await withBrowser(async({navigate,evaluate,send})=>{
    // Install before gallery initialization: even its first/in-flight status refresh sees coherent synthetic state.
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`if(location.pathname==='/design'){
      window.__maintenanceState={restart:false,rebuild:false};window.__maintenanceCalls=[];window.__statusReadsInFlight=0;
      window.__statusHold=new Promise(resolve=>window.__releaseStatus=()=>{resolve();window.__statusHold=null;});
      const original=window.fetch;window.fetch=async(input,options={})=>{
        const route=new URL(input,location.href).pathname,method=options.method??'GET',state=window.__maintenanceState;
        if(window.__mockMaintenance)window.__maintenanceCalls.push([route,method]);
        const reads={'/api/host':{exists:true,outdated:state.rebuild,componentsNeedRebuild:false},'/api/panel':{outdated:state.restart},'/api/update/available':{available:false},'/api/jobs':{jobs:[]},'/api/run/state':{running:false},'/api/run':{running:false,lines:[]}};
        const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
        if(method==='GET'&&Object.hasOwn(reads,route)){
          if(['/api/host','/api/panel','/api/update/available'].includes(route)){window.__statusReadsInFlight++;try{await window.__statusHold;}finally{window.__statusReadsInFlight--;}}
          return json(reads[route]);
        }
        if(window.__mockMaintenance){
          if(method==='GET'&&route==='/api/host/setup')return json({canBuild:true});
          if(method==='POST')return json({error:'Synthetic maintenance refusal'},409);
        }
        return original(input,options);
      };
    }`});
    await navigate(f.url,`!!document.querySelector('#panel-menu [data-navigation="design-system"]')`);
    assert.equal(await evaluate(`document.querySelector('#design-system-open').previousElementSibling.dataset.navigation`),'calibration');
    assert.equal(await evaluate(`document.querySelector('#panel-menu').lastElementChild.id`),'design-system-open','the Dev entry ends the menu: no separator or maintenance entries follow');
    await evaluate(`document.querySelector('#panel-menu-button').click();document.querySelector('#panel-menu [data-navigation="design-system"]').click()`);
    await until(evaluate,`location.pathname==='/design'&&document.body?.dataset.case==='main'&&${frameReady}`);
    f.apiRequests.length=0;
    assert.equal(await evaluate(`document.title`),'XR Build · Design');
    assert.equal(await evaluate(`document.querySelector('h1').textContent.trim()`),'XR Build Design');
    assert.equal(await evaluate(`location.pathname`),'/design');
    await evaluate(`document.querySelector('#case').value='install-dependencies';document.querySelector('#case').dispatchEvent(new Event('change',{bubbles:true}))`);
    await until(evaluate,`${frameState('install-dependencies','ready')}&&!!document.querySelector('#preview').contentDocument.querySelector('[data-desktop-setup]')?.open`);
    assert.equal(await evaluate(`document.querySelector('#panel-menu-button').classList.contains('xrb-product-menu')`),true);
    assert.equal(await evaluate(`!!document.querySelector('.design-toolbar label,.design-toolbar .xrb-help')`),false,'no visible Cases label or simulation subtitle');
    assert.equal(await evaluate(`document.querySelector('#case').getAttribute('aria-label')`),'Design case');
    assert.equal(await evaluate(`(()=>{const row=document.querySelector('#states [data-state="missing"]'),s=getComputedStyle(row);return s.borderTopColor==='rgba(0, 0, 0, 0)'&&s.backgroundColor==='rgba(0, 0, 0, 0)'&&s.boxShadow==='none'&&row.getBoundingClientRect().height<34;})()`),true,'sidebar choices are compact plain rows');
    await evaluate(`document.querySelector('#panel-menu-button').click()`);
    await until(evaluate,`document.querySelectorAll('#panel-menu > *').length===${expectedMenu.length}`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#panel-menu > *')].map(item=>item.getAttribute('role')==='separator'?'separator':item.textContent)`),expectedMenu);
    assert.equal(await evaluate(`document.querySelectorAll('#panel-menu [data-navigation="restart"],#panel-menu [data-navigation="rebuild"],#panel-menu [data-navigation="update"],#panel-menu .menu-dot').length`),0,'maintenance is not in the menu');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.xrb-status-bar [data-status-item]')].map(item=>item.dataset.statusItem+':'+item.textContent)`),['restart:Restart','rebuild:Rebuild','update:Update'],'the Design shell carries the shared status bar');
    assert.equal(await evaluate(`(()=>{const resolve=name=>{const sample=document.createElement('span');sample.style.color=getComputedStyle(document.documentElement).getPropertyValue(name).trim();document.body.append(sample);const value=getComputedStyle(sample).color;sample.remove();return value;};const bar=document.xrbStatusBar,colour=id=>getComputedStyle(document.querySelector('[data-status-item="'+id+'"]')).color;bar.set('restart',{needed:true,reason:'Panel code changed'});bar.set('rebuild',{needed:false});const result=colour('restart')===resolve('--warn')&&colour('rebuild')===resolve('--muted')&&document.querySelector('[data-status-item="restart"]').dataset.tooltip==='Panel code changed';bar.set('restart',{needed:false});return result;})()`),true,'idle status items stay muted while needed ones carry their status colour and reason');
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown'});
    assert.equal(await evaluate(`document.activeElement.dataset.navigation`),'projects','keyboard wraps from the last entry (Design) to the first');
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});
    assert.equal(await evaluate(`document.querySelector('#panel-menu').hidden&&document.activeElement.id==='panel-menu-button'`),true);
    assert.equal(await evaluate(`document.querySelector('#case').value`),'install-dependencies');
    assert.equal(await evaluate(`!!document.querySelector('#case[data-xrb-select]')`),true);
    assert.equal(await evaluate(`!!document.querySelector('#view,#theme,#width,#reload')`),false);
    await evaluate(`document.querySelector('#case').closest('.dropdown').querySelector('button').click()`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[role=option]')].map(option=>option.textContent)`),['Main','Prerequisite setup','Install dependencies']);
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'});
    const select=async(state:string)=>{
      await evaluate(`window.__previousPreview=new URL(document.querySelector('#preview').contentWindow.location.href).searchParams.get('state')==='${state}'?null:document.querySelector('#preview').contentDocument;document.querySelector('[data-state="${state}"]').click()`);
      await until(evaluate,frameState('install-dependencies',state));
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
    for(const [state,title] of [['installing','Installing desktop prerequisites'],['failed','Setup failed'],['restart','Restart required'],['complete','Rebuilt']]){
      await select(`progress-${state}`);
      assert.equal(await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-xrb-rebuild-title]').textContent`),title);
      if(state==='installing')assert.equal(await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-xrb-rebuild-message]').textContent`),'Install desktop build tools…');
    }
    await select('missing');
    await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-desktop-install="native-deps"]').click()`);
    await until(evaluate,`!!document.querySelector('#preview').contentDocument.querySelector('[data-desktop-step="native-deps"] .state.ok')`);
    await evaluate(`(()=>{const win=document.querySelector('#preview').contentWindow,original=win.fetch;win.fetch=async(...args)=>{if(new URL(args[0],win.location.href).pathname==='/api/host/setup')await new Promise(resolve=>win.__releaseRefresh=resolve);return original(...args);};win.__restoreRefresh=()=>win.fetch=original;win.document.querySelector('[data-desktop-refresh]').click();})()`);
    await until(evaluate,`!!document.querySelector('#preview').contentWindow.__releaseRefresh&&document.querySelector('#preview').contentDocument.querySelector('[data-desktop-refresh]').getAttribute('aria-label')==='Checking...'`);
    assert.equal(await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-desktop-refresh]').getAttribute('aria-label')`),'Checking...');
    await evaluate(`document.querySelector('#preview').contentWindow.__releaseRefresh()`);
    await until(evaluate,`document.querySelector('#preview').contentDocument.querySelector('[data-desktop-refresh]').getAttribute('aria-label')==='Refresh'`);
    await evaluate(`document.querySelector('#preview').contentWindow.__restoreRefresh()`);
    assert.equal(await evaluate(`new Promise(resolve=>{const frame=document.querySelector('#preview'),request=new frame.contentWindow.XMLHttpRequest();request.open('GET','/api/host/setup');request.onload=()=>resolve(false);request.onerror=()=>resolve(true);request.send();})`),true,'case CSP blocks real API requests independently of the fetch mock');
    for(const theme of ['light','dark']){
      await evaluate(`window.xrbTheme.set('${theme}')`);
      await until(evaluate,`document.querySelector('#preview').contentDocument.documentElement.dataset.theme==='${theme}'`);
      for(const width of [1280,900]){
        await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
        await until(evaluate,`document.documentElement.dataset.theme==='${theme}'&&document.querySelector('#preview').contentDocument.documentElement.dataset.theme==='${theme}'&&innerWidth===${width}`);await settleLayout(evaluate);
        assert.equal(await evaluate(`(()=>{const frame=document.querySelector('#preview'),doc=frame.contentDocument,dialog=doc.querySelector('[data-desktop-setup]');return document.documentElement.scrollWidth<=innerWidth+1&&dialog.scrollWidth<=dialog.clientWidth+1&&getComputedStyle(dialog,'::backdrop').backgroundColor==='rgba(0, 0, 0, 0)';})()`),true,`${theme}/${width}`);
        if(width===1280){await settleLayout(evaluate);const image=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(f.artifacts,`design-system-${theme}.png`),Buffer.from(image.data,'base64'));}
      }
    }
    assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[],'only the shell reads navigation, maintenance status and the running app; case APIs are simulated');
    // Deliberately hold the initial refresh through the preview exercises, then drain it before the controlled transition.
    await until(evaluate,`window.__statusReadsInFlight>=3`);
    await evaluate(`window.__releaseStatus()`);
    await until(evaluate,`window.__statusReadsInFlight===0`);
    await evaluate(`window.__maintenanceCalls=[];window.__mockMaintenance=true`);
    const maintenanceDiagnostics=`({items:[...document.querySelectorAll('[data-status-item]')].map(e=>({id:e.dataset.statusItem,hidden:e.hidden,needed:e.dataset.needed,disabled:e.getAttribute('aria-disabled'),reason:e.dataset.tooltip})),dialogs:[...document.querySelectorAll('body > dialog')].map(e=>({open:e.open,text:e.textContent})),requests:window.__maintenanceCalls})`;
    const clickable=(item:string)=>`(()=>{const e=document.querySelector('.xrb-status-bar [data-status-item="${item}"]');return e&&!e.hidden&&e.dataset.needed==='true'&&e.getAttribute('aria-disabled')==='false';})()`;
    // Update is synthetically not-needed; complete Rebuild-not-needed and Restart-needed as one controlled transition.
    // Future live polls read this same state, never the real missing host or a newer remote checkout.
    await evaluate(`(async()=>{Object.assign(window.__maintenanceState,{restart:true,rebuild:false});await document.xrbStatusBar.refresh();})()`);
    await until(evaluate,clickable('restart'),maintenanceDiagnostics);
    await evaluate(`document.querySelector('.xrb-status-bar [data-status-item="restart"]').click()`);
    await until(evaluate,`document.querySelector('[data-xrb-restart-dialog]')?.open&&document.querySelector('[data-xrb-restart-title]').textContent==='Restart failed'`,maintenanceDiagnostics);
    assert.equal(await evaluate(`document.querySelector('[data-xrb-restart-message]').textContent`),'Synthetic maintenance refusal');
    // Rebuild can be clicked while it is needed.
    await evaluate(`(async()=>{document.querySelector('[data-xrb-restart-close]').click();window.__maintenanceState.rebuild=true;await document.xrbStatusBar.refresh();})()`);
    await until(evaluate,clickable('rebuild'),maintenanceDiagnostics);
    await evaluate(`document.querySelector('.xrb-status-bar [data-status-item="rebuild"]').click()`);
    await until(evaluate,`document.querySelector('body > [data-xrb-rebuild-dialog]')?.open&&document.querySelector('body > [data-xrb-rebuild-dialog] [data-xrb-rebuild-title]').textContent==='Rebuild failed'`,maintenanceDiagnostics);
    assert.deepEqual(await evaluate(`window.__maintenanceCalls.filter(([route,method])=>!(method==='GET'&&['/api/panel','/api/host','/api/update/available','/api/navigation','/api/run/state','/api/jobs','/api/run'].includes(route)))`),[['/api/restart','POST'],['/api/host/setup','GET'],['/api/host/rebuild','POST']],'gallery status bar uses the shared explicit maintenance flow');
    assert.equal(await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-desktop-setup]').open`),true,'preview remains isolated from shell maintenance');
    await evaluate(`document.querySelector('body > [data-xrb-rebuild-dialog] [data-xrb-rebuild-close]').click();window.__mockMaintenance=false`);
    assert.deepEqual(f.apiRequests.filter(request=>!SHELL_READS.includes(request)),[],'maintenance validation never reached the backend');
    await evaluate(`document.querySelector('#panel-menu-button').click();document.querySelector('#panel-home').click()`);
    await until(evaluate,`location.pathname==='/'&&!!document.querySelector('#design-system-open')`);
    assert.equal(await evaluate(`document.querySelector('#design-system-open').previousElementSibling.dataset.navigation`),'calibration','Apps round-trip keeps the Dev entry directly after Cameras');
  });
  assert.equal(f.panel.panel.jobs.list().length,0);
  await assert.rejects(fs.stat(f.workspace),{code:'ENOENT'});
});

test('Prerequisite setup registers five actual shared-view states with isolated local preview data', {skip:!process.env.XRB_TEST_BROWSER,timeout:60000},async t=>{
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
        await evaluate(`window.__previousPreview=new URL(document.querySelector('#preview').contentWindow.location.href).searchParams.get('state')==='${state}'?null:document.querySelector('#preview').contentDocument;document.querySelector('#states [data-state="${state}"]').click()`);
        await until(evaluate,frameState('prerequisite-setup',state));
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
    await evaluate(`window.__previousPreview=document.querySelector('#preview').contentDocument;document.querySelector('#states [data-state="first-start"]').click()`);
    await until(evaluate,`${frameState('prerequisite-setup','first-start')}&&!document.querySelector('#preview').contentDocument.querySelector('[data-setup-help]').hidden`);
    await evaluate(`document.querySelector('#preview').contentDocument.querySelector('[data-setup-help]').click()`);
    await until(evaluate,`document.querySelector('#preview').contentDocument.documentElement.dataset.simulatedHelp==='true'`);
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

test('dialog preview hosts fill available height without clipping, dimming or duplicate modals; product backdrops remain intact', {skip:!process.env.XRB_TEST_BROWSER,timeout:60000},async t=>{
  const f=await fixture(t,true);
  await withBrowser(async({navigate,evaluate,send})=>{
    for(const [width,height]of [[1280,800],[1850,2000]])for(const theme of ['light','dark']){
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      let reference: unknown;
      for(const [group,states]of [['install-dependencies',['ready','restart','progress-installing']],['prerequisite-setup',['first-start','file-chosen','installing','done','failed']]] as const)for(const state of states){
        await navigate(`${f.url}design?case=${group}&state=${state}&geometryTheme=${theme}&geometryWidth=${width}`,frameReady);
        await evaluate(`window.xrbTheme.set('${theme}')`);
        await until(evaluate,`document.documentElement.dataset.theme==='${theme}'&&document.querySelector('#preview').contentDocument.documentElement.dataset.theme==='${theme}'`);await settleLayout(evaluate);
        const geometry=await evaluate(`(()=>{
          const frame=document.querySelector('#preview'),doc=frame.contentDocument,win=frame.contentWindow,fr=frame.getBoundingClientRect();
          const dialogs=[...doc.querySelectorAll('dialog')].filter(e=>e.checkVisibility()),dialog=dialogs[0],r=dialog.getBoundingClientRect();
          const footer=document.querySelector('.xrb-status-bar').getBoundingClientRect(),padding=parseFloat(getComputedStyle(document.querySelector('.design-layout')).paddingBottom);
          const rows=[...dialog.querySelectorAll('[data-setup-choose],[data-setup-install],[data-setup-cancel],.xrb-copy-block,[data-setup-file-label]')].filter(e=>e.checkVisibility());
          return {frame:{x:fr.x,y:fr.y,w:fr.width,h:fr.height},oneDialog:dialogs.length===1,full:r.top>=0&&r.left>=0&&r.bottom<=win.innerHeight&&r.right<=win.innerWidth,
            centred:Math.abs(r.x+r.width/2-win.innerWidth/2)<1&&Math.abs(r.y+r.height/2-win.innerHeight/2)<1,
            noClip:rows.every(e=>{const b=e.getBoundingClientRect();return b.top>=r.top&&b.bottom<=r.bottom&&b.left>=r.left&&b.right<=r.right}),
            noScroll:dialog.scrollHeight<=dialog.clientHeight&&dialog.scrollWidth<=dialog.clientWidth&&doc.documentElement.scrollHeight<=win.innerHeight,
            fillsToFooter:Math.abs(footer.top-fr.bottom-padding)<1,background:getComputedStyle(doc.body).backgroundColor===getComputedStyle(document.body).backgroundColor,
            backdrop:win.getComputedStyle(dialog,'::backdrop').backgroundColor};})()`);
        for(const key of ['oneDialog','full','centred','noClip','noScroll','fillsToFooter','background'])assert.equal(geometry[key],true,`${group}/${state}/${theme}/${width} ${key}: ${JSON.stringify(geometry)}`);
        assert.equal(geometry.backdrop,'rgba(0, 0, 0, 0)');
        if(reference)assert.deepEqual(geometry.frame,reference,'both groups use the same full-height host');else reference=geometry.frame;
      }
    }
    // The host override is not a product-dialog restyle, even on the gallery's serving document.
    await evaluate(`(async()=>{const {openSetupView}=await import('/mesh-setup-view.js');window.__productView=openSetupView({adapter:{plan:async()=>({message:'Product view',output:'Details'}),error:()=>({})}})})()`);
    await until(evaluate,`!!document.querySelector('body > dialog')?.open&&document.querySelector('body > dialog [data-setup-message]')?.textContent==='Product view'`);
    assert.notEqual(await evaluate(`getComputedStyle(document.querySelector('body > dialog'),'::backdrop').backgroundColor`),'rgba(0, 0, 0, 0)','ordinary product modal retains its scrim');
    await evaluate(`document.querySelector('body > dialog [data-setup-x]').click()`);
  });
  assert.equal(f.panel.panel.jobs.list().length,0);
});

test('approved Design caption, gaps, log font and external help match their existing references', {skip:!process.env.XRB_TEST_BROWSER,timeout:60000},async t=>{
  const f=await fixture(t,true),opened:string[]=[];
  f.panel.panel.openSetupHelp=async url=>{opened.push(url);};
  await withBrowser(async({navigate,evaluate,send})=>{
    const logStyle=`(()=>{const d=document.querySelector('#preview').contentDocument,s=d.defaultView.getComputedStyle(d.querySelector('pre.log'));return Object.fromEntries(['font-family','font-size','font-weight','line-height','letter-spacing','color','white-space'].map(k=>[k,s.getPropertyValue(k)]));})()`;
    for(const [width,height]of [[1280,800],[1850,2000]])for(const theme of ['light','dark']){
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      await navigate(`${f.url}design?case=install-dependencies&state=blocked&proof=${width}-${theme}`,frameReady);
      await evaluate(`window.xrbTheme.set('${theme}')`);
      await until(evaluate,`document.documentElement.dataset.theme==='${theme}'&&document.querySelector('#preview').contentDocument.documentElement.dataset.theme==='${theme}'`);
      await settleLayout(evaluate);
      const reference=await evaluate(`(()=>{const d=document.querySelector('#preview').contentDocument,w=d.defaultView,e=d.querySelector('[data-desktop-error]'),card=d.querySelector('[data-desktop-group="toolchain"]'),buttons=d.querySelector('.xrb-dialog-actions'),s=w.getComputedStyle(e);return{above:e.getBoundingClientRect().top-card.getBoundingClientRect().bottom,below:buttons.getBoundingClientRect().top-e.getBoundingClientRect().bottom,font:[s.fontSize,s.fontWeight,s.lineHeight]}})()`);
      await navigate(`${f.url}design?case=install-dependencies&state=progress-installing&proof=${width}-${theme}`,frameReady);
      await evaluate(`document.querySelector('#preview').contentDocument.fonts.ready`);
      const log=await evaluate(logStyle);
      const standardFaces=await evaluate(`[...document.querySelector('#preview').contentDocument.fonts].map(f=>[f.family,f.weight]).sort()`);
      for(const state of ['first-start','file-chosen','installing','done','failed']){
        await navigate(`${f.url}design?case=prerequisite-setup&state=${state}&proof=${width}-${theme}`,frameReady);
        await evaluate(`document.querySelector('#preview').contentDocument.fonts.ready`);
        const actual=await evaluate(`(()=>{const d=document.querySelector('#preview').contentDocument,w=d.defaultView,line=d.querySelector('.hands-mesh-setup-label-line'),row=d.querySelector('.hands-mesh-setup-file-row'),block=d.querySelector('.xrb-copy-block');return{above:line.getBoundingClientRect().top-block.getBoundingClientRect().bottom,below:row.getBoundingClientRect().top-line.getBoundingClientRect().bottom,fonts:[...line.children].map(e=>{const s=w.getComputedStyle(e);return[s.fontSize,s.fontWeight,s.lineHeight]}),tops:[...line.children].map(e=>e.getBoundingClientRect().top),label:d.querySelector('[data-setup-file-label]').textContent,file:d.querySelector('[data-setup-file-name]').textContent,details:d.querySelector('pre.log').textContent,state:d.querySelector('.xrb-progress-status-icon').dataset.state,cancel:d.querySelector('[data-setup-cancel]').hidden,installDisabled:d.querySelector('[data-setup-install]').disabled}})()`);
        if(state!=='done'){
          assert.equal(actual.above,reference.above);assert.equal(actual.below,reference.below);
          actual.fonts.forEach((font:unknown)=>assert.deepEqual(font,reference.font));
          actual.tops.forEach((top:number)=>assert.equal(top,actual.tops[0],'label, separator and link share a baseline/line box'));
        }
        assert.deepEqual(await evaluate(logStyle),log,'the shared log properties are identical');
        assert.deepEqual(await evaluate(`[...document.querySelector('#preview').contentDocument.fonts].map(f=>[f.family,f.weight]).sort()`),standardFaces,'the same real font faces are enrolled, not a different fallback');
        assert.equal(actual.label,prerequisiteSetupFixture.label);
        if(['first-start','file-chosen','installing','done'].includes(state))assert.equal(actual.details,prerequisiteSetupFixture.details);
        if(state==='file-chosen')assert.equal(actual.file,`${prerequisiteSetupFixture.fileName} · 175.4 MB`);
        if(state==='installing'){assert.equal(actual.state,'running');assert.equal(actual.cancel,true);assert.equal(actual.installDisabled,true);}
        if(state==='failed'){assert.equal(actual.state,'failed');assert.equal(actual.installDisabled,false);}
      }
    }
    await navigate(`${f.url}design?case=prerequisite-setup&state=first-start`,frameReady);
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
