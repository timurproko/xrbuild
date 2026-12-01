import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { readHandsState } from '../src/hands-state.ts';

test('correction reuses layer controls, stays Off by default and saves without capture or altering mesh/adjustment drafts', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const parent = process.env.XRB_TEST_ROOT ?? '.artifacts'; await fs.mkdir(parent, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(parent, 'correction-browser-')), core = path.resolve(import.meta.dirname, '../../..');
  const port = await freePort(), app = createServer({ repo: core, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  t.after(async () => { await app.close(); await fs.rm(workspace, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.captureCalls=0;if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=()=>{captureCalls++;throw Error('forbidden')};` });
    await navigate(`http://127.0.0.1:${port}/hands/`, `document.body?.dataset.handsView==='ready' && !!document.querySelector('[data-correction-selector] option[value="core/experimental-refiner"]')`);
    assert.equal(await evaluate(`document.querySelector('[data-correction-selector]').value`), '');
    assert.equal(await evaluate(`document.querySelector('[data-correction-selector] option[value="core/experimental-refiner"]').textContent`), 'Experimental refiner');
    await assert.rejects(fs.stat(path.join(workspace, 'config/hands/profile.json')), /ENOENT/);
    await evaluate(`{ const draft=document.querySelector('[data-field="sizeFactor"]');draft.value='.9';draft.dispatchEvent(new Event('input',{bubbles:true}));const select=document.querySelector('[data-correction-selector]');select.value='core/experimental-refiner';select.dispatchEvent(new Event('change',{bubbles:true})); }`);
    for (let i = 0; i < 100; i++) { if (await evaluate(`document.querySelector('#hands-correction-root').dataset.dirty==='false' && document.querySelector('#hands-correction-root').dataset.saving==='false'`)) break; await sleep(30); }
    let state = await readHandsState(core, workspace); assert.deepEqual((state.raw.correction as any).selected, { owner: 'core', id: 'experimental-refiner' });
    assert.equal(state.profile.sizeFactor, 1); assert.equal(state.raw.postprocessing, undefined);
    assert.equal(await evaluate(`document.querySelector('[data-field="sizeFactor"]').value`), '.9');
    assert.equal(await evaluate(`document.querySelector('#hands-correction-root .hands-mesh-layer')!==null`), true);
    assert.equal(await evaluate(`document.querySelector('#hands-correction-root [data-correction-context]').hidden`), true);
    assert.equal(await evaluate(`document.querySelector('#hands-correction-root #hands-mesh-color')===null`), true);
    await evaluate(`document.querySelector('[data-correction-layer-remove]').click()`);
    for (let i = 0; i < 100; i++) { if (await evaluate(`document.querySelector('[data-correction-selector]').value==='' && document.querySelector('#hands-correction-root').dataset.saving==='false'`)) break; await sleep(30); }
    state = await readHandsState(core, workspace); assert.equal((state.raw.correction as any).selected, null);
    assert.equal(await evaluate('captureCalls'), 0); assert.equal(app.panel.handSessions.busy, false); assert.equal(app.panel.runner.busy, false);
    await evaluate(`dispatchEvent(new Event('pagehide'))`);
  });
});
