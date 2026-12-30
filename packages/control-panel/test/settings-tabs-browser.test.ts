import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Settings' chevron switches between every section stacked (expanded) and one section at a time under tabs on the
// header row (compact). Only the chevron toggles: the title, empty header space and the tabs never do.
test('Settings folds to tabs of its sections, one section at a time; only the chevron toggles; the view and tab survive a reload', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    const until = async (expr: string, message = expr) => { for (let i = 0; i < 100; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    const open = async () => {
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('[data-id="launcher"]')?.click()`);
      await until(`!!document.querySelector('[name="componentSettings.bundled:ui-kit.theme"]') && !!document.querySelector('.settings-section-tabs')`);
    };
    // A Hands preset, so the Hands section shows its preset with the readiness chip beside it.
    const handPresets = await f.request('GET', '/api/hands/presets');
    await f.request('POST', '/api/hands/presets', { name: 'Centred', revision: handPresets.json.revision });
    await open();
    const view = () => evaluate(`(() => { const card = document.querySelector('.component-settings-card'), chevron = card.querySelector('[data-collapse="settings"]'), list = card.querySelector('.settings-section-tabs');
      const shown = e => !!e && e.getClientRects().length > 0;
      return { expanded: chevron.getAttribute('aria-expanded'), tabsShown: shown(list) && !list.hidden, titleShown: !card.querySelector('#component-settings-title').classList.contains('ds-visually-hidden'),
        tabs: [...card.querySelectorAll('.settings-section-tabs [role="tab"]')].map(t => t.textContent.trim()), selected: card.querySelector('.settings-section-tabs [aria-selected="true"]')?.textContent.trim() ?? null,
        sections: [...card.querySelectorAll('#settings-sections > .component-settings-group')].filter(shown).map(g => g.dataset.settingsSection) }; })()`) as Promise<any>;
    const stacked = { expanded: 'true', tabsShown: false, titleShown: true, tabs: ['Display', 'Mouse', 'Hands', 'Render'], selected: 'Display', sections: ['general', 'mouse', 'hands', 'render'] };
    assert.deepEqual(await view(), stacked, 'expanded: the Runtime title, every section stacked, no tabs');
    // The chips beside a dropdown (the Hands readiness): one line, centred on the dropdown box (not its label) within
    // 0.5px; what follows still clears it. A narrow window shows the chips that fit and '…'.
    const showReady = () => evaluate(`(() => { const badge = document.querySelector('[data-settings-section="hands"] .field-with-status [data-hands-preset-status]'); if (badge?.hidden) { badge.hidden = false; badge.textContent = 'Ready'; } return !!badge; })()`);
    const chipsTop = async (state: string, rows?: number, section = 'hands') => {
      const m = await evaluate(`(() => { const group = document.querySelector('[data-settings-section="${section}"]'), field = group.querySelector('.field-with-status'), box = field.querySelector('.dropdown-btn').getBoundingClientRect(), chips = [...field.querySelectorAll('.status-chips > .state:not([hidden]):not(.is-overflow)')].map(c => c.getBoundingClientRect());
        const tops = [...new Set(chips.map(c => Math.round(c.top)))].sort((a, b) => a - b), first = chips.filter(c => Math.round(c.top) === tops[0]);
        let next = group.nextElementSibling; while (next && !next.getClientRects().length) next = next.nextElementSibling;
        const after = next ? next.getBoundingClientRect().top : group.closest('.card').getBoundingClientRect().bottom;
        return { boxCentre: box.top + box.height / 2, firstCentre: first[0] ? first[0].top + first[0].height / 2 : null, rows: tops.length, secondBelow: tops.length < 2 || tops[1] >= first[0].bottom, lastBottom: Math.max(...chips.map(c => c.bottom)), groupBottom: group.getBoundingClientRect().bottom, after, count: chips.length }; })()`) as any;
      assert.ok(m.count > 0, `${state}, ${section}: the chips show`);
      assert.ok(Math.abs(m.firstCentre - m.boxCentre) <= 0.5, `${state}, ${section}: the first chip row is centred on the dropdown box (${m.firstCentre} vs ${m.boxCentre})`);
      if (rows) assert.equal(m.rows, rows, `${state}, ${section}: ${rows} chip row(s)`);
      assert.ok(m.secondBelow, `${state}, ${section}: a wrapped row sits below the first`);
      assert.ok(m.lastBottom <= m.groupBottom + 0.5 && m.groupBottom <= m.after + 0.5, `${state}, ${section}: the chips stay inside their section, clear of what follows (${m.lastBottom} / ${m.groupBottom} / ${m.after})`);
      return m;
    };
    await send('Emulation.setDeviceMetricsOverride', { width: 1800, height: 1000, deviceScaleFactor: 1, mobile: false }); await sleep(300);
    assert.ok(await showReady(), 'the Hands preset shows its readiness chip');
    await chipsTop('stacked', 1, 'hands');
    // Zoomed (125% page zoom on 150% display scaling), the box renders shorter than its nominal 39.6px; an offset from the
    // nominal heights put the chips 0.87px low there. The first row stays centred.
    await evaluate(`document.documentElement.style.zoom = '1.875'`); await sleep(400);
    assert.ok(await evaluate(`document.querySelector('[data-settings-section="hands"] .dropdown-btn').getBoundingClientRect().height / 1.875 < 39.3`), 'zoom renders the box shorter than its nominal height');
    await chipsTop('stacked, zoomed 188%', undefined, 'hands');
    await evaluate(`document.documentElement.style.zoom = ''`); await sleep(400);
    await send('Emulation.setDeviceMetricsOverride', { width: 740, height: 900, deviceScaleFactor: 1, mobile: false }); await sleep(300);
    const narrow = await chipsTop('stacked, narrow window', 1, 'hands');
    if (process.env.SETTINGS_DEBUG) console.log('narrow chips', narrow);
    await send('Emulation.clearDeviceMetricsOverride', {}); await sleep(300);
    // Clicks on the title or the empty header row do nothing.
    await evaluate(`document.querySelector('#component-settings-title').click()`);
    await evaluate(`document.querySelector('.component-settings-card .settings-owner-heading').click()`);
    await sleep(300);
    assert.deepEqual(await view(), stacked, 'the title and empty header space do not toggle');
    assert.equal(await evaluate(`getComputedStyle(document.querySelector('.component-settings-card .settings-owner-heading')).cursor`), 'auto', 'the header row shows no pointer cursor');
    // The chevron folds Settings to tabs: exactly one section shows.
    await evaluate(`document.querySelector('[data-collapse="settings"]').click()`);
    await until(`document.querySelector('[data-collapse="settings"]').getAttribute('aria-expanded') === 'false'`);
    assert.deepEqual(await view(), { ...stacked, expanded: 'false', tabsShown: true, titleShown: false, sections: ['general'] }, 'compact: tabs on the header row, one section');
    assert.equal(await evaluate(`!!document.querySelector('.settings-section-tabs :is(.settings-tabs-divider, [data-ds-tab-pinned], [data-tab="app"])')`), false);
    assert.equal(await evaluate(`[...document.querySelectorAll('.settings-section-tabs [role="tab"]')].every(t => t.draggable)`), true);
    // The one Run presets icon sits on the header row, after the tabs and right before the chevron.
    assert.deepEqual(await evaluate(`(() => { const head = document.querySelector('.component-settings-card .settings-owner-heading'), icons = head.querySelectorAll('[data-presets-button]'), b = icons[0]?.getBoundingClientRect(), c = head.querySelector('[data-collapse]').getBoundingClientRect(), tabs = head.querySelector('.settings-section-tabs').getBoundingClientRect();
      return { icons: icons.length, label: icons[0]?.getAttribute('aria-label').replace(': custom values', ''), beforeChevron: !!b && b.right <= c.left && b.left >= tabs.right - 1, sameRow: !!b && Math.abs((b.top + b.bottom) / 2 - (c.top + c.bottom) / 2) <= 1 }; })()`),
      { icons: 1, label: 'Desktop Run presets', beforeChevron: true, sameRow: true });
    // The tabs share the header row with the chevron, on the RUN / BUILD tabs' style (uppercase).
    const row = await evaluate(`(() => { const box = e => e.getBoundingClientRect(), tab = box(document.querySelector('.settings-section-tabs [role="tab"]')), chevron = box(document.querySelector('[data-collapse="settings"]')), heading = box(document.querySelector('.component-settings-card .settings-owner-heading'));
      return { tabInRow: tab.top >= heading.top && tab.bottom <= heading.bottom + 1, chevronInRow: chevron.top >= heading.top && chevron.bottom <= heading.bottom, upper: getComputedStyle(document.querySelector('.settings-section-tabs [role="tab"]')).textTransform }; })()`);
    assert.deepEqual(row, { tabInRow: true, chevronInRow: true, upper: 'uppercase' });
    // The selected tab's underline is the panel tabs' own: the same indicator, colour and thickness, on the header's
    // bottom border, and the same text colour and weight for selected and unselected tabs.
    await sleep(400);
    const underline = (list: string) => evaluate(`(() => { const l = document.querySelector('${list}'), i = l.querySelector('.ds-tab-indicator'), s = i && getComputedStyle(i), on = getComputedStyle(l.querySelector('[role="tab"][aria-selected="true"]')), off = getComputedStyle(l.querySelector('[role="tab"][aria-selected="false"]'));
      const head = l.closest('.settings-owner-heading') ?? l;
      const insideClip = getComputedStyle(l).overflowY === 'visible' || i.getBoundingClientRect().bottom <= l.getBoundingClientRect().top + l.clientHeight + 0.5;
      return { shown: !!i && !i.hidden && insideClip && i.getBoundingClientRect().width > 0, onBorder: !!i && Math.round(i.getBoundingClientRect().bottom) === Math.round(head.getBoundingClientRect().bottom), color: s?.borderBottomColor, thickness: s?.borderBottomWidth, radius: s?.borderRadius, on: [on.color, on.fontWeight, on.fontSize, on.letterSpacing, on.textTransform], off: [off.color, off.fontWeight, off.fontSize, off.letterSpacing, off.textTransform] }; })()`);
    assert.deepEqual(await underline('.component-settings-card .settings-section-tabs'), await underline('.project-workflow-tabs'), 'the selected settings tab looks like the selected RUN / BUILD tab');
    assert.equal((await underline('.component-settings-card .settings-section-tabs') as any).shown, true);
    // No empty band: the Runtime tab's first field starts right under the header row.
    assert.ok(await evaluate(`document.querySelector('[data-settings-section="general"] .settings-grid').getBoundingClientRect().top - document.querySelector('.component-settings-card .settings-owner-heading').getBoundingClientRect().bottom`) as number <= 20, 'the first field follows the header row without an empty band');
    assert.deepEqual(await evaluate(`(() => {
      const settings = document.querySelector('.component-settings-card'), app = settings.nextElementSibling;
      const heading = document.getElementById(app.getAttribute('aria-labelledby')), kit = app.querySelector('[data-settings-library="bundled:ui-kit"]');
      return { independent: app.matches('.card.app-settings-card:not([role="tabpanel"])') && app.getBoundingClientRect().top > settings.getBoundingClientRect().bottom,
        title: heading?.textContent.trim(), domainVisible: app.querySelector('[name="domain"]').checkVisibility(), themeVisible: kit.querySelector('.dropdown-btn').checkVisibility(), kitHeading: kit.querySelector('h3')?.textContent.trim() };
    })()`), { independent: true, title: 'App', domainVisible: true, themeVisible: true, kitHeading: 'UI Kit' }, 'the approved Domain field precedes the UI Kit section');
    // Home, End and wrapping stay within the platform tabs.
    await evaluate(`document.querySelector('.settings-section-tabs [aria-selected="true"]').focus()`);
    for (const [key, code, keyCode, expected] of [['Home', 'Home', 36, 'Display'], ['End', 'End', 35, 'Render'], ['ArrowRight', 'ArrowRight', 39, 'Display'], ['ArrowLeft', 'ArrowLeft', 37, 'Render']] as const) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode });
      await until(`document.activeElement?.textContent.trim() === '${expected}' && document.activeElement.getAttribute('aria-selected') === 'true'`, `${key} selects and focuses ${expected}`);
    }
    // In the compact view, Hands' gear sits on the header row left of the presets icon and the chevron.
    await evaluate(`document.querySelector('.settings-section-tabs [data-tab="hands"]').click()`);
    const band = await evaluate(`(() => { const box = e => e.getBoundingClientRect(), head = box(document.querySelector('.component-settings-card .settings-owner-heading')), gear = box(document.querySelector('[data-settings-section="hands"] [data-hands-adjust]')), presets = box(document.querySelector('.settings-owner-heading [data-presets-button]')), tabs = box(document.querySelector('.settings-section-tabs'));
      return { gearInRow: gear.top >= head.top && gear.bottom <= head.bottom, left: gear.right <= presets.left, clear: tabs.right <= gear.left + 1 }; })()`);
    assert.deepEqual(band, { gearInRow: true, left: true, clear: true }, 'the Hands gear is on the header row, left of the presets icon, clear of the tabs');
    // Arrow keys move between tabs; Render follows Hands.
    await evaluate(`document.querySelector('.settings-section-tabs [data-tab="render"]').click()`);
    await evaluate(`document.querySelector('.settings-section-tabs [aria-selected="true"]').focus()`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
    await until(`document.activeElement?.textContent.trim() === 'Hands' && document.activeElement.getAttribute('aria-selected') === 'true'`, 'ArrowLeft selects and focuses Hands');
    await showReady(); await sleep(200);
    await chipsTop('tabbed', 1, 'hands');
    assert.deepEqual((await view()).sections, ['hands']);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await until(`document.activeElement?.textContent.trim() === 'Render'`, 'ArrowRight selects Render');
    // A section that needs attention marks its tab with the warning dot.
    // (No Hands preset exists here, so the section's status badge is added as the preset status would show it.)
    await evaluate(`(() => { const badge = document.createElement('span'); badge.className = 'state busy'; badge.dataset.handsPresetStatus = 'test'; badge.textContent = 'Prerequisite'; document.querySelector('[data-settings-section="hands"] .settings-grid').append(badge); })()`);
    await until(`document.querySelector('.settings-section-tabs [data-tab="hands"]').dataset.dot === 'warning'`, 'the Hands tab shows the warning dot');
    assert.equal(await evaluate(`document.querySelector('.settings-section-tabs [data-tab="hands"]').getAttribute('aria-description')`), 'Needs attention');
    await evaluate(`document.querySelector('[data-hands-preset-status="test"]').hidden = true`);
    await until(`!document.querySelector('.settings-section-tabs [data-tab="hands"]').dataset.dot`, 'the dot goes with the badge');
    // The compact view and its tab survive a reload.
    await open();
    assert.deepEqual(await view(), { ...stacked, expanded: 'false', tabsShown: true, titleShown: false, selected: 'Render', sections: ['render'] }, 'still compact on Render after a reload');
    // Expanding shows every section again, and that survives a reload too.
    await evaluate(`document.querySelector('[data-collapse="settings"]').click()`);
    await until(`document.querySelector('[data-collapse="settings"]').getAttribute('aria-expanded') === 'true'`);
    assert.deepEqual(await view(), { ...stacked, selected: 'Render' });
    await open();
    assert.deepEqual(await view(), { ...stacked, selected: 'Render' }, 'still expanded after a reload');
  });
});

test('App and a library named App share one card and obsolete tab selections fall back to the first visible tab', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t, {
    libraryName: 'App', launcher: { appSettings: [{ id: 'music', label: 'Music', type: 'toggle', default: true }] },
  });
  await withBrowser(async ({ evaluate, navigate }) => {
    const open = async () => {
      await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
      await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
      for (let i = 0; i < 100; i++) {
        if (await evaluate(`!!document.querySelector('.component-settings-card + .app-settings-card [name="componentSettings.bundled:ui-kit.theme"]')`)) return;
        await sleep(50);
      }
      assert.fail('App section not rendered for launcher');
    };
    await open();
    await evaluate(`if (document.querySelector('[data-collapse="settings"]').getAttribute('aria-expanded') === 'true') document.querySelector('[data-collapse="settings"]').click()`);
    const state = () => evaluate(`(() => {
      const tabs = [...document.querySelectorAll('.settings-section-tabs [role="tab"]')].map(tab => tab.dataset.tab), app = document.querySelector('.app-settings-card');
      return { tabs, shown: !!app.getClientRects().length, headings: [...app.querySelectorAll('h2, h3')].map(h => h.textContent.trim()), music: !!app.querySelector('[name="appSettings.music"]'), theme: !!app.querySelector('[data-settings-library="bundled:ui-kit"] [name="componentSettings.bundled:ui-kit.theme"]') };
    })()`);
    const expected = { tabs: ['general', 'mouse', 'hands', 'render'], shown: true, headings: ['App', 'App (library)', 'AI'], music: true, theme: true };
    assert.deepEqual(await state(), expected);
    for (const obsolete of ['app', 'library:bundled:ui-kit', 'left']) {
      await evaluate(`localStorage.setItem('panel.appSettingsTab', '${obsolete}'); localStorage.setItem('xrb.tabOrder./|Settings sections', JSON.stringify(['render', 'general']))`);
      await open();
      assert.deepEqual(await state(), { ...expected, tabs: ['render', 'general', 'mouse', 'hands'] });
      assert.deepEqual(await evaluate(`[document.querySelector('.settings-section-tabs [aria-selected="true"]').dataset.tab, localStorage.getItem('panel.appSettingsTab')]`), ['render', 'render'], obsolete);
    }
  });
});
