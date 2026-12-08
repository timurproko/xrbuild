import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// Settings has one section order for both views: dragging a tab in the compact view moves its section in the stacked
// view too, the first section has no top divider and every other one has it, and the order survives a reload (the
// tab order's own storage: one order for every app, in this browser).
test('reordering the Settings tabs reorders the stacked sections; dividers follow; a reload keeps it', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate }) => {
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    const open = async () => {
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
      await until(`!!document.querySelector('.settings-section-tabs [role="tab"]') && !!document.querySelector('[data-settings-section="ui kit"]')`);
    };
    const view = () => evaluate(`(() => { const card = document.querySelector('.component-settings-card');
      const sections = [...card.querySelectorAll('#component-settings > .component-settings-group')].filter(g => g.getClientRects().length);
      return { collapsed: card.hasAttribute('data-collapsed'), tabs: [...card.querySelectorAll('.settings-section-tabs [role="tab"]')].map(t => t.dataset.tab),
        sections: sections.map(g => g.dataset.settingsSection), borders: sections.map(g => getComputedStyle(g).borderTopWidth) }; })()`) as Promise<any>;
    const toggle = async (collapsed: boolean) => {
      if ((await view()).collapsed !== collapsed) await evaluate(`document.querySelector('[data-collapse="settings"]').click()`);
      await until(`document.querySelector('.component-settings-card').hasAttribute('data-collapsed') === ${collapsed}`);
    };
    // Drops the tab `from` on the left half of the tab `to`, as tab-reorder.js reads a drop.
    const drag = (from: string, to: string) => evaluate(`(() => { const tab = k => document.querySelector('.settings-section-tabs [data-tab="' + k + '"]'), a = tab('${from}'), b = tab('${to}'), r = b.getBoundingClientRect(), dt = new DataTransfer();
      const at = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 2, clientY: r.top + r.height / 2 };
      a.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt })); b.dispatchEvent(new DragEvent('dragover', at)); b.dispatchEvent(new DragEvent('drop', at)); a.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt })); })()`);
    const divided = (n: number) => ['0px', ...Array(n - 1).fill('1px')];

    await open();
    await evaluate(`Object.keys(localStorage).filter(k => k.startsWith('xrb.tabOrder.')).forEach(k => localStorage.removeItem(k))`);
    await open();
    await toggle(false);
    assert.deepEqual(await view(), { collapsed: false, tabs: ['run', 'mouse', 'hands', 'ui kit'], sections: ['run', 'mouse', 'hands', 'ui kit'], borders: divided(4) }, 'the default order');

    // Compact: HANDS before MOUSE (RUN, HANDS, MOUSE, UI KIT), as the person did.
    await toggle(true);
    await drag('hands', 'mouse');
    assert.deepEqual((await view()).tabs, ['run', 'hands', 'mouse', 'ui kit'], 'the tabs moved');
    await toggle(false);
    assert.deepEqual(await view(), { collapsed: false, tabs: ['run', 'hands', 'mouse', 'ui kit'], sections: ['run', 'hands', 'mouse', 'ui kit'], borders: divided(4) }, 'stacked: the tab order, dividers between');

    // A new first section: no top divider on it, and RUN, no longer first, gets one.
    await toggle(true);
    await drag('ui kit', 'run');
    await toggle(false);
    assert.deepEqual(await view(), { collapsed: false, tabs: ['ui kit', 'run', 'hands', 'mouse'], sections: ['ui kit', 'run', 'hands', 'mouse'], borders: divided(4) });

    // A reload keeps the order in both views.
    await open();
    assert.deepEqual(await view(), { collapsed: false, tabs: ['ui kit', 'run', 'hands', 'mouse'], sections: ['ui kit', 'run', 'hands', 'mouse'], borders: divided(4) }, 'after a reload, stacked');
    await toggle(true);
    assert.deepEqual((await view()).tabs, ['ui kit', 'run', 'hands', 'mouse'], 'after a reload, the tabs');
    // The order is the tab strip's own (tab-reorder.js), one for every app on this page.
    assert.deepEqual(await evaluate(`JSON.parse(localStorage.getItem('xrb.tabOrder./|Settings sections'))`), ['ui kit', 'run', 'hands', 'mouse']);
    await toggle(false);
  });
});
