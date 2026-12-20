import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

type Point = { x: number; y: number };
type HandsPage = {
  evaluate(expression: string): Promise<any>;
  until(expression: string, message: string, tries?: number): Promise<void>;
  move(at: Point): Promise<void>;
  click(selector: string, text?: string): Promise<void>;
  pressFullscreen(): Promise<void>;
  state(): Promise<any>;
};

/** The Hands page at 1600 x 900 on a real panel and browser. */
async function withHandsPage(t: TestContext, prefix: string, run: (page: HandsPage) => Promise<void>) {
  const workspace = await temporaryDirectory(t, { prefix });
  await fs.writeFile(path.join(workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: ['input-hands'], settings: {} }));
  const port = await freePort(), panel = createServer({ repo: REPO, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ send, navigate, evaluate }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(`${panel.url}hands/`, `document.body?.dataset.handsView==='ready' && !!document.querySelector('#hands-object')`);
    const until = async (expression: string, message: string, tries = 50) => { for (let i = 0; i < tries; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(message); };
    const move = async (at: Point) => { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at }); };
    // Browsers enter fullscreen only inside a trusted click, so every press goes through input events.
    const click = async (selector: string, text?: string) => {
      const at = await evaluate(`(() => { const r = [...document.querySelectorAll(${JSON.stringify(selector)})].find(element => ${JSON.stringify(text ?? null)} === null || element.textContent.trim() === ${JSON.stringify(text ?? null)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      await move(at);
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
      const tools = document.querySelector('.hands-view-tools');
      return { fullscreen: document.fullscreenElement?.id ?? null, button: button.getClientRects().length > 0, label: button.getAttribute('aria-label'),
        expanded: button.getAttribute('aria-expanded'), side: side.getClientRects().length > 0, sideBox: box(side), buttonBox: box(button), viewBox: box(view),
        toolbarOrder: [...tools.querySelectorAll('#hands-sidebar-toggle, #hands-fullscreen')].map(element => element.id),
        sidebarIcon: button.innerHTML, fullscreenIcon: document.querySelector('#hands-fullscreen').innerHTML };
    })()`);
    await run({ evaluate, until, move, click, pressFullscreen, state });
  });
}

// Asked for: in Hands fullscreen, a standard sidebar icon at the top right shows or hides the side panel, hidden by
// default, so parameters can be changed without leaving fullscreen.
test('Hands fullscreen: the top-right sidebar button shows and hides the side panel, which starts hidden', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  await withHandsPage(t, 'hands-fullscreen-sidebar', async ({ evaluate, until, click, pressFullscreen, state }) => {

    let now = await state();
    assert.equal(now.button, false, 'outside fullscreen there is no sidebar button');
    assert.equal(now.side, true, 'outside fullscreen the side panel shows as before');

    await pressFullscreen();
    now = await state();
    assert.equal(now.fullscreen, 'hands-workspace', 'the fullscreen button opens the Hands workspace fullscreen');
    assert.deepEqual([now.button, now.label, now.expanded, now.side], [true, 'Show sidebar', 'false', false], 'fullscreen starts with the side panel hidden');
    assert.deepEqual(now.toolbarOrder, ['hands-sidebar-toggle', 'hands-fullscreen'], 'the sidebar button appears before fullscreen');
    const sidebarIcon = now.sidebarIcon, fullscreenIcon = now.fullscreenIcon;
    assert.ok(now.buttonBox.right >= 1600 - 24 && now.buttonBox.top <= 24, `the sidebar button sits at the top right: ${JSON.stringify(now.buttonBox)}`);
    assert.deepEqual([now.viewBox.left, now.viewBox.right], [0, 1600], 'the 3D view fills the screen');

    await click('#hands-sidebar-toggle');
    now = await state();
    assert.deepEqual([now.label, now.expanded, now.side], ['Hide sidebar', 'true', true], 'the button shows the side panel');
    assert.deepEqual([now.sidebarIcon, now.fullscreenIcon], [sidebarIcon, fullscreenIcon], 'both toolbar icons stay unchanged when the sidebar opens');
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
    assert.deepEqual([now.sidebarIcon, now.fullscreenIcon], [sidebarIcon, fullscreenIcon], 'both toolbar icons stay unchanged when the sidebar closes');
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

// Asked for: the sidebar in fullscreen also disappears, like the other controls, while the person rests the mouse.
test('Hands fullscreen: the shown side panel fades with the other controls while the mouse rests, unless it is in use', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  await withHandsPage(t, 'hands-fullscreen-idle', async ({ evaluate, until, move, click, pressFullscreen, state }) => {
    const CONTROLS = JSON.stringify(['#hands-panel', '.hands-view-tools', '.hands-view-run', '.hands-display-widget']);
    // Opacity as drawn now, mid-fade included.
    const drawn = (opacity: string) => `${CONTROLS}.every(selector => getComputedStyle(document.querySelector(selector)).opacity === '${opacity}')`;
    const look = () => evaluate(`(() => {
      const side = document.querySelector('#hands-panel'), r = side.getBoundingClientRect();
      return { idle: document.querySelector('#hands-viewport').hasAttribute('data-idle'), shown: ${drawn('1')},
        pressReachesSide: side.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) };
    })()`);
    // The page's idle time is 2.5 s: a rest twice as long that leaves the controls up shows something holds them.
    const rest = () => sleep(5000);
    const onView = { x: 500, y: 600 }, nearView = { x: 520, y: 610 };

    await pressFullscreen();
    await click('#hands-sidebar-toggle');
    assert.equal((await state()).side, true, 'the side panel is shown in fullscreen');

    await move(onView);
    await until(drawn('0'), 'with the mouse resting over the view, the side panel fades out with the toolbar, run control and Display card', 200);
    let now = await look();
    assert.equal(now.idle, true, 'the controls are idle');
    assert.equal(now.pressReachesSide, false, 'a press where the faded panel sits reaches the view, not the panel');
    now = await state();
    assert.deepEqual([now.side, now.label, now.expanded], [true, 'Hide sidebar', 'true'], 'fading keeps the panel shown; the sidebar button still reads Hide sidebar');

    await move(nearView);
    await until(drawn('1'), 'moving the mouse brings the side panel back with the other controls', 40);

    const panelEdge = await evaluate(`(() => { const r = document.querySelector('#hands-panel').getBoundingClientRect(); return { x: r.left + 6, y: r.top + r.height / 2 }; })()`);
    await move(panelEdge);
    await rest();
    assert.deepEqual(await look(), { idle: false, shown: true, pressReachesSide: true }, 'while the pointer rests on the side panel, it and the other controls stay');

    await click('#hands-setup .dropdown:has(#hands-object) .dropdown-btn');
    await until(`!!document.fullscreenElement?.querySelector('.dropdown-list [role="option"]')`, 'the Object list opens inside fullscreen');
    await move(onView);
    await rest();
    now = await look();
    assert.deepEqual([now.idle, now.shown], [false, true], 'while a menu from the side panel is open, it and the other controls stay');
    await click('#hands-setup .dropdown:has(#hands-object) .dropdown-btn');
    await until(`!document.querySelector('.dropdown-list')`, 'pressing the Object button again closes its list');
    await move(onView);
    await until(drawn('0'), 'once the menu closes, the resting mouse fades the side panel', 200);

    await move(nearView);
    await until(drawn('1'), 'moving the mouse brings the side panel back', 40);
    await click('#hands-object-x');
    assert.equal(await evaluate('document.activeElement?.id'), 'hands-object-x', 'the Object X field has focus');
    await move(onView);
    await rest();
    now = await look();
    assert.deepEqual([now.idle, now.shown], [false, true], 'while a text field in the side panel has focus, it and the other controls stay');
    await click('#hands-canvas');
    assert.notEqual(await evaluate('document.activeElement?.id'), 'hands-object-x', 'a press on the view takes focus from the field');
    await until(drawn('0'), 'once the field loses focus, the resting mouse fades the side panel', 200);
    await evaluate('document.exitFullscreen()');
  });
});
