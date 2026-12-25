import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { readHandsState } from '../src/hands-state.ts';

// Intent: while the panel reloads, the Hands layer editor (page and Apps dialog share it) pauses every control that
// writes and queues nothing; the control-panel spec says controls that send to the panel are disabled with a tooltip.
test('the Hands layer editor pauses its writing controls while the panel reloads and writes again once it is back', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'layers-away' }), core = path.resolve(import.meta.dirname, '../../..');
  const port = await freePort(), app = createServer({ repo: core, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  onTeardown(t, () => app.close());
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`http://127.0.0.1:${port}/hands/`, `document.body?.dataset.handsView==='ready' && (document.querySelector('#hands-layer-picker')?.dataset.options ?? '').split('|').includes('core/experimental-refiner')`);
    await evaluate(`document.querySelector('[data-tab="post"]').click()`);
    await evaluate(`(()=>{const s=document.querySelector('#hands-layer-value');s.value='core/experimental-refiner';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    const settled = `document.querySelector('#hands-correction-root').dataset.saving==='false' && document.querySelector('#hands-correction-root [data-correction-layer]')?.hidden===false`;
    for (let i = 0; i < 100 && !(await evaluate(settled)); i++) await sleep(50);
    const layers = async () => ((await readHandsState(core, workspace)).raw.correction as any).layers.length;
    assert.equal(await layers(), 1);
    await evaluate(`import('/features/shell/panel-away.js').then(m => m.beginAway(document))`);
    for (let i = 0; i < 40 && !(await evaluate(`document.querySelector('#hands-correction-root [data-correction-layer-remove]').hasAttribute('data-away-disabled')`)); i++) await sleep(25);
    assert.deepEqual(await evaluate(`['[data-correction-layer-remove]','[data-correction-layer-enabled]','#hands-layer-picker .dropdown-btn'].map(s => { const e = document.querySelector('#hands-post-panel '+s) ?? document.querySelector(s); return [e.getAttribute('aria-disabled'), e.getAttribute('data-tooltip')] })`),
      [['true', 'Waiting for the panel to reload'], ['true', 'Waiting for the panel to reload'], ['true', 'Waiting for the panel to reload']]);
    await evaluate(`document.querySelector('[data-correction-layer-remove]').click()`);
    await sleep(500);
    assert.equal(await layers(), 1);
    await evaluate(`document.querySelector('#hands-layer-picker .dropdown-btn').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))`);
    assert.equal(await evaluate(`document.querySelector('#hands-layer-picker .dropdown-btn').getAttribute('aria-expanded')`), 'false');
    // A slow read ahead of every write keeps a queued write alive until after the panel is back, as a preceding save would.
    await evaluate(`(()=>{const f=window.fetch.bind(window);window.fetch=(u,o)=>String(u).includes('/api/hands/correction')&&(!o||o.method==='GET')?new Promise(r=>setTimeout(r,1000)).then(()=>f(u,o)):f(u,o)})()`);
    // Keyboard, native change and an already-open picker are not clicks: none may queue a write, and resuming alone sends nothing.
    assert.equal(await evaluate(`document.querySelector('#hands-correction-root [data-corrective-swatch]').hasAttribute('data-away-disabled')`), false);
    await evaluate(`(()=>{const f=document.querySelector('#hands-correction-root [data-mesh-field="predictionMs"]');f.value='33';f.dispatchEvent(new Event('input',{bubbles:true}));f.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));f.dispatchEvent(new Event('change',{bubbles:true}));const p=document.querySelector('#hands-layer-value');p.value='core/constraints';p.dispatchEvent(new Event('change',{bubbles:true}));const e=document.querySelector('#hands-correction-root [data-correction-layer-enabled]');e.checked=!e.checked;e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    await sleep(200);
    // Mesh brightness and a reset edit the adjustments, which save later: neither may change a value or stage a draft while away.
    const whole = async () => JSON.stringify((await readHandsState(core, workspace)).raw);
    const wholeBefore = await whole();
    assert.deepEqual(await evaluate(`(()=>{const n=document.querySelector('#hands-mesh-brightness'),r=document.querySelector('#hands-mesh-brightness-range'),was=n.value;n.value='1.7';n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}));r.value='0.4';r.dispatchEvent(new Event('change',{bubbles:true}));return [was, n.value, r.value, document.querySelector('#hands-adjustments-root').dataset.dirty]})()`), ['1', '1', '1', 'false']);
    await evaluate(`document.querySelector('[data-presets-button]').click()`);
    assert.equal(await evaluate(`(()=>{const b=document.querySelector('[data-preset-reset]');b.click();return b.getAttribute('data-tooltip')})()`), 'Waiting for the panel to reload');
    await sleep(200);
    assert.equal(await whole(), wholeBefore);
    const before = JSON.stringify((await readHandsState(core, workspace)).raw.correction);
    assert.equal(await layers(), 1);
    // A write Retry on an alert shows the wait tooltip and a press leaves the alert in place without sending.
    await evaluate(`import('/design-system/enhancers/toast.js').then(m => m.toast({ title: 'Mesh', message: 'Could not save', tone: 'err', id: 'away-retry', actions: [{ label: 'Retry', sendsToPanel: true, onClick: () => { window.retried = true; } }] }))`);
    await sleep(200);
    assert.deepEqual(await evaluate(`(()=>{const b=document.querySelector('[data-toast-id="away-retry"] button[data-sends-to-panel]');b.click();return [b.getAttribute('data-tooltip'), !!document.querySelector('[data-toast-id="away-retry"]'), window.retried===true]})()`), ['Waiting for the panel to reload', true, false]);
    await evaluate(`import('/features/shell/panel-away.js').then(m => m.endAway(document))`);
    await sleep(3000);
    assert.equal(JSON.stringify((await readHandsState(core, workspace)).raw.correction), before);
    assert.equal(await whole(), wholeBefore);
    // A colour typed into the open mesh popover during the wait is discarded: closing it after the panel is back saves nothing.
    await evaluate(`document.querySelector('#hands-mesh-color').click()`);
    await evaluate(`import('/features/shell/panel-away.js').then(m => m.beginAway(document))`);
    await evaluate(`(()=>{const h=document.querySelector('.xrb-color-popover .xrb-color-hex');h.value='#1122aa';h.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await evaluate(`import('/features/shell/panel-away.js').then(m => m.endAway(document))`);
    await evaluate(`document.querySelector('.xrb-color-popover .xrb-color-hex').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))`);
    await sleep(3000);
    assert.equal(await evaluate(`!!document.querySelector('.xrb-color-popover')`), false);
    assert.equal(await whole(), wholeBefore);
    // Paste in the mesh picker starts no clipboard read during the wait, so a slow read cannot save after resume.
    await evaluate(`document.querySelector('#hands-mesh-color').click()`);
    await evaluate(`window.pasteReads=0;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{readText:()=>{window.pasteReads++;return new Promise(r=>setTimeout(()=>r('#aa1122'),800))},writeText:()=>Promise.resolve()}})`);
    await evaluate(`import('/features/shell/panel-away.js').then(m => m.beginAway(document))`);
    await evaluate(`(()=>{const m=document.querySelector('.xrb-color-popover .xrb-color-menu');m.hidden=false;m.querySelector('[data-color-menu="paste"]').click()})()`);
    await evaluate(`import('/features/shell/panel-away.js').then(m => m.endAway(document))`);
    await sleep(1500);
    assert.equal(await evaluate(`window.pasteReads`), 0);
    await evaluate(`document.querySelector('.xrb-color-popover .xrb-color-hex').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))`);
    await sleep(500);
    assert.equal(await whole(), wholeBefore);
    // A colour chosen after the panel is back in the same popover does save.
    await evaluate(`document.querySelector('#hands-mesh-color').click()`);
    await evaluate(`import('/features/shell/panel-away.js').then(m => m.beginAway(document))`);
    await evaluate(`(()=>{const h=document.querySelector('.xrb-color-popover .xrb-color-hex');h.value='#1122aa';h.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await evaluate(`import('/features/shell/panel-away.js').then(m => m.endAway(document))`);
    await evaluate(`(()=>{const h=document.querySelector('.xrb-color-popover .xrb-color-hex');h.value='#33aa22';h.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    await evaluate(`document.querySelector('.xrb-color-popover .xrb-color-hex').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))`);
    for (let i = 0; i < 100 && (await whole()) === wholeBefore; i++) await sleep(50);
    const saved = (JSON.parse(await whole()).appearance.meshColorLinear as number[]).map(v => Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)));
    assert.deepEqual(saved, [0x33, 0xaa, 0x22]);
    await evaluate(`import('/features/shell/panel-away.js').then(m => m.beginAway(document))`);
    await sleep(100);
    await evaluate(`import('/features/shell/panel-away.js').then(m => m.endAway(document))`);
    await evaluate(`document.querySelector('[data-correction-layer-remove]').click()`);
    for (let i = 0; i < 100 && (await layers()) !== 0; i++) await sleep(50);
    assert.equal(await layers(), 0);
    await evaluate(`dispatchEvent(new Event('pagehide'))`);
  });
});
