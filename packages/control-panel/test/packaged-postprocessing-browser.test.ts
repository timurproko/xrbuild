import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withPostprocessing, pictures } from './helpers/postprocessing-browser.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('Hands Mesh has no supported-context footer or empty layout slot and starts no work', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async () => {
  await withPostprocessing(async browser => {
    assert.equal(await browser.evaluate(`root.querySelector('[data-mesh-context]')`), null);
    assert.equal(await browser.evaluate(`root.textContent.includes('Hands sessions, panel desktop runs')`), false);
    assert.deepEqual(await browser.evaluate(`[...root.querySelector('form').children].filter(e=>getComputedStyle(e).display!=='none').map(e=>e.matches('[data-mesh-layers]')?'picker':e.matches('[data-mesh-layer]')?'layer':e.tagName)`), ['picker', 'layer'], 'only the picker and layer occupy layout space');
    assert.equal(await browser.evaluate(`root.hidden`), false);
    assert.equal(await browser.evaluate(`requests.length`), 0);
    assert.equal(await browser.evaluate(`retries.length`), 0);
    await pictures(browser, 'mesh-without-footer');
    await browser.evaluate(`(async()=>{snapshot.plugins=[];snapshot.choice.selected=null;await component.refresh(structuredClone(snapshot))})()`);
    assert.equal(await browser.evaluate(`root.hidden`), true, 'the optional selector remains hidden without plugins');
  });
});
