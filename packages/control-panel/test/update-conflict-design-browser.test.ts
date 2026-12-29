import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { withBrowser } from './browser-fixture.ts';

test('the approved Update conflict dialog keeps its files, diff and log in one fixed viewport', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90_000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'update-conflict-design' }), port = await freePort();
  const panel = createServer({ repo: path.resolve(import.meta.dirname, '../../..'), workspace: path.join(root, 'absent'), port, developerMode: true });
  onTeardown(t, () => panel.close());
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    const held = `document.querySelector('dialog[aria-label="held Update conflict"]')`;
    await navigate(`http://127.0.0.1:${port}/design?page=update-conflict`, `!!${held}?.querySelector('.ds-update-conflict-panels')`);
    assert.deepEqual(await evaluate(`({width: ${held}.getBoundingClientRect().width, viewport: ${held}.querySelector('.ds-update-conflict-panels').getBoundingClientRect().height})`), { width: 660, viewport: 270 });
    assert.deepEqual(await evaluate(`[...${held}.querySelectorAll('.ds-dialog-actions button')].map(button => [button.textContent, button.classList.contains('primary')])`), [['Cancel', false], ['Update', true]]);
    assert.equal(await evaluate(`${held}.querySelectorAll('.item').length`), 2);
    await evaluate(`${held}.querySelector('.item button').click()`);
    assert.equal(await evaluate(`new Promise(resolve => { const end = performance.now() + 5000; const check = () => ${held}.querySelector('.ds-diff-add') ? resolve(true) : performance.now() >= end ? resolve(false) : requestAnimationFrame(check); check(); })`), true);
    assert.equal(await evaluate(`${held}.querySelector('.ds-diff-del').textContent`), '-const label = "Loading";');
    assert.equal(await evaluate(`${held}.querySelector('.ds-diff-add').textContent`), '+const label = "Preparing";');
    assert.equal(await evaluate(`${held}.querySelector('.ds-update-conflict-panels').getBoundingClientRect().height`), 270);
    await evaluate(`${held}.querySelector('.ds-update-conflict-one button').click()`);
    assert.equal(await evaluate(`document.activeElement?.textContent`), 'View changes');
    await evaluate(`${held}.querySelector('[role=tab][data-tab=files]').focus()`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    assert.equal(await evaluate(`${held}.querySelector('[role=tab][data-tab=log]').getAttribute('aria-selected')`), 'true');
    assert.match(await evaluate(`${held}.querySelector('[aria-label="Update log"]').textContent`), /step fetch/);
    const busy = `document.querySelector('dialog[aria-label="busy Update conflict"]')`;
    assert.deepEqual(await evaluate(`[...${busy}.querySelectorAll('.ds-dialog-actions button')].map(button => button.disabled)`), [true, true]);
    const done = `document.querySelector('dialog[aria-label="done Update conflict"]')`;
    assert.equal(await evaluate(`${done}.querySelector('.ds-dialog-actions button').textContent`), 'Close');
    assert.match(await evaluate(`${done}.textContent`), /refs\/xrb-update\/backup\//);
  });
});
