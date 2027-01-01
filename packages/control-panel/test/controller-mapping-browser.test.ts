import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { sdkModuleSource } from '../src/platform/static.ts';
import { isUiModule, serveUiModule, serveVendorModule } from '../src/ui-modules.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { checkedRunPreset, runSettingsClient } from './run-settings.client.ts';

// Intent: Headset's whole first settings block, Controllers included, is one Run preset system as on Desktop: the block's Run
// presets menu is the only preset menu, and controller bindings are Headset Run values it saves, applies and resets.
// Left and Right are secondary tabs of Controllers, so one hand's bindings show at a time instead of one long list. The menu
// always offers the shipped controller schemas as Headset Run presets. The request to save over Default also requires a way back to its shipped values.
test('App > Controllers: headset apps only; bindings are Headset Run values that the block\'s one Run presets menu saves, applies and resets', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async t => {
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
  const client = runSettingsClient(server.url);
  const manifestBytes = await fs.readFile(path.join(headset, 'app.json'), 'utf8');
  try {
    // This fixture never changes plugins: a settled inventory schedules no unrelated detail redraw while a menu is open.
    server.panel.discoveryMaxAgeMs = Infinity;
    await server.panel.synchronizePluginServices(true);
    await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
    await withBrowser(async ({ navigate, evaluate, send }) => {
      const mappings = '/api/controllers/mappings', runRoute = '/api/projects/headset-proof/portable-run';
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        const mappings = ${JSON.stringify(mappings)}, runRoute = ${JSON.stringify(runRoute)};
        window.__schemaReads = 0;
        window.__runWrites = [];
        window.__presetEdits = [];
        window.__otherWrites = [];
        window.__runSettingsShown = new Set();
        document.addEventListener('run-settings-shown', e => window.__runSettingsShown.add(e.detail.id));
        window.__controllerLoadingSeen = false;
        new MutationObserver(()=>{if(document.querySelector('[data-controller-loading]'))window.__controllerLoadingSeen=true;}).observe(document,{subtree:true,childList:true});
        const realFetch = window.fetch;
        window.fetch = async (url, init) => {
          const method = init?.method ?? 'GET', route = String(url);
          if (route === mappings && method === 'GET' && ++window.__schemaReads === 1) {
            await new Promise(resolve => window.__releaseInitialSchemas = resolve);
          }
          const response = await realFetch(url, init);
          if (method === 'PUT' && route === runRoute) {
            const body = JSON.parse(init.body);
            // A held answer: the panel has saved the edit, and the page has not heard so yet.
            if (window.__holdRunWrite && body.action === 'write') { window.__holdRunWrite = false; await new Promise(resolve => window.__releaseRunWrite = resolve); }
            window.__runWrites.push({ status: response.status, body });
          } else if (method === 'PUT' && route === '/api/portable-presets') {
            window.__presetEdits.push({ status: response.status, action: JSON.parse(init.body).edit.action });
          } else if (method !== 'GET' && (route.startsWith(mappings) || route === '/api/projects/headset-proof/manifest')) window.__otherWrites.push(method + ' ' + route);
          return response;
        };
      ` });
      const until = async (expression: string) => {
        for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(100); }
        const details = await evaluate(`({alerts:[...document.querySelectorAll('[role="alert"]')].map(e=>e.textContent),
          writes:window.__runWrites?.map(write=>[write.status, write.body.action]), other:window.__otherWrites})`);
        assert.fail(`${expression}\n${JSON.stringify(details)}`);
      };
      const card = `document.querySelector('.component-settings-card')`;
      const runMenu = `${card}.querySelector('.run-presets')`;
      const open = async (id: string) => {
        await until(`!!document.querySelector('button.proj[data-id="${id}"]')`);
        await evaluate(`document.querySelector('button.proj[data-id="${id}"]').click()`);
        await until(`document.querySelector('button.proj[data-id="${id}"]')?.getAttribute('aria-current')==='true' && !!${card} && window.__runSettingsShown.has('${id}') && document.body.dataset.panelLoaded !== undefined`);
      };
      const showControllers = `!!${card}?.querySelector('.ds-controller-map')?.getClientRects().length`;
      const shown = (slot: string) => `${card}?.querySelector('[data-slot="${slot}"] .dropdown-btn')?.textContent.trim()`;
      const loadPage = () => Promise.all([
        navigate(server.url, `!!document.querySelector('button.proj')`),
        (async () => {
          await until(`!window.__fixturePreviousDocument && !!window.__releaseInitialSchemas`);
          await evaluate(`{ const release = window.__releaseInitialSchemas; window.__releaseInitialSchemas = null; release(); }`);
        })(),
      ]);
      const runWrite = async (index: number) => {
        await until(`window.__runWrites.filter(write => write.body.action === 'write').length > ${index}`);
        const { status, body } = await evaluate(`window.__runWrites.filter(write => write.body.action === 'write')[${index}]`);
        assert.equal(status, 200, JSON.stringify(body));
        return body.values;
      };
      const openRunMenu = async () => {
        await until(`!!${runMenu}?.querySelector('[data-presets-button]:not(:disabled)')`);
        await evaluate(`${runMenu}.querySelector('[data-presets-button]').click()`);
        await until(`!!${runMenu}.querySelector('.ds-preset-menu:not([hidden]) [data-preset-reset]')`);
      };
      const selectRunPreset = async (id: string) => {
        await openRunMenu();
        const applies = `window.__runWrites.filter(write => write.body.action === 'apply')`;
        const index = await evaluate(`${applies}.length`);
        await evaluate(`${runMenu}.querySelector('[data-preset-id="${id}"]').click()`);
        await until(`${applies}.length > ${index} && !!${runMenu}?.querySelector('[data-presets-button]:not(:disabled)')`);
        assert.equal(await evaluate(`${applies}[${index}].status`), 200, `Apply ${id} reached the workspace`);
      };
      const press = async (key: string) => {
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key });
      };
      await loadPage();
      await open('desktop-proof');
      assert.equal(await evaluate(`!!document.querySelector('[data-controller-settings]')`), false, 'a host app has no controller sections');
      assert.equal(await evaluate(`window.__schemaReads`), 1, 'schemas are loaded with the initial project data, not deferred until opening Controllers');

      await open('headset-proof');
      await until(showControllers);
      assert.equal(await evaluate(`window.__controllerLoadingSeen`), false, 'even a delayed cold read never renders an interim controller loading section');
      const handTabs = `[...${card}.querySelectorAll('[data-settings-section="controllers"] .ds-secondary-tabs [role=tab]')].map(e=>[e.textContent, e.getAttribute('aria-selected')])`;
      const handsShown = `[...${card}.querySelectorAll('[data-controller-settings][data-controller-hand]')].filter(e=>e.getClientRects().length).map(e=>e.dataset.controllerHand)`;
      assert.deepEqual(await evaluate(handTabs), [['Left', 'true'], ['Right', 'false']], 'Left and Right are tabs of Controllers, Left chosen first');
      assert.deepEqual(await evaluate(handsShown), ['left'], 'only the chosen hand\'s bindings show');
      assert.equal(await evaluate(`${card}.querySelector('.controller-side-label')`), null, 'the tab names the hand, so its list has no heading of its own');
      assert.equal(await evaluate(`${card}.querySelector('[data-settings-section="controllers"] > h2').textContent.trim()`), 'Controller', 'the section is titled Controller (rename asked on the approved Pointer design)');
      const handSlots = (hand: string) => ['stick-vertical', 'stick-horizontal', 'stick-press', 'face-upper', 'face-lower', hand === 'left' ? 'menu' : 'system', 'trigger', 'squeeze'].map(slot => `${hand}.${slot}`);
      for (const hand of ['left', 'right']) {
        if (hand === 'right') {
          await evaluate(`[...${card}.querySelectorAll('.ds-secondary-tabs [role=tab]')].find(e=>e.textContent==='Right').click()`);
          await until(`${card}.querySelector('.ds-secondary-tabs [aria-selected="true"]')?.textContent === 'Right' && ${handsShown}.join() === 'right'`);
        }
        assert.deepEqual(await evaluate(`[...${card}.querySelectorAll('[data-controller-hand="${hand}"] .ds-controller-callout')].map(e=>e.dataset.slot)`), handSlots(hand), 'same-colour inputs stay together in the requested order');
      }
      assert.equal(await evaluate(`${card}.querySelector('.ds-controller-half .ds-section-label')`), null, 'no dark controller header bands inside the settings sections');
      // Arrow keys move between the hand tabs as in any tab strip.
      await evaluate(`${card}.querySelector('.ds-secondary-tabs [aria-selected="true"]').focus()`);
      await press('ArrowLeft');
      await until(`${handsShown}.join() === 'left' && document.activeElement?.textContent === 'Left'`);
      await press('ArrowRight');
      await until(`${handsShown}.join() === 'right' && document.activeElement?.textContent === 'Right'`);
      assert.equal(await evaluate(`[...${card}.querySelectorAll('.settings-section-tabs [role=tab]')].map(e=>e.dataset.tab).includes('controllers')`), true, 'Controllers is a Display tab');
      assert.equal(await evaluate(`[...${card}.querySelectorAll('.settings-section-tabs [role=tab]')].map(e=>e.dataset.tab).includes('app')`), false, 'no APP tab');
      assert.deepEqual(await evaluate(`[...${card}.querySelectorAll('[data-presets-button]')].map(b=>b.getAttribute('aria-label').replace(': custom values', ''))`), ['Headset Run presets'], 'the block has one preset menu, the Run presets icon');
      assert.equal(await evaluate(`!!${runMenu}.closest('.settings-owner-heading')`), true, 'the Run presets icon sits in the block header');
      assert.equal(await evaluate(`${card}.querySelector('[name="controllerMapping"], .controller-schema-select, [data-controller-duplicate]')`), null, 'no schema choice of its own in the content');
      assert.deepEqual([await evaluate(shown('right.trigger')), await evaluate(shown('right.face-lower'))], ['Press / drag', 'None'], 'without saved bindings the app\'s own mapping (Default) shows');

      // Compact Settings keep the hand tabs and the hand chosen in them.
      await evaluate(`${card}.querySelector('[data-collapse]').click()`);
      await until(`${card}.hasAttribute('data-collapsed')`);
      await evaluate(`document.querySelector('.component-settings-card [data-tab="controllers"]').click()`);
      await until(`${handsShown}.join() === 'right'`);
      assert.deepEqual(await evaluate(handTabs), [['Left', 'false'], ['Right', 'true']], 'compact Settings keep the Left and Right tabs with Right chosen');
      assert.equal(await evaluate(`${card}.querySelector('[data-controller-hand="right"] .ds-controller-half').dataset.hand`), 'right');
      await evaluate(`${card}.querySelector('[data-collapse]').click()`);
      await until(`!${card}.hasAttribute('data-collapsed')`);
      assert.equal(await evaluate(`[...${card}.querySelectorAll('.ds-controller-menu .dropdown-btn')].filter(b=>!b.closest('[data-slot$=".system"]')).every(b=>!b.disabled)`), true, 'every binding is editable');
      assert.equal(await evaluate(`${card}.querySelector('[data-slot="right.system"]').textContent.includes('Reserved by the system')`), true);
      assert.equal(await evaluate(`${card}.querySelector('[data-slot="right.system"] .dropdown-btn').disabled`), true, 'the system button is a disabled field (76f8bcee)');

      // Menus list only the choices that fit, with this app's own actions. A binding edit is a Run edit of both hands whole.
      // Leaving compact Settings scrolls the page, and Chrome reports that scroll at the next frame; an open menu closes on
      // any scroll, so a menu opened before that frame on a busy runner closed at once. The field is brought into view, as
      // a person sees it, and opened after two frames, by when every earlier scroll has been reported.
      const faceLowerMenu = `${card}.querySelector('[data-slot="right.face-lower"] .dropdown-btn')`;
      await evaluate(`(async () => {
        ${faceLowerMenu}.scrollIntoView({ block: 'center' });
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        ${faceLowerMenu}.click();
      })()`);
      await until(`!!document.querySelector('.dropdown-list')`);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].map(o=>o.textContent.trim())`), ['None', 'Press / drag', 'Grab', 'Step value up', 'Step value down', 'Recenter panel', 'Fire'], 'None first (PR #182 item 14)');
      await evaluate(`window.__holdRunWrite = true`);
      await evaluate(`[...document.querySelectorAll('.dropdown-list [role=option]')].find(o=>o.textContent.trim()==='Fire').click()`);
      await until(`!!window.__releaseRunWrite`);
      // The next binding menu opened while the first edit is being saved stays open through the redraws that save makes.
      const stickMenu = `${card}.querySelector('[data-slot="right.stick-vertical"] .dropdown-btn')`;
      await evaluate(`(async () => {
        ${stickMenu}.scrollIntoView({ block: 'center' });
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        ${stickMenu}.click();
        window.__stickList = document.querySelector('.dropdown-list');
      })()`);
      assert.deepEqual(await evaluate(`[...window.__stickList.querySelectorAll('[role=option]')].map(o=>o.textContent.trim())`), ['None', 'Step value', 'Panel nearer / farther', 'Zoom'], 'None first (PR #182 item 14)');
      await press('End');
      // The answer draws the card again. The open menu then moves onto the new stick field, marking it expanded; a menu
      // that closed instead never marks it, so the wait below ends in a failure.
      await evaluate(`{ window.__moved = 0; new MutationObserver(records => { for (const r of records) if (r.target.isConnected && r.target.getAttribute('aria-expanded') === 'true' && r.target.closest('[data-slot="right.stick-vertical"]')) window.__moved++; })
        .observe(document.querySelector('#detail'), { subtree: true, attributes: true, attributeFilter: ['aria-expanded'] }); }`);
      await evaluate(`window.__releaseRunWrite()`);
      const first = await runWrite(0);
      assert.equal(first.controllers.right['button-a'], 'fire');
      assert.deepEqual(first.controllers.left, { trigger: 'press', squeeze: 'grab', 'thumbstick-y': 'move-panel', 'thumbstick-click': 'recenter-panel' }, 'the other hand is saved whole with it');
      await until(`window.__moved > 0 && ${shown('right.face-lower')} === 'Fire' && ${stickMenu}.getAttribute('aria-expanded') === 'true' && !!document.querySelector('.dropdown-list')`);
      assert.equal(await evaluate(`document.activeElement?.textContent.trim()`), 'Zoom', 'keyboard focus stays on the highlighted action');
      await press('Enter');
      const second = await runWrite(1);
      assert.deepEqual(second.controllers.right, { trigger: 'press', squeeze: 'grab', 'thumbstick-right': 'step-up', 'thumbstick-left': 'step-down', 'button-a': 'fire', 'thumbstick-y': 'zoom' }, 'edits in a row build on one another');
      await until(`${shown('right.stick-vertical')} === 'Zoom'`);
      assert.equal(await evaluate(checkedRunPreset()), 'custom', 'edited bindings are Custom Run values');
      assert.deepEqual((await client.view('headset-proof')).values, { controllers: second.controllers });

      // Save preset... in the block's Run presets menu keeps the bindings in a Headset Run preset.
      await openRunMenu();
      await evaluate(`${runMenu}.querySelector('[data-preset-store]').click()`);
      await until(`!!document.querySelector('[data-preset-save-name]')`);
      await evaluate(`(()=>{const name=document.querySelector('[data-preset-save-name]');name.value='Fire and zoom';name.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-preset-save-ok]').click();})()`);
      let preset: { id: string; values: unknown } | undefined;
      for (let i = 0; i < 100 && !(preset = (await client.presets('headset-proof')).find(item => item.name === 'Fire and zoom')); i++) await sleep(50);
      assert.deepEqual(preset?.values, { controllers: second.controllers }, 'the preset carries both controllers\' bindings');
      await until(`!${runMenu}.querySelector('[data-presets-button]').classList.contains('ds-presets-custom')`);
      assert.equal(await evaluate(checkedRunPreset()), preset!.id);

      // Reset to defaults clears them: the app's own mapping shows again.
      await openRunMenu();
      await evaluate(`${runMenu}.querySelector('[data-preset-reset]').click()`);
      await until(`${shown('right.face-lower')} === 'None' && ${shown('right.stick-vertical')} !== 'Zoom'`);
      // The page shows the reset at once and the panel saves it when the page's clear write answers.
      await until(`window.__runWrites.some(write => write.body.action === 'clear')`);
      assert.equal((await client.view('headset-proof')).values.controllers, undefined);

      await selectRunPreset(preset!.id);
      await until(`${shown('right.face-lower')} === 'Fire' && ${shown('right.stick-vertical')} === 'Zoom'`);
      assert.deepEqual((await client.view('headset-proof')).values, { controllers: second.controllers }, 'choosing the preset saved its bindings');

      // A reload shows what was saved.
      await loadPage();
      await open('headset-proof');
      await until(`${showControllers} && ${shown('right.face-lower')} === 'Fire' && ${shown('right.stick-vertical')} === 'Zoom'`);
      assert.deepEqual(await evaluate(handTabs), [['Left', 'false'], ['Right', 'true']], 'the chosen hand is kept after a reload');

      const override = { controllers: { ...second.controllers, right: { ...second.controllers.right, trigger: 'jump' } } };
      await client.choose('headset-proof', override);
      await until(`${card}?.querySelector('[data-slot="right.trigger"] .dropdown-btn')?.textContent.includes('Not declared by this app')`);

      const defaultId = 'builtin:default';
      const context = (id: string) => evaluate(`${runMenu}.querySelector('[data-preset-id="${id}"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }))`);
      const contextActions = `.ds-preset-context:not([hidden]) [data-preset-action]:not([hidden])`;
      const rowNames = `[...${runMenu}.querySelectorAll('[data-preset-id]')].map(row => row.dataset.presetName)`;
      await openRunMenu();
      assert.deepEqual(await evaluate(`[...${runMenu}.querySelectorAll('[data-preset-id]')].map(e=>[e.dataset.presetName, e.draggable, getComputedStyle(e.querySelector('.ds-preset-grip')).visibility])`),
        [['Default', true, 'visible'], ['Left-handed mirror', true, 'visible'], ['Trigger only', true, 'visible'], ['Fire and zoom', true, 'visible']], 'every row can reorder without changing names or values');
      await context(defaultId);
      assert.deepEqual(await evaluate(`[...${runMenu}.querySelectorAll('${contextActions}')].map(e=>e.textContent)`), ['Duplicate'], 'the original does not offer a restore or delete action');
      await press('Escape');
      await until(`!!${runMenu}.querySelector('.ds-preset-menu[hidden]')`);

      const { libraryRevision, presets } = await client.view('headset-proof');
      const reordered = await client.request('PUT', '/api/portable-presets', { platform: 'headset', revision: libraryRevision,
        edit: { action: 'reorder', order: [preset!.id, ...presets.filter((p: { id: string }) => p.id !== preset!.id).map((p: { id: string }) => p.id)] } });
      assert.equal(reordered.status, 200);
      const names = ['Fire and zoom', 'Default', 'Left-handed mirror', 'Trigger only'];
      await openRunMenu();
      await until(`${rowNames}[0] === 'Fire and zoom'`);
      await evaluate(`${runMenu}.querySelector('[data-preset-store]').click()`);
      const saveTarget = `document.querySelector('[data-preset-save-target]')`;
      await until(`!!${saveTarget}`);
      await evaluate(`${saveTarget}.closest('label').querySelector('.dropdown-btn').click()`);
      const targets = `[...document.querySelectorAll('.dropdown-list [role=option]')]`;
      assert.deepEqual(await evaluate(`${targets}.map(option => option.textContent.trim())`), ['New preset…', ...names], 'Save to mirrors the reordered named presets');
      await evaluate(`${targets}.find(option => option.textContent.trim() === 'Default').click()`);
      await evaluate(`document.querySelector('[data-preset-save-ok]').click()`);
      await until(`window.__presetEdits.some(edit => edit.action === 'overwrite')`);
      assert.equal(await evaluate(`window.__presetEdits.find(edit => edit.action === 'overwrite').status`), 200);
      await until(`!!${runMenu}?.querySelector('[data-presets-button]:not(:disabled)')`);

      await loadPage();
      await open('headset-proof');
      await openRunMenu();
      assert.deepEqual(await evaluate(rowNames), names, 'overriding Default kept its name and position after reload');
      assert.equal(await evaluate(`${runMenu}.querySelector('[data-preset-id="${defaultId}"]').getAttribute('aria-checked')`), 'true');
      await press('Escape');
      await selectRunPreset('builtin:left-handed');
      await until(`${shown('right.stick-vertical')} === 'Panel nearer / farther' && ${shown('right.stick-press')} === 'Recenter panel'`);
      assert.deepEqual((await client.view('headset-proof')).values, { controllers: {
        left: { trigger: 'press', squeeze: 'grab', 'thumbstick-up': 'step-up', 'thumbstick-right': 'step-up', 'thumbstick-down': 'step-down', 'thumbstick-left': 'step-down' },
        right: { trigger: 'press', squeeze: 'grab', 'thumbstick-y': 'move-panel', 'thumbstick-click': 'recenter-panel' },
      } }, 'the mirror swaps the Default hands, and only the bindings are set');
      assert.equal(await evaluate(checkedRunPreset()), 'builtin:left-handed');
      await selectRunPreset(defaultId);
      assert.deepEqual((await client.view('headset-proof')).values, override, 'applying Default copies the saved workspace values');

      await openRunMenu();
      await context(defaultId);
      assert.deepEqual(await evaluate(`[...${runMenu}.querySelectorAll('${contextActions}')].map(e=>e.textContent)`), ['Duplicate', 'Restore shipped preset']);
      await evaluate(`${runMenu}.querySelector('[data-preset-action="restore"]').click()`);
      await until(`window.__presetEdits.some(edit => edit.action === 'restore') && !!${runMenu}?.querySelector('[data-presets-button]:not(:disabled)')`);
      assert.equal(await evaluate(`window.__presetEdits.find(edit => edit.action === 'restore').status`), 200);
      assert.deepEqual((await client.view('headset-proof')).values, override, 'restoring the library does not write the app’s settings');
      await press('Escape');
      await selectRunPreset(defaultId);
      assert.deepEqual((await client.view('headset-proof')).values, { controllers: {
        left: { trigger: 'press', squeeze: 'grab', 'thumbstick-y': 'move-panel', 'thumbstick-click': 'recenter-panel' },
        right: { trigger: 'press', squeeze: 'grab', 'thumbstick-up': 'step-up', 'thumbstick-right': 'step-up', 'thumbstick-down': 'step-down', 'thumbstick-left': 'step-down' },
      } }, 'applying the restored Default copies the shipped bindings');

      assert.deepEqual(await evaluate(`window.__otherWrites`), [], 'nothing wrote the controller store or the app');
      assert.equal(await fs.readFile(path.join(headset, 'app.json'), 'utf8'), manifestBytes);

      // The panel and the running-lock fixture share one controller mount. Leave the Headset card so a redraw cannot dispose the fixture.
      await open('desktop-proof');
      await until(`!${card}.querySelector('[data-controller-group]')`);
      await evaluate(`(async()=>{
        const controller=await import('/features/hands/controller-mapping.js');
        const p={id:'locked-proof',manifest:{}};
        const locked=window.__lockedEditor=document.createElement('section');
        locked.innerHTML=controller.controllerSettingsHtml(p,{running:true});
        document.body.append(locked);
        await controller.mountControllerSettings(locked.querySelector('[data-controller-settings]'),p,{
          api:async(method,url)=>{if(method!=='GET')throw Error('Unexpected write');return fetch(url).then(r=>r.json());},
          running:true,edit:()=>{throw Error('Editing is locked');}
        });
      })()`);
      // Wait for both hand maps, not their menus, so a rendered map with a missing binding still reaches the lock assertion.
      await until(`window.__lockedEditor.isConnected && ['left', 'right'].every(hand =>
        window.__lockedEditor.querySelector('.ds-controller-map [data-hand="' + hand + '"]')?.getClientRects().length)`);
      const lockedBindings = await evaluate(`window.__lockedEditor.isConnected && [...window.__lockedEditor.querySelectorAll('.ds-controller-menu .dropdown-btn')].map(b=>[b.closest('[data-slot]')?.dataset.slot, b.disabled]).sort(([a],[b])=>a<b?-1:a>b?1:0)`);
      assert.deepEqual(lockedBindings, [...handSlots('left'), ...handSlots('right')].sort().map(slot => [slot, true]), 'running sessions lock every binding of both hands');
    });
  } finally { await server.close(); }
});

test('controller illustration toggles menus and tints linked controls while hovered, focused or open', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const uiDir = path.join(repo, 'packages/control-panel/ui');
  const files = new Map<string, { bytes: string | Buffer; type: string }>();
  // Interaction protocol fixture: abstract hit targets, no dependency on licensed artwork or its publication policy.
  files.set('/shared/controller-art.js', { type: 'text/javascript', bytes: `
    export const SLOT_GROUP={trigger:'trigger',squeeze:'grip','stick-vertical':'stick','stick-horizontal':'stick','stick-press':'stick','face-upper':'face','face-lower':'face',menu:'system',system:'system'};
    export const controllerAnchors=()=>({});
    export function controllerArtSvg(hand){
      const slots=['stick-press','face-upper','face-lower',hand==='left'?'menu':'system','trigger','squeeze'];
      return '<svg class="ds-controller-art" viewBox="0 0 240 352" width="240" height="352">'+slots.map((slot,i)=>
        '<g class="ds-controller-input" data-input="'+hand+'.'+slot+'" data-group="'+SLOT_GROUP[slot]+'"'+(slot==='stick-press'?' data-input-aliases="'+hand+'.stick-vertical '+hand+'.stick-horizontal"':'')+'><rect class="ds-controller-mark" data-input-fill="" x="'+(20+i%2*100)+'" y="'+(20+Math.floor(i/2)*80)+'" width="50" height="30" fill="none" pointer-events="all"/></g>'
      ).join('')+'</svg>';
    }
  ` });
  // The runtime modules exactly as the panel serves them at /sdk/.
  for (const name of ['controller-schemas.js', 'controller-mapping.js']) files.set(`/sdk/${name}`, { bytes: await sdkModuleSource(repo, name), type: 'text/javascript' });
  const html = `<!doctype html><script type="importmap">{"imports":{"react":"/vendor/react.js","react/jsx-runtime":"/vendor/react-jsx-runtime.js","react-dom":"/vendor/react-dom.js","react-dom/client":"/vendor/react-dom-client.js"}}</script><link rel="stylesheet" href="/design-system/design-system.css"><main id="map"></main><button id="outside">Outside</button><script type="module">
    import {mountControllerMap} from '/features/hands/controller-map.js';
    import {installDropdowns,closeDropdown} from '/design-system/design-system.js';
    const root=document.querySelector('#map');
    mountControllerMap(root,{bindings:{left:{},right:{}},actions:[{id:'fire',label:'Fire',kind:'button'},{id:'zoom',label:'Zoom',kind:'axis'}]});installDropdowns(document);window.__closeDropdown=closeDropdown;window.__ready=true;
  </script>`;
  // The map is a React module, so the fixture serves the bundled React and the panel's own sources beside the two stand-ins.
  const server = http.createServer(async (request, response) => {
    const url = request.url ?? '';
    if (url === '/') { response.writeHead(200, { 'content-type': 'text/html' }); response.end(html); return; }
    if (url.startsWith('/vendor/') && await serveVendorModule(response, url.slice('/vendor/'.length))) return;
    const stub = files.get(url);
    if (!stub && isUiModule(url)) return serveUiModule(response, uiDir, url);
    const file = stub ?? (/^\/(design-system|features|shared)\/[\w./-]+$/.test(url) && !url.includes('..')
      ? await fs.readFile(path.join(uiDir, url)).then(bytes => ({ bytes, type: url.endsWith('.css') ? 'text/css' : url.endsWith('.svg') ? 'image/svg+xml' : 'text/javascript' }), () => undefined) : undefined);
    response.writeHead(file ? 200 : 404, { 'content-type': file?.type ?? 'text/plain' }); response.end(file?.bytes ?? 'Not found');
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1100, deviceScaleFactor: 1, mobile: false });
      await navigate(`http://127.0.0.1:${(server.address() as { port: number }).port}/`, 'window.__ready');
      assert.deepEqual(await evaluate(`(()=>{const menus=[...document.querySelectorAll('.ds-controller-callout:not([data-reserved]) .dropdown')];return {count:menus.length,noneFirst:menus.every(e=>e.dataset.options.split('|')[0]==='none')};})()`), { count: 15, noneFirst: true }, 'None leads every assignable mapping menu on both hands');
      const selector = (key: string) => `.ds-controller-art [data-input="${key}"] [data-input-fill]`;
      const click = async (key: string) => {
        const point = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector(key))}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point });
      };
      const opened = (key: string) => evaluate(`document.querySelector('[data-slot="${key}"] .dropdown-btn').getAttribute('aria-expanded')==='true'`);
      // Simulate the usual outside-pointerdown trap, even if the shared single-select currently closes on click.
      await evaluate(`document.addEventListener('pointerdown',e=>{if(e.target.closest('.ds-controller-art'))window.__closeDropdown();},true)`);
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
        await evaluate(`document.querySelector('#outside').click();document.querySelector('#outside').focus();document.querySelector('.ds-controller-map').dispatchEvent(new MouseEvent('mouseout',{bubbles:true,relatedTarget:document.body}))`);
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
