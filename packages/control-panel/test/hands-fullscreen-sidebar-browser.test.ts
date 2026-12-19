import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// Asked for: in Hands fullscreen, a standard sidebar icon at the top right shows or hides the side panel, hidden by
// default, so parameters can be changed without leaving fullscreen.
test('Hands fullscreen: the top-right sidebar button shows and hides the side panel, which starts hidden', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'hands-fullscreen-sidebar' });
  await fs.writeFile(path.join(workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: ['input-hands'], settings: {} }));
  const port = await freePort(), panel = createServer({ repo: REPO, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ send, navigate, evaluate }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${panel.url}hands/`, `document.body?.dataset.handsView==='ready' && !!document.querySelector('#hands-object')`);
    const until = async (expression: string, message: string) => { for (let i = 0; i < 50; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(message); };
    // Browsers enter fullscreen only inside a trusted click, so every press goes through input events.
    const click = async (selector: string, text?: string) => {
      const at = await evaluate(`(() => { const r = [...document.querySelectorAll(${JSON.stringify(selector)})].find(element => ${JSON.stringify(text ?? null)} === null || element.textContent.trim() === ${JSON.stringify(text ?? null)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...at });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...at });
    };
    // The page redraws on fullscreenchange, which fires a frame after fullscreenElement changes. A listener added after
    // the page's own runs after its redraw, so the press resolves once the page shows the new state.
    const pressFullscreen = async () => {
      await evaluate(`void (window.__fullscreenChanged = new Promise(resolve => document.addEventListener('fullscreenchange', () => resolve(true), { once: true })))`);
      await click('#hands-fullscreen');
      assert.equal(await evaluate(`Promise.race([window.__fullscreenChanged, new Promise(resolve => setTimeout(() => resolve(false), 2500))])`), true, 'the fullscreen button enters or leaves fullscreen');
    };
    const state = () => evaluate(`(() => {
      const side = document.querySelector('#hands-panel'), button = document.querySelector('#hands-sidebar-toggle'), view = document.querySelector('#hands-canvas');
      const box = element => { const r = element.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) }; };
      return { fullscreen: document.fullscreenElement?.id ?? null, button: button.getClientRects().length > 0, label: button.getAttribute('aria-label'),
        expanded: button.getAttribute('aria-expanded'), side: side.getClientRects().length > 0, sideBox: box(side), buttonBox: box(button), viewBox: box(view) };
    })()`);

    let now = await state();
    assert.equal(now.button, false, 'outside fullscreen there is no sidebar button');
    assert.equal(now.side, true, 'outside fullscreen the side panel shows as before');

    await pressFullscreen();
    now = await state();
    assert.equal(now.fullscreen, 'hands-workspace', 'the fullscreen button opens the Hands workspace fullscreen');
    assert.deepEqual([now.button, now.label, now.expanded, now.side], [true, 'Show sidebar', 'false', false], 'fullscreen starts with the side panel hidden');
    assert.ok(now.buttonBox.right >= 1600 - 24 && now.buttonBox.top <= 24, `the sidebar button sits at the top right: ${JSON.stringify(now.buttonBox)}`);
    assert.deepEqual([now.viewBox.left, now.viewBox.right], [0, 1600], 'the 3D view fills the screen');

    await click('#hands-sidebar-toggle');
    now = await state();
    assert.deepEqual([now.label, now.expanded, now.side], ['Hide sidebar', 'true', true], 'the button shows the side panel');
    assert.ok(now.sideBox.right <= 1600 && now.sideBox.right >= 1600 - 24, `the side panel sits at the right edge: ${JSON.stringify(now.sideBox)}`);
    assert.ok(now.sideBox.top > now.buttonBox.top && now.sideBox.bottom < 900, `the side panel floats as a panel, not a full-height sidebar: ${JSON.stringify(now.sideBox)}`);
    assert.deepEqual([now.viewBox.left, now.viewBox.right], [0, 1600], 'the 3D view stays full screen beneath the panel');

    // A parameter changes from the side panel without leaving fullscreen: its dropdown list opens on screen there.
    await click('#hands-setup .dropdown:has(#hands-object) .dropdown-btn');
    await until(`!!document.fullscreenElement?.querySelector('.dropdown-list [role="option"]')`, 'the Object list opens inside fullscreen');
    await click('.dropdown-list [role="option"]', 'Sphere');
    await until(`document.querySelector('#hands-object').value === 'sphere'`, 'choosing Sphere in fullscreen sets the Object');
    assert.equal(await evaluate(`document.fullscreenElement?.id`), 'hands-workspace', 'choosing a value keeps fullscreen');

    await click('#hands-sidebar-toggle');
    now = await state();
    assert.deepEqual([now.label, now.expanded, now.side], ['Show sidebar', 'false', false], 'the button hides the side panel again');
    assert.deepEqual([now.viewBox.left, now.viewBox.right], [0, 1600], 'the 3D view fills the screen again');

    await click('#hands-sidebar-toggle');
    await pressFullscreen();
    now = await state();
    assert.deepEqual([now.fullscreen, now.button, now.side], [null, false, true], 'leaving fullscreen restores the page with its side panel');

    await pressFullscreen();
    now = await state();
    assert.deepEqual([now.fullscreen, now.label, now.side], ['hands-workspace', 'Show sidebar', false], 'each fullscreen starts with the side panel hidden, even if it was open last time');
    await evaluate('document.exitFullscreen()');
  });
});
