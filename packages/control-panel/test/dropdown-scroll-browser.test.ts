import assert from 'node:assert/strict';
import {test} from 'node:test';
import http from 'node:http';
import path from 'node:path';
import {serveStatic} from '../src/http.ts';
import {withBrowser,sleep} from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const html=`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/design-system/design-system.css"><script type="module">import {enhanceSelects,installDropdowns} from '/design-system/design-system.js';enhanceSelects();installDropdowns();window.ready=true;</script></head><body><main style="padding:20px"><div style="height:600px">Settings above</div><label style="display:block;width:200px">Anti-aliasing<select id="antialias"><option>Auto</option><option>On</option><option>Off</option></select></label><div style="height:1200px">Settings below</div></main></body></html>`;
const wait=async(evaluate:(expression:string)=>Promise<any>,expression:string)=>{for(let i=0;i<100;i++){if(await evaluate(expression))return;await sleep(30);}assert.fail(expression);};
const button=`document.querySelector('#antialias').closest('.dropdown').querySelector('.dropdown-btn')`;
const frames=`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`;

// The defect: a pick returns focus to its dropdown, which scrolls a partly hidden control into view; Chrome reports that
// scroll at the next frame, so a list opened before then closed at once as if the person had scrolled.
test('a dropdown opened before an earlier page scroll is reported stays open, and a later page scroll still closes it', {skip:!process.env.XRB_TEST_BROWSER,timeout:BROWSER_STARTUP_MS + 60000},async t=>{
  const ui=path.resolve(import.meta.dirname,'../ui');
  const server=http.createServer((req,res)=>{if(req.url==='/'){res.setHeader('content-type','text/html');res.end(html);}else {try{serveStatic(res,ui,req.url!);}catch{res.writeHead(404);res.end();}}});
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));const port=(server.address() as {port:number}).port;
  t.after(async()=>{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));});
  await withBrowser(async({navigate,evaluate,send})=>{
    await send('Emulation.setDeviceMetricsOverride',{width:800,height:480,deviceScaleFactor:1,mobile:false});
    await navigate(`http://127.0.0.1:${port}/`,`!!window.ready&&!!document.querySelector('#antialias[data-ds-select]')`);
    await send('Page.bringToFront');
    // Only the control's top edge shows above the window's bottom edge.
    await evaluate(`(async()=>{scrollTo(0,${button}.getBoundingClientRect().top+scrollY-innerHeight+12);await ${frames};})()`);
    const reopened=await evaluate(`(()=>{
      const before=scrollY;${button}.click();
      [...document.querySelectorAll('.dropdown-list [role="option"]')].find(o=>o.textContent.trim()==='On').click();
      const after=scrollY;${button}.click();
      return {before,after,open:!!document.querySelector('.dropdown-list')};
    })()`);
    assert.ok(reopened.after>reopened.before,`the pick's focus return scrolls the control into view (${JSON.stringify(reopened)})`);
    assert.equal(reopened.open,true);
    await evaluate(frames);
    assert.equal(await evaluate(`!!document.querySelector('.dropdown-list')&&${button}.getAttribute('aria-expanded')`),'true','the list stays open once that scroll is reported');
    assert.equal(await evaluate(`document.querySelector('#antialias').value`),'On');

    const scrolled=await evaluate(`scrollY`);
    await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:600,y:100,deltaX:0,deltaY:120});
    await wait(evaluate,`scrollY>${scrolled}`);
    await wait(evaluate,`!document.querySelector('.dropdown-list')&&${button}.getAttribute('aria-expanded')==='false'`);
  });
});
