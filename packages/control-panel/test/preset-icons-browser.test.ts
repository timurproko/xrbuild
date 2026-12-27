import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser, sleep } from './browser-fixture.ts';

// Every presets icon opens its menu on a real mouse press: the Run tab, the Run and Hands dialogs from Settings, and the
// Hands and Debug pages. The menu must show on screen, not only exist hidden behind a page-wide close.
test('every presets icon opens its menu on a real click', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'preset-icons' });
  const dir = path.join(workspace, 'projects/unsorted/sample'); await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
  await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: 'sample', kind: 'app', entry: 'dist', target: 'host', display: 'desktop', inputs: ['mouse', 'keyboard', 'hand'] }));
  await fs.writeFile(path.join(dir, 'dist/index.html'), '<title>sample</title>');
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  const post = (url: string, body: object, method = 'POST') => fetch(server.url + url, { method, headers: { origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json());
  // A Hands preset for the app, so its Settings show Hands with the gear enabled.
  const hands = await fetch(server.url + 'api/hands/presets').then(r => r.json());
  const added = await post('api/hands/presets', { name: 'Showcase', revision: hands.revision });
  assert.ok(added.selected?.startsWith('p-'));
  const second = await post('api/hands/presets', { name: 'Studio', revision: added.revision });
  assert.ok(second.selected?.startsWith('p-'));
  await withBrowser(async ({ navigate, evaluate, send, on }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1200, deviceScaleFactor: 1, mobile: false });
    const wait = async (expression: string, message = expression) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(40); } assert.fail(message); };
    const press = async (selector: string, evenIfDisabled = false) => {
      await wait(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});return !!e&&(${evenIfDisabled}||!e.disabled)&&e.getBoundingClientRect().width>0})()`, `${selector} is shown`);
      const at = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', clickCount: 1 });
    };
    const opens = async (slot: string, where: string, shown?: () => Promise<void>) => {
      await press(`${slot} [data-presets-button]`);
      // Require a visible hit target, not a menu covered by another surface.
      await wait(`(()=>{const m=document.querySelector(${JSON.stringify(`${slot} .ds-preset-menu`)});if(!m||m.hidden)return false;const r=m.getBoundingClientRect();return r.height>0&&document.elementFromPoint(r.x+r.width/2,r.y+Math.min(12,r.height/2))?.closest('.ds-preset-menu')===m&&/Save preset/.test(m.textContent)})()`, `${where}: the presets menu opens on a click`);
      await shown?.();
      await press(`${slot} [data-presets-button]`);
      await wait(`document.querySelector(${JSON.stringify(`${slot} .ds-preset-menu`)})?.hidden !== false`, `${where}: a second click closes the menu`);
    };
    await navigate(`${server.url}?project=sample`, `!!document.querySelector('[data-id="sample"]')`);
    await evaluate(`document.querySelector('[data-id="sample"]').click()`);
    await wait(`!!document.querySelector('[data-surface="display"]')`);
    await evaluate(`document.querySelector('[data-surface="display"]').click()`);
    // Press once the loads that selecting the app starts are in: the startup reads, Output's screens with the saved Run
    // settings, and the cursor preview. A load that answers during a press is settings-press-redraw-browser.test.ts's case.
    const output = `document.querySelector('#component-settings [name="display"]')?.closest('.dropdown')?.querySelector('.dropdown-btn')`;
    await wait(`document.body.dataset.panelLoaded !== undefined && !!${output} && ${output}.textContent.trim() !== 'Refreshing' && !!document.querySelector('#component-settings .cursor-preview img')`, 'Settings has the reads it started');
    await opens('.component-settings-card .settings-owner-heading .run-presets-menu', 'Settings header');
    for (const surface of ['build', 'display']) {
      await evaluate(`document.querySelector('[data-surface="${surface}"]').click()`);
      await wait(`document.querySelector('[data-surface="${surface}"]').getAttribute('aria-selected')==='true' && !!document.querySelector('.component-settings-card .run-presets-menu [data-presets-button]')`);
      await opens('.component-settings-card .settings-owner-heading .run-presets-menu', `Settings header on ${surface}`);
    }
    const handsSlot = '.hands-adjust-dialog[open] .hands-adjust-presets';
    const handsButton = `${handsSlot} [data-presets-button]`;
    const handsMenu = `${handsSlot} .ds-preset-menu`;
    const captureHands = async (name: string) => {
      const proof = process.env.XRB_PROOF_DIR;
      if (!proof) return;
      const clip = await evaluate(`(() => {
        const { x, y, width, height } = document.querySelector('.hands-adjust-dialog[open]').getBoundingClientRect();
        return { x: x - 16, y: y - 16, width: width + 32, height: height + 32, scale: 1 };
      })()`);
      const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
      await fs.mkdir(proof, { recursive: true });
      await fs.writeFile(path.join(proof, `${name}.png`), Buffer.from(data, 'base64'));
    };
    // The Hands popover request: a slow list must not open a loading menu. Pause the actual request, not the response data.
    let paused: { requestId: string } | undefined;
    const unsubscribe = on<NonNullable<typeof paused>>('Fetch.requestPaused', event => { paused = event; });
    try {
      await send('Fetch.enable', { patterns: [{ urlPattern: server.url + 'api/hands/presets' }] });
      await press('[data-hands-adjust]');
      for (let i = 0; i < 150 && !paused; i++) await sleep(40);
      assert.ok(paused, 'the Hands dialog has requested the preset list');
      await wait(`!document.querySelector('.hands-adjust-body.is-loading')`, 'Hands settings finish loading independently');
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.hands-adjust-dialog[open] [role="tab"]')].map(tab => tab.textContent.trim())`), ['Transform', 'Display', 'Layers'], 'the Settings gear opens the preset adjustment tabs');
      assert.equal(await evaluate(`(() => {
        const { width, height } = document.querySelector('.hands-adjust-dialog[open] .hands-adjust-icon').getBoundingClientRect();
        return width > 0 && height > 0;
      })()`), true, 'the Hands header icon is drawn');
      assert.equal(await evaluate(`document.querySelector('${handsButton}').disabled`), true, 'the Presets icon is disabled while its list loads');
      await press(handsButton, true);
      assert.equal(await evaluate(`document.querySelector('${handsMenu}').hidden`), true, 'pressing the disabled icon does not open a loading menu');
      await captureHands('hands-presets-loading');
      await send('Fetch.continueRequest', { requestId: paused.requestId });
    } finally {
      unsubscribe();
      await send('Fetch.disable');
    }
    await opens(handsSlot, 'Hands dialog', async () => {
      assert.equal(await evaluate(`document.querySelector('${handsMenu} [data-preset-id="${added.selected}"]')?.dataset.presetName`), 'Showcase', 'the enabled icon opens the loaded preset list');
      await captureHands(`${process.env.XRB_PRESET_PROOF ?? 'hands-presets-ready'}${process.env.XRB_PRESET_PROOF ? '-hands-adjust' : ''}`);
      const rows = `[...document.querySelectorAll('${handsMenu} [data-preset-id]')]`;
      const ids = `${rows}.map(row=>row.dataset.presetId)`;
      assert.deepEqual(await evaluate(`${rows}.map(row=>[row.draggable,row.querySelectorAll('.ds-preset-grip circle').length])`), [[true,6],[true,6]]);
      await evaluate(`${rows}[1].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',altKey:true,cancelable:true,bubbles:true}))`);
      await wait(`${ids}[0]===${JSON.stringify(second.selected)} && !document.querySelector('${handsButton}').disabled`);
      await evaluate(`(()=>{const [from,to]=${rows},r=to.getBoundingClientRect(),dataTransfer=new DataTransfer();from.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer}));for(const type of ['dragover','drop'])to.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer,clientY:r.bottom-1}));from.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer}));})()`);
      await wait(`${ids}[0]===${JSON.stringify(added.selected)} && !document.querySelector('${handsButton}').disabled`);
      const saved = await fetch(server.url + 'api/hands/presets').then(r => r.json());
      assert.deepEqual(saved.presets.map((p: { id: string }) => p.id), ['default', added.selected, second.selected]);
      assert.equal(saved.selected, second.selected, 'reorder leaves the Workspace Hands selection alone');
    });
    await evaluate(`document.querySelector('.hands-adjust-dialog').close()`);
    await navigate(server.url + 'hands/', `!!document.querySelector('.hands-presets [data-presets-button]') && !!document.querySelector('[data-field="sizeFactor"]')?.value`);
    await opens('.hands-presets', 'Hands page');
    await navigate(server.url + 'debug/', `!!document.querySelector('#debug-presets [data-presets-button]')`);
    await opens('#debug-presets', 'Debug page');
  });
});
