import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { saveHandsState, readHandsState, saveHandAdjustments } from '../src/hands-state.ts';
import { HAND_APPEARANCE_DEFAULTS } from '@app/runtime/core';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

async function until(evaluate: (s: string) => Promise<any>, expression: string) {
  for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await sleep(25); }
  assert.fail(expression);
}
test('finished edits autosave, retain exact colors, reset together from the presets menu, survive reparenting and review conflicts', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'adjustment-ui' });
  const core = path.resolve(import.meta.dirname, '../../..'), workspace = path.join(root, 'workspace');
  let state = await saveHandsState(core, workspace, { owner: 'core', id: 'simulated' }, (await readHandsState(core, workspace)).revision);
  state = await saveHandAdjustments(core, workspace, { appearance: HAND_APPEARANCE_DEFAULTS }, state.revision);
  const file = path.join(workspace, 'config/hands/profile.json'), bytes = await fs.readFile(file, 'utf8');
  const port = await freePort(), app = createServer({ repo: core, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [{ name: 'simulated', role: 'input', builtin: true, path: null, version: '1', description: 'fake metadata only' }], error: null, rejected: [] });
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.captureCalls=0;window.adjustmentWrites=0;const original=fetch;window.fetch=(url,options)=>{if(url==='/api/hands/apply')adjustmentWrites++;return original(url,options)};if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=()=>{captureCalls++;throw Error('forbidden')};if(navigator.xr)navigator.xr.requestSession=()=>{captureCalls++;throw Error('forbidden')};` });
      await navigate(`http://127.0.0.1:${port}/hands/`, `document.querySelector('[data-field="sizeFactor"]')?.value==='1'`);
      // A colour is chosen in the shared popover its swatch opens: typing the hex previews it, Enter closes the popover and finishes the edit.
      const pick = (key: string, value: string, commit: boolean) => evaluate(`(()=>{let p=document.querySelector('.ds-color-popover');if(!p){document.querySelector('[data-color="${key}"]').click();p=document.querySelector('.ds-color-popover');}const h=p.querySelector('.ds-color-hex');h.value=${JSON.stringify(value)};h.dispatchEvent(new Event('input',{bubbles:true}));${commit ? "h.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));" : ''}})()`);
      const input = (field: string, value: unknown, commit = false) => field.endsWith('ColorLinear') ? pick(field, String(value), commit) : evaluate(`(()=>{const e=document.querySelector('[data-field="${field}"]');${typeof value === 'boolean' ? `e.checked=${value}` : `e.value=${JSON.stringify(String(value))}`};e.dispatchEvent(new Event('${commit ? 'change' : 'input'}',{bubbles:true}));})()`);
      const settled = () => until(evaluate, `document.querySelector('#hands-adjustments-root').dataset.saving==='false' && document.querySelector('#hands-adjustments-root').dataset.dirty==='false'`);
      const set = async (field: string, value: unknown) => { await input(field, value, true); await settled(); };
      assert.equal(await evaluate(`document.querySelectorAll('#hands-adjustments-root [data-field]').length`), 13, 'ten numbers and three Show boxes; the colours are swatches and the mesh colour and brightness are edited from the Layers card');
      assert.equal(await evaluate(`!!document.querySelector('#hands-adjustments-root .card,[data-action="apply"],[data-action="reload"]')`), false);
      await input('offsetMm.x', 40); await sleep(1100);
      assert.equal(await fs.readFile(file, 'utf8'), bytes, 'unfinished fields never persist, even across a poll');
      await evaluate(`document.querySelector('[data-field="offsetMm.x"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`); await settled();
      await input('offsetMm.x', 40, true); await sleep(100);
      assert.equal(await evaluate('adjustmentWrites'), 1, 'Enter followed by change is one effective save');
      await set('offsetMm.y', -10); await set('offsetMm.z', 30);
      await evaluate(`(()=>{const e=document.querySelector('[data-range="sizeFactor"]');for(const v of ['.95','.9','.8']){e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}})()`);
      await settled();
      assert.equal((await readHandsState(core, workspace)).profile.sizeFactor, .8, 'a drag applies while moving and ends on the latest value');
      const beforeSlider = await evaluate('adjustmentWrites');
      await evaluate(`document.querySelector('[data-range="sizeFactor"]').dispatchEvent(new Event('change',{bubbles:true}))`); await settled();
      assert.equal(await evaluate('adjustmentWrites'), beforeSlider, 'releasing after the drag saved adds no write');
      await set('appearance.opacity', .456); await set('appearance.showBones', false);
      state = await readHandsState(core, workspace);
      assert.deepEqual(state.profile.offsetMm, { x: 40, y: -10, z: 30 }); assert.equal(state.profile.sizeFactor, .8);
      assert.deepEqual(state.profile.appearance.jointColorLinear, [0, .541, 1]); assert.deepEqual(state.profile.appearance.boneColorLinear, [0, .482, 1]);
      assert.equal(state.profile.appearance.opacity, .456); assert.deepEqual(state.provider, { owner: 'core', id: 'simulated' });
      for (const [field, value] of Object.entries({ showJoints: false, jointDiameterMm: 22, boneDiameterMm: 12, showPinchGrabIndicator: false, indicatorDiameterMm: 40, indicatorOpacity: .6 })) await set('appearance.' + field, value);
      const originalColor = await evaluate(`document.querySelector('[data-color="appearance.jointColorLinear"]').dataset.colorValue`);
      const beforeCancel = await evaluate('adjustmentWrites');
      await input('appearance.jointColorLinear', '#00ff00'); await input('appearance.jointColorLinear', originalColor, true); await settled();
      assert.equal(await evaluate('adjustmentWrites'), beforeCancel, 'returning a preview to its original swatch does not save or quantize defaults');
      assert.deepEqual((await readHandsState(core, workspace)).profile.appearance.jointColorLinear, [0, .541, 1]);
      const beforeColor = (await readHandsState(core, workspace)).revision;
      await input('appearance.jointColorLinear', '#00ff00'); await input('appearance.jointColorLinear', '#ff0000');
      assert.equal((await readHandsState(core, workspace)).revision, beforeColor);
      await set('appearance.jointColorLinear', '#ff0000');
      for (const key of ['boneColorLinear', 'indicatorColorLinear']) await set('appearance.' + key, '#ff0000');
      assert.deepEqual((await readHandsState(core, workspace)).profile.appearance.indicatorColorLinear, [1, 0, 0]);
      await evaluate(`document.querySelector('[data-presets-button]').click()`);
      await until(evaluate, `!document.querySelector('.hands-presets-menu').hidden && !!document.querySelector('.hands-presets-menu [data-preset-reset]')`);
      await evaluate(`document.querySelector('.hands-presets-menu [data-preset-reset]').click()`);
      // The menu reads its presets before it resets, so the edit is staged a moment after the click: wait for it before waiting for the save.
      await until(evaluate, `document.querySelector('[data-field="appearance.boneDiameterMm"]').value==='15'`); await settled();
      await until(evaluate, `document.querySelector('#hands-adjustments-root').dataset.saving==='false'`);
      state = await readHandsState(core, workspace); assert.deepEqual(state.profile.appearance, HAND_APPEARANCE_DEFAULTS);
      assert.equal(state.profile.sizeFactor, 1, 'one reset restores Transform and Display together'); assert.equal(state.profile.offsetMm.x, 0);
      await set('appearance.opacity', .42);
      await evaluate(`const aside=document.createElement('aside');aside.style.width='340px';document.querySelector('main').append(aside);aside.append(document.querySelector('#hands-adjustments-root'));`);
      await set('sizeFactor', .9); assert.equal((await readHandsState(core, workspace)).profile.sizeFactor, .9);
      await input('sizeFactor', .88); state = await readHandsState(core, workspace);
      await saveHandAdjustments(core, workspace, { ...state.profile, offsetMm: { ...state.profile.offsetMm, x: 17 } }, state.revision);
      await input('sizeFactor', .88, true); await settled();
      assert.equal((await readHandsState(core, workspace)).profile.offsetMm.x, 17, 'unrelated external changes survive the automatic rebase');
      await input('sizeFactor', .85);
      state = await readHandsState(core, workspace); await saveHandAdjustments(core, workspace, { ...state.profile, sizeFactor: .7 }, state.revision);
      await input('sizeFactor', .85, true);
      await until(evaluate, `!document.querySelector('[data-action="discard"]').hidden`);
      assert.match(await evaluate(`document.querySelector('[data-toast-id="hands-adjustments-save"]:not([data-leaving]) .ds-toast-text')?.textContent`), /Saved Size: 0.7/);
      assert.equal((await readHandsState(core, workspace)).profile.sizeFactor, .7);
      state = await readHandsState(core, workspace); await saveHandAdjustments(core, workspace, { ...state.profile, sizeFactor: .75 }, state.revision);
      await evaluate(`document.querySelector('[data-toast-id="hands-adjustments-save"]:not([data-leaving]) .ds-toast-action').click()`);
      await until(evaluate, `/Saved Size: 0.75/.test(document.querySelector('[data-toast-id="hands-adjustments-save"]:not([data-leaving]) .ds-toast-text')?.textContent)`);
      assert.equal((await readHandsState(core, workspace)).profile.sizeFactor, .75, 'Retry cannot overwrite a newer unreviewed same-field change');
      await evaluate(`document.querySelector('[data-toast-id="hands-adjustments-save"]:not([data-leaving]) .ds-toast-action').click()`); await settled();
      assert.equal((await readHandsState(core, workspace)).profile.sizeFactor, .85);
      await input('sizeFactor', .9); state = await readHandsState(core, workspace);
      await saveHandAdjustments(core, workspace, { ...state.profile, sizeFactor: 1.1 }, state.revision); await input('sizeFactor', .9, true);
      await until(evaluate, `!document.querySelector('[data-action="discard"]').hidden`);
      await evaluate(`document.querySelector('[data-action="discard"]').click()`); await settled();
      assert.equal(await evaluate(`document.querySelector('[data-field="sizeFactor"]').value`), '1.1');
      assert.equal(await evaluate('captureCalls'), 0); assert.equal(app.panel.runner.state().phase, 'idle'); assert.equal(app.panel.jobs.list().length, 0);
      const valid = await readHandsState(core, workspace), invalid = JSON.stringify({ ...valid.raw, sizeFactor: 4 });
      await fs.writeFile(file, invalid);
      await until(evaluate, `/sizeFactor/.test(document.querySelector('#hands-message').textContent)`);
      assert.equal(await fs.readFile(file, 'utf8'), invalid, 'invalid persisted state is never reset by polling');
    });
  } finally { await app.close(); }
});
