import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 };
const label = `document.querySelector('[data-status-reloading]')`;
const labelShown = `!!${label} && !${label}.hidden && ${label}.textContent === 'Restarting'`;
const labelGone = `(!${label} || ${label}.hidden)`;
const noDialog = `!document.querySelector('dialog[open]')`;
// Session closed is the page's own notice that its panel stopped answering; the external-preparation tests stop the panel first,
// so it can show briefly before the preparer answers. A restart that keeps its server up must show no dialog at all.
const noRestartDialog = `!document.querySelector('dialog[open]:not([data-ds-session-closed])')`;
// These timeout journeys begin after the worker stops serving; preparation would leave the controls usable.
const restartingAcknowledgment = (instanceId: string) => JSON.stringify({ instanceId, pid: process.pid, restarting: true, restartPreparing: false });
const until = async (evaluate: (js: string) => Promise<any>, js: string) => {
  for (let i = 0; i < 150; i++) { if (await evaluate(js)) return; await sleep(50); }
  assert.fail(js);
};

test('explicit Restart shows the label and the preparation step past the old timeout, then replaces the current document', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'restart-progress' });
  const panel = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), developerMode: true, port: await freePort() });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(new URL('/design', panel.url).href, `!!document.xrbStatusBar`);
    await evaluate(`window.__restartMarker=true;window.__mode='preparing';window.__advance=0;const actualNow=Date.now;Date.now=()=>actualNow()+__advance;const actualFetch=fetch;window.fetch=(url,init)=>{
      const route=new URL(url,location.href).pathname;
      if(route==='/api/restart')return Promise.resolve(Response.json({instanceId:'before',pid:1}));
      if(route==='/api/ping')return Promise.resolve(Response.json(__mode==='ready'?{app:'ds-control-panel',instanceId:'after',pid:2}:{},{status:__mode==='ready'?200:404}));
      if(route==='/api/preparing')return Promise.resolve(Response.json({preparing:true,at:1,total:4,files:87872,step:'Copying workspace.',failed:null}));
      return actualFetch(url,init);
    };void import('/features/shell/navigation.js').then(m=>m.restartPanelInPlace(location.origin));`);
    await until(evaluate, `${labelShown} && ${label}.dataset.tooltip==='Copying workspace.'`);
    assert.equal(await evaluate(noDialog), true, 'no dialog opens');
    await evaluate(`__advance=45000`); await sleep(700);
    assert.equal(await evaluate(labelShown), true, 'slow preparation is not failed');
    assert.equal(await evaluate(`!document.querySelector('[data-toast-id="panel-restart-failed"]')`), true);
    await evaluate(`__mode='ready'`);
    await until(evaluate, `!window.__restartMarker && document.readyState==='complete' && !!document.xrbStatusBar`);
    assert.equal(await evaluate('location.pathname'), '/design', 'same path loaded with a fresh document');
  });
});

test('a restart whose panel does not return in 30 s turns the label into the readable notice with a secondary Restart and a Dismiss X', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'restart-failure' });
  const panel = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port: await freePort() });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(new URL('/design', panel.url).href, `!!document.xrbStatusBar`);
    await evaluate(`window.__advance=0;const actualNow=Date.now;Date.now=()=>actualNow()+__advance;const actualFetch=fetch;window.fetch=(url,init)=>{
      const route=new URL(url,location.href).pathname;
      if(route==='/api/restart')return Promise.resolve(Response.json(${restartingAcknowledgment(panel.panel.instanceId)}));
      if(route==='/api/ping'||route==='/api/preparing')return Promise.resolve(Response.json({},{status:404}));
      return actualFetch(url,init);
    };void import('/features/shell/navigation.js').then(m=>m.restartPanelInPlace(location.origin));`);
    await until(evaluate, labelShown);
    assert.equal(await evaluate(noDialog), true, 'no dialog opens');
    await evaluate(`__advance=31000`);
    await until(evaluate, `!!document.querySelector('[data-toast-id="panel-restart-failed"]')`);
    assert.equal(await evaluate(`${label}.hidden`), true, 'the label gives way to the notice');
    assert.equal(await evaluate(`!!document.xrbPanelRestarting`), false, 'controls work again');
    const notice = await evaluate(`(()=>{const n=document.querySelector('[data-toast-id="panel-restart-failed"]');return {text:n.textContent,buttons:[...n.querySelectorAll('button')].map(b=>b.textContent),dismiss:!!n.querySelector('[aria-label="Dismiss"]')}})()`);
    assert.match(notice.text, /Restart failed/);
    assert.match(notice.text, /The panel did not return after restart\. Choose Restart to try again\./);
    assert.deepEqual(notice.buttons, ['Restart', '']);
    assert.equal(notice.dismiss,true);
    await evaluate(`document.querySelector('[data-toast-id="panel-restart-failed"] [aria-label="Dismiss"]').click()`);
    await until(evaluate, `!document.querySelector('[data-toast-id="panel-restart-failed"]')`);
  });
});

test('typed restart refusals offer ordinary Rebuild only when it is needed', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'restart-rebuild' });
  const panel = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port: await freePort() });
  // The empty core already requires setup. Probing real Windows tools here blocks the test's CDP client.
  panel.panel.desktopSetup.deps.tools = async () => ({ cmake: null, compiler: null, sdk: null, manager: null });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await navigate(new URL('/design', panel.url).href, `!!document.xrbStatusBar`);
    await evaluate(`window.__refusal='rebuild-running';const real=fetch;window.fetch=(url,init)=>{
      const route=new URL(url,location.href).pathname;
      if(route==='/api/restart')return Promise.resolve(__refusal==='rebuild-running'
        ? Response.json({error:'Wait for Rebuild to finish; restarting now would stop it partway through',details:{code:__refusal}}, {status:409})
        : Response.json(${restartingAcknowledgment(panel.panel.instanceId)}));
      if(route==='/api/ping' && __refusal==='rebuild-required')return Promise.resolve(Response.json({app:'ds-control-panel',instanceId:${JSON.stringify(panel.panel.instanceId)},restartFailure:'Fixture text, not used to select the action',restartFailureCode:__refusal}));
      return real(url,init);
    };window.__restart=()=>void import('/features/shell/navigation.js').then(m=>m.restartPanelInPlace(location.origin,{force:false}));__restart();`);
    const notice = `document.querySelector('[data-toast-id="panel-restart-failed"]')`;
    await until(evaluate, `${notice}?.querySelector('strong').textContent==='Rebuild in progress'`);
    assert.deepEqual(await evaluate(`[${notice}.querySelectorAll('button').length,${notice}.querySelector('[aria-label=Dismiss]').textContent]`), [1,'']);
    await evaluate(`__refusal='rebuild-required';__restart();`);
    await until(evaluate, `${notice}?.querySelector('strong').textContent==='Rebuild needed'`);
    assert.equal(await evaluate(`${notice}.querySelector('.ds-toast-text').textContent`),'Components changed. Rebuild, then restart.');
    assert.equal(await evaluate(`${notice}.querySelector('button.ds-toast-action.small:not(.primary)').textContent`),'Rebuild');
    if (process.env.XRB_TEST_ROOT) {
      const png=await send('Page.captureScreenshot',{format:'png'});
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT,'133-after-rebuild-needed.png'),Buffer.from(png.data,'base64'));
    }
    await evaluate(`${notice}.querySelector('button.ds-toast-action.small:not(.primary)').click()`);
    await until(evaluate, `!!document.querySelector('dialog[data-desktop-setup][open]')`);
  });
});

// A launcher refresh or relaunch outside the browser puts the preparer on the panel's port under an open page.
async function externalPreparation(t: any, name: string) {
  const { startPreparingPage } = await import('@xr-build/dev-panel/preparing');
  const root = await temporaryDirectory(t, { prefix: name });
  const port = await freePort(), config = { repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), developerMode: true, port };
  const listen = async () => { const panel = createServer(config); await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve)); return panel; };
  let panel: any = await listen(), preparer: any = null;
  onTeardown(t, async () => { await preparer?.close(); await panel?.close(); });
  return {
    url: panel.url as string,
    async prepare() { await panel.close(); panel = null; preparer = await startPreparingPage({ port, ui: path.join(REPO, 'packages/control-panel/ui') }); preparer.phase(1); },
    async finish() { await preparer.close(); preparer = null; panel = await listen(); },
  };
}

test('Restart clicked while the panel is being prepared outside the browser follows the preparation, never failing', options, async t => {
  const panel = await externalPreparation(t, 'restart-external');
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(panel.url, `!!document.xrbStatusBar && !!document.querySelector('[data-status-item="restart"]')`);
    await evaluate(`window.__staleMarker=true`);
    await panel.prepare();
    // The open page still offers Restart (as the person saw), and the person clicks it.
    await evaluate(`document.xrbStatusBar.set('restart',{needed:true,reason:'Panel code changed'});document.querySelector('[data-status-menu="more"]').click();document.querySelector('[data-status-item="restart"]').click()`);
    await until(evaluate, `${labelShown} && ${label}.dataset.tooltip==='Copying workspace.'`);
    assert.equal(await evaluate(noRestartDialog), true, 'no dialog opens');
    await sleep(600);
    assert.equal(await evaluate(`!document.querySelector('[data-toast-id="panel-restart-failed"]')`), true, 'a preparation is followed, not failed');
    await panel.finish();
    // The new panel serves the same files, so the Apps page keeps its document and resumes in place.
    await until(evaluate, `${label}.hidden && !document.xrbPanelRestarting`);
    assert.equal(await evaluate('window.__staleMarker'), true, 'same document');
    assert.equal(await evaluate(noRestartDialog), true, 'the fresh page opens without a dialog');
  });
});

test('an open page whose server goes into preparation shows the progress by itself and lands on the fresh page', options, async t => {
  const panel = await externalPreparation(t, 'restart-stale');
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(panel.url, `!!document.xrbStatusBar && !!document.xrbConsole`);
    await evaluate(`window.__staleMarker=true`);
    await panel.prepare();
    await until(evaluate, `${labelShown} && ${label}.dataset.tooltip==='Copying workspace.'`);
    assert.equal(await evaluate(noRestartDialog), true, 'no dialog opens');
    assert.deepEqual(await evaluate(`(() => { const item = document.querySelector('[data-status-item="restart"]'); return [item.hidden, item.getAttribute('aria-disabled'), item.dataset.tooltip]; })()`),
      [false, 'true', 'Panel is restarting'], 'manual Restart remains listed but unavailable while Restarting shows');
    await panel.finish();
    await until(evaluate, `${label}.hidden && !document.xrbPanelRestarting`);
  });
});

test('a restart that reloads a page shows no dialog or Loading screen and restores typed text, focus and scroll', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'restart-handoff' });
  const panel = createServer({ repo: REPO, workspace: path.join(root, 'workspace'), port: await freePort() });
  panel.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    // The reloaded page (it finds the restart's handoff mark) holds its projects until the test releases them, and records
    // whether the Loading card or a dialog is ever shown.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{if(!sessionStorage.getItem('panel.restartHandoff'))return;window.__afterRestart=true;window.__loadingShown=false;window.__dialogShown=false;
      const original=fetch,pending=[];window.releaseProjects=()=>pending.splice(0).forEach(go=>go());
      window.fetch=(url,init)=>new URL(url,location.href).pathname==='/api/projects'&&!window.__released?new Promise(go=>pending.push(go)).then(()=>original(url,init)):original(url,init);
      const watch=()=>{const card=document.querySelector('[data-page-loading]');if(card&&!card.hidden)window.__loadingShown=true;if(document.querySelector('dialog[open]'))window.__dialogShown=true;requestAnimationFrame(watch);};requestAnimationFrame(watch);})();` });
    await navigate(new URL('/design?page=input', panel.url).href, `!!document.xrbStatusBar && !document.body.hasAttribute('data-page-shell-pending')`);
    // Typed text, a scrolled sidebar and the focused field are what a reload would lose.
    await evaluate(`(()=>{const field=document.querySelector('#example-text');field.focus();field.value='typed but not saved';field.dispatchEvent(new Event('input',{bubbles:true}));field.setSelectionRange(3,8);
      document.querySelector('[class~=ds-sidebar-list]').scrollTop=60;})()`);
    await evaluate(`window.__oldPage=true;addEventListener('pagehide',()=>{sessionStorage.setItem('dialogAtUnload',String(!!document.querySelector('dialog[open]')));sessionStorage.setItem('labelAtUnload',String(!document.querySelector('[data-status-reloading]')?.hidden));});
      const actualFetch=fetch;window.fetch=(url,init)=>{const route=new URL(url,location.href).pathname;
        if(route==='/api/restart')return Promise.resolve(Response.json({instanceId:'before',pid:1}));
        if(route==='/api/ping')return Promise.resolve(Response.json({app:'ds-control-panel',instanceId:'after',pid:2}));
        return actualFetch(url,init);};void import('/features/shell/navigation.js').then(m=>m.restartPanelInPlace(location.origin));`);
    await until(evaluate, `window.__afterRestart===true && !!document.body`);
    assert.equal(await evaluate(`sessionStorage.getItem('dialogAtUnload')`), 'false', 'the old page opened no dialog');
    assert.equal(await evaluate(`sessionStorage.getItem('labelAtUnload')`), 'true', 'the old page showed the label until it was replaced');
    await until(evaluate, `${labelGone} && !document.body.hasAttribute('data-page-shell-pending')`);
    assert.equal(await evaluate(`window.__loadingShown`), false, 'no Loading screen between the label and the ready page');
    assert.equal(await evaluate(`window.__dialogShown`), false, 'no dialog at any point');
    assert.equal(await evaluate(`sessionStorage.getItem('panel.restartHandoff')`), null, 'the handoff is used once');
    await until(evaluate, `document.querySelector('#example-text').value==='typed but not saved'`);
    assert.equal(await evaluate(`document.activeElement?.id`), 'example-text', 'focus returns to the field');
    assert.deepEqual(await evaluate(`[document.querySelector('#example-text').selectionStart,document.querySelector('#example-text').selectionEnd]`), [3, 8]);
    assert.equal(await evaluate(`document.querySelector('[class~=ds-sidebar-list]').scrollTop`), 60, 'the sidebar scroll returns');
    assert.equal(await evaluate(`sessionStorage.getItem('panel.viewState')`), null, 'the saved view is used once');
  });
});

test('the reloaded Apps page keeps the label past the Loading delay while its projects load, with no dialog and no Loading card', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'restart-label-held' });
  const panel = createServer({ repo: REPO, workspace: path.join(root, 'workspace'), port: await freePort() });
  panel.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{if(!sessionStorage.getItem('panel.restartHandoff'))return;window.__afterRestart=true;window.__loadingShown=false;window.__dialogShown=false;
      const original=fetch,pending=[];window.releaseProjects=()=>pending.splice(0).forEach(go=>go());
      window.fetch=(url,init)=>new URL(url,location.href).pathname==='/api/projects'&&!window.__released?new Promise(go=>pending.push(go)).then(()=>original(url,init)):original(url,init);
      const watch=()=>{const card=document.querySelector('[data-page-loading]');if(card&&!card.hidden)window.__loadingShown=true;if(document.querySelector('dialog[open]'))window.__dialogShown=true;requestAnimationFrame(watch);};requestAnimationFrame(watch);})();` });
    await navigate(panel.url, `!!document.xrbStatusBar && !document.body.hasAttribute('data-page-shell-pending')`);
    // A changed file set forces a reload rather than an in-place resume.
    await evaluate(`document.xrbUiRevision='older-files';
      const actualFetch=fetch;window.fetch=(url,init)=>{const route=new URL(url,location.href).pathname;
        if(route==='/api/restart')return Promise.resolve(Response.json({instanceId:'before',pid:1}));
        if(route==='/api/ping')return Promise.resolve(Response.json({app:'ds-control-panel',instanceId:'after',pid:2,uiRevision:'new-files'}));
        return actualFetch(url,init);};void import('/features/shell/navigation.js').then(m=>m.restartPanelInPlace(location.origin));`);
    await until(evaluate, `window.__afterRestart===true && ${labelShown}`);
    await sleep(900);
    assert.equal(await evaluate(labelShown), true, 'the label is still up past the Loading delay');
    assert.equal(await evaluate(`window.__loadingShown || window.__dialogShown`), false);
    await evaluate(`window.__released=true;releaseProjects()`);
    await until(evaluate, `${labelGone} && !document.body.hasAttribute('data-page-shell-pending')`);
    assert.equal(await evaluate(`window.__loadingShown || window.__dialogShown`), false, 'no Loading card or dialog at any point');
  });
});

test('while the label shows, controls that send to the panel wait with a tooltip and nothing is sent or queued; they work again after', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'restart-paused' });
  const panel = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), developerMode: true, port: await freePort() });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(new URL('/design?page=button', panel.url).href, `!!document.xrbStatusBar && !!document.querySelector('.action-button')`);
    await evaluate(`window.__advance=0;const actualNow=Date.now;Date.now=()=>actualNow()+__advance;window.__sent=[];window.__clicks=0;
      document.querySelector('.action-button').addEventListener('click',()=>window.__clicks++);
      const actualFetch=fetch;window.fetch=(url,init)=>{const route=new URL(url,location.href).pathname;
        if(route==='/api/restart')return Promise.resolve(Response.json(${restartingAcknowledgment(panel.panel.instanceId)}));
        if(route==='/api/ping'||route==='/api/preparing')return Promise.resolve(Response.json({},{status:404}));
        window.__sent.push(route);return actualFetch(url,init);};void import('/features/shell/navigation.js').then(m=>m.restartPanelInPlace(location.origin));`);
    await until(evaluate, labelShown);
    const paused = await evaluate(`(()=>{const b=document.querySelector('.action-button');b.click();return {aria:b.getAttribute('aria-disabled'),tip:b.dataset.tooltip,clicks:window.__clicks}})()`);
    assert.deepEqual(paused, { aria: 'true', tip: 'Waiting for the panel to reload', clicks: 0 });
    // A control that sends to the panel: pressed while away it sends nothing, and nothing is kept to send later.
    await evaluate(`document.body.insertAdjacentHTML('beforeend','<button id="send" class="action-button">Send</button><button id="run" class="ds-run-button">Start</button>');
      document.querySelector('#send').addEventListener('click',()=>{void fetch('/api/jobs');});`);
    await evaluate(`document.querySelector('#send').click()`);
    assert.deepEqual(await evaluate(`__sent`), [], 'nothing was sent while the panel was away');
    assert.deepEqual(await evaluate(`(()=>{const b=document.querySelector('#run');return [b.getAttribute('aria-disabled'),b.dataset.tooltip]})()`), ['true', 'Waiting for the panel to reload'], 'the Run button waits too');
    // The run state redraws its button with a new label while the panel is away; the wait tooltip must stay.
    await evaluate(`import('/design-system/design-system.js').then(m=>m.setRunButtonLabel(document.querySelector('#run'),'Stop'))`);
    assert.equal(await evaluate(`document.querySelector('#run').dataset.tooltip`), 'Waiting for the panel to reload', 'a redraw keeps the wait tooltip');
    // A button that never reaches the panel (Close, Cancel, Show log) keeps working.
    await evaluate(`document.body.insertAdjacentHTML('beforeend','<button id="safe" class="action-button" data-away-safe>Close</button><button id="choose" class="action-button" data-setup-choose>Choose file</button>')`);
    await sleep(100);
    assert.equal(await evaluate(`document.querySelector('#safe').getAttribute('aria-disabled')`), null, 'a local-only button is not paused');
    assert.equal(await evaluate(`document.querySelector('#choose').getAttribute('aria-disabled')`), null, 'the setup Choose file button picks a local file and is not paused');
    // A button the page draws while the panel is away is paused too.
    await evaluate(`document.body.insertAdjacentHTML('beforeend','<button id="late" class="action-button">Late</button>')`);
    await until(evaluate, `document.querySelector('#late').getAttribute('aria-disabled')==='true'`);
    await evaluate(`__advance=31000`);
    await until(evaluate, `!!document.querySelector('[data-toast-id="panel-restart-failed"]')`);
    const after = await evaluate(`(()=>{const b=document.querySelector('.action-button');return {aria:b.getAttribute('aria-disabled'),tip:b.dataset.tooltip??null,late:document.querySelector('#late').getAttribute('aria-disabled')}})()`);
    assert.deepEqual(after, { aria: null, tip: null, late: null }, 'controls work again once the restart failed');
    assert.equal(await evaluate(`document.querySelector('#run').dataset.tooltip`), 'Stop', 'the redrawn label is shown once the panel is back');
    assert.equal(await evaluate(`__clicks`), 0, 'the press while away never reached the control');
    await evaluate(`document.querySelector('#send').click()`);
    assert.deepEqual(await evaluate(`__sent`), ['/api/jobs'], 'the press after the failed restart sends once; the earlier press was not kept');
  });
});

test('saved text goes back only into the same field: a position that now holds another field or a checkbox is left alone', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'restart-view-match' });
  const panel = createServer({ repo: REPO, workspace: path.join(root, 'workspace'), port: await freePort() });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(new URL('/design?page=input', panel.url).href, `!!document.querySelector('#example-text')`);
    const result = await evaluate(`import('/shared/view-state.js').then(({ viewPath, applyView }) => {
      document.body.insertAdjacentHTML('beforeend', '<div id="vs"><input name="a" value="kept-a"><input type="checkbox" name="b"><input name="c" value="kept-c"></div>');
      const [a, box, c] = document.querySelectorAll('#vs input');
      // Before the reload the page had a text field named "old" where the checkbox now stands.
      const view = { fields: [{ path: viewPath(box), id: '', name: 'old', type: 'text', value: 'typed' }, { path: viewPath(a), id: '', name: 'a', type: 'text', value: 'typed-a' }] };
      applyView(view, document);
      return { a: a.value, boxValue: box.value, boxChecked: box.checked, c: c.value };
    })`);
    assert.deepEqual(result, { a: 'typed-a', boxValue: 'on', boxChecked: false, c: 'kept-c' });
  });
});
