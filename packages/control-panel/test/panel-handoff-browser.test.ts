import assert from 'node:assert/strict';
import { once } from 'node:events';
import path from 'node:path';
import fs from 'node:fs/promises';
import { test, type TestContext } from 'node:test';
import { createHandoffSupervisor } from '../src/panel-handoff.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { APP_RUNTIME_SOURCE, copyAppRuntime } from '../src/app-runtime.ts';
import { RESTARTING_LABEL } from '../ui/features/shell/panel-away.js';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 };

async function stageBrowserCore(core: string, root: string): Promise<void> {
  const runtime = path.join(core, APP_RUNTIME_SOURCE);
  await fs.mkdir(path.dirname(runtime), { recursive: true });
  await copyAppRuntime(REPO, root, runtime);
}

test('approved warm handoff keeps the Apps document and reconnects its event stream once', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'handoff-browser' });
  const local = process.env.LOCALAPPDATA; process.env.LOCALAPPDATA = root; onTeardown(t, () => { if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local; });
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const core = path.join(root, 'core');
  await stageBrowserCore(core, root);
  const supervisor = createHandoffSupervisor({ port, repo: core, workspace: path.join(root, 'workspace'), projects: path.join(root, 'workspace') });
  onTeardown(t, () => supervisor.close());
  await supervisor.start();
  await withBrowser(async ({ send, navigate, evaluate }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      const Original = window.EventSource; window.__streamOpens = 0;
      window.EventSource = class extends Original { constructor(...args) { super(...args); if (new URL(args[0], location.href).pathname === '/api/events') this.addEventListener('open', () => window.__streamOpens++); } };
    })();` });
    await navigate(origin, `typeof document.xrbPanelResume === 'function' && !!document.xrbStatusBar`);
    await evaluate(`new Promise((resolve, reject) => { const end=Date.now()+8000; const check=()=>window.__streamOpens ? resolve() : Date.now()>end ? reject(Error('event stream did not open')) : setTimeout(check, 20); check(); })`);
    const before = await evaluate(`({ opens: window.__streamOpens })`);
    await evaluate(`window.__handoffMarker = true; window.__sawLabel = false; window.__sawDialog = false;
      const resume = document.xrbPanelResume;
      document.xrbPanelResume = async () => { const work = resume(); await new Promise(resolve => { window.__releaseResume = resolve; }); try { return await work; } finally { window.__resumeFinished = true; } };
      const observer = new MutationObserver(() => { const label=document.querySelector('[data-status-reloading]'); if(label && !label.hidden) window.__sawLabel=true; if(document.querySelector('dialog[open]')) window.__sawDialog=true; });
      observer.observe(document.body, {subtree:true,attributes:true,childList:true});
      window.__handoff = import('/features/shell/navigation.js').then(m => m.restartPanelInPlace(location.origin)); window.__handoff.then(result => { window.__handoffResult = result; }); 'started';`);
    await evaluate(`new Promise((resolve, reject) => { const end=Date.now()+15000; const check=()=>window.__releaseResume ? resolve() : Date.now()>end ? reject(Error('page refresh did not start')) : setTimeout(check, 20); check(); })`);
    assert.equal(await evaluate('!!document.xrbPanelRestarting'), false, 'the ready replacement releases controls while the page refresh continues');
    assert.equal(await evaluate('window.__handoffResult'), 'resumed', 'the restart completes before the background refresh');
    await evaluate('window.__releaseResume()');
    await evaluate(`new Promise((resolve, reject) => { const end=Date.now()+15000; const check=()=>window.__resumeFinished ? resolve() : Date.now()>end ? reject(Error('page refresh did not finish')) : setTimeout(check, 20); check(); })`);
    const result = await evaluate('window.__handoff');
    assert.equal(result, 'resumed');
    await evaluate(`new Promise((resolve, reject) => { const end=Date.now()+8000; const check=()=>window.__streamOpens>${before.opens} ? resolve() : Date.now()>end ? reject(Error('event stream did not reconnect')) : setTimeout(check, 20); check(); })`);
    const after = await evaluate(`({ marker: window.__handoffMarker, opens: window.__streamOpens, label: window.__sawLabel, dialog: window.__sawDialog })`);
    assert.equal(after.marker, true);
    assert.equal(after.opens, before.opens + 1);
    assert.equal(after.label, true);
    assert.equal(after.dialog, false);
  });
});

test('approved warm restart keeps the page usable and lets a later Restart confirm new work', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'handoff-transfer-label' });
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const core = path.join(root, 'core');
  await stageBrowserCore(core, root);
  const panel = createServer({ port, repo: core, workspace: path.join(root, 'workspace') });
  onTeardown(t, () => panel.close());
  panel.panel.warmRestartEnabled = true;
  const { promise: preparing, resolve: prepare } = Promise.withResolvers<void>();
  panel.panel.onRestart = prepare;
  const { promise: displayProbeMs, resolve: displayProbeFinished } = Promise.withResolvers<number>();
  const listMonitors = panel.panel.monitors;
  panel.panel.monitors = async () => {
    const started = performance.now();
    try { return await listMonitors(); }
    finally { displayProbeFinished(performance.now() - started); }
  };
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  await withBrowser(async ({ send, navigate, evaluate }) => {
    // Hold delivery of the real inventory so this journey cannot pass by finishing the startup reads first.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      document.addEventListener('ds-events', event => { window.handoffEvents = event.detail; });
      const fetch = window.fetch.bind(window);
      window.fetch = (...args) => {
        const response = fetch(...args);
        const url = args[0] instanceof Request ? args[0].url : args[0];
        if (window.releaseDisplayInventory || new URL(url, location.href).pathname !== '/api/monitors') return response;
        const inventory = new Promise(resolve => { window.releaseDisplayInventory = resolve; });
        return Promise.all([response, inventory]).then(([result]) => result);
      };
    })()` });
    await navigate(origin, `typeof document.xrbPanelResume === 'function' && !!document.xrbStatusBar && window.handoffEvents?.readyState === EventSource.OPEN && !!window.releaseDisplayInventory`);
    assert.equal(await evaluate(`document.body.hasAttribute('data-panel-loaded')`), false, 'display inventory is still pending when Restart is ready');
    await evaluate(`window.__warmRestart = import('/features/shell/navigation.js').then(m => m.restartPanelInPlace()); 'started';`);
    await preparing;
    const before = await evaluate(`(async () => {
      const response = await fetch('/api/activity', { method:'POST', headers:{'content-type':'application/json'},
        body: JSON.stringify({source:'panel',text:'Worked before the transfer'}) });
      return { status:response.status, away:!!document.xrbPanelRestarting, label:!document.querySelector('[data-status-reloading]').hidden };
    })()`);
    assert.deepEqual(before, { status: 200, away: false, label: false });
    const entries = await fetch(`${origin}/api/activity`).then(response => response.json());
    assert.equal(entries.entries.at(-1)?.text, 'Worked before the transfer');
    const { promise: building, resolve: finishBuild } = Promise.withResolvers<null>();
    onTeardown(t, () => finishBuild(null));
    panel.panel.jobs.start('web-build', null, 'Build station preview', async () => building);
    assert.equal(panel.panel.canWarmTransfer(), false);
    await evaluate(`import('/features/shell/navigation.js').then(m => m.restartPanelInPlace())`);
    // The full launcher journey above owns the replacement; this journey controls exactly when the old worker locks.
    const until = Date.now() + 5000;
    while (!panel.panel.tryWarmTransfer()) {
      if (Date.now() >= until) throw new Error('The old worker did not become idle');
      await sleep(20);
    }
    const label = await evaluate(`new Promise((resolve,reject) => {
      const end=Date.now()+5000; const check=()=>{ const label=document.querySelector('[data-status-reloading]');
        if(document.xrbPanelRestarting && !label.hidden) resolve(label.textContent.trim());
        else if(Date.now()>end) reject(Error('Transfer did not pause the page')); else setTimeout(check,20);
      }; check();
    })`);
    assert.equal(label, RESTARTING_LABEL);
    await evaluate('window.releaseDisplayInventory()');
    t.diagnostic(`Warm restart accepted new work and transferred before display inventory settled. The native display probe took ${Math.round(await displayProbeMs)} ms.`);
  });
});

test('approved warm handoff ignores a late refresh failure after a newer handoff', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'handoff-late-refresh' });
  const port = await freePort(), origin = `http://127.0.0.1:${port}`, core = path.join(root, 'core');
  await stageBrowserCore(core, root);
  const supervisor = createHandoffSupervisor({ port, repo: core, workspace: path.join(root, 'workspace') });
  onTeardown(t, () => supervisor.close());
  await supervisor.start();
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(origin, `typeof document.xrbPanelResume === 'function' && !!document.xrbStatusBar && !!document.xrbUiRevision && document.body.hasAttribute('data-panel-loaded')`);
    const result = await evaluate(`(async()=>{
      const {swapPage}=await import('/features/shell/panel-swap.js');
      const originalResume=document.xrbPanelResume, originalFetch=window.fetch;
      const revision=document.xrbUiRevision, ping={uiRevision:revision};
      let rejectOld, reloads=0;
      window.fetch=(url,options)=>{if(options?.cache==='reload')reloads++;return originalFetch(url,options)};
      document.xrbPanelResume=()=>new Promise((resolve,reject)=>{rejectOld=reject});
      const first=await swapPage(location.origin,ping);
      document.xrbPanelResume=async()=>{};
      const second=await swapPage(location.origin,ping);
      rejectOld(Error('late refresh failure'));
      await Promise.resolve(); await Promise.resolve();
      document.xrbPanelResume=originalResume; window.fetch=originalFetch;
      return {first,second,reloads};
    })()`);
    assert.deepEqual(result, { first: 'resumed', second: 'resumed', reloads: 0 });
  });
});

test('approved warm handoff reloads the page when its current background refresh fails', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'handoff-refresh-failure' });
  const port = await freePort(), origin = `http://127.0.0.1:${port}`, core = path.join(root, 'core');
  await stageBrowserCore(core, root);
  const supervisor = createHandoffSupervisor({ port, repo: core, workspace: path.join(root, 'workspace') });
  onTeardown(t, () => supervisor.close());
  await supervisor.start();
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(origin, `typeof document.xrbPanelResume === 'function' && !!document.xrbUiRevision && document.body.hasAttribute('data-panel-loaded')`);
    const result = await evaluate(`(async()=>{
      const {swapPage}=await import('/features/shell/panel-swap.js');
      const originalFetch=window.fetch;
      window.__beforeFailureReload=true;sessionStorage.setItem('test-reload-count','0');
      window.fetch=(url,options)=>{if(options?.cache==='reload')sessionStorage.setItem('test-reload-count',String(Number(sessionStorage.getItem('test-reload-count'))+1));return originalFetch(url,options)};
      let rejectRefresh;
      document.xrbPanelResume=()=>new Promise((resolve,reject)=>{rejectRefresh=reject});
      const result=await swapPage(location.origin,{uiRevision:document.xrbUiRevision});
      rejectRefresh(Error('current refresh failure'));
      return result;
    })()`);
    assert.equal(result, 'resumed');
    let state: { reloaded: boolean; count: string | null; loaded: boolean } | null = null;
    for (let i = 0; i < 300; i++) {
      try { state = await evaluate(`({reloaded:!window.__beforeFailureReload,count:sessionStorage.getItem('test-reload-count'),loaded:document.body?.hasAttribute('data-panel-loaded')})`); }
      catch (error) { if (!String(error).includes('Execution context was destroyed')) throw error; }
      if (state?.reloaded && state.loaded) break;
      await sleep(50);
    }
    assert.deepEqual(state, { reloaded: true, count: '1', loaded: true });
  });
});

test('approved warm handoff shows preparation failure while the old panel stays usable', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'handoff-failure-browser' });
  const local = process.env.LOCALAPPDATA; process.env.LOCALAPPDATA = root; onTeardown(t, () => { if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local; });
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await stageBrowserCore(core, root);
  const supervisor = createHandoffSupervisor({ port, repo: core, workspace, projects: workspace });
  onTeardown(t, () => supervisor.close());
  await supervisor.start();
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(origin, `typeof document.xrbPanelResume === 'function' && !!document.xrbStatusBar`);
    const before = await fetch(`${origin}/api/ping`).then(response => response.json());
    const plugin = path.join(workspace, 'plugins', 'station');
    await fs.mkdir(plugin, { recursive: true });
    await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Station fixture', type: 'platform', version: '1.0.0' }));
    await fs.writeFile(path.join(plugin, 'package.json'), JSON.stringify({ name: 'station-fixture', type: 'module', xrBuild: { packager: './packager.mjs' } }));
    await fs.writeFile(path.join(plugin, 'packager.mjs'), `export function createPackager() { return { name:'station', identityFields:[], validate:()=>[], build:async()=>({}) }; }`);
    await fs.link(path.join(plugin, 'packager.mjs'), path.join(plugin, 'duplicate.mjs'));
    await evaluate(`window.__failureMarker = true; import('/features/shell/navigation.js').then(m => m.restartPanelInPlace(location.origin))`);
    const notice = await evaluate(`(()=>{const n=document.querySelector('[data-toast-id="panel-restart-failed"]');return { text:n?.textContent, label:document.querySelector('[data-status-reloading]')?.hidden, marker:window.__failureMarker, restarting:!!document.xrbPanelRestarting };})()`);
    assert.match(notice.text, /Restart failed/);
    assert.match(notice.text, /hard link/);
    assert.equal(notice.label, true);
    assert.equal(notice.marker, true);
    assert.equal(notice.restarting, false);
    const after = await fetch(`${origin}/api/ping`).then(response => response.json());
    assert.equal(after.instanceId, before.instanceId);
    assert.equal((await fetch(`${origin}/api/panel`)).status, 200);
  });
});

const waitFor = async (evaluate: (js: string) => Promise<any>, js: string, ms: number) => {
  const end = Date.now() + ms;
  for (;;) {
    try { if (await evaluate(js)) return; } catch (error) { if (!String(error).includes('context')) throw error; }
    if (Date.now() > end) assert.fail(js);
    await sleep(50);
  }
};

// A restart the panel starts itself (Update, the background Rebuild, a plugin change) after its front's own code changed
// closes the port until a new front process listens.
async function selfRestartingPanel(t: TestContext, name: string, { relaunchMs }: { relaunchMs: number | null }) {
  const root = await temporaryDirectory(t, { prefix: name });
  const local = process.env.LOCALAPPDATA; process.env.LOCALAPPDATA = root; onTeardown(t, () => { if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local; });
  const port = await freePort(), origin = `http://127.0.0.1:${port}`, core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await stageBrowserCore(core, root);
  const frontFile = path.join(root, 'panel-front.ts');
  await fs.copyFile(new URL('../src/panel-front.ts', import.meta.url), frontFile);
  const config = { port, repo: core, workspace, projects: workspace };
  let next: ReturnType<typeof createHandoffSupervisor> | null = null, timer: ReturnType<typeof setTimeout> | undefined;
  const relaunch = () => { next = createHandoffSupervisor(config, [frontFile]); return next.start(); };
  // The launcher starts the new front process some time after the old one closed; none starts when relaunchMs is null.
  const supervisor = createHandoffSupervisor(config, [frontFile], async () => { if (relaunchMs !== null) timer = setTimeout(() => void relaunch(), relaunchMs); });
  onTeardown(t, async () => { clearTimeout(timer); await supervisor.close(); await next?.close(); });
  await supervisor.start();
  return {
    origin, relaunch,
    /** The panel restarts by itself with its front's code changed, as after an Update of that code. */
    async restart() {
      await fs.appendFile(frontFile, '\n');
      const coldRestart = once(supervisor.events, 'cold-restart');
      const response = await fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ confirm: true }) });
      assert.equal(response.status, 200);
      await coldRestart;
    },
  };
}

// What a page showed, kept in sessionStorage so it outlasts a reload.
const recordSeen = `(() => { const seen = what => { const list = JSON.parse(sessionStorage.getItem('seen') || '[]'); if (!list.includes(what)) sessionStorage.setItem('seen', JSON.stringify([...list, what])); };
  const look = () => { if (document.querySelector('[data-ds-session-closed][open]')) seen('closed'); const label = document.querySelector('[data-status-reloading]'); if (label && !label.hidden) seen(label.textContent.trim()); };
  addEventListener('DOMContentLoaded', () => { new MutationObserver(look).observe(document.documentElement, { subtree: true, childList: true, attributes: true }); look(); });
})()`;
const pageReady = (doc = 'document') => `typeof ${doc}.xrbPanelResume === 'function' && !!${doc}.xrbStatusBar && ${doc}.xrbConsole?.events?.readyState === EventSource.OPEN`;

test('a restart the panel starts itself keeps two open pages through a slow full restart, with Restarting and no Session closed', options, async t => {
  const panel = await selfRestartingPanel(t, 'self-restart', { relaunchMs: 5000 });
  await withBrowser(async ({ send, navigate, evaluate }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: recordSeen });
    await navigate(panel.origin, pageReady());
    // A second open page of the same panel, with its own event stream and status bar.
    await evaluate(`(() => { const frame = document.createElement('iframe'); frame.id = 'second-page'; frame.src = '/'; frame.style.cssText = 'width:900px;height:600px'; document.body.append(frame); })()`);
    const second = `document.getElementById('second-page').contentWindow`;
    await waitFor(evaluate, pageReady(`${second}.document`), 20000);
    await evaluate(`sessionStorage.removeItem('seen'); window.__samePage = true; ${second}.__samePage = true;
      const press = document.createElement('button'); press.dataset.sendsToPanel = ''; press.id = 'press'; press.textContent = 'Send';
      press.addEventListener('click', () => { window.__sent = true; }); document.body.append(press); void 0`);
    const before = await fetch(`${panel.origin}/api/ping`).then(response => response.json());
    await panel.restart();
    await waitFor(evaluate, `!!document.xrbPanelRestarting && !!${second}.document.xrbPanelRestarting`, 5000);
    // The port is closed now: a press is refused on the control itself, never sent and dropped.
    assert.deepEqual(await evaluate(`(() => { const press = document.getElementById('press'); press.click(); return [!!window.__sent, press.getAttribute('aria-disabled'), press.dataset.tooltip]; })()`),
      [false, 'true', 'Waiting for the panel to reload']);
    await waitFor(evaluate, `!document.xrbPanelRestarting && !${second}.document.xrbPanelRestarting && document.querySelector('[data-status-reloading]').hidden`, 30000);
    const after = await fetch(`${panel.origin}/api/ping`).then(response => response.json());
    assert.notEqual(after.instanceId, before.instanceId, 'a new panel took over');
    assert.deepEqual(JSON.parse(await evaluate(`sessionStorage.getItem('seen')`)), [RESTARTING_LABEL], 'the pages showed Restarting and never Session closed');
    assert.equal(await evaluate(`!!document.querySelector('dialog[open]') || !!${second}.document.querySelector('dialog[open]')`), false);
    // The new panel serves the same files: both pages carry on in place, and the press works again.
    assert.deepEqual(await evaluate(`[window.__samePage, ${second}.__samePage, document.getElementById('press').getAttribute('aria-disabled')]`), [true, true, null]);
  });
});

test('a restart the panel starts itself that does not come back within the restart wait ends as Session closed saying the restart failed', options, async t => {
  const panel = await selfRestartingPanel(t, 'self-restart-failed', { relaunchMs: null });
  await withBrowser(async ({ send, navigate, evaluate }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: recordSeen });
    await navigate(panel.origin, pageReady());
    await evaluate(`sessionStorage.removeItem('seen'); window.__samePage = true; window.__advance = 0; const actualNow = Date.now; Date.now = () => actualNow() + __advance; void 0`);
    await panel.restart();
    await waitFor(evaluate, `!!document.xrbPanelRestarting`, 5000);
    await sleep(3000);
    assert.equal(await evaluate(`!!document.querySelector('[data-ds-session-closed][open]')`), false, 'no Session closed while the restart may still come back');
    // The restart wait (30 s since the panel last answered) runs out.
    await evaluate(`__advance = 31000`);
    await waitFor(evaluate, `!!document.querySelector('[data-ds-session-closed][open]')`, 5000);
    assert.deepEqual(await evaluate(`[document.querySelector('[data-ds-session-closed-message]').textContent, !!document.xrbPanelRestarting, document.querySelector('[data-status-reloading]').hidden]`),
      [`Restart failed · ${panel.origin}`, false, true]);
    // A panel that comes back later still brings the page back by itself.
    await panel.relaunch();
    await waitFor(evaluate, `!window.__samePage && document.readyState === 'complete' && !!document.xrbStatusBar && !document.querySelector('dialog[open]')`, 20000);
  });
});
