import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Design is not listed: its page content is a script module, which this test cannot hold the way it holds a fetch.
const pages=[['Apps','/','/api/projects'],['Plugins','/plugins/','/api/plugins/manage'],['Settings','/settings/','/api/plugins/manage'],['Hands','/hands/','/api/hands'],['Debug','/debug/','/api/debug'],['Cameras','/calibration/','/api/calibration']];
for(const [name,route,held]of pages)test(`${name} uses delayed Loading until its page content and resources are ready`,{skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 45000},async t=>{
  const root=await temporaryDirectory(t,{prefix:'page-loading'}),app=createServer({repo:REPO,workspace:root,port:await freePort()});
  app.panel.nativeProviders=async()=>({providers:[],error:null,rejected:[]});app.server.listen(app.port,'127.0.0.1');await once(app.server,'listening');
  onTeardown(t,()=>app.close());
  await withBrowser(async({evaluate,send})=>{
    await send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{const original=fetch,pending=[];let released=false;globalThis.__bootErrors=[];addEventListener('error',e=>__bootErrors.push(e.message));addEventListener('unhandledrejection',e=>__bootErrors.push(String(e.reason)));globalThis.__heldRequests=0;globalThis.releasePageData=()=>{released=true;for(const resume of pending)resume();};globalThis.fetch=(input,...args)=>{const url=new URL(typeof input==='string'?input:input.url,location.href);if(!released&&url.pathname===${JSON.stringify(held)}){__heldRequests++;return new Promise(resolve=>pending.push(()=>resolve(original(input,...args))));}return original(input,...args);};})();`});
    // The normal navigate helper intentionally waits for workspace readiness; here we inspect loading itself.
    await send('Page.navigate',{url:app.url+route.replace(/^\//,'')});
    for(let i=0;i<160;i++){if(await evaluate(`(globalThis.__heldRequests??0)>0||(globalThis.__bootErrors?.length??0)>0`))break;await sleep(25);}
    assert.ok(await evaluate(`__heldRequests>0`),JSON.stringify(await evaluate(`__bootErrors`)));await sleep(430);
    assert.equal(await evaluate(`document.querySelector('[data-page-loading]').hidden`),false);
    assert.ok(await evaluate(`document.querySelectorAll('[data-page-pending][aria-busy=true]').length>0`));
    assert.ok(await evaluate(`Array.from(document.querySelector('.xrb-app-bar').children).filter(node=>!node.classList.contains('xrb-brand')).every(node=>getComputedStyle(node).visibility==='hidden')`),'only title/menu remain visible during loading');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.xrb-brand')).visibility`),'visible');
    assert.equal(await evaluate(`document.querySelector('.xrb-brand button').disabled`),false);
    await evaluate(`releasePageData()`);
    let ready=false;for(let i=0;i<160;i++){if(await evaluate(`document.querySelector('[data-page-loading]').hidden&&!document.querySelector('[data-page-pending]')`)){ready=true;break;}await sleep(25);}
    assert.equal(ready,true,`${name} clears Loading after readiness, not a fixed display timeout`);
    assert.equal(await evaluate(`document.readyState`),'complete');assert.equal(await evaluate(`document.body.hasAttribute('data-page-shell-pending')`),false);assert.equal(app.panel.jobs.list().length,0);assert.equal(app.panel.runner.busy,false);
  });
});
