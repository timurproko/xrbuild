import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('workspace presets import once, reload all editors, retain their check and protect Default', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const parent = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const scratch = await fs.mkdtemp(path.join(parent, 'preset-menu-'));
  const port = await freePort(), app = createServer({ repo: path.resolve(import.meta.dirname, '../../..'), workspace: path.join(scratch, 'workspace'), port });
  app.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      const url = `http://127.0.0.1:${port}/hands/`;
      const wait = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(expression); };
      const open = async () => { await evaluate(`document.querySelector('[data-presets-button]').click()`); await wait(`!document.querySelector('.hands-presets-menu').hidden && !!document.querySelector('[data-preset-id="default"]')`); };
      const context = async (id: string) => evaluate(`document.querySelector('[data-preset-id="${id}"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:200}))`);
      await navigate(url, `!!document.querySelector('[data-field="sizeFactor"]')?.value`);
      await evaluate(`localStorage.setItem('xrb.hands.presets.v2',JSON.stringify([{name:'Imported',values:{adjust:{sizeFactor:1.2,'offsetMm.x':15}}}]))`);
      await navigate(url, `document.querySelector('[data-field="sizeFactor"]')?.value==='1'`);
      await wait(`localStorage.getItem('xrb.hands.presets.v2')===null`);
      await open();
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-preset-name]')].map(e=>e.dataset.presetName)`), ['Default', 'Imported']);
      assert.equal(await evaluate(`document.querySelector('[data-preset-add]').disabled`), false);
      await context('default');
      assert.equal(await evaluate(`document.querySelector('[data-preset-action="rename"]').hidden && document.querySelector('[data-preset-action="delete"]').hidden`), true);
      await evaluate(`document.querySelector('.hands-presets-context').hidden=true;document.querySelector('[data-preset-name="Imported"]').click()`);
      await wait(`document.querySelector('[data-field="sizeFactor"]')?.value==='1.2'`);
      assert.equal(await evaluate(`document.querySelector('[data-field="offsetMm.x"]').value`), '15');
      await evaluate(`document.querySelector('[data-tab="geometry"]').click();{const f=document.querySelector('[data-field="sizeFactor"]');f.value='1.3';f.dispatchEvent(new Event('change',{bubbles:true}))}`);
      await wait(`document.getElementById('hands-adjustments-root').dataset.dirty==='false' && document.getElementById('hands-adjustments-root').dataset.saving==='false'`);
      await open();
      const id = await evaluate(`document.querySelector('[data-preset-name="Imported"]').dataset.presetId`);
      assert.equal(await evaluate(`document.querySelector('[data-preset-name="Imported"]').getAttribute('aria-checked')`), 'true', 'editing retains the selected preset');
      await context(id); await evaluate(`document.querySelector('[data-preset-action="rename"]').click();document.querySelector('[data-preset-input]').value='Renamed';document.querySelector('[data-preset-input]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`);
      await wait(`!!document.querySelector('[data-preset-name="Renamed"]')`);
      assert.equal(await evaluate(`document.querySelector('[data-preset-name="Renamed"]').dataset.presetId`), id);
      await context(id); await evaluate(`document.querySelector('[data-preset-action="duplicate"]').click()`);
      await wait(`document.querySelector('[data-field="sizeFactor"]')?.value==='1.3' && document.querySelector('.hands-presets-menu')?.hidden`);
      await open(); await wait(`!!document.querySelector('[data-preset-name="Renamed copy"]')`);
      const copy = await evaluate(`document.querySelector('[data-preset-name="Renamed copy"]').dataset.presetId`);
      await context(copy); await evaluate(`document.querySelector('[data-preset-action="delete"]').click()`);
      await wait(`document.querySelector('[data-field="sizeFactor"]')?.value==='1'`);
      await open();
      assert.equal(await evaluate(`!!document.querySelector('[data-preset-name="Renamed copy"]')`), false);
      await evaluate(`document.querySelector('[data-preset-id="${id}"]').click()`);
      await wait(`document.querySelector('[data-field="sizeFactor"]')?.value==='1.3'`);
      await open(); await evaluate(`document.querySelector('[data-preset-reset]').click()`);
      await wait(`document.querySelector('[data-field="sizeFactor"]')?.value==='1' && document.getElementById('hands-adjustments-root').dataset.dirty==='false'`);
      for (const tab of ['setup', 'geometry', 'appearance', 'post']) {
        await evaluate(`document.querySelector('[data-tab="${tab}"]').click()`);
        assert.equal(await evaluate(`document.querySelector('.hands-presets').hidden`), false);
      }
      await evaluate(`document.querySelector('[data-tab="log"]').click()`);
      assert.equal(await evaluate(`document.querySelector('.hands-presets').hidden`), true);
      await evaluate(`document.querySelector('[data-tab="appearance"]').click();document.querySelector('[data-color="appearance.jointColorLinear"]').click()`);
      assert.equal(await evaluate(`!!document.querySelector('.xrb-color-popover')`), true);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      assert.equal(await evaluate(`!!document.querySelector('.xrb-color-popover')`), false);
      await navigate(url, `document.querySelector('[data-field="sizeFactor"]')?.value==='1'`);
      await open();
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-preset-name]')].map(e=>e.dataset.presetName)`), ['Default', 'Renamed'], 'reload does not import again');
      await evaluate(`document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))`);
      assert.equal(await evaluate(`document.querySelector('.hands-presets-menu').hidden`), true);
    });
  } finally { await app.close(); await fs.rm(scratch, { recursive: true, force: true }); }
});
