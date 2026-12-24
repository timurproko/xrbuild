import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('icon studio pans and zooms an uploaded image and Reset restores the fit', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const fixture = await componentSettingsFixture(t);
  const image = path.resolve(import.meta.dirname, '../../../embedded/projects/core/launcher/icon.png');
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (condition: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(50); }
      assert.fail(condition);
    };
    await navigate(fixture.server.url, `!!document.querySelector('button.proj[data-id="launcher"]')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))`);
    await until(`!document.querySelector('#ctx-menu').hidden`);
    await evaluate(`document.querySelector('#ctx-menu [data-act="favicon"]').click()`);
    await until(`!document.querySelector('#icon-menu').hidden`);
    await evaluate(`document.querySelector('#icon-menu [data-act="upload-icon"]').click()`);
    await until(`document.querySelector('#studio').open`);
    const { root } = await send('DOM.getDocument', {}) as { root: { nodeId: number } };
    const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#studio-file' }) as { nodeId: number };
    await send('DOM.setFileInputFiles', { nodeId, files: [image] });
    await until(`!document.querySelector('#studio-image').hidden && !document.querySelector('#studio-reset').disabled`);
    const canvas = () => evaluate(`document.querySelector('#studio-image').toDataURL()`);
    const fitted = await canvas();
    const rect = await evaluate(`(() => { const r = document.querySelector('#studio-image').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x + 30, y: rect.y + 20, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x + 30, y: rect.y + 20, button: 'left', buttons: 0, clickCount: 1 });
    const panned = await canvas();
    assert.notEqual(panned, fitted, 'dragging moves the image');
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: rect.x, y: rect.y, deltaX: 0, deltaY: -120 });
    assert.notEqual(await canvas(), panned, 'scrolling changes the zoom');
    await evaluate(`document.querySelector('#studio-reset').click()`);
    assert.equal(await canvas(), fitted, 'Reset restores the original fit');
  });
});
