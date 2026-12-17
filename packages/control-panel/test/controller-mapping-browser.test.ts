import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { test } from 'node:test';
import { createServer, sdkModuleSource } from '../src/server.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { runSettingsRead } from './run-settings.client.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

test('Settings > Controllers: headset apps only, shipped presets are editable, choosing one saves it, edits save to the app Custom and survive a reload', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'ctrl-mapping-browser' });
  const app = async (folder: string, manifest: object) => {
    const dir = path.join(workspace, 'projects/Apps', folder);
    await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
    await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ kind: 'app', entry: 'dist', display: 'desktop', inputs: ['mouse'], ...manifest }));
    await fs.writeFile(path.join(dir, 'dist/index.html'), '<title>proof</title>');
    return dir;
  };
  const headset = await app('headset-proof', { name: 'Headset proof', target: 'webxr', platform: 'headset',
    controllerActions: [{ id: 'fire', label: 'Fire', kind: 'button' }, { id: 'zoom', label: 'Zoom', kind: 'axis' }] });
  await app('desktop-proof', { name: 'Desktop proof' });
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }, { dir: repo, packager: { ...packager, name: 'headset', label: 'Headset', target: 'webxr' as const, standalone: false, validate: () => [] }, run: HEADSET_DECLARATION }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  const manifest = () => fs.readFile(path.join(headset, 'app.json'), 'utf8').then(JSON.parse);
  const storeFile = path.join(workspace, 'config/controllers/mappings.json');
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        window.__schemaReads=0;window.__controllerLoadingSeen=false;
        new MutationObserver(()=>{if(document.querySelector('[data-controller-loading]'))window.__controllerLoadingSeen=true;}).observe(document,{subtree:true,childList:true});
        const realFetch=window.fetch;
        window.fetch=async(...args)=>{
          const url=String(args[0]);
          if(url.endsWith('/api/controllers/mappings')&&++window.__schemaReads===1)await new Promise(r=>setTimeout(r,350));
          const response=await realFetch(...args);
          if(url.endsWith('/api/monitors'))void response.clone().text().then(()=>setTimeout(()=>window.__startupMetadataReady=true,100));
          return response;
        };
      ` });
      const until = async (expression: string) => {
        for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(100); }
        const details = await evaluate(`(async()=>({presets:document.querySelector('[data-controller-presets]')?.innerHTML,alerts:[...document.querySelectorAll('[role="alert"]')].map(e=>e.textContent),store:await fetch('/api/controllers/mappings').then(r=>r.json())}))()`);
        assert.fail(`${expression}\n${JSON.stringify(details)}`);
      };
      const section = `document.querySelector('#component-settings')`;
      const card = `document.querySelector('.component-settings-card')`;
      const presets = `${card}.querySelector('[data-controller-presets]')`;
      const openPresets = async () => {
        await until(`!!${presets}?.querySelector('[data-presets-button]:not(:disabled)')`);
        await evaluate(`${presets}.querySelector('[data-presets-button]').click()`);
        await until(`!!${presets}.querySelector('.xrb-preset-menu:not([hidden]) [data-preset-id]')`);
      };
      const open = async (id: string) => {
        await until(`!!document.querySelector('button.proj[data-id="${id}"]')`);
        await evaluate(`document.querySelector('button.proj[data-id="${id}"]').click()`);
        await until(`document.querySelector('button.proj[data-id="${id}"]').getAttribute('aria-current')==='true' && !!document.querySelector('.component-settings-card') && ${runSettingsRead(id)}`);
        // The Run settings read redraws Settings once it lands (and with it the schema menu): let it settle before acting.
        await sleep(300);
      };
      const showControllers = `(()=>{const tab=[...document.querySelectorAll('.settings-section-tabs [role=tab]')].find(t=>t.dataset.tab==='app');if(tab&&!document.querySelector('.settings-section-tabs').hidden)tab.click();return !!${section}?.querySelector('.xrb-controller-map');})()`;
      const choose = async (slot: string, label: string) => {
        await evaluate(`${section}.querySelector('[data-slot="${slot}"] .dropdown-btn').click()`);
        await until(`!!document.querySelector('.dropdown-list')`);
        await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].find(o=>o.textContent.trim().startsWith('${label}')).click()`);
      };
      await navigate(server.url, `!!document.querySelector('button.proj')`);
      await open('desktop-proof');
      await sleep(500);
      assert.equal(await evaluate(`!!document.querySelector('[data-controller-settings]')`), false, 'a host app has no controller sections');
      assert.equal(await evaluate(`!!document.querySelector('[data-controller-presets]')`), false, 'a host app has no controller presets icon');
      assert.equal(await evaluate(`window.__schemaReads`), 1, 'schemas are loaded with the initial project data, not deferred until opening Controllers');
      // Startup provider/monitor metadata can replace the card; finish that independent work before mutation races.
      await until(`window.__startupMetadataReady`);

      await open('headset-proof');
      await until(showControllers);
      assert.equal(await evaluate(`window.__controllerLoadingSeen`), false, 'even a delayed cold read never renders an interim controller loading section');
      await until(`!!${presets}?.querySelector('[data-presets-button]')`);
      assert.deepEqual(await evaluate(`[...${card}.querySelectorAll('[data-settings-key="app"] [data-controller-group] [data-controller-settings] > h4')].map(e=>e.textContent)`), ['Left', 'Right'], 'Left and Right are groups of Controllers inside APP');
      assert.equal(await evaluate(`${card}.querySelector('[data-controller-group] .settings-subgroup-heading h3').textContent.trim()`), 'Controllers');
      for (const hand of ['left', 'right']) {
        const order = ['stick-vertical', 'stick-horizontal', 'stick-press', 'face-upper', 'face-lower', hand === 'left' ? 'menu' : 'system', 'trigger', 'squeeze'].map(slot => `${hand}.${slot}`);
        assert.deepEqual(await evaluate(`[...${card}.querySelectorAll('[data-controller-hand="${hand}"] .xrb-controller-callout')].map(e=>e.dataset.slot)`), order, 'same-colour inputs stay together in the requested order');
      }
      assert.equal(await evaluate(`${section}.querySelector('.xrb-controller-half .xrb-section-label')`), null, 'no dark controller header bands inside the settings sections');
      assert.deepEqual(await evaluate(`[...${card}.querySelectorAll('.settings-section-tabs [role=tab]')].map(e=>e.dataset.tab)`), ['general', 'app'], 'no LEFT or RIGHT tab: GENERAL, then the pinned APP');
      assert.equal(await evaluate(`!!${presets}.closest('[data-controller-group] .settings-subgroup-heading') && !${presets}.closest('.settings-owner-heading')`), true, 'the schema menu sits on the Controllers heading, not the Settings header');
      assert.deepEqual(await evaluate(`[...${card}.querySelectorAll('.settings-owner-heading [data-presets-button]')].map(b=>b.getAttribute('aria-label').replace(': custom values', ''))`), ['Headset Run presets'], 'the Settings header has only the Run presets icon');
      assert.equal(await evaluate(`${presets}.querySelector('[data-presets-button]').getAttribute('aria-label').startsWith('Controller schemas')`), true);
      assert.equal(await evaluate(`${section}.querySelector('.controller-schema-select, [data-controller-duplicate]')`), null, 'no schema selector or preset management controls in the content');
      assert.equal(await evaluate(`${section}.textContent.includes('Built-in schemas are read-only')`), false, 'no built-in instructional text');
      assert.equal(await evaluate(`${section}.querySelector('[name="controllerMapping"]').value`), 'default');

      // Compact Settings keep the header preset control; opening it never toggles the card.
      await evaluate(`${card}.querySelector('[data-collapse]').click()`);
      await until(`${card}.hasAttribute('data-collapsed')`);
      // A stalled background refresh must not replace the cached rows with a Loading menu on the first click.
      assert.equal(await evaluate(`(()=>{
        const real=window.fetch;window.__presetResponses=[];window.__holdPresetRefresh=true;
        window.fetch=async(...args)=>{const response=await real(...args);if(String(args[0]).endsWith('/api/controllers/mappings')&&window.__holdPresetRefresh)await new Promise(r=>window.__presetResponses.push(r));return response;};
        window.__restorePresetFetch=()=>{window.__holdPresetRefresh=false;window.__presetResponses.splice(0).forEach(r=>r());window.fetch=real;};
        ${presets}.querySelector('[data-presets-button]').click();
        return !!${presets}.querySelector('.xrb-preset-menu:not([hidden]) [data-preset-id="default"]')&&!${presets}.textContent.includes('Loading presets');
      })()`), true, 'the first click synchronously shows cached schemas while a refresh is pending');
      await evaluate(`window.__restorePresetFetch()`);
      assert.equal(await evaluate(`${card}.hasAttribute('data-collapsed')`), true);
      assert.equal(await evaluate(`${presets}.querySelector('[data-preset-id="default"]').getAttribute('aria-checked')`), 'true');
      await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await evaluate(`${card}.querySelector('[data-tab="app"]').click()`);
      assert.equal(await evaluate(`[...${card}.querySelectorAll('[data-controller-hand]')].every(e=>e.getClientRects().length>0)`), true, 'compact APP shows both controller sides together');
      assert.equal(await evaluate(`${card}.querySelector('[data-controller-hand="right"] .xrb-controller-half').dataset.hand`), 'right');
      await evaluate(`${card}.querySelector('[data-collapse]').click()`);
      await until(`!${card}.hasAttribute('data-collapsed')`);
      assert.equal(await evaluate(`[...${section}.querySelectorAll('.xrb-controller-menu .dropdown-btn')].filter(b=>!b.closest('[data-slot$=".system"]')).every(b=>!b.disabled)`), true, 'a built-in is editable: an edit becomes the app Custom (PR #182 item 21, task 21.1)');
      assert.equal(await evaluate(`${section}.querySelector('[data-slot="right.system"]').textContent.includes('Reserved by the system')`), true);
      assert.equal(await evaluate(`${section}.querySelector('[data-slot="right.system"] .dropdown-btn').disabled`), true, 'the system button is a disabled field (76f8bcee)');

      // Duplicate is available only in the preset context menu, including for the shipped Default.
      await openPresets();
      await evaluate(`${presets}.querySelector('[data-preset-id="default"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 100, clientY: 100 }))`);
      assert.deepEqual(await evaluate(`[...${presets}.querySelectorAll('.xrb-preset-context button:not([hidden])')].map(b=>b.textContent.trim())`), ['Rename', 'Duplicate', 'Delete'], 'shipped defaults are editable presets (12a991e0)');
      await evaluate(`${presets}.querySelector('[data-preset-action="duplicate"]').click()`);
      await until(`fetch('/api/controllers/mappings').then(r=>r.json()).then(s=>s.schemas.some(p=>p.name==='Default copy'))`);
      // Independent startup metadata may redraw the Settings card; the saved copy must still be selectable.
      if (await evaluate(`${presets}.querySelector('.xrb-preset-menu').hidden`)) await openPresets();
      await until(`!!${presets}.querySelector('[data-preset-name="Default copy"]')`);
      // The menu ignores clicks while its Duplicate is still finishing (button disabled).
      await until(`!${presets}.querySelector('[data-presets-button]').disabled`);
      if (await evaluate(`${presets}.querySelector('.xrb-preset-menu').hidden`)) await openPresets();
      const id = await evaluate(`${presets}.querySelector('[data-preset-name="Default copy"]').dataset.presetId`);
      await evaluate(`${presets}.querySelector('[data-preset-name="Default copy"]').click()`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(d=>d.projects.find(p=>p.id==='headset-proof')?.manifest.controllerMapping===${JSON.stringify(id)})`);
      assert.equal((await manifest()).controllerMapping, id);
      await until(`${showControllers} && ${section}.querySelector('[name="controllerMapping"]').value===${JSON.stringify(id)}`);
      await until(`[...${section}.querySelectorAll('.xrb-controller-menu .dropdown-btn')].filter(b=>!b.closest('[data-slot$=".system"]')).every(b=>!b.disabled)`);

      // Menus list only the choices that fit, with this app's own actions.
      await evaluate(`${section}.querySelector('[data-slot="right.face-lower"] .dropdown-btn').click()`);
      await until(`!!document.querySelector('.dropdown-list')`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].map(o=>o.textContent.trim())`), ['None', 'Press / drag', 'Grab', 'Step value up', 'Step value down', 'Recenter panel', 'Fire'], 'None first (PR #182 item 14)');
      await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].find(o=>o.textContent.trim()==='Fire').click()`);
      for (let i = 0; i < 50; i++) { const s = JSON.parse(await fs.readFile(storeFile, 'utf8').catch(() => '{"schemas":[]}')); if (s.schemas.find(x=>x.owner==='headset-proof')?.bindings.right['button-a'] === 'fire') break; await sleep(100); }
      assert.equal(JSON.parse(await fs.readFile(storeFile, 'utf8')).schemas.find(x=>x.owner==='headset-proof').bindings.right['button-a'], 'fire');
      await evaluate(`${section}.querySelector('[data-slot="right.stick-vertical"] .dropdown-btn').click()`);
      await until(`!!document.querySelector('.dropdown-list')`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].map(o=>o.textContent.trim())`), ['None', 'Step value', 'Panel nearer / farther', 'Zoom'], 'None first (PR #182 item 14)');
      await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].find(o=>o.textContent.trim()==='Zoom').click()`);
      for (let i = 0; i < 50; i++) { const s = JSON.parse(await fs.readFile(storeFile, 'utf8')); if (s.schemas.find(x=>x.owner==='headset-proof').bindings.right['thumbstick-y'] === 'zoom') break; await sleep(100); }
      assert.deepEqual(JSON.parse(await fs.readFile(storeFile, 'utf8')).schemas.find(x=>x.owner==='headset-proof').bindings.right, { trigger: 'press', squeeze: 'grab', 'thumbstick-right': 'step-up', 'thumbstick-left': 'step-down', 'button-a': 'fire', 'thumbstick-y': 'zoom' });

      // A reload shows what was saved.
      await navigate(server.url, `!!document.querySelector('button.proj')`);
      await open('headset-proof');
      await until(showControllers);
      assert.equal(await evaluate(`${section}.querySelector('[data-slot="right.face-lower"] .dropdown-btn').textContent.trim()`), 'Fire');
      assert.equal(await evaluate(`${section}.querySelector('[data-slot="right.stick-vertical"] .dropdown-btn').textContent.trim()`), 'Zoom');

      // An action the app does not declare is kept and marked.
      const store = JSON.parse(await fs.readFile(storeFile, 'utf8')), custom = store.schemas.find(x=>x.owner==='headset-proof');
      const answer = await evaluate(`fetch('/api/controllers/mappings/custom',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({owner:'headset-proof',revision:${JSON.stringify((await (await fetch(`${server.url}api/controllers/mappings`)).json()).revision)},bindings:${JSON.stringify({ ...custom.bindings, right: { ...custom.bindings.right, trigger: 'jump' } })}})}).then(r=>r.status)`);
      assert.equal(answer, 200);
      await until(`${section}?.querySelector('[data-slot="right.trigger"] .dropdown-btn')?.textContent.includes('Not declared by this app')`);

      // Regression: the change event for this page's own save can arrive before that save's answer. The section must not
      // redraw then, or a menu opened meanwhile vanishes and the next choice is lost. Hold the save's answer and the
      // schemas read the event starts, open the next menu, let the real event arrive, then release both.
      await evaluate(`(()=>{window.__seen=0;window.__events=new EventSource('/api/events');window.__events.addEventListener('controller-mappings-changed',()=>window.__seen++);
        window.__held=[];window.__hold=true;const real=window.fetch;
        window.fetch=async(url,init)=>{const r=await real(url,init);const u=String(url),m=(init?.method??'GET').toUpperCase();
          if(window.__hold&&((m==='PUT'&&u.includes('/bindings'))||(m==='GET'&&u.endsWith('/api/controllers/mappings'))))await new Promise(res=>window.__held.push(res));return r;};return true;})()`);
      await until(`window.__events.readyState===1`);
      await choose('left.face-lower', 'Grab');
      await until(`window.__seen>=1 && window.__held.length>=1`);
      await evaluate(`${section}.querySelector('[data-slot="right.squeeze"] .dropdown-btn').click()`);
      await until(`!!document.querySelector('.dropdown-list')`);
      await sleep(300);
      await evaluate(`window.__hold=false;window.__held.splice(0).forEach(r=>r());true`);
      await sleep(500);
      assert.equal(await evaluate(`${section}.querySelector('[data-slot="right.squeeze"] .dropdown-btn')?.getAttribute('aria-expanded')`), 'true', 'the menu opened during the save stays open');
      await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].find(o=>o.textContent.trim()==='Step value up').click()`);
      for (let i = 0; i < 50; i++) { const b = JSON.parse(await fs.readFile(storeFile, 'utf8')).schemas.find(x=>x.owner==='headset-proof').bindings; if (b.left['button-x'] === 'grab' && b.right.squeeze === 'step-up') break; await sleep(100); }
      const both = JSON.parse(await fs.readFile(storeFile, 'utf8')).schemas.find(x=>x.owner==='headset-proof').bindings;
      assert.deepEqual([both.left['button-x'], both.right.squeeze], ['grab', 'step-up'], 'both choices are saved');
      await evaluate(`window.__events.close();true`);

      // Back to a built-in through the header menu, also after leaving and returning to the app.
      await open('desktop-proof');
      assert.equal(await evaluate(`!!document.querySelector('[data-controller-presets]')`), false);
      await open('headset-proof');
      await until(showControllers);
      await openPresets();
      assert.equal(await evaluate(`${presets}.querySelector('[aria-checked="true"]').hasAttribute('data-preset-custom')`), true, 'edited bindings show as the app Custom (12a991e0)');
      await evaluate(`${presets}.querySelector('[data-preset-id="trigger-only"]').click()`);
      await until(`fetch('/api/projects').then(r=>r.json()).then(d=>d.projects.find(p=>p.id==='headset-proof')?.manifest.controllerMapping==='trigger-only')`);
      assert.equal((await manifest()).controllerMapping, 'trigger-only');
      await until(`${section}.querySelector('[name="controllerMapping"]').value==='trigger-only'`);

      // Exercise the editor's running lock with an editable schema, without starting an app or device.
      await evaluate(`(async()=>{
        const controller=await import('/controller-mapping.js');
        const p={id:'locked-proof',manifest:{controllerMapping:${JSON.stringify(id)}}};
        const locked=document.createElement('section');locked.className='component-settings-card';locked.dataset.lockedProof='';
        locked.innerHTML='<div class="settings-owner-heading"><span data-controller-presets></span></div>'+controller.controllerSettingsHtml(p,{running:true});
        document.body.append(locked);
        await controller.mountControllerSettings(locked.querySelector('[data-controller-settings]'),p,{
          api:async(method,url)=>{if(method!=='GET')throw Error('Unexpected write');return fetch(url).then(r=>r.json());},
          running:true,selectSchema:()=>{throw Error('Selection is locked');}
        });
      })()`);
      await until(`document.querySelector('[data-locked-proof] [data-presets-button]')?.disabled`);
      assert.equal(await evaluate(`[...document.querySelectorAll('[data-locked-proof] .xrb-controller-menu .dropdown-btn')].every(b=>b.disabled)`), true, 'running sessions lock editable bindings too');
      assert.equal(await evaluate(`document.querySelector('[data-locked-proof] [data-presets-button]').dataset.tooltip`), 'Locked while the app runs');
    });
  } finally { await server.close(); }
});

test('controller illustration toggles menus and tints linked controls while hovered, focused or open', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const files = new Map<string, { bytes: string | Buffer; type: string }>();
  for (const name of ['controller-map.js', 'design-system.js', 'design-system.css', 'scrollbars.js', 'workspace-layout.js', 'range-control.js', 'tab-reorder.js', 'horizontal-drop.js', 'dom-controls.js']) {
    files.set(`/${name}`, { bytes: await fs.readFile(path.join(repo, 'packages/control-panel/ui', name)), type: name.endsWith('.css') ? 'text/css' : name.endsWith('.svg') ? 'image/svg+xml' : 'text/javascript' });
  }
  // Interaction protocol fixture: abstract hit targets, no dependency on licensed artwork or its publication policy.
  files.set('/controller-art.js', { type: 'text/javascript', bytes: `
    export const SLOT_GROUP={trigger:'trigger',squeeze:'grip','stick-vertical':'stick','stick-horizontal':'stick','stick-press':'stick','face-upper':'face','face-lower':'face',menu:'system',system:'system'};
    export const controllerAnchors=()=>({});
    export function controllerArtSvg(hand){
      const slots=['stick-press','face-upper','face-lower',hand==='left'?'menu':'system','trigger','squeeze'];
      return '<svg class="xrb-controller-art" viewBox="0 0 240 352" width="240" height="352">'+slots.map((slot,i)=>
        '<g class="xrb-controller-input" data-input="'+hand+'.'+slot+'" data-group="'+SLOT_GROUP[slot]+'"'+(slot==='stick-press'?' data-input-aliases="'+hand+'.stick-vertical '+hand+'.stick-horizontal"':'')+'><rect class="xrb-controller-mark" data-input-fill="" x="'+(20+i%2*100)+'" y="'+(20+Math.floor(i/2)*80)+'" width="50" height="30" fill="none" pointer-events="all"/></g>'
      ).join('')+'</svg>';
    }
  ` });
  // The runtime modules exactly as the panel serves them at /sdk/.
  for (const name of ['controller-schemas.js', 'controller-mapping.js']) files.set(`/sdk/${name}`, { bytes: await sdkModuleSource(repo, name), type: 'text/javascript' });
  const html = `<!doctype html><link rel="stylesheet" href="/design-system.css"><main id="map"></main><button id="outside">Outside</button><script type="module">
    import {controllerMapHtml,mountControllerMap} from '/controller-map.js';
    import {installDropdowns,closeDropdown} from '/design-system.js';
    const root=document.querySelector('#map');root.innerHTML=controllerMapHtml({bindings:{left:{},right:{}},actions:[{id:'fire',label:'Fire',kind:'button'},{id:'zoom',label:'Zoom',kind:'axis'}]});
    mountControllerMap(root);installDropdowns(document);window.__closeDropdown=closeDropdown;window.__ready=true;
  </script>`;
  const server = http.createServer((request, response) => {
    if (request.url === '/') { response.writeHead(200, { 'content-type': 'text/html' }); response.end(html); return; }
    const file = files.get(request.url ?? '');
    response.writeHead(file ? 200 : 404, { 'content-type': file?.type ?? 'text/plain' }); response.end(file?.bytes ?? 'Not found');
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1100, deviceScaleFactor: 1, mobile: false });
      await navigate(`http://127.0.0.1:${(server.address() as { port: number }).port}/`, 'window.__ready');
      assert.deepEqual(await evaluate(`(()=>{const menus=[...document.querySelectorAll('.xrb-controller-callout:not([data-reserved]) .dropdown')];return {count:menus.length,noneFirst:menus.every(e=>e.dataset.options.split('|')[0]==='none')};})()`), { count: 15, noneFirst: true }, 'None leads every assignable mapping menu on both hands');
      const selector = (key: string) => `.xrb-controller-art [data-input="${key}"] [data-input-fill]`;
      const click = async (key: string) => {
        const point = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector(key))}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point });
      };
      const opened = (key: string) => evaluate(`document.querySelector('[data-slot="${key}"] .dropdown-btn').getAttribute('aria-expanded')==='true'`);
      // Simulate the usual outside-pointerdown trap, even if the shared single-select currently closes on click.
      await evaluate(`document.addEventListener('pointerdown',e=>{if(e.target.closest('.xrb-controller-art'))window.__closeDropdown();},true)`);
      for (const hand of ['left', 'right']) {
        const first = `${hand}.face-upper`, next = `${hand}.face-lower`;
        await click(first); assert.equal(await opened(first), true);
        assert.equal(await evaluate(`document.querySelector('.dropdown-list [role="option"]').textContent.trim()`), 'None');
        await click(first); assert.equal(await opened(first), false, 'second physical pointer click ends closed');
        await click(first); await click(next);
        assert.equal(await opened(first), false); assert.equal(await opened(next), true, 'another control switches the menu');
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1590, y: 1090 });
        assert.equal(await evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector(next))})).fillOpacity`), '0.15', 'open menu pins the tint after the pointer leaves');
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape' });
        assert.equal(await opened(next), false, 'Escape still closes');
        await click(first);
        await evaluate(`document.querySelector('#outside').click();document.querySelector('#outside').focus();document.querySelector('.xrb-controller-map').dispatchEvent(new MouseEvent('mouseout',{bubbles:true,relatedTarget:document.body}))`);
        assert.equal(await opened(first), false, 'outside click still closes');
        for (const slot of ['stick-vertical', 'stick-horizontal', 'stick-press', 'face-upper', 'face-lower', hand === 'left' ? 'menu' : 'system', 'trigger', 'squeeze']) {
          const key = `${hand}.${slot}`;
          assert.equal(await evaluate(`(()=>{const row=document.querySelector('[data-slot="${key}"]');row.dispatchEvent(new FocusEvent('focusin',{bubbles:true}));const g=document.querySelector('[data-input="${key}"], [data-input-aliases~="${key}"]');return getComputedStyle(g.querySelector('[data-input-fill]')).fillOpacity==='0.15'&&getComputedStyle(g.querySelector('[data-input-fill]')).fill!=='none';})()`), true, `${key} linked row tints the shape`);
          await evaluate(`document.querySelector('[data-slot="${key}"]').dispatchEvent(new FocusEvent('focusout',{bubbles:true,relatedTarget:document.body}))`);
        }
      }
      assert.equal(await evaluate(`[...document.querySelectorAll('[data-input-fill]')].every(e=>getComputedStyle(e).fill==='none')`), true, 'idle controls have no fill');
    });
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
});
