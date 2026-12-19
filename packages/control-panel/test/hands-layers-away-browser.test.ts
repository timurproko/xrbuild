import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser, sleep } from './browser-fixture.ts';
import { readHandsState } from '../src/hands-state.ts';

// Intent: while the panel reloads, the Hands layer editor (page and Apps dialog share it) pauses every control that
// writes and queues nothing; the control-panel spec says controls that send to the panel are disabled with a tooltip.
test('the Hands layer editor pauses its writing controls while the panel reloads and writes again once it is back', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'layers-away' }), core = path.resolve(import.meta.dirname, '../../..');
  const port = await freePort(), app = createServer({ repo: core, workspace, port });
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  await new Promise<void>(r => app.server.listen(port, '127.0.0.1', r));
  onTeardown(t, () => app.close());
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(`http://127.0.0.1:${port}/hands/`, `document.body?.dataset.handsView==='ready' && !!document.querySelector('[data-correction-selector] option[value="core/experimental-refiner"]')`);
    await evaluate(`document.querySelector('[data-tab="post"]').click()`);
    await evaluate(`(()=>{const s=document.querySelector('[data-correction-selector]');s.value='core/experimental-refiner';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    const settled = `document.querySelector('#hands-correction-root').dataset.saving==='false' && document.querySelector('#hands-correction-root [data-correction-layer]')?.hidden===false`;
    for (let i = 0; i < 100 && !(await evaluate(settled)); i++) await sleep(50);
    const layers = async () => ((await readHandsState(core, workspace)).raw.correction as any).layers.length;
    assert.equal(await layers(), 1);
    await evaluate(`import('/panel-away.js').then(m => m.beginAway(document))`);
    for (let i = 0; i < 40 && !(await evaluate(`document.querySelector('#hands-correction-root [data-correction-layer-remove]').hasAttribute('data-away-disabled')`)); i++) await sleep(25);
    assert.deepEqual(await evaluate(`['[data-correction-layer-remove]','[data-correction-layer-enabled]','#hands-layer-picker .dropdown-btn'].map(s => { const e = document.querySelector('#hands-post-panel '+s) ?? document.querySelector(s); return [e.getAttribute('aria-disabled'), e.getAttribute('data-tooltip')] })`),
      [['true', 'Waiting for the panel to reload'], ['true', 'Waiting for the panel to reload'], ['true', 'Waiting for the panel to reload']]);
    await evaluate(`document.querySelector('[data-correction-layer-remove]').click()`);
    await sleep(500);
    assert.equal(await layers(), 1);
    await evaluate(`import('/panel-away.js').then(m => m.endAway(document))`);
    await evaluate(`document.querySelector('[data-correction-layer-remove]').click()`);
    for (let i = 0; i < 100 && (await layers()) !== 0; i++) await sleep(50);
    assert.equal(await layers(), 0);
    await evaluate(`dispatchEvent(new Event('pagehide'))`);
  });
});
