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
  for (let i = 0; i < 200; i++) { if (await evaluate(js)) return; await sleep(50); }
  assert.fail(js);
};

// A panel on its own port that the test can stop and start again on the same address.
async function stoppablePanel(t: any, name: string) {
  const parent = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, name));
  const port = await freePort(), config = { repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), developerMode: true, port };
  const listen = async () => { const panel = createServer(config); await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve)); return panel; };
  let panel: any = await listen();
  t.after(async () => { await panel?.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
  return {
    url: panel.url as string, origin: new URL(panel.url).origin,
    async stop() { await panel.close(); panel = null; },
    async start() { panel = await listen(); },
  };
}

const closedState = `(()=>{const d=document.querySelector('[data-xrb-session-closed]');const bar=document.querySelector('.xrb-status-bar');return {
  open:!!d?.open, title:d?.querySelector('h3')?.textContent, message:d?.querySelector('[data-xrb-session-closed-message]')?.textContent,
  buttons:d?[...d.querySelectorAll('button')].map(b=>b.textContent):[], spinner:!!d?.querySelector('.xrb-progress-spinner'), icon:!!d?.querySelector('.xrb-progress-status-icon svg'),
  maintenance:[...bar.querySelectorAll('[data-status-item],[data-status-menu]')].filter(b=>!b.hidden).map(b=>b.dataset.statusItem??b.dataset.statusMenu),
  closedItem:!bar.querySelector('[data-status-closed]').hidden}})()`;

test('button-less address-only Session closed preserves native Escape and automatic recovery', options, async t => {
  const panel = await stoppablePanel(t, 'session-closed-');
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await navigate(panel.url, `!!document.xrbStatusBar && !!document.xrbConsole`);
    await evaluate(`window.__marker=true;document.xrbStatusBar.set('restart',{needed:true,reason:'Panel code changed'})`);
    await panel.stop();
    await until(evaluate, `!!document.querySelector('[data-xrb-session-closed][open]')`);
    assert.deepEqual(await evaluate(closedState), {
      open: true, title: 'Session closed', message: panel.origin,
      buttons: [], spinner: false, icon: true, maintenance: [], closedItem: true,
    });
    await fs.writeFile(path.join(process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'), 'session-closed-after.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    assert.equal(await evaluate(`!!document.querySelector('[data-xrb-restart-dialog][open]')`), false, 'no restart progress');
    assert.equal(await evaluate(`document.querySelector('[data-xrb-session-closed]').matches(':modal')`), true, 'the page remains dimmed by the native modal');
    assert.equal(await evaluate(`document.activeElement===document.querySelector('[data-xrb-session-closed]')`), true, 'native focus handles the button-less modal');
    assert.equal(await evaluate(`(()=>{const e=new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true});document.activeElement.dispatchEvent(e);return e.defaultPrevented})()`), false, 'no custom focus trap prevents Tab');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    assert.equal(await evaluate(`!!document.querySelector('[data-xrb-session-closed][open]')`), false);
    assert.equal(await evaluate(`document.querySelector('[data-status-closed]').textContent`), 'Session closed');
    await evaluate(`document.querySelector('[data-status-closed]').click()`);
    assert.equal(await evaluate(`!!document.querySelector('[data-xrb-session-closed][open]')`), true, 'the item reopens the dialog');
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await panel.start();
    await until(evaluate, `!window.__marker && document.readyState==='complete' && !!document.xrbStatusBar`);
    assert.equal(await evaluate(`!!document.querySelector('[data-xrb-session-closed][open]')`), false, 'the fresh page opens without the dialog');
  });
});

test('one failed status read that the confirming read answers shows no Session closed', options, async t => {
  const panel = await stoppablePanel(t, 'session-hiccup-');
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(panel.url, `!!document.xrbStatusBar && !!document.xrbConsole`);
    await evaluate(`window.__panelReads=0;const actualFetch=fetch;window.fetch=(url,init)=>{
      const route=new URL(url,location.href).pathname;
      if(route==='/api/panel'&&++__panelReads<=2)return Promise.reject(new TypeError('Failed to fetch'));
      return actualFetch(url,init);
    };void document.xrbStatusBar.refresh();`);
    await until(evaluate, `__panelReads>=3`);
    await sleep(500);
    assert.equal(await evaluate(`!!document.querySelector('[data-xrb-session-closed][open]')`), false);
    assert.equal(await evaluate(`document.xrbStatusBar.sessionClosed`), false);
  });
});

test('Restart that reaches neither the panel nor a preparation shows Session closed, not a network error', options, async t => {
  const panel = await stoppablePanel(t, 'session-restart-');
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(panel.url, `!!document.xrbStatusBar && !!document.xrbConsole`);
    // Hold a real maintenance snapshot to reproduce a late initial refresh on a slower runner.
    await evaluate(`window.__heldMaintenance=new Set();window.__maintenanceGate=new Promise(resolve=>window.__releaseMaintenance=resolve);
      const beforeGate=fetch;window.fetch=async(url,init)=>{
        const response=await beforeGate(url,init),route=new URL(url,location.href).pathname;
        if(['/api/panel','/api/host','/api/update/available'].includes(route)){__heldMaintenance.add(route);await __maintenanceGate;}
        return response;
      };window.__lateMaintenance=document.xrbStatusBar.refresh();void 0;`);
    await until(evaluate, `__heldMaintenance.size===3`);
    // The panel is gone before the page noticed: every read fails, and nothing prepares on the address.
    // Seed, inspect and activate in one browser turn: late live reads may legitimately repaint the bar.
    const action = await evaluate(`(()=>{window.__marker=true;window.__down=true;const actualFetch=fetch;window.fetch=(url,init)=>{
      const route=new URL(url,location.href).pathname;
      if(__down&&route.startsWith('/api/'))return Promise.reject(new TypeError('Failed to fetch'));
      return actualFetch(url,init);
    };for(const id of ['rebuild','update'])document.xrbStatusBar.set(id,{needed:false});document.xrbStatusBar.set('restart',{needed:true,reason:'Panel code changed'});
      const button=document.querySelector('[data-status-item="restart"]');
      const state={offered:!button.hidden,enabled:button.getAttribute('aria-disabled')!=='true'};
      if(state.offered&&state.enabled)button.click();
      __releaseMaintenance();return __lateMaintenance.then(()=>state);
    })()`);
    assert.deepEqual(action, { offered: true, enabled: true }, 'Restart is offered and enabled when activated');
    await until(evaluate, `!!document.querySelector('[data-xrb-session-closed][open]')`);
    assert.equal(await evaluate(`document.querySelector('[data-xrb-restart-title]')?.textContent==='Restart failed'`), false);
    assert.equal(await evaluate(`!!document.querySelector('[data-xrb-restart-dialog][open]')`), false, 'the restart progress closed');
    assert.equal(await evaluate(`!!document.xrbPanelRestarting`), false);
    assert.deepEqual((await evaluate(closedState)).maintenance, []);
    // The panel answers again: the page reloads from it by itself.
    await evaluate(`__down=false`);
    await until(evaluate, `!window.__marker && document.readyState==='complete' && !!document.xrbStatusBar`);
  });
});
