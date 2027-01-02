import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('Hands keeps the open Recordings selection across navigation and late registration', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'extension-navigation' });
  const server = createServer({ repo: REPO, workspace, port: await freePort(), recordingsRoot: path.join(workspace, 'profile') });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const id = 'plugin-bundled-hand-recorder-recordings';
    const url = server.url + 'hands/?probe=1';
    await navigate(url, `!!document.querySelector('[data-console-item=${id}]')`);
    await evaluate(`document.querySelector('[data-console-item=${id}]').click()`);
    assert.equal(await evaluate('document.xrbConsole.open && document.xrbConsole.tab'), id);
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const originalFetch = window.fetch, ready = new Promise(resolve => window.releaseExtensions = resolve);
      window.fetch = async (...args) => {
        if (new URL(args[0], location.href).pathname === '/api/panel-extensions') await ready;
        return originalFetch(...args);
      };` });
    await navigate(url + '&plain=1', '!!document.xrbConsole');
    assert.equal(await evaluate('document.xrbConsole.open && document.xrbConsole.tab'), 'log');
    assert.equal(await evaluate(`localStorage.getItem('panel.activityTab')`), id, 'neither teardown nor startup saves the fallback');
    await evaluate('window.releaseExtensions()');
    for (let i = 0; i < 150 && !await evaluate(`!!document.querySelector('[data-console-item=${id}]')`); i++) await sleep(40);
    assert.equal(await evaluate('document.xrbConsole.open && document.xrbConsole.tab'), id);
    assert.equal(await evaluate(`document.querySelector('.ds-console-title').textContent`), 'Recordings');
  });
});

// Asked for: "i want when recording pannel disabled the recording button also hides".
test('unticking Recordings in Panels hides the header Record button, and ticking it shows it again', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'extension-record-hide' });
  const server = createServer({ repo: REPO, workspace, port: await freePort(), recordingsRoot: path.join(workspace, 'profile') });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  await withBrowser(async ({ navigate, evaluate }) => {
    const id = 'plugin-bundled-hand-recorder-recordings', url = server.url + 'hands/';
    // Hands keeps a second run control inside a hidden app bar; only the header's own control counts.
    const record = `[...document.querySelectorAll('[data-panel-run-control]')].filter(h => !h.closest('[hidden]')).map(h => h.querySelector('.shot-camera')?.getClientRects().length > 0)`;
    const until = async (expression: string, message: string) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(40); } assert.fail(message); };
    const tick = () => evaluate(`(()=>{if(document.querySelector('.ds-status-more-menu').hidden)document.querySelector('[data-status-menu="more"]').click();document.querySelector('[data-status-show="${id}"]').click();return document.querySelector('[data-status-show="${id}"]').getAttribute('aria-checked')})()`);
    await navigate(url, `!!document.querySelector('[data-console-item=${id}]') && !!document.querySelector('[data-panel-run-control] .shot-camera')`);
    assert.deepEqual(await evaluate(record), [true], 'Recordings starts shown with its Record button');
    assert.equal(await tick(), 'false');
    assert.deepEqual(await evaluate(record), [false], 'unticked Recordings hides the Record button');
    await navigate(url, `!!document.querySelector('[data-panel-run-control] .shot-camera')`);
    assert.deepEqual(await evaluate(record), [false], 'the Record button stays hidden after a reload');
    assert.equal(await tick(), 'true');
    await until(`${record}.join() === 'true'`, 'ticked Recordings shows the Record button again');
  });
});

test('owned contributions mount after Pause, share console lifecycle and fence replaced targets', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'extension-browser' }), plugin = path.join(workspace, 'plugins/example');
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ type: 'plugin', title: 'Example', version: '0.1.0', exports: { 'panel-extension': './server.mjs' } }));
  await fs.writeFile(path.join(plugin, 'server.mjs'), `export function createPanelExtension(){return {version:1,browser:{entry:'browser.mjs',files:['browser.mjs']},request(){return {}}}}`);
  await fs.writeFile(path.join(plugin, 'browser.mjs'), `export const version=1;export function mount(host){window.__extensionHost=host;const tab=host.consoleTabs.register({id:'example',label:'Example'});tab.body.innerHTML='<div class="empty-note">No examples yet.</div>';tab.strip.textContent='Fixed strip';tab.center.textContent='Header controls';host.runControls.register(context=>{(window.__extensionRuns??=[]).push(context);const {element}=context;const b=element.ownerDocument.createElement('button');b.textContent='Example control';element.append(b);return ()=>b.remove()});}`);
  const server = createServer({ repo: REPO, workspace, port: await freePort(), recordingsRoot: path.join(workspace, 'profile') });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(r => server.server.listen(server.port, '127.0.0.1', r));
  onTeardown(t, () => server.close());
  await withBrowser(async ({ navigate, evaluate }) => {
    for (const page of ['/', '/hands/']) {
      await navigate(new URL(page, server.url).href, '!!document.xrbConsole');
      for (let i = 0; i < 150 && !await evaluate('!!document.querySelector("[data-console-item=plugin-workspace-example-example]")'); i++) await sleep(40);
      assert.equal(await evaluate('!!document.querySelector("[data-console-item=plugin-workspace-example-example]")'), true);
      await evaluate('document.querySelector("[data-console-item=plugin-workspace-example-example]").click()');
      assert.equal(await evaluate('document.xrbConsole.tab'), 'plugin-workspace-example-example');
      assert.equal(await evaluate(`document.querySelector('.ds-console-title').textContent`), 'Example');
      assert.equal(await evaluate(`document.querySelector('.ds-status-bar [role=tab][aria-selected=true]').getAttribute('aria-controls')`), 'activity-plugin-workspace-example-example');
      assert.equal(await evaluate('document.querySelector("#activity-plugin-workspace-example-example .empty-note").textContent'), 'No examples yet.');
      // Asked for so the Recordings playback controls can sit in the drawer header: a tab's header mount spans the whole
      // width between the title and the toolbar actions, apart from the toolbar's two 8px grid gaps.
      assert.deepEqual(await evaluate(`(()=>{const c=document.querySelector('#activity-plugin-workspace-example-example-center'),bar=c.closest('.ds-tab-toolbar'),mid=bar.querySelector('.ds-tab-toolbar-center'),start=mid.previousElementSibling.getBoundingClientRect(),end=bar.querySelector('.ds-tab-toolbar-end').getBoundingClientRect(),r=c.getBoundingClientRect();return [c.textContent,Math.round(r.left-start.right),Math.round(end.left-r.right)]})()`), ['Header controls', 8, 8]);
      assert.equal(await evaluate('Math.round(document.xrbConsole.element.getBoundingClientRect().height)'), 320);
      assert.equal(await evaluate('document.querySelector("[data-panel-run-control] [data-run-pause], [data-panel-run-control] .ds-run-pause").nextElementSibling.className'), 'ds-run-extension');
      await evaluate('document.querySelector("[data-console-item=plugin-workspace-example-example]").click()');
      assert.equal(await evaluate('document.xrbConsole.open'), false);
    }
    await evaluate(`(async()=>{
      const {setRunControlTarget}=await import('/design-system/run-control-target.ts');
      const {setRunStatus}=await import('/design-system/design-system.js');
      window.__setTarget=setRunControlTarget;window.__setStatus=setRunStatus;
      const host=document.createElement('div');host.dataset.panelRunControl='';
      host.innerHTML='<button data-run-pause></button><span class="ds-run-status">Running</span>';
      document.body.append(host);window.__targetHost=host;window.__targetChip=host.querySelector('span');
      setRunControlTarget(host,'target-a',true);
    })()`);
    for (let i=0;i<100&&!await evaluate('window.__extensionRuns.some(c=>c.target.id==="target-a"&&c.target.active)');i++) await sleep(20);
    await evaluate('window.__oldA=window.__extensionRuns.find(c=>c.target.id==="target-a"&&c.target.active);window.__oldA.setStatus({text:"Recording",tone:"recording"})');
    assert.equal(await evaluate('window.__targetChip.textContent'), 'Recording');
    // The old setter runs synchronously, before MutationObserver can observe the real Stop.
    await evaluate('window.__setStatus(window.__targetChip,"Stopped");window.__oldA.setStatus({text:"Recording",tone:"recording"})');
    assert.equal(await evaluate('window.__targetChip.textContent'), 'Stopped');
    assert.equal(await evaluate('window.__oldA.signal.aborted'), true);
    await evaluate('window.__setTarget(window.__targetHost,"target-b",true);window.__setStatus(window.__targetChip,"Running")');
    for (let i=0;i<100&&!await evaluate('window.__extensionRuns.some(c=>c.target.id==="target-b"&&c.target.active)');i++) await sleep(20);
    await evaluate('window.__oldB=window.__extensionRuns.find(c=>c.target.id==="target-b"&&c.target.active);new Promise(resolve=>setTimeout(()=>{window.__oldA.setStatus({text:"Recording"});resolve()},60))');
    assert.equal(await evaluate('window.__targetChip.textContent'), 'Running', 'late stopped-target callback cannot paint the replacement');
    await evaluate('window.__oldB.setStatus({text:"Recording",tone:"recording"});window.__setTarget(window.__targetHost,"target-c",true);window.__setStatus(window.__targetChip,"Running")');
    assert.equal(await evaluate('window.__oldB.signal.aborted'), true, 'same-label replacement retires the explicit generation');
    for (let i=0;i<100&&!await evaluate('window.__extensionRuns.some(c=>c.target.id==="target-c"&&c.target.active)');i++) await sleep(20);
    await evaluate('window.__currentC=window.__extensionRuns.find(c=>c.target.id==="target-c"&&c.target.active);window.__oldB.setStatus({text:"Recording"})');
    assert.equal(await evaluate('window.__targetChip.textContent'), 'Running');
    assert.equal(await evaluate('window.__currentC.target.generation>window.__oldB.target.generation'), true);
    await evaluate('window.__currentC.setStatus({text:"Recording",tone:"recording"});window.__setStatus(window.__targetChip,"Failed");window.__currentC.setStatus({text:"Recording"})');
    assert.equal(await evaluate('window.__targetChip.textContent'), 'Failed');
    assert.equal(await evaluate('window.__currentC.signal.aborted'), true);
    assert.equal(await evaluate('window.__targetChip.classList.contains("ds-extension-recording")'), false);
    // A generic mounted contribution uses only the supplied session/request/notice APIs.
    await evaluate(`window.__fetch=window.fetch;window.__hostFetches=0;window.__hostFetchTimes=[];window.__hostErrors=0;window.__hostSuccesses=0;window.__hostMode='offline';
      window.fetch=async(input,init)=>{
        if(new URL(input,location.href).pathname.endsWith('/panel-extensions/workspace%3Aexample/state')){
          window.__hostFetches++;window.__hostFetchTimes.push(performance.now());
          if(window.__hostMode==='offline')throw new TypeError('Failed to fetch');
          if(window.__hostMode==='preparing')return new Response(JSON.stringify({error:'The panel is still being prepared'}),{status:404});
          if(window.__hostMode==='failed')return new Response(JSON.stringify({error:'Example operation failed'}),{status:409});
        }
        return window.__fetch(input,init);
      };
      document.xrbPanelRestarting=true;
      const host=window.__extensionHost;
      window.__stopPoll=host.session.poll(async()=>{await host.request('state');window.__hostSuccesses++},{interval:100,maxDelay:800,onError:error=>{window.__hostErrors++;host.ui.notify({id:'example-error',title:'Example',message:error.message,tone:'err'})}});`);
    for (const flag of ['xrbPanelRestarting', 'xrbSessionClosed']) {
      await evaluate(`document.xrbPanelRestarting=false;document.xrbSessionClosed=false;document[${JSON.stringify(flag)}]=true;window.__extensionHost.ui.notify({id:'example-poll',title:'Example',message:'Failed to fetch',tone:'err'});window.__extensionHost.request('state').catch(error=>window.__extensionHost.ui.notify({id:'example-poll',title:'Example',message:error.message,tone:'err'}))`);
      await sleep(450);
      assert.equal(await evaluate('window.__hostFetches'), 0, `${flag}: shared host makes no requests over several intervals`);
      assert.equal(await evaluate('!!document.querySelector(".ds-toast[data-toast-id=example-poll]")'), false, `${flag}: even direct plugin notifications are quiet`);
    }
    await evaluate('document.xrbSessionClosed=false;document.xrbPanelRestarting=false');
    for (let i=0;i<150&&!await evaluate('window.__hostFetchTimes.length>=3');i++) await sleep(40);
    const fetchTimes: number[] = await evaluate('window.__hostFetchTimes.slice(0,3)');
    assert.equal(fetchTimes.length, 3, 'shared polling resumes once the panel reopens');
    // Gaps are timed in the page, not by a sleep here: on a loaded runner this process can stall for over a second
    // while the page keeps polling, and a stall only lengthens the gaps. After each network failure the 100 ms
    // interval doubles. performance.now() is coarsened, so a gap may read slightly under its timer's delay.
    const [first, second, third] = fetchTimes, slack = 5;
    assert.ok(second - first >= 200 - slack && third - second >= 400 - slack, `shared polling backs off network failures: gaps ${Math.round(second - first)} ms and ${Math.round(third - second)} ms`);
    await evaluate(`(async()=>{await window.__extensionHost.request('state').catch(error=>window.__extensionHost.ui.notify({id:'example-poll',title:'Example',message:error.message,tone:'err'}));window.__hostMode='preparing'})()`);
    await sleep(900);
    assert.equal(await evaluate('window.__hostErrors'), 0);
    assert.equal(await evaluate('!!document.querySelector(".ds-toast[data-toast-id=example-poll]")'), false, 'unreachable/preparing responses never toast');
    await evaluate('window.__hostMode="ok"');
    for (let i=0;i<100&&!await evaluate('window.__hostSuccesses>0');i++) await sleep(20);
    assert.ok(await evaluate('window.__hostSuccesses>0'), 'polling resumes by itself after reconnect');
    await evaluate('window.__hostMode="failed"');
    for (let i=0;i<100&&!await evaluate('window.__hostErrors>0');i++) await sleep(20);
    await sleep(350);
    assert.equal(await evaluate('window.__hostErrors'), 1, 'one report for a persistent reachable operation error');
    const success = await evaluate('window.__hostMode="ok";window.__hostSuccesses');
    for (let i=0;i<100&&!await evaluate(`window.__hostSuccesses>${success}`);i++) await sleep(20);
    await evaluate('window.__hostMode="failed"');
    for (let i=0;i<100&&!await evaluate('window.__hostErrors===2');i++) await sleep(20);
    assert.equal(await evaluate('window.__hostErrors'), 2, 'successful recovery resets the error episode');
    const stopped = await evaluate('window.__stopPoll();window.__hostFetches');
    await sleep(350);
    assert.equal(await evaluate('window.__hostFetches'), stopped, 'disposed polling stays stopped');
    await evaluate('window.fetch=window.__fetch');
  });
});
