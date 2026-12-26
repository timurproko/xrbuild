import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

/** Runs in the page before its scripts: holds every fetch of `held` until `releasePageData()`, counting them, and records startup errors. */
const holdFetch=(held:string)=>`(()=>{const original=fetch,pending=[];let released=false;globalThis.__bootErrors=[];addEventListener('error',e=>__bootErrors.push(e.message));addEventListener('unhandledrejection',e=>__bootErrors.push(String(e.reason)));globalThis.__heldRequests=0;globalThis.releasePageData=()=>{released=true;for(const resume of pending)resume();};globalThis.fetch=(input,...args)=>{const url=new URL(typeof input==='string'?input:input.url,location.href);if(!released&&url.pathname===${JSON.stringify(held)}){__heldRequests++;return new Promise(resolve=>pending.push(()=>resolve(original(input,...args))));}return original(input,...args);};})();`;

// Design is not listed: its page content is a script module, which this test cannot hold the way it holds a fetch.
const pages=[['Apps','/','/api/projects'],['Plugins','/plugins/','/api/plugins/manage'],['Settings','/settings/','/api/plugins/manage'],['Hands','/hands/','/api/hands'],['Debug','/debug/','/api/debug'],['Cameras','/calibration/','/api/calibration']];
for(const [name,route,held]of pages)test(`${name} uses delayed Loading until its page content and resources are ready`,{skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 45000},async t=>{
  const root=await temporaryDirectory(t,{prefix:'page-loading'}),app=createServer({repo:REPO,workspace:root,port:await freePort()});
  app.panel.nativeProviders=async()=>({providers:[],error:null,rejected:[]});app.server.listen(app.port,'127.0.0.1');await once(app.server,'listening');
  onTeardown(t,()=>app.close());
  await withBrowser(async({evaluate,send})=>{
    await send('Page.addScriptToEvaluateOnNewDocument',{source:holdFetch(held)});
    // The normal navigate helper intentionally waits for workspace readiness; here we inspect loading itself.
    await send('Page.navigate',{url:app.url+route.replace(/^\//,'')});
    for(let i=0;i<160;i++){if(await evaluate(`(globalThis.__heldRequests??0)>0||(globalThis.__bootErrors?.length??0)>0`))break;await sleep(25);}
    assert.ok(await evaluate(`__heldRequests>0`),JSON.stringify(await evaluate(`__bootErrors`)));await sleep(430);
    assert.equal(await evaluate(`document.querySelector('[data-page-loading]').hidden`),false);
    assert.ok(await evaluate(`document.querySelectorAll('[data-page-pending][aria-busy=true]').length>0`));
    assert.ok(await evaluate(`Array.from(document.querySelector('.ds-app-bar').children).filter(node=>!node.classList.contains('ds-brand')).every(node=>getComputedStyle(node).visibility==='hidden')`),'only title/menu remain visible during loading');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.ds-brand')).visibility`),'visible');
    assert.equal(await evaluate(`document.querySelector('.ds-brand button').disabled`),false);
    await evaluate(`releasePageData()`);
    let ready=false;for(let i=0;i<160;i++){if(await evaluate(`document.querySelector('[data-page-loading]').hidden&&!document.querySelector('[data-page-pending]')`)){ready=true;break;}await sleep(25);}
    assert.equal(ready,true,`${name} clears Loading after readiness, not a fixed display timeout`);
    assert.equal(await evaluate(`document.readyState`),'complete');assert.equal(await evaluate(`document.body.hasAttribute('data-page-shell-pending')`),false);assert.equal(app.panel.jobs.list().length,0);assert.equal(app.panel.runner.busy,false);
  });
});

// Intent, the owner's ask: while Loading shows, the page shows no scrollbar; nothing a person can see scrolls then.
test('While Loading shows the page has no scrollbar, though its hidden content is taller than the window, and the scrollbar returns with the page',{skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 45000},async t=>{
  const root=await temporaryDirectory(t,{prefix:'page-loading'}),app=createServer({repo:REPO,workspace:root,port:await freePort()});
  app.panel.nativeProviders=async()=>({providers:[],error:null,rejected:[]});app.server.listen(app.port,'127.0.0.1');await once(app.server,'listening');
  onTeardown(t,()=>app.close());
  await withBrowser(async({evaluate,send})=>{
    const until=async(expression:string)=>{for(let i=0;i<240;i++){if(await evaluate(expression))return;await sleep(25);}assert.fail(expression);};
    await send('Page.addScriptToEvaluateOnNewDocument',{source:holdFetch('/api/hands')});
    // Hands lays out its whole page before its data arrives; in a window shorter than that page it scrolls both while it
    // loads and once it shows.
    await send('Emulation.setDeviceMetricsOverride',{width:1000,height:360,deviceScaleFactor:1,mobile:false});
    await send('Page.navigate',{url:app.url+'hands/'});
    // The scrollbars are drawn by then: their first pass marks the document.
    await until(`(globalThis.__heldRequests??0)>0&&document.querySelector('[data-page-loading]')?.hidden===false&&document.documentElement.classList.contains('ds-overlay-scrollbars')`);
    const shown=`(()=>{const page=document.scrollingElement;return{loading:!document.querySelector('[data-page-loading]').hidden,scrolls:page.scrollHeight>page.clientHeight+1,pageBars:[...document.querySelectorAll('.ds-scrollbar:not([hidden])')].filter(bar=>bar.getAttribute('aria-controls')===page.id).map(bar=>bar.getAttribute('aria-label'))}})()`;
    assert.deepEqual(await evaluate(shown),{loading:true,scrolls:true,pageBars:[]});
    await evaluate(`releasePageData()`);
    await until(`document.querySelector('[data-page-loading]').hidden&&!document.querySelector('[data-page-pending]')&&!!document.querySelector('.ds-scrollbar:not([hidden])[aria-label="Vertical scroll page"]')`);
    assert.deepEqual(await evaluate(shown),{loading:false,scrolls:true,pageBars:['Vertical scroll page']});
  });
});
