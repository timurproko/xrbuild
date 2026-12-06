import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 };
const until = async (evaluate: (js: string) => Promise<any>, js: string) => {
  for (let i = 0; i < 150; i++) { if (await evaluate(js)) return; await sleep(50); }
  assert.fail(js);
};

test('explicit Restart shows preparation past the old timeout, then replaces the current document', options, async t => {
  const parent = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'restart-progress-'));
  const panel = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), developerMode: true, port: await freePort() });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  t.after(async () => { await panel.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(new URL('/design', panel.url).href, `!!document.xrbStatusBar`);
    await evaluate(`window.__restartMarker=true;window.__mode='preparing';window.__advance=0;const actualNow=Date.now;Date.now=()=>actualNow()+__advance;const actualFetch=fetch;window.fetch=(url,init)=>{
      const route=new URL(url,location.href).pathname;
      if(route==='/api/restart')return Promise.resolve(Response.json({instanceId:'before',pid:1}));
      if(route==='/api/ping')return Promise.resolve(Response.json(__mode==='ready'?{app:'xrb-control-panel',instanceId:'after',pid:2}:{},{status:__mode==='ready'?200:404}));
      if(route==='/api/preparing')return Promise.resolve(Response.json({preparing:true,at:2,total:5,files:87872,step:'Copying workspace.',failed:null}));
      return actualFetch(url,init);
    };void import('/navigation.js').then(m=>m.restartPanelInPlace(location.origin));`);
    await until(evaluate, `document.querySelector('[data-xrb-restart-message]')?.textContent==='Copying workspace.'`);
    const title = await evaluate(`document.querySelector('[data-xrb-restart-title]').textContent`);
    assert.equal(title, 'Preparing workspace (2/5)');
    await evaluate(`__advance=45000`); await sleep(700);
    assert.equal(await evaluate(`document.querySelector('[data-xrb-restart-title]').textContent`), title, 'slow preparation is not failed');
    assert.equal(await evaluate(`document.querySelector('[data-xrb-restart-actions]').hidden`), true);
    await evaluate(`__mode='ready'`);
    await until(evaluate, `!window.__restartMarker && document.readyState==='complete' && !!document.xrbStatusBar`);
    assert.equal(await evaluate('location.pathname'), '/design', 'same path loaded with a fresh document');
  });
});

test('a genuinely unavailable restart shows the whole recovery message without an ellipsis', options, async t => {
  const parent = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'restart-failure-'));
  const panel = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port: await freePort() });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  t.after(async () => { await panel.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/design', panel.url).href, `!!document.xrbStatusBar`);
    await evaluate(`window.__advance=0;const actualNow=Date.now;Date.now=()=>actualNow()+__advance;const actualFetch=fetch;window.fetch=(url,init)=>{
      const route=new URL(url,location.href).pathname;
      if(route==='/api/restart')return Promise.resolve(Response.json({instanceId:'before',pid:1}));
      if(route==='/api/ping'||route==='/api/preparing')return Promise.resolve(Response.json({},{status:404}));
      return actualFetch(url,init);
    };void import('/navigation.js').then(m=>m.restartPanelInPlace(location.origin));`);
    await until(evaluate, `!!document.querySelector('[data-xrb-restart-dialog][open]')`);
    await evaluate(`__advance=31000`);
    await until(evaluate, `document.querySelector('[data-xrb-restart-title]')?.textContent==='Restart failed'`);
    const message = await evaluate(`(()=>{const p=document.querySelector('[data-xrb-restart-message]');return {text:p.textContent,display:getComputedStyle(p).display,overflow:getComputedStyle(p).overflow,visible:p.clientHeight>=p.scrollHeight}})()`);
    assert.equal(message.text, 'The panel did not return after restart. Close this dialog and choose Restart to try again.');
    assert.equal(message.display, 'block'); assert.equal(message.overflow, 'visible'); assert.equal(message.visible, true);
    assert.equal(await evaluate(`document.querySelector('[data-xrb-restart-actions]').hidden`), false);
  });
});

// A launcher refresh or relaunch outside the browser puts the preparer on the panel's port under an open page.
async function externalPreparation(t: any, name: string) {
  const { startPreparingPage } = await import('../../../tools/dev-panel/preparing.mjs');
  const parent = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, name));
  const port = await freePort(), config = { repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), developerMode: true, port };
  const listen = async () => { const panel = createServer(config); await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve)); return panel; };
  let panel: any = await listen(), preparer: any = null;
  t.after(async () => { await preparer?.close(); await panel?.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
  return {
    url: panel.url as string,
    async prepare() { await panel.close(); panel = null; preparer = await startPreparingPage({ port, ui: path.join(REPO, 'packages/control-panel/ui') }); preparer.phase(2); },
    async finish() { await preparer.close(); preparer = null; panel = await listen(); },
  };
}

test('Restart clicked while the panel is being prepared outside the browser follows the preparation, never failing', options, async t => {
  const panel = await externalPreparation(t, 'restart-external-');
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(panel.url, `!!document.xrbStatusBar && !!document.querySelector('[data-status-item="restart"]')`);
    await evaluate(`window.__staleMarker=true`);
    await panel.prepare();
    // The open page still offers Restart (as the person saw), and the person clicks it.
    await evaluate(`document.xrbStatusBar.set('restart',{needed:true,reason:'Panel code changed'});document.querySelector('[data-status-item="restart"]').click()`);
    await until(evaluate, `document.querySelector('[data-xrb-restart-title]')?.textContent==='Preparing workspace (2/5)'`);
    assert.equal(await evaluate(`document.querySelector('[data-xrb-restart-actions]').hidden`), true, 'no failure Close button');
    await sleep(600);
    assert.notEqual(await evaluate(`document.querySelector('[data-xrb-restart-title]').textContent`), 'Restart failed');
    await panel.finish();
    await until(evaluate, `!window.__staleMarker && document.readyState==='complete' && !!document.xrbStatusBar`);
    assert.equal(await evaluate(`!!document.querySelector('[data-xrb-restart-dialog][open]')`), false, 'the fresh page opens without a dialog');
  });
});

test('an open page whose server goes into preparation shows the progress by itself and lands on the fresh page', options, async t => {
  const panel = await externalPreparation(t, 'restart-stale-');
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(panel.url, `!!document.xrbStatusBar && !!document.xrbConsole`);
    await evaluate(`window.__staleMarker=true`);
    await panel.prepare();
    await until(evaluate, `document.querySelector('[data-xrb-restart-dialog][open] [data-xrb-restart-title]')?.textContent==='Preparing workspace (2/5)'`);
    assert.equal(await evaluate(`document.querySelector('[data-status-item="restart"]').getAttribute('aria-disabled')`), 'true', 'Restart is not offered while preparing');
    await panel.finish();
    await until(evaluate, `!window.__staleMarker && document.readyState==='complete' && !!document.xrbStatusBar`);
  });
});
