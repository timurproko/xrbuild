// Intent: an app's own settings sit under App and another app's library under that app's name, so a library app that uses
// its own library, as UI Kit does, shows App rather than a tab named for itself; and a colour that applies for one dropdown
// choice (UI Kit's Color, for the Default theme) is that dropdown's swatch, right after it with no label of its own.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { REPO } from '../src/env.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('an app\'s own library shows under App, another app\'s under its name, and Theme\'s colour follows the dropdown', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const kit = JSON.parse(await fs.readFile(path.join(REPO, 'embedded/projects/core/ui-kit/app.json'), 'utf8'));
  const uses = kit.componentLibraries['bundled:ui-kit'];
  const f = await componentSettingsFixture(t, {
    // A library app with settings of its own, using its own library and UI Kit's.
    launcher: { name: 'Sample', appSettings: [{ id: 'caption', label: 'Caption', type: 'text', default: 'Hello', maxLength: 40 }],
      componentLibrary: kit.componentLibrary, componentLibraries: { 'workspace:launcher': uses, 'bundled:ui-kit': uses } },
    // A library app with no settings of its own that uses only its own library, as UI Kit does.
    plain: { name: 'Kit', componentLibrary: kit.componentLibrary, componentLibraries: { 'workspace:plain': uses } },
  });
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (expression: string, message: string) => {
      for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(message);
    };
    const open = async (id: string, name: string) => {
      await evaluate(`document.querySelector('button.proj[data-id="${id}"]').click()`);
      await until(`!!document.querySelector('[name="componentSettings.${name}.theme"]') && !!document.querySelector('[data-ai-section]')`, `${id} settings drawn`);
    };
    const tabs = () => evaluate(`[...document.querySelectorAll('.app-section-tabs [role="tab"]')].map(tab => tab.textContent)`);
    await navigate(f.server.url, `!!document.querySelector('button.proj[data-id="launcher"]')`);
    await evaluate(`localStorage.removeItem('panel.applicationTab'); localStorage.removeItem('panel.applicationCollapsed')`);
    await open('launcher', 'workspace:launcher');
    await evaluate(`document.querySelector('[data-collapse="app"]').click()`);
    await until(`document.querySelector('.app-settings-card').hasAttribute('data-collapsed')`, 'App folds');
    assert.deepEqual(await tabs(), ['App', 'UI Kit', 'AI']);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#app-section-general [name]')].map(input => input.name).filter(name => !name.endsWith('accentColor'))`),
      ['appSettings.caption', 'componentSettings.workspace:launcher.theme'], 'App holds the app\'s own settings, then its own library\'s');

    // UI Kit's tab, Default theme: Color is a swatch inside Theme's field, on its row, a column gap after the dropdown, with no label.
    await evaluate(`document.querySelector('#app-tab-library-bundled-ui-kit').click()`);
    const theme = `document.querySelector('[name="componentSettings.bundled:ui-kit.theme"]')`;
    const swatch = `document.querySelector('[name="componentSettings.bundled:ui-kit.accentColor"]')`;
    await until(`!document.querySelector('#app-section-library-bundled-ui-kit').hidden && !!${swatch}`, 'UI Kit shows Color for the Default theme');
    const at = await evaluate(`(() => {
      const field = ${theme}.closest('.field-with-status'), drop = field.querySelector('.dropdown').getBoundingClientRect(), dot = ${swatch}.closest('.component-color-row');
      const box = dot.querySelector('.ds-swatch').getBoundingClientRect(), edge = field.getBoundingClientRect();
      return { inField: field.contains(dot), labels: [...document.querySelectorAll('#app-section-library-bundled-ui-kit .ds-field-label')].map(l => l.firstChild.textContent.trim()),
        name: dot.querySelector('.ds-swatch').getAttribute('aria-label'), gap: box.left - drop.right, columnGap: parseFloat(getComputedStyle(field).columnGap),
        middle: Math.abs((box.top + box.bottom) / 2 - (drop.top + drop.bottom) / 2), endGap: edge.right - box.right };
    })()`) as any;
    assert.deepEqual({ inField: at.inField, labels: at.labels, name: at.name }, { inField: true, labels: ['Theme'], name: 'Choose color' }, JSON.stringify(at));
    assert.ok(Math.abs(at.gap - at.columnGap) <= 0.5 && at.middle <= 1 && Math.abs(at.endGap) <= 0.5, `the swatch follows the dropdown on its row and ends the field (${JSON.stringify(at)})`);
    // Another theme: no swatch, as before.
    await evaluate(`(() => { const t = ${theme}; t.value = 'glass'; t.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await until(`!${swatch}`, 'Color goes with the Glass theme');

    await open('plain', 'workspace:plain');
    assert.deepEqual(await tabs(), ['App', 'AI'], 'a library app using only its own library shows App, not its own name');
  });
});
