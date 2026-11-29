import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withPostprocessing, pictures } from './helpers/postprocessing-browser.ts';

test('Hands discloses packaged support and the remaining web exclusions without starting work', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  await withPostprocessing(async browser => {
    const notice = await browser.evaluate(`root.querySelector('[data-mesh-context]').textContent`);
    assert.equal(notice, 'Hands sessions, panel desktop runs and offline packages support post-processing; browser previews and published web builds stay skeleton-only.');
    assert.equal(await browser.evaluate(`root.hidden`), false);
    assert.equal(await browser.evaluate(`requests.length`), 0);
    assert.equal(await browser.evaluate(`retries.length`), 0);
    await pictures(browser, 'packaged-context');
    await browser.evaluate(`(async()=>{snapshot.plugins=[];snapshot.choice.selected=null;await component.refresh(structuredClone(snapshot))})()`);
    assert.equal(await browser.evaluate(`root.hidden`), true, 'context stays inside the hidden optional selector');
  });
});
