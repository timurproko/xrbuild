import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { runSettingsRead } from './run-settings.client.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// Settings has one section order for both views: dragging a tab in the compact view moves its section in the stacked
// view too, the first section has no top divider and every other one has it, and the order survives a reload (the
// tab order's own storage: one order for every app, in this browser). GENERAL, MOUSE, HANDS, DEBUG and RENDER move; APP
// stays last after its divider, and a section the platform hides keeps its saved place for when it shows again.
/** Writes the app's Desktop inputs through the server, as another client does. */
async function inputs(f: { request: (method: string, route: string, body?: object) => Promise<{ status: number, json: any }> }, values: string[]) {
  const view = await f.request('GET', '/api/projects/launcher/portable-run');
  const written = await f.request('PUT', '/api/projects/launcher/portable-run', { action: 'write', platform: view.json.platform, revision: view.json.workingRevision, values: { general: { inputs: values } } });
  assert.equal(written.status, 200, JSON.stringify(written.json));
}

test('reordering the Settings tabs reorders the stacked sections; App stays pinned; a hidden tab keeps its place; a reload keeps it', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 160; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    const open = async () => {
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
      await until(`!!document.querySelector('.settings-section-tabs [role="tab"]') && !!document.querySelector('[data-settings-section="app"]') && ${runSettingsRead('launcher')}`);
    };
    const view = () => evaluate(`(() => { const card = document.querySelector('.component-settings-card');
      const sections = [...card.querySelectorAll('#component-settings > .component-settings-group')].filter(g => g.getClientRects().length);
      return { collapsed: card.hasAttribute('data-collapsed'), tabs: [...card.querySelectorAll('.settings-section-tabs [role="tab"]')].map(t => t.dataset.tab),
        sections: sections.map(g => g.dataset.settingsSection), borders: sections.map(g => getComputedStyle(g).borderTopWidth) }; })()`) as Promise<any>;
    const toggle = async (collapsed: boolean) => {
      if ((await view()).collapsed !== collapsed) await evaluate(`document.querySelector('[data-collapse="settings"]').click()`);
      await until(`document.querySelector('.component-settings-card').hasAttribute('data-collapsed') === ${collapsed}`);
    };
    // Drags the tab `from` to the pointer over `to`'s left (or right) quarter, with coordinates from the tabs' rectangles.
    const drag = (from: string, to: string, side: 'left' | 'right' = 'left') => evaluate(`(() => { const tab = k => document.querySelector('.settings-section-tabs [data-tab="' + k + '"]'), a = tab('${from}'), b = tab('${to}'), r = b.getBoundingClientRect(), dt = new DataTransfer();
      const at = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: ${side === 'left' ? 'r.left + 2' : 'r.right - 2'}, clientY: r.top + r.height / 2 };
      const started = a.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt })); b.dispatchEvent(new DragEvent('dragover', at)); b.dispatchEvent(new DragEvent('drop', at)); a.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt })); return started; })()`);
    const divided = (n: number) => ['0px', ...Array(n - 1).fill('1px')];
    const saved = () => evaluate(`JSON.parse(localStorage.getItem('xrb.tabOrder./|Settings sections'))`);
    const key = async (k: string, code: number, alt = false) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: code, modifiers: alt ? 1 : 0 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: code, modifiers: alt ? 1 : 0 });
    };

    await open();
    // An order saved by an earlier version (RUN first, a library and a controller tab) reads as today's sections.
    await evaluate(`localStorage.setItem('xrb.tabOrder./|Settings sections', JSON.stringify(['render', 'run', 'library:bundled:ui-kit', 'left', 'mouse', 'mouse', 42]))`);
    await open();
    await toggle(false);
    assert.deepEqual((await view()).tabs, ['render', 'general', 'mouse', 'hands', 'app'], 'an old order migrates: RUN is GENERAL, library and controller tabs are gone');
    assert.deepEqual(await saved(), ['render', 'general', 'mouse', 'hands', 'debug']);
    await evaluate(`Object.keys(localStorage).filter(k => k.startsWith('xrb.tabOrder.')).forEach(k => localStorage.removeItem(k))`);
    await open();
    assert.deepEqual(await view(), { collapsed: false, tabs: ['general', 'mouse', 'hands', 'render', 'app'], sections: ['general', 'mouse', 'hands', 'render', 'app'], borders: divided(5) }, 'the default order');

    // Compact: GENERAL dragged after HANDS, as the person did.
    await toggle(true);
    assert.equal(await drag('general', 'hands', 'right'), true);
    assert.deepEqual((await view()).tabs, ['mouse', 'hands', 'general', 'render', 'app'], 'the tabs moved');
    await toggle(false);
    assert.deepEqual(await view(), { collapsed: false, tabs: ['mouse', 'hands', 'general', 'render', 'app'], sections: ['mouse', 'hands', 'general', 'render', 'app'], borders: divided(5) }, 'stacked: the tab order, dividers between');

    // APP is no drag source, and dropping past it lands before the divider.
    await toggle(true);
    assert.equal(await drag('app', 'mouse'), false, 'App cannot be dragged');
    await drag('mouse', 'app', 'right');
    const ordered = { collapsed: true, tabs: ['hands', 'general', 'render', 'mouse', 'app'] };
    assert.deepEqual({ collapsed: (await view()).collapsed, tabs: (await view()).tabs }, ordered, 'a drop past App lands before it');
    assert.equal(await evaluate(`document.querySelector('.settings-section-tabs [data-tab="app"]').previousElementSibling.classList.contains('settings-tabs-divider')`), true, 'the divider stays right before App');

    // Alt+Left/Right move the focused tab among the movable ones, never past App.
    await evaluate(`document.querySelector('.settings-section-tabs [data-tab="mouse"]').click(); document.querySelector('.settings-section-tabs [data-tab="mouse"]').focus()`);
    await key('ArrowRight', 39, true);
    assert.deepEqual((await view()).tabs, ordered.tabs, 'Alt+Right on the last movable tab stays before App');
    await key('ArrowLeft', 37, true);
    assert.deepEqual((await view()).tabs, ['hands', 'general', 'mouse', 'render', 'app'], 'Alt+Left moves Mouse before Render');
    assert.equal(await evaluate(`document.activeElement?.dataset.tab`), 'mouse', 'focus stays on the moved tab');
    // Debug, which this platform does not show, keeps its saved place among the others.
    assert.deepEqual(await saved(), ['hands', 'general', 'mouse', 'debug', 'render']);

    // A reload keeps the order in both views.
    await open();
    assert.deepEqual((await view()).tabs, ['hands', 'general', 'mouse', 'render', 'app'], 'after a reload, the tabs');
    await toggle(false);
    assert.deepEqual((await view()).sections, ['hands', 'general', 'mouse', 'render', 'app'], 'after a reload, stacked');

    // Hands disappears when Hand input is taken away (here by another client; this fixture offers no hand provider, so the
    // page itself keeps a saved Hand); moving Render first meanwhile keeps Hands' saved place, where it returns.
    await toggle(true);
    await inputs(f, ['mouse', 'keyboard']);
    await open();
    assert.deepEqual((await view()).tabs, ['general', 'mouse', 'render', 'app'], 'Hands goes with Hand input');
    await drag('render', 'general');
    assert.deepEqual(await saved(), ['hands', 'render', 'general', 'debug', 'mouse']);
    await inputs(f, ['mouse', 'keyboard', 'hand']);
    await open();
    assert.deepEqual((await view()).tabs, ['hands', 'render', 'general', 'mouse', 'app'], 'Hands is back in its saved place');
  });
});

test('the compact selection falls back to the first remaining section when the open one disappears, and remembers it', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate }) => {
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 160; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`localStorage.setItem('panel.appSettingsCollapsed', '1'); localStorage.setItem('panel.appSettingsTab', 'hands')`);
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
    await until(`document.querySelector('.settings-section-tabs [aria-selected="true"]')?.dataset.tab === 'hands' && ${runSettingsRead('launcher')}`);
    const reopen = async () => {
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
      await until(`!!document.querySelector('.settings-section-tabs [aria-selected="true"]') && ${runSettingsRead('launcher')}`);
    };
    await inputs(f, ['mouse']);
    await reopen();
    assert.equal(await evaluate(`document.querySelector('.settings-section-tabs [aria-selected="true"]')?.dataset.tab`), 'general', 'General shows when Hands goes');
    assert.equal(await evaluate(`localStorage.getItem('panel.appSettingsTab')`), 'general');
    await inputs(f, ['mouse', 'hand']);
    await reopen();
    assert.ok(await evaluate(`[...document.querySelectorAll('.settings-section-tabs [role="tab"]')].some(t => t.dataset.tab === 'hands')`), 'Hands is back');
    assert.equal(await evaluate(`document.querySelector('.settings-section-tabs [aria-selected="true"]')?.dataset.tab`), 'general', 'the old selection does not come back');
  });
});
