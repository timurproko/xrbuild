import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// Seven Chrome starts, each with its own startup allowance: one per module page and one for the requested Settings module.
test('every module paints its correct shell before slow APIs and remote fonts', { skip: !process.env.XRB_TEST_BROWSER, timeout: 7 * BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'navigation-paint' });
  await fs.mkdir(path.join(workspace, 'plugins/settings-fixture'), {recursive:true});
  await fs.writeFile(path.join(workspace, 'plugins/settings-fixture/xrb-plugin.json'), JSON.stringify({title:'Settings fixture',type:'input',version:'0.1.0',settings:[{key:'enabled',label:'Enabled',type:'boolean',default:false}]}));
  const reserve = http.createServer();
  await new Promise<void>(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = (reserve.address() as {port:number}).port;
  await new Promise<void>(resolve => reserve.close(() => resolve()));
  const panel = createServer({ repo: root, workspace, port, developerMode: true });
  onTeardown(t, () => panel.close());
  const listeners = panel.server.listeners('request');
  panel.server.removeAllListeners('request');
  // Held, not delayed: no API answers until the test has seen the shell, so the paint is checked against that order,
  // never against how fast the machine is.
  let held: Array<() => void> | null = null;
  const release = () => { const waiting = held ?? []; held = null; for (const serve of waiting) serve(); };
  panel.server.on('request', (req, res) => {
    const serve = () => { if (!res.destroyed) for (const listener of listeners) listener.call(panel.server, req, res); };
    if (held && req.url?.startsWith('/api/')) held.push(serve);
    else serve();
  });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(panel.server.address() as {port:number}).port}`;
  try {
    for (const [route, title, frame] of [['/', 'Apps', 'dashboard'], ['/plugins/', 'Plugins', 'plugins-manager'], ['/settings/', 'Settings', 'global-settings'], ['/hands/', 'Hands', ''], ['/calibration/', 'Cameras', ''], ['/design', 'Design', '']]) await withBrowser(async ({ send, evaluate }) => {
      await send('Network.enable');
      await send('Network.setBlockedURLs', { urls: ['*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.shellPaint=null;requestAnimationFrame(function check(){const h=document.querySelector('.ds-app-bar'),m=document.querySelector('main:not([hidden])');if(h&&m&&getComputedStyle(h).visibility==='visible'&&m.getBoundingClientRect().height){window.shellPaint={at:performance.now(),title:h.innerText,frame:m.id};}else requestAnimationFrame(check);});` });
        await evaluate('window.shellPaint=null');
        held = [];
        await send('Page.navigate', { url: origin + route });
        let paint: {at:number;title:string;frame:string} | null = null;
        for (let n=0;n<100;n++) { paint=await evaluate('window.shellPaint');if(paint)break;await sleep(50); }
        release();
        assert.ok(paint, `${route} has a visible frame while its APIs are unanswered`);
        assert.ok(paint.title.includes(title), JSON.stringify(paint));
        if (frame) assert.equal(paint.frame, frame);
    });
    await withBrowser(async ({send,navigate,evaluate}) => {
      await send('Page.addScriptToEvaluateOnNewDocument', {source:`const originalFetch=fetch;window.fetch=async(input,options)=>{if(new URL(input,location.href).pathname==='/api/plugins/manage')await new Promise(resolve=>setTimeout(resolve,700));return originalFetch(input,options);};`});
      await navigate(origin+'/settings/?module=settings-fixture', `document.querySelector('[data-settings-filter="settings-fixture"]')?.getAttribute('aria-current')==='true'`);
      assert.equal(await evaluate(`new URLSearchParams(location.search).get('module')`),'settings-fixture','a faster provider scan cannot discard the requested module');
    });
  } finally {
    release();
  }
});
