import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer, type PanelServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 };
const until = async (evaluate: (js: string) => Promise<any>, js: string) => {
  for (let i = 0; i < 200; i++) { if (await evaluate(js)) return; await sleep(50); }
  assert.fail(js);
};

// A panel on its own port that the test can stop and start again on the same address.
async function stoppablePanel(t: TestContext, name: string) {
  const root = await temporaryDirectory(t, { prefix: name });
  const port = await freePort(), config = { repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), developerMode: true, port };
  const listen = async (configure?: (server: PanelServer) => void) => {
    const panel = createServer(config);
    configure?.(panel);
    await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
    return panel;
  };
  let panel: PanelServer | null = await listen();
  onTeardown(t, async () => { await panel?.close(); });
  return {
    url: panel.url, origin: new URL(panel.url).origin,
    async stop() { await panel?.close(); panel = null; },
    async start(configure?: (server: PanelServer) => void) { panel = await listen(configure); },
  };
}

const closedState = `(()=>{const d=document.querySelector('[data-ds-session-closed]');const bar=document.querySelector('.ds-status-bar');return {
  open:!!d?.open, title:d?.querySelector('h3')?.textContent, message:d?.querySelector('[data-ds-session-closed-message]')?.textContent,
  buttons:d?[...d.querySelectorAll('button')].map(b=>b.textContent):[], spinner:!!d?.querySelector('.ds-progress-spinner'), icon:!!d?.querySelector('.ds-progress-status-icon svg'),
  maintenance:[...bar.querySelectorAll('[data-status-item],[data-status-menu]')].filter(b=>!b.hidden).map(b=>b.dataset.statusItem??b.dataset.statusMenu),
  closedItem:!!bar.querySelector('[data-status-closed]'), moreUnavailable:bar.querySelector('[data-status-menu]').hidden?null:[...document.querySelectorAll('.ds-status-more-menu [role="menuitem"]')].find(i=>i.textContent.trim()==='Rebuild all')?.getAttribute('aria-disabled')}})()`;

test('button-less address-only Session closed preserves native Escape and automatic recovery', options, async t => {
  const panel = await stoppablePanel(t, 'session-closed');
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await navigate(panel.url, `!!document.xrbStatusBar && !!document.xrbConsole`);
    await evaluate(`window.__marker=true;document.xrbStatusBar.set('restart',{needed:true,reason:'Panel code changed'})`);
    await panel.stop();
    await until(evaluate, `!!document.querySelector('[data-ds-session-closed][open]')`);
    assert.deepEqual(await evaluate(closedState), {
      open: true, title: 'Session closed', message: panel.origin,
      // Item 25: the bar stays the default one, More alone (its actions unavailable), with no Session closed item.
      buttons: [], spinner: false, icon: true, maintenance: ['more'], closedItem: false, moreUnavailable: 'true',
    });
    assert.deepEqual(await evaluate(`(() => { const item = document.querySelector('[data-status-item="restart"]'); return [item.hidden, item.getAttribute('aria-disabled'), item.dataset.tooltip]; })()`),
      [false, 'true', 'The panel stopped']);
    await fs.writeFile(path.join(process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'), 'session-closed-after.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    assert.equal(await evaluate(`!!document.xrbPanelRestarting`), false, 'no restart progress');
    assert.equal(await evaluate(`document.querySelector('[data-ds-session-closed]').matches(':modal')`), true, 'the page remains dimmed by the native modal');
    assert.equal(await evaluate(`document.activeElement===document.querySelector('[data-ds-session-closed]')`), true, 'native focus handles the button-less modal');
    assert.equal(await evaluate(`(()=>{const e=new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true});document.activeElement.dispatchEvent(e);return e.defaultPrevented})()`), false, 'no custom focus trap prevents Tab');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    assert.equal(await evaluate(`!!document.querySelector('[data-ds-session-closed][open]')`), false);
    assert.equal(await evaluate(`!!document.querySelector('[data-status-closed]')`), false, 'no Session closed item in the bar');
    await panel.start();
    await until(evaluate, `!window.__marker && document.readyState==='complete' && !!document.xrbStatusBar`);
    assert.equal(await evaluate(`!!document.querySelector('[data-ds-session-closed][open]')`), false, 'the fresh page opens without the dialog');
  });
});

test('Session closed recovers to a rendered Apps page even if the replacement has slow discovery', options, async t => {
  const panel = await stoppablePanel(t, 'session-resume');
  const finish = Promise.withResolvers<void>();
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(panel.url, `!!document.xrbStatusBar && !!document.xrbConsole`);
    await evaluate(`window.__marker=true`);
    await panel.stop();
    await until(evaluate, `!!document.querySelector('[data-ds-session-closed][open]')`);
    try {
      await panel.start(({ panel: replacement }) => {
        replacement.discoveryTimeoutMs = 1000;
        replacement.discoverPluginServices = async () => {
          await finish.promise;
          return { revision: 'replacement', code: new Map(), roots: [], problem: null };
        };
      });
      const health = await fetch(new URL('/api/ping', panel.url), { signal: AbortSignal.timeout(2000) });
      assert.equal(health.status, 200);
      assert.equal((await health.json()).app, 'ds-control-panel');
      await until(evaluate, `!window.__marker && document.body && !document.body.hasAttribute('data-page-shell-pending') && performance.getEntriesByName(location.origin+'/api/plugins/discovery').length > 0`);
      assert.equal(await evaluate(`!!document.querySelector('[data-plugin-discovery]') || /checking plugins/i.test(document.body.innerText)`), false);
      assert.equal(await evaluate(`!document.querySelector('[data-ds-session-closed][open]') && !document.querySelector('#ask[open]')`), true);
    } finally { finish.resolve(); }
    await until(evaluate, `performance.getEntriesByName(location.origin+'/api/projects?afterDiscovery=1').length > 0`);
    assert.equal(await evaluate(`!!document.querySelector('[data-plugin-discovery]') || /checking plugins/i.test(document.body.innerText)`), false);
  });
});

test('failed maintenance reads do not show Session closed while the bounded ping answers', options, async t => {
  const panel = await stoppablePanel(t, 'session-hiccup');
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(panel.url, `!!document.xrbStatusBar && !!document.xrbConsole`);
    await evaluate(`window.__sessionProbes=[];const actualFetch=fetch;window.fetch=(url,init)=>{
      const route=new URL(url,location.href).pathname;
      if(route==='/api/panel')return Promise.resolve(Response.json({error:'Plugin discovery is still running'}, {status:503}));
      if(route==='/api/ping'||route==='/api/preparing')__sessionProbes.push([route, init?.signal instanceof AbortSignal]);
      return actualFetch(url,init);
    };void document.xrbStatusBar.refresh();`);
    await until(evaluate, `__sessionProbes.length>=2`);
    assert.deepEqual(await evaluate('__sessionProbes.slice(0,2)'), [['/api/ping', true], ['/api/preparing', true]]);
    await sleep(1800);
    assert.equal(await evaluate(`!!document.querySelector('[data-ds-session-closed][open]')`), false);
    assert.equal(await evaluate(`document.xrbStatusBar.sessionClosed`), false);
  });
});

test('Restart that reaches neither the panel nor a preparation shows Session closed, not a network error', options, async t => {
  const panel = await stoppablePanel(t, 'session-restart');
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(panel.url, `!!document.xrbStatusBar && !!document.xrbConsole`);
    // Hold a real maintenance snapshot to reproduce a late initial refresh on a slower runner.
    await evaluate(`window.__heldMaintenance=new Set();window.__maintenanceGate=new Promise(resolve=>window.__releaseMaintenance=resolve);
      const beforeGate=fetch;window.fetch=async(url,init)=>{
        const response=await beforeGate(url,init),route=new URL(url,location.href).pathname;
        if(['/api/panel','/api/update/available'].includes(route)){__heldMaintenance.add(route);await __maintenanceGate;}
        return response;
      };window.__lateMaintenance=document.xrbStatusBar.refresh();void 0;`);
    await until(evaluate, `__heldMaintenance.size===2`);
    // The panel is gone before the page noticed: every read fails, and nothing prepares on the address.
    // Seed, inspect and activate in one browser turn: late live reads may legitimately repaint the bar.
    const action = await evaluate(`(()=>{window.__marker=true;window.__down=true;const actualFetch=fetch;window.fetch=(url,init)=>{
      const route=new URL(url,location.href).pathname;
      if(__down&&route.startsWith('/api/'))return Promise.reject(new TypeError('Failed to fetch'));
      return actualFetch(url,init);
    };for(const id of ['update'])document.xrbStatusBar.set(id,{needed:false});document.xrbStatusBar.set('restart',{needed:true,reason:'Panel code changed'});
      const button=document.querySelector('[data-status-item="restart"]');
      const state={offered:!button.hidden,enabled:button.getAttribute('aria-disabled')!=='true'};
      if(state.offered&&state.enabled){document.querySelector('[data-status-menu="more"]').click();button.click();}
      __releaseMaintenance();return __lateMaintenance.then(()=>state);
    })()`);
    assert.deepEqual(action, { offered: true, enabled: true }, 'Restart is offered and enabled when activated');
    await until(evaluate, `!!document.querySelector('[data-ds-session-closed][open]')`);
    assert.equal(await evaluate(`document.querySelector('[data-ds-restart-title]')?.textContent==='Restart failed'`), false);
    assert.equal(await evaluate(`!!document.xrbPanelRestarting || !!document.querySelector('[data-status-reloading]:not([hidden])')`), false, 'the restart label is not showing');
    assert.deepEqual((await evaluate(closedState)).maintenance, ['more']);
    // The panel answers again: the page reloads from it by itself.
    await evaluate(`__down=false`);
    await until(evaluate, `!window.__marker && document.readyState==='complete' && !!document.xrbStatusBar`);
  });
});
