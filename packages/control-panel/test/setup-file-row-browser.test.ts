import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { withBrowser } from './browser-fixture.ts';
import { buildPrerequisiteResources } from '../src/prerequisite-resources.ts';
import { isUiModule, serveUiModule } from '../src/ui-modules.ts';
import { surfacePrerequisite } from './user-prerequisite.fixture.ts';

const helpLink = { text: 'Download here', url: 'https://example.org/models' };
const longName = 'surface-model-archive-with-a-very-long-name-that-must-shrink-before-the-action-buttons.zip';

test('both real adapters align file actions and open only declared help without navigating in either theme', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async () => {
  const resources = await buildPrerequisiteResources(), ui = path.resolve(import.meta.dirname, '../ui');
  let input: any = { label: 'Model file (models.zip)', accept: '.zip', helpLink }, state = 'running', helpOpens = 0, uploads = 0, planFailed = false;
  const server = http.createServer(async (req, res) => {
    const route = new URL(req.url!, 'http://localhost').pathname;
    const json = (value: unknown) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(value)); };
    if (route === '/') return res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/design-system/design-system.css"><link rel="stylesheet" href="/pages/style.css"><link rel="stylesheet" href="/features/hands/hands.css"><main></main>');
    if (route === '/api/hands/postprocessing/setup-plan') {
      if (planFailed) { res.statusCode = 500; return json({ error: 'Could not read the setup plan' }); }
      return json({ input, destination: 'home', items: [], downloadBytes: 0, installedBytes: 0, consent: 'one' });
    }
    if (route === '/api/hands/postprocessing/setup-help') { helpOpens++; return json({ opened: true }); }
    if (route === '/api/hands/postprocessing/setup-input') { for await (const _ of req) {} uploads++; return json({ input: 'input-one' }); }
    if (route === '/api/hands/postprocessing/setup') return json({ id: 'one', state: 'running' });
    if (route === '/api/hands/postprocessing/setup/cancel') { state = 'failed'; return json({ cancelled: true }); }
    if (route === '/api/jobs') return json({ jobs: [{ id: 'one', state, lines: ['installing'] }] });
    if (route === '/api/jobs/one') return json({ id: 'one', state, lines: ['installing'] });
    if (isUiModule(route)) return serveUiModule(res, ui, route);
    try {
      const name = route.replace(/^\/bundle\//, '');
      const text = route.startsWith('/bundle/') ? resources.files[name] : await fs.readFile(path.join(ui, route.slice(1)), 'utf8');
      res.setHeader('content-type', /\.(?:mjs|js)$/.test(route) ? 'text/javascript' : 'text/css'); res.end(text);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      const url = `http://127.0.0.1:${(server.address() as any).port}/`;
      await navigate(url, '!!document.querySelector("main")');
      await evaluate(`window.declaration=${JSON.stringify({ ...surfacePrerequisite(), helpLink })};window.name=${JSON.stringify(longName)};window.helpCalls=[];
        window.waitFor=async predicate=>{for(let i=0;i<150;i++){if(predicate())return;await new Promise(r=>setTimeout(r,20))}throw Error('state timed out')};
        window.open=async kind=>{window.kind=kind;if(kind==='panel'){const {openMeshSetup}=await import('/features/hands/hands-mesh-setup.js');window.result=openMeshSetup({owner:'workspace:surface',label:'Surface'});}
          else{const {openPackagedSetup}=await import('/bundle/setup.mjs');window.result=openPackagedSetup({prerequisite:declaration,bridge:{choose:async()=>({token:'file-one',name:window.name,size:3}),openHelp:async(...args)=>{helpCalls.push(args)},install:()=>new Promise(r=>window.finish=r),cancel:async()=>finish({state:'cancelled'}),hide:()=>{}}});}
          await waitFor(()=>!!document.querySelector('[data-setup-install]'));await new Promise(r=>setTimeout(r,50));};
        window.choose=async()=>{if(kind==='panel'){const d=new DataTransfer();d.items.add(new File(['file'],window.name));const i=document.querySelector('[data-setup-file-input]');i.files=d.files;i.dispatchEvent(new Event('change'));}else document.querySelector('[data-setup-choose]').click();await waitFor(()=>!document.querySelector('[data-setup-install]').disabled)};
        window.geometry=selector=>{const d=document.querySelector('dialog'),c=d.querySelector('[data-setup-choose]'),a=d.querySelector(selector),n=d.querySelector('[data-setup-file-name]'),row=c.parentElement;
          const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,cy:r.y+r.height/2}};
          const range=document.createRange();range.selectNodeContents(a);const text=range.getBoundingClientRect(),r=a.getBoundingClientRect();
          return {choose:box(c),action:box(a),row:box(row),name:box(n),ellipsis:getComputedStyle(n).textOverflow,shrunk:n.scrollWidth>n.clientWidth,overflow:row.scrollWidth>row.clientWidth||d.scrollWidth>d.clientWidth,
            centred:Math.abs(text.x+text.width/2-r.x-r.width/2)<1,details:d.querySelector('[data-setup-output]').getBoundingClientRect().height,classes:a.className,tab:[...d.querySelectorAll('button,a[role=link]')].filter(e=>!e.hidden&&!e.disabled).map(e=>[...e.attributes].find(a=>a.name.startsWith('data-setup-'))?.name).filter(Boolean)};};`);
      const aligned = (g: any, label: string) => {
        assert.ok(Math.abs(g.choose.cy - g.action.cy) < 1, `${label}: vertical centres`);
        assert.ok(Math.abs(g.row.right - g.action.right) < 1, `${label}: right edge ${JSON.stringify(g)}`);
        assert.equal(g.centred, true, `${label}: centred action label`);
        assert.equal(g.action.h, 34, `${label}: existing button height`);
        assert.equal(g.overflow, false, `${label}: no overflow`);
        assert.equal(g.details, 280, `${label}: unchanged details height`);
      };
      for (const theme of ['light', 'dark']) for (const width of [360, 400, 1000]) for (const adapter of ['panel', 'packaged']) {
        state = 'running'; input = { label: 'Model file (models.zip)', accept: '.zip', helpLink };
        await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
        await evaluate(`document.documentElement.dataset.theme='${theme}';await open('${adapter}')`.replace(/^/, '(async()=>{') + '})()');
        assert.equal(await evaluate(`document.querySelector('[data-setup-install]').disabled`), true);
        await evaluate('choose()');
        const initial = await evaluate(`geometry('[data-setup-install]')`); aligned(initial, `${adapter}/${theme}/${width}`);
        assert.equal(initial.ellipsis, 'ellipsis');
        assert.equal(initial.shrunk, true, 'very long filename shrinks before either button');
        assert.ok(initial.tab.indexOf('data-setup-help') < initial.tab.indexOf('data-setup-choose'));
        assert.ok(initial.tab.indexOf('data-setup-choose') < initial.tab.indexOf('data-setup-install'));
        const beforeUrl = await evaluate('location.href'), beforeHelp = helpOpens;
        const beforeHostHelp = (await evaluate('helpCalls')).length;
        // Chrome may start background workers independently; only browsable targets can be popups.
        const targets = (await send('Target.getTargets')).targetInfos.filter((target: any) => ['page', 'webview'].includes(target.type)).map((target: any) => target.targetId).sort();
        await evaluate(`document.querySelector('[data-setup-help]').click()`);
        await evaluate(`(async()=>{await waitFor(()=>${adapter === 'packaged' ? 'helpCalls.length>0' : 'true'});})()`);
        await new Promise(resolve => setTimeout(resolve, 30));
        if (adapter === 'panel') assert.equal(helpOpens, beforeHelp + 1);
        else assert.deepEqual((await evaluate('helpCalls')).at(-1), [], 'packaged hook has no URL argument');
        await evaluate(`document.querySelector('[data-setup-help]').focus()`);
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
        await new Promise(resolve => setTimeout(resolve, 30));
        if (adapter === 'panel') assert.equal(helpOpens, beforeHelp + 2, 'Enter also opens external help');
        else assert.equal((await evaluate('helpCalls')).length, beforeHostHelp + 2);
        assert.equal(await evaluate('location.href'), beforeUrl);
        assert.deepEqual((await send('Target.getTargets')).targetInfos.filter((target: any) => ['page', 'webview'].includes(target.type)).map((target: any) => target.targetId).sort(), targets, 'no embedded popup or new browsable target');
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        assert.equal(await evaluate(`document.activeElement.hasAttribute('data-setup-choose')`), true, 'Tab follows help with the existing chooser');
        assert.equal(await evaluate(`document.querySelector('[data-setup-help]').hasAttribute('href')`), false, 'no href navigation or popup bypass');
        assert.equal(await evaluate(`document.querySelectorAll('dialog a:not([hidden])').length`), 1, 'nothing else becomes clickable');
        await evaluate(`document.querySelector('[data-setup-install]').click()`);
        await evaluate(`(async()=>{await waitFor(()=>document.querySelector('.ds-progress-status-icon').dataset.state==='running')})()`);
        const running = await evaluate(`geometry('${adapter === 'panel' ? '[data-setup-cancel]' : '[data-setup-install]'}')`); aligned(running, 'running action');
        if (adapter === 'packaged') {
          assert.equal(await evaluate(`document.querySelector('[data-setup-cancel]').hidden&&document.querySelector('[data-setup-install]').disabled`), true);
          assert.equal(await evaluate(`document.activeElement.hasAttribute('data-setup-x')`), true);
        }
        assert.equal(running.action.x, initial.action.x); assert.equal(running.action.w, initial.action.w);
        assert.equal(await evaluate(`document.querySelector('[data-setup-choose]').disabled`), true);
        const failed = adapter === 'packaged' || width === 1000;
        if (adapter === 'packaged') await evaluate(`finish({state:'failed'})`);
        else if (failed) state = 'failed';
        else await evaluate(`document.querySelector('[data-setup-cancel]').click()`);
        await evaluate(`(async()=>{await waitFor(()=>!document.querySelector('[data-setup-install]').hidden&&!document.querySelector('[data-setup-install]').disabled)})()`);
        aligned(await evaluate(`geometry('[data-setup-install]')`), 'retry Install');
        if (failed) {
          assert.equal(await evaluate(`document.querySelector('.ds-progress-status-icon').dataset.state`), 'failed', `${adapter} failure stays failed while retry is enabled`);
          assert.equal(await evaluate(`getComputedStyle(document.querySelector('.ds-progress-error')).display`), 'block');
          assert.equal(await evaluate(`document.querySelector('[data-setup-choose]').disabled`), false);
          await evaluate('choose()');
          assert.equal(await evaluate(`document.querySelector('.ds-progress-status-icon').dataset.state`), 'idle', 'choosing a file begins another attempt');
        }
        await evaluate(`document.querySelector('[data-setup-x]').click()`);
      }
      // Omitted help adds no link/separator or focus stop in either adapter.
      input = { label: 'Model file', accept: '.zip' };
      await evaluate(`delete declaration.helpLink`);
      for (const adapter of ['panel', 'packaged']) {
        await evaluate(`open('${adapter}')`);
        assert.equal(await evaluate(`document.querySelector('[data-setup-help]').hidden&&document.querySelector('[data-setup-help-separator]').hidden`), true);
        await evaluate(`document.querySelector('[data-setup-x]').click()`);
      }
      // Only author plans can omit a file; keep both idle and running actions in the original footer.
      input = null; state = 'running'; await evaluate(`open('panel')`);
      assert.equal(await evaluate(`document.querySelector('[data-setup-file]').hidden`), true);
      assert.equal(await evaluate(`document.querySelector('[data-setup-actions] [data-setup-install]')!==null`), true);
      await evaluate(`document.querySelector('[data-setup-install]').click()`);
      assert.equal(await evaluate(`document.querySelector('[data-setup-actions] [data-setup-cancel]').hidden`), false);
      await evaluate(`document.querySelector('[data-setup-cancel]').click();document.querySelector('[data-setup-x]').click()`);
      assert.equal(uploads, 6, 'packaged selections never upload');
      planFailed = true; await evaluate(`open('panel')`);
      assert.equal(await evaluate(`document.querySelector('.ds-progress-status-icon').dataset.state`), 'failed', 'plan read failure uses the same error icon');
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('.ds-progress-error')).display`), 'block');
      await evaluate(`document.querySelector('[data-setup-x]').click()`);
    });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
