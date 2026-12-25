import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('real Apps load renders cards and icons, and Open JSON uses each selected manifest', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'app-panel-load' }), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.mkdir(core);
  for (const [id, file] of [['legacy', 'xrb-project.json'], ['modern', 'app.json']]) {
    const dir = path.join(workspace, 'projects/unsorted', id); await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, file), JSON.stringify({ name: id, kind: 'app', entry: 'dist', inputs: ['mouse'] }));
  }
  const server = createServer({ repo: core, workspace, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  await withBrowser(async ({ send, navigate, evaluate }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'globalThis.__errors=[];addEventListener("error",e=>__errors.push(e.message));addEventListener("unhandledrejection",e=>__errors.push(String(e.reason)));' });
    await navigate(server.url, `document.querySelectorAll('#projects .proj').length===2`);
    assert.equal(await evaluate(`document.body.classList.contains('workspace-pending')`), false);
    assert.ok(await evaluate(`document.querySelectorAll('[data-app-icon] svg').length>0`));
    for (const [id, file] of [['legacy', 'xrb-project.json'], ['modern', 'app.json']]) {
      const meta = await (await fetch(`${server.url}api/projects/${id}`)).json() as { manifestFile: string };
      assert.equal(meta.manifestFile, file);
      await evaluate(`document.querySelector('#projects .proj[data-id="${id}"]').click()`);
      for (let i = 0; i < 100 && !await evaluate(`!!document.querySelector('#project-tools')`); i++) await sleep(30);
      await evaluate(`document.querySelector('#project-tools').click()`);
      for (let i = 0; i < 100 && !await evaluate(`document.querySelector('#open-manifest')?.getAttribute('href')?.endsWith('/${file}')`); i++) await sleep(30);
      assert.ok(await evaluate(`decodeURIComponent(document.querySelector('#open-manifest').href).endsWith('/${file}')`));
    }
    await evaluate(`{const box=document.createElement('div');box.innerHTML='<span id="nested-icon" data-app-icon="play"></span><span id="old-icon" data-xrb-icon="folder"></span>';document.body.append(box);const direct=document.createElement('span');direct.id='direct-icon';direct.dataset.appIcon='code';document.body.append(direct);}`);
    for (let i = 0; i < 100 && !await evaluate(`['nested-icon','old-icon','direct-icon'].every(id=>document.getElementById(id).querySelector('svg'))`); i++) await sleep(20);
    assert.ok(await evaluate(`['nested-icon','old-icon','direct-icon'].every(id=>document.getElementById(id).querySelector('svg'))`));
    assert.deepEqual(await evaluate('globalThis.__errors'), []);
  });
});

// Source: the Apps load waited on the console's jobs read while that read waited for the page to be shown, so every load ended only when whenPageReady's 3,000 ms fallback fired.
test('Apps asks for /api/jobs and shows well before the console startup fallback', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'app-panel-fallback' }), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.mkdir(core);
  const dir = path.join(workspace, 'projects/unsorted', 'modern'); await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: 'modern', kind: 'app', entry: 'dist', inputs: ['mouse'] }));
  const server = createServer({ repo: core, workspace, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(server.url, `document.querySelectorAll('#projects .proj').length===1`);
    const { shownAt, jobsAt } = await evaluate(`({ shownAt: performance.now(), jobsAt: performance.getEntriesByType('resource').find(e => new URL(e.name).pathname === '/api/jobs')?.startTime ?? null })`);
    assert.notEqual(jobsAt, null, '/api/jobs was requested');
    assert.ok(jobsAt < 2000, `/api/jobs requested at ${Math.round(jobsAt)} ms, not after the 3,000 ms fallback`);
    assert.ok(shownAt < 2500, `Apps shown at ${Math.round(shownAt)} ms, before the 3,000 ms fallback`);
  });
});

// Source: switching among Apps, Plugins and Settings was a full page load (about 0.5 s, every file fetched again); they are one document and switch in place.
test('menu switches among Apps, Plugins and Settings in place with no document request', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'app-panel-switch' }), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.mkdir(core);
  const dir = path.join(workspace, 'projects/unsorted', 'modern'); await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: 'modern', kind: 'app', entry: 'dist', inputs: ['mouse'] }));
  const server = createServer({ repo: core, workspace, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  await withBrowser(async ({ send, on, navigate, evaluate }) => {
    const documents: string[] = [];
    await send('Network.enable');
    on<{ type?: string; request: { url: string } }>('Network.requestWillBeSent', ({ type, request }) => { if (type === 'Document') documents.push(new URL(request.url).pathname); });
    await navigate(server.url, `document.querySelectorAll('#projects .proj').length===1`);
    await evaluate(`globalThis.__sameDocument=true`);
    documents.length = 0;
    const waitFor = async (expression: string) => { for (let i = 0; i < 200 && !await evaluate(expression); i++) await sleep(25); assert.ok(await evaluate(expression), expression); };
    const shown = (id: string) => `['dashboard','plugins-manager','global-settings'].every(s=>document.getElementById(s).hidden===(s!=='${id}'))`;
    const open = async (nav: string) => { await evaluate(`document.querySelector('#panel-menu-button').click()`); await evaluate(`document.querySelector('#panel-menu [data-navigation="${nav}"]').click()`); };
    await open('plugins');
    await waitFor(`${shown('plugins-manager')}&&location.pathname==='/plugins/'&&document.title==='XR Build · Plugins'&&document.querySelector('#panel-menu-button').textContent==='Plugins'`);
    await open('settings');
    await waitFor(`${shown('global-settings')}&&location.pathname==='/settings/'&&document.title==='XR Build · Settings'&&document.querySelector('#panel-menu-button').textContent==='Settings'`);
    await open('projects');
    await waitFor(`${shown('dashboard')}&&location.pathname==='/'&&document.title==='XR Build · Apps'`);
    await evaluate(`history.back()`);
    await waitFor(`${shown('global-settings')}&&location.pathname==='/settings/'&&document.querySelector('#panel-menu-button').textContent==='Settings'`);
    await evaluate(`history.back()`);
    await waitFor(`${shown('plugins-manager')}&&location.pathname==='/plugins/'`);
    await evaluate(`history.forward()`);
    await waitFor(`${shown('global-settings')}`);
    assert.equal(await evaluate(`globalThis.__sameDocument`), true, 'the document was never replaced');
    assert.deepEqual(documents, [], 'no document request');
    // A modified click keeps its new-tab meaning: the panel does not take it over.
    assert.equal(await evaluate(`(()=>{const a=document.querySelector('#panel-menu [data-navigation="plugins"]');let taken;addEventListener('click',e=>{taken=e.defaultPrevented;e.preventDefault();},{once:true});a.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,ctrlKey:true,button:0}));return taken;})()`), false);
    assert.ok(await evaluate(`${shown('global-settings')}`), 'a modified click does not switch in place');
  });
});
