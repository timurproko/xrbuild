import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('workspace presets import once, reload all editors, retain their check and list only added presets', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const scratch = await temporaryDirectory(t, { prefix: 'preset-menu' });
  const port = await freePort(), app = createServer({ repo: path.resolve(import.meta.dirname, '../../..'), workspace: path.join(scratch, 'workspace'), port });
  app.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      const url = `http://127.0.0.1:${port}/hands/`;
      const wait = async (expression: string, message = expression) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(message); };
      const open = async () => { await wait(`!document.querySelector('[data-presets-button]').disabled`); await evaluate(`document.querySelector('[data-presets-button]').click()`); await wait(`!document.querySelector('.hands-presets-menu').hidden && !!document.querySelector('[data-preset-store]')`); };
      const context = async (id: string) => evaluate(`document.querySelector('[data-preset-id="${id}"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:200}))`);
      await navigate(url, `!!document.querySelector('[data-field="sizeFactor"]')?.value`);
      await evaluate(`localStorage.setItem('xrb.hands.presets.v2',JSON.stringify([{name:'Imported',values:{adjust:{sizeFactor:1.2,'offsetMm.x':15}}}]))`);
      await navigate(url, `document.querySelector('[data-field="sizeFactor"]')?.value==='1'`);
      await wait(`localStorage.getItem('xrb.hands.presets.v2')===null`);
      await open();
      assert.equal(await evaluate(`import('/design-system/design-system.js').then(({iconSvg})=>{const expected=document.createElement('div');expected.innerHTML=iconSvg('presets');return document.querySelector('[data-presets-button]').innerHTML===expected.innerHTML})`), true, 'the Presets button uses the shared stacked-presets icon');
      assert.ok(await evaluate(`Array.from(document.querySelectorAll('[data-preset-name][aria-checked="true"]')).every(row=>{const label=row.querySelector('.ds-preset-label').getBoundingClientRect(),check=getComputedStyle(row,'::after'),r=row.getBoundingClientRect(),centre=r.right-parseFloat(check.right);return check.position==='absolute'&&centre-5>=label.right&&r.right-centre<20})`), 'the preset in use is checked at the right edge, as a dropdown\'s choice is, with no leading check column');
      assert.equal(await evaluate(`document.querySelector('[data-preset-id="default"]')`), null, 'the base settings are not a listed preset');
      assert.equal(await evaluate(`document.querySelector('.hands-presets-menu [data-preset-id][aria-checked="true"]')`), null, 'no preset is checked while the base settings apply');
      assert.equal(await evaluate(`document.querySelector('.hands-presets-menu [data-preset-custom]')?.getAttribute('aria-checked')`), 'true', 'Custom is checked instead');
      assert.ok(await evaluate(`(()=>{const b=document.querySelector('[data-presets-button]').getBoundingClientRect(),p=document.querySelector('.hands-panel').getBoundingClientRect(),inset=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--card-inline'))-6+1;return Math.abs(p.right-b.right-inset)<1})()`), 'preset icon uses the same trailing inset as Folder/JSON header actions');
      assert.equal(await evaluate(`document.querySelector('#hands-post-empty').textContent`), 'No plugins installed.');
      assert.deepEqual(await evaluate(`(()=>{const r=document.querySelector('.hands-presets-menu').getBoundingClientRect();return [r.left>=0,r.right<=innerWidth,r.top>=0,r.bottom<=innerHeight]})()`), [true, true, true, true]);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-preset-id]')].map(e=>e.dataset.presetName)`), ['Imported']);
      assert.equal(await evaluate(`document.querySelector('[data-preset-store]').disabled`), false);
      await evaluate(`window.presetDocumentMarker=true;document.querySelector('.hands-presets-context').hidden=true;document.querySelector('[data-preset-name="Imported"]').click()`);
      await wait(`document.querySelector('[data-field="sizeFactor"]')?.value==='1.2'`);
      assert.equal(await evaluate(`document.querySelector('[data-field="offsetMm.x"]').value`), '15');
      assert.equal(await evaluate(`window.presetDocumentMarker`), true, 'selection reloads editors without retiring the live page');
      await evaluate(`document.querySelector('[data-tab="geometry"]').click();{const f=document.querySelector('[data-field="sizeFactor"]');f.value='1.3';f.dispatchEvent(new Event('change',{bubbles:true}))}`);
      await wait(`document.getElementById('hands-adjustments-root').dataset.dirty==='false' && document.getElementById('hands-adjustments-root').dataset.saving==='false'`);
      await open();
      // The save ends before the page follows it to Custom, and an opened menu draws the list it holds before its own read
      // returns: on a busy runner that list still had Imported checked.
      await wait(`document.querySelector('[data-preset-name="Imported"]')?.getAttribute('aria-checked')==='false' && document.querySelector('.hands-presets-menu [data-preset-custom]')?.getAttribute('aria-checked')==='true'`, 'an edit moves to Custom and leaves the preset as saved');
      const id = await evaluate(`document.querySelector('[data-preset-name="Imported"]').dataset.presetId`);
      await context(id); await evaluate(`document.querySelector('[data-preset-action="rename"]').click();document.querySelector('[data-preset-input]').value='Renamed';document.querySelector('[data-preset-input]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`);
      await wait(`!!document.querySelector('[data-preset-name="Renamed"]')`);
      assert.equal(await evaluate(`document.querySelector('[data-preset-name="Renamed"]').dataset.presetId`), id);
      await context(id); await evaluate(`document.querySelector('[data-preset-action="duplicate"]').click()`);
      // The copy has the preset's saved values, not the Custom edit.
      await wait(`document.querySelector('[data-field="sizeFactor"]')?.value==='1.2' && document.querySelector('.hands-presets-menu')?.hidden`);
      await open(); await wait(`!!document.querySelector('[data-preset-name="Renamed copy"]')`);
      const copy = await evaluate(`document.querySelector('[data-preset-name="Renamed copy"]').dataset.presetId`);
      await context(copy); await evaluate(`document.querySelector('[data-preset-action="delete"]').click()`);
      assert.equal(await evaluate(`document.querySelector('[data-preset-action="delete"]').textContent`), 'Confirm delete', 'like Debug, deleting asks once more');
      await evaluate(`document.querySelector('[data-preset-action="delete"]').click()`);
      // Deleting the preset in use keeps its values: they become Custom.
      await open(); await wait(`!document.querySelector('[data-preset-name="Renamed copy"]') && document.querySelector('.hands-presets-menu [data-preset-custom]')?.getAttribute('aria-checked')==='true'`);
      assert.equal(await evaluate(`document.querySelector('[data-field="sizeFactor"]').value`), '1.2');
      await evaluate(`(()=>{
        const fetchPreset = window.fetch;
        let holding = true;
        window.heldPresetReads = [];
        window.releasePresetReads = () => {
          holding = false;
          window.fetch = fetchPreset;
          window.heldPresetReads.splice(0).forEach(release => release());
        };
        window.fetch = async (...args) => {
          const response = await fetchPreset(...args);
          // A request already awaiting fetch must not join the hold after its last release.
          if (holding && String(args[0]) === '/api/hands/correction?presetId=${id}') {
            await new Promise(resolve => window.heldPresetReads.push(resolve));
          }
          return response;
        };
        document.querySelector('[data-preset-id="${id}"]').click();
      })()`);
      await wait(`window.heldPresetReads.length>=2`);
      await evaluate(`(async()=>{window.heldPresetReads.splice(0,window.heldPresetReads.length-1).forEach(release=>release());await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);})()`);
      assert.equal(await evaluate(`document.querySelector('[data-presets-button]').disabled`), true, 'a preset choice remains busy until the newest editor reload finishes');
      await evaluate(`window.releasePresetReads()`);
      await wait(`document.querySelector('[data-field="sizeFactor"]')?.value==='1.2' && document.querySelector('[data-field="offsetMm.x"]')?.value==='15'`);
      await open(); await evaluate(`document.querySelector('[data-preset-reset]').click()`);
      await wait(`!document.querySelector('[data-presets-button]').disabled && document.querySelector('[data-field="sizeFactor"]')?.value==='1' && document.getElementById('hands-adjustments-root').dataset.dirty==='false'`);
      await navigate(url, `document.querySelector('[data-field="sizeFactor"]')?.value==='1'`);
      await open();
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-preset-id]')].map(e=>e.dataset.presetName)`), ['Renamed'], 'reload does not import again');
      await evaluate(`document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))`);
      assert.equal(await evaluate(`document.querySelector('.hands-presets-menu').hidden`), true);

      await open(); await evaluate(`document.querySelector('[data-preset-id="${id}"]').click()`);
      await wait(`!document.querySelector('[data-presets-button]').disabled && document.querySelector('[data-field="sizeFactor"]').value==='1.2'`);
      await evaluate(`document.querySelector('[data-tab="geometry"]').click();const field=document.querySelector('[data-field="sizeFactor"]');field.value='1.4';field.dispatchEvent(new Event('input',{bubbles:true}));window.readCustom=false;const originalFetch=fetch;window.fetch=async(url,options)=>{const response=await originalFetch(url,options);if(url==='/api/hands'&&options?.method==='GET'&&(await response.clone().json()).presetId==='default')window.readCustom=true;return response;};`);
      assert.equal(await evaluate(`(async()=>{const s=await fetch('/api/hands/presets').then(r=>r.json());return (await fetch('/api/hands/presets/selected',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({id:'default',revision:s.revision})})).status;})()`), 200);
      await wait('window.readCustom');
      assert.equal(await evaluate(`document.querySelector('[data-field="sizeFactor"]').value`), '1.4', 'another browser selection does not replace the unfinished draft');
      await evaluate(`document.querySelector('[data-field="sizeFactor"]').dispatchEvent(new Event('change',{bubbles:true}))`);
      await wait(`document.getElementById('hands-adjustments-root').dataset.dirty==='false'`);
      assert.equal(await evaluate(`fetch('/api/hands?presetId=${id}').then(r=>r.json()).then(s=>s.profile.sizeFactor)`), 1.2, 'saving the draft does not overwrite the named preset');
      assert.equal(await evaluate(`fetch('/api/hands?presetId=default').then(r=>r.json()).then(s=>s.profile.sizeFactor)`), 1.4, 'the completed adjustment is saved as Custom');
      await open(); await evaluate(`document.querySelector('[data-preset-reset]').click()`);
      await wait(`!document.querySelector('[data-presets-button]').disabled && document.querySelector('[data-field="sizeFactor"]').value==='1'`);

      // The last preset can be deleted; the menu then holds Custom, Save preset… and Reset to defaults.
      await open(); await context(id);
      assert.equal(await evaluate(`document.querySelector('[data-preset-action="delete"]').disabled`), false, 'the last preset is deletable');
      await evaluate(`document.querySelector('[data-preset-action="delete"]').click()`); await evaluate(`document.querySelector('[data-preset-action="delete"]').click()`);
      await wait(`!document.querySelector('.hands-presets-menu [data-preset-id]')`);
      if (await evaluate(`document.querySelector('.hands-presets-menu').hidden`)) await open();
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.hands-presets-menu button')].map(b=>b.textContent.trim())`), ['Custom', 'Save preset…', 'Reset to defaults']);
      await evaluate(`document.querySelector('[data-presets-button]').click()`);
      for (const tab of ['setup', 'geometry', 'appearance', 'post']) {
        await evaluate(`document.querySelector('[data-tab="${tab}"]').click()`);
        assert.equal(await evaluate(`document.querySelector('.hands-presets').hidden`), false);
      }
      // Hands lines moved to the console's Logs: the side panel has no Log tab for the presets menu to hide on.
      assert.equal(await evaluate(`!!document.querySelector('.hands-adjustment-tabs [data-tab="log"]')`), false);
      // Preserve the shared color, hover, remembered-tab and disposal regression coverage.
      await evaluate(`document.querySelector('[data-tab="appearance"]').click();document.querySelector('[data-color="appearance.jointColorLinear"]').click()`);
      const popover = await evaluate(`(()=>{const swatch=document.querySelector('[data-color="appearance.jointColorLinear"]'),pop=document.querySelector('.ds-color-popover'),r=pop.getBoundingClientRect(),s=swatch.getBoundingClientRect();return {right:Math.round(s.right-r.right),clear:r.top>=s.bottom||r.bottom<=s.top,hex:pop.querySelector('.ds-color-hex').value,field:swatch.dataset.colorValue};})()`);
      assert.equal(popover.right, 0); assert.equal(popover.clear, true); assert.equal(popover.hex, popover.field);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      assert.equal(await evaluate(`!!document.querySelector('.ds-color-popover')`), false);
      await evaluate(`document.querySelector('[data-color="appearance.jointColorLinear"]').click();document.querySelector('[data-color="appearance.jointColorLinear"]').click()`);
      assert.equal(await evaluate(`!!document.querySelector('.ds-color-popover')`), false, 'second swatch click dismisses');
      const slider = await evaluate(`(()=>{const r=document.querySelector('[data-range="appearance.jointDiameterMm"]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...slider });
      assert.deepEqual(await evaluate(`[document.querySelector('[data-range="appearance.jointDiameterMm"]').matches(':hover'),document.querySelector('[data-field="appearance.jointDiameterMm"]').matches(':hover')]`), [true, false]);
      const swatchStyle = `(()=>{const c=getComputedStyle(document.querySelector('[data-color="appearance.jointColorLinear"]'));return [c.outlineStyle,c.outlineWidth,c.boxShadow];})()`;
      await evaluate('document.activeElement?.blur()');
      assert.deepEqual((await evaluate(swatchStyle)).filter((_: string, i: number) => i !== 1), ['none', 'none']);
      const point = await evaluate(`(()=>{const r=document.querySelector('[data-color="appearance.jointColorLinear"]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      assert.deepEqual((await evaluate(swatchStyle)).slice(0, 2), ['solid', '1px']);
      await navigate(url, `document.querySelector('[data-field="sizeFactor"]')?.value==='1'`);
      assert.deepEqual(await evaluate(`[document.querySelector('[data-tab="appearance"]').getAttribute('aria-selected'),document.getElementById('hands-setup').hidden]`), ['true', true]);
      const colorMenu = (key: string) => `(()=>{const s=document.querySelector('[data-color="appearance.${key}"]'),r=s.getBoundingClientRect();s.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+2,clientY:r.top+2}));return !document.querySelector('[data-color-action="copy"]').closest('.menu').hidden;})()`;
      assert.equal(await evaluate(colorMenu('jointColorLinear')), true);
      await send('Browser.setPermission', { permission: { name: 'clipboard-read' }, setting: 'denied', origin: new URL(url).origin });
      await send('Browser.setPermission', { permission: { name: 'clipboard-write' }, setting: 'denied', origin: new URL(url).origin });
      await evaluate(`document.querySelector('[data-color-action="copy"]').click()`);
      assert.equal(await evaluate(colorMenu('indicatorColorLinear')), true);
      assert.notEqual(await evaluate(`document.querySelector('[data-color="appearance.indicatorColorLinear"]').dataset.colorValue`), popover.field);
      await evaluate(`document.querySelector('[data-color-action="paste"]').click()`);
      await wait(`document.querySelector('[data-color="appearance.indicatorColorLinear"]').dataset.colorValue===${JSON.stringify(popover.field)} && document.getElementById('hands-adjustments-root').dataset.dirty==='false'`);
      assert.equal(await evaluate(`document.querySelector('#hands-view-reset').textContent.trim()`), 'Reset');
      assert.equal(await evaluate(`document.querySelector('#hands-view-reset').hasAttribute('data-reset-menu')`), false);
      await evaluate(`(async()=>{const {mountHandAdjustments}=await import('/features/hands/hands-adjustments.js'),data=await (await fetch('/api/hands')).json();const holder=document.createElement('section'),root=document.createElement('aside');holder.append(root);document.body.append(holder);const editor=mountHandAdjustments(root,{load:async()=>data,apply:async()=>data});editor.refresh(data);window.extra={holder,editor};})()`);
      assert.equal(await evaluate(`extra.holder.querySelectorAll('[data-reset-menu],[data-presets-button]').length`), 0);
      await evaluate(`extra.editor.dispose()`);
      assert.equal(await evaluate(`extra.holder.querySelectorAll('[role="tablist"],[role="menu"]').length`), 0);
      await evaluate(`extra.holder.remove()`);
      assert.deepEqual(await evaluate(`(async()=>{const {loadPresets,importBrowserPresets}=await import('/features/hands/hands-presets.js');const values=new Map([['xrb.hands.presets',JSON.stringify({geometry:[{name:'Old',values:{sizeFactor:1.1}}],appearance:[{name:'Old',values:{'appearance.opacity':0.5}}]})]]),storage={getItem:k=>values.get(k),removeItem:k=>values.delete(k)},old=loadPresets(storage);let retained=false;try{await importBrowserPresets(async()=>{throw Error('offline')},storage)}catch{retained=values.has('xrb.hands.presets')}let count=0;await importBrowserPresets(async(method)=>{if(method==='POST')count++;return {revision:'current'}},storage);await importBrowserPresets(async()=>{count++;},storage);return [old[0].values.adjust.sizeFactor,old[0].values.adjust['appearance.opacity'],retained,count,values.size];})()`), [1.1, 0.5, true, 1, 0]);
    });
  } finally { await app.close(); }
});
