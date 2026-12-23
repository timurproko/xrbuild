import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

type Point = { x: number; y: number };
type HandsPage = {
  evaluate(expression: string): Promise<any>;
  until(expression: string, message: string, tries?: number): Promise<void>;
  move(at: Point): Promise<void>;
  click(selector: string, text?: string): Promise<void>;
  pressFullscreen(): Promise<void>;
  state(): Promise<any>;
};

/** The Hands page on a real panel and browser, 1600 x 900 unless a test needs another window. */
async function withHandsPage(t: TestContext, prefix: string, run: (page: HandsPage) => Promise<void>, { width = 1600, height = 900 } = {}) {
  const workspace = await temporaryDirectory(t, { prefix });
  await fs.writeFile(path.join(workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: ['input-hands'], settings: {} }));
  const port = await freePort(), panel = createServer({ repo: REPO, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ send, navigate, evaluate }) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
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
      const fullscreen = document.querySelector('#hands-fullscreen');
      return { fullscreen: document.fullscreenElement?.id ?? null, button: button.getClientRects().length > 0, label: button.getAttribute('aria-label'),
        expanded: button.getAttribute('aria-expanded'), side: side.getClientRects().length > 0, sideBox: box(side), buttonBox: box(button), viewBox: box(view),
        fullscreenBox: box(fullscreen), sidebarIcon: button.innerHTML, fullscreenIcon: fullscreen.innerHTML };
    })()`);
    await run({ evaluate, until, move, click, pressFullscreen, state });
  });
}

// Asked for: in Hands fullscreen, a standard sidebar icon at the top right shows or hides the side panel, hidden by
// default, so parameters can be changed without leaving fullscreen.
test('Hands fullscreen: the top-right sidebar button shows and hides the side panel, which starts hidden', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  await withHandsPage(t, 'hands-fullscreen-sidebar', async ({ evaluate, until, click, pressFullscreen, state }) => {

    let now = await state();
    assert.equal(now.button, false, 'outside fullscreen there is no sidebar button');
    assert.equal(now.side, true, 'outside fullscreen the side panel shows as before');

    await pressFullscreen();
    now = await state();
    assert.equal(now.fullscreen, 'hands-workspace', 'the fullscreen button opens the Hands workspace fullscreen');
    assert.deepEqual([now.button, now.label, now.expanded, now.side], [true, 'Show sidebar', 'false', false], 'fullscreen starts with the side panel hidden');
    const sidebarIcon = now.sidebarIcon, fullscreenIcon = now.fullscreenIcon;
    assert.ok(now.fullscreenBox.right >= now.viewBox.right - 24 && now.fullscreenBox.top <= 24, 'the fullscreen button sits at the top right');
    assert.ok(now.buttonBox.top === now.fullscreenBox.top && now.buttonBox.right <= now.fullscreenBox.left,
      `the sidebar button sits to the left of fullscreen: ${JSON.stringify([now.buttonBox, now.fullscreenBox])}`);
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

// Asked for: in Hands fullscreen, when the side panel takes the full height, the Display card shows to the left of it
// instead of behind it; a shorter panel leaves the card in its bottom-right corner.
test('Hands fullscreen: a side panel that reaches the Display card moves the card to its left', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  // 640 px high: Setup ends well above the card's corner, while Appearance is taller than the panel's room and fills it.
  await withHandsPage(t, 'hands-fullscreen-display', async ({ evaluate, until, click, pressFullscreen }) => {
    // The card moves when the browser reports the new sizes, before the next paint: two frames hold every move.
    const look = () => evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))).then(() => {
      const box = element => { const r = element.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) }; };
      const side = document.querySelector('#hands-panel'), card = document.querySelector('#hands-display'), r = card.getBoundingClientRect();
      return { side: box(side), card: box(card), cardOnTop: card.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)), cardRight: getComputedStyle(card).right };
    })`);
    const showTab = async (tab: string) => {
      await click(`.hands-adjustment-tabs > [role="tab"][data-tab="${tab}"]`);
      await until(`document.querySelector('.hands-adjustment-tabs > [data-tab="${tab}"]').getAttribute('aria-selected') === 'true'`, `the ${tab} tab opens`);
      // From the frame after the click the panel eases to the new tab's height; the card follows it each frame.
      await evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
      await until(`!document.querySelector('#hands-panel').hasAttribute('data-xrb-height-animating')`, `the panel settles at the ${tab} tab's height`);
    };

    // The tabs past Setup work once the adjustment editor has loaded its values.
    await until(`!!document.querySelector('[data-field="sizeFactor"]')?.value`, 'the adjustment editor loads');
    await pressFullscreen();
    await click('#hands-sidebar-toggle');
    let now = await look();
    const corner = now.card, edgeGap = 1600 - now.side.right;
    assert.ok(now.side.bottom < now.card.top, `Setup ends above the Display card: ${JSON.stringify(now)}`);
    assert.equal(now.card.right, now.side.right, 'below a short panel the card keeps its bottom-right corner');
    assert.equal(now.cardOnTop, true, 'the card is not covered');

    await showTab('appearance');
    now = await look();
    assert.equal(now.side.bottom, 640 - edgeGap, `Appearance fills the panel's full height: ${JSON.stringify(now.side)}`);
    assert.equal(now.side.left - now.card.right, edgeGap, `the card sits left of the panel, as far from it as the panel is from the screen edge: ${JSON.stringify(now)}`);
    assert.deepEqual([now.card.bottom, now.card.top], [corner.bottom, corner.top], 'the card keeps its bottom line and its height');
    assert.equal(now.cardOnTop, true, 'nothing covers the card beside the panel');

    await showTab('setup');
    assert.deepEqual((await look()).card, corner, 'a shorter tab puts the card back in its corner');

    await showTab('appearance');
    assert.notDeepEqual((await look()).card, corner, 'the full-height tab moves the card again');
    await click('#hands-sidebar-toggle');
    now = await look();
    assert.deepEqual([now.card, now.cardOnTop], [corner, true], 'hiding the panel puts the card back in its corner');

    await click('#hands-sidebar-toggle');
    assert.notDeepEqual((await look()).card, corner, 'showing the full-height panel again moves the card');
    await pressFullscreen();
    assert.equal((await look()).cardRight, `${edgeGap}px`, 'leaving fullscreen with the panel open puts the card back at its corner offset');
  }, { width: 1600, height: 640 });
});
