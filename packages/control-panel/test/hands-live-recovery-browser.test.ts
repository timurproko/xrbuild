import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { isUiModule, serveUiModule, serveVendorModule } from '../src/ui-modules.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('mounted controls follow healthy and terminal states without a page-level log', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async () => {
  const server = http.createServer((req, res) => { void (async () => {
    // Serve the controls and the UI modules they import.
    // The controls raise toasts, which are React components: the page maps React and the server serves its bundle and the .tsx sources.
    if (req.url!.startsWith('/vendor/') && await serveVendorModule(res, req.url!.slice('/vendor/'.length))) return;
    if (isUiModule(req.url!)) return serveUiModule(res, path.resolve(import.meta.dirname, '../ui'), req.url!);
    if (/^\/[\w/-]+\.js$/.test(req.url ?? '')) { res.setHeader('content-type', 'text/javascript'); res.end(await fs.readFile(new URL(`../ui${req.url}`, import.meta.url))); return; }
    res.setHeader('content-type', 'text/html'); res.end(`<script type="importmap">{"imports":{"react":"/vendor/react.js","react/jsx-runtime":"/vendor/react-jsx-runtime.js","react-dom":"/vendor/react-dom.js","react-dom/client":"/vendor/react-dom-client.js"}}</script><label><select id="hands-provider"><option value="core/fixture">Fixture</option></select></label><b id="hands-tracking-fps"></b><div id="hands-view-empty"><span></span></div><script type="module">
      import {mountHandsLiveControls} from '/features/hands/hands-live-controls.js';
      window.session={active:false,stopping:false,subscribeLifecycle(fn){window.update=fn;return()=>{}},async status(){return {supported:true,owns:false,busy:false}}};
      window.controls=mountHandsLiveControls({session,view:{profile:{}},load:async()=>({selected:{owner:'core',id:'fixture'},revision:'r',registryRevision:'g',providers:[{owner:'core',id:'fixture',available:true,transport:'native'}]})});window.ready=true;
    </script>`);
  })().catch(error => { res.statusCode = 500; res.end(error.message); }); });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      await navigate(`http://127.0.0.1:${(server.address() as any).port}`, 'window.ready');
      const diagnostic = 'Rejected confidence-range; joint 8; count 3 frames, 3 hands';
      await evaluate(`session.active=true;update({phase:'no-hands',filtered:true,diagnostic:${JSON.stringify(diagnostic)}})`);
      // Diagnostics, lifecycle lines and stop reasons are recorded by the panel for the console's Logs (activity-log tests);
      // the page keeps no log of its own.
      assert.equal(await evaluate(`!!document.querySelector('#hands-live-diagnostic, #hands-log')`), false, 'no page-level Hands log');
      await evaluate(`update({phase:'running',trackingFps:60});update({phase:'no-hands'});update({phase:'stopping'});update({phase:'stopped'})`);
      await evaluate(`update({phase:'running',trackingFps:60});session.active=false;update({phase:'failed',reason:'Persistent malformed output'})`);
      assert.equal(await evaluate(`document.querySelector('#hands-start-stop').textContent`), 'Start');
      await evaluate(`window.remote={busy:true,owns:true,phase:'failed',sessionId:'old',cleanupPending:true};session.status=async()=>remote;session.recover=async()=>{remote={busy:false,owns:true,phase:'stopped'};return remote}`);
      await sleep(1100);
      assert.equal(await evaluate(`document.querySelector('#hands-start-stop').textContent`), 'Retry cleanup');
      await evaluate(`document.querySelector('#hands-start-stop').click()`); await sleep(50);
      assert.equal(await evaluate(`document.querySelector('#hands-start-stop').textContent`), 'Start');
      await evaluate(`remote={busy:true,owns:false,phase:'running',sessionId:'foreign-live',takeoverAvailable:true};session.start=async selection=>{window.chosen=selection;session.active=true;update({phase:'running'})}`);
      await sleep(1100);
      assert.equal(await evaluate(`document.querySelector('#hands-start-stop').textContent`), 'Take over');
      assert.equal(await evaluate(`document.querySelector('#hands-start-stop').disabled`), false);
      await evaluate(`document.querySelector('#hands-start-stop').click()`); await sleep(50);
      assert.equal(await evaluate('chosen.takeoverSessionId'), 'foreign-live');
    });
  } finally { await new Promise<void>(r => server.close(() => r())); }
});
