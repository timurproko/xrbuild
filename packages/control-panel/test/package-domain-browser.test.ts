import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { packager } from '@xr-build/desktop-package/testing';

test('Main shows Domain first in Desktop Run settings, saves it with the Run values and leaves App without it', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const fixture = await componentSettingsFixture(t, { launcher: { name: 'Showroom', appSettings: [] } });
  fixture.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  fixture.server.panel.packagers = { found: [{ dir: fixture.core, packager }], problems: [] };
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await navigate(`${fixture.server.url}?project=launcher`, `!!document.querySelector('[data-id="launcher"]') && document.body.dataset.panelLoaded !== undefined`);
    await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
    await evaluate(`new Promise((resolve, reject) => {
      const finish = () => { if (!document.querySelector('[name="domain"]')?.closest('.ds-field-label')?.textContent.includes('Apps\\\\Showroom')) return; observer.disconnect(); clearTimeout(timer); resolve(true); };
      const observer = new MutationObserver(finish); observer.observe(document.body, { childList: true, subtree: true, characterData: true });
      const timer = setTimeout(() => { observer.disconnect(); reject(new Error('Showroom package hint did not load')); }, 10000); finish();
    })`);
    assert.equal(await evaluate(`document.querySelector('[name="domain"]').value`), '');
    // The hint is the folder path alone, with no words before it and no full stop after it.
    const hint = `document.querySelector('[name="domain"]').closest('.ds-field-label').querySelector('.ds-help').textContent`;
    assert.equal(await evaluate(hint), '%LOCALAPPDATA%\\Apps\\Showroom');
    await evaluate(`document.querySelector('[name="domain"]').focus()`);
    await send('Input.insertText', { text: 'Example Company' });
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await evaluate(`new Promise((resolve, reject) => {
      const finish = () => { if (!document.querySelector('[name="domain"]')?.closest('.ds-field-label')?.textContent.includes('LocalLow')) return; observer.disconnect(); clearTimeout(timer); resolve(true); };
      const observer = new MutationObserver(finish); observer.observe(document.body, { childList: true, subtree: true, characterData: true });
      const timer = setTimeout(() => { observer.disconnect(); reject(new Error('Domain save did not update the hint')); }, 10000); finish();
    })`);
    // XR2-1016: Domain is a Desktop Run value saved with the app's Run settings, so app.json keeps what it had.
    const savedDomain = () => evaluate(`fetch('/api/projects/launcher/portable-run').then(r => r.json()).then(view => view.values.main?.domain)`);
    for (let i = 0; i < 100 && await savedDomain() !== 'Example Company'; i++) await new Promise(r => setTimeout(r, 50));
    assert.equal(await savedDomain(), 'Example Company');
    assert.equal((await fixture.get()).manifest.domain, undefined);
    assert.equal(await evaluate(`document.querySelector('[data-settings-section="main"]').parentElement.firstElementChild.dataset.settingsSection`), 'main', 'Main is the first tab');
    assert.equal(await evaluate(`!!document.querySelector('[data-settings-key="app"] [name="domain"]')`), false, 'App has no Domain');
    await navigate(`${fixture.server.url}?project=launcher`, `document.querySelector('[name="domain"]')?.value === 'Example Company'`);
    assert.equal(await evaluate(hint), '%LOCALAPPDATA%\\..\\LocalLow\\Example Company\\Showroom');
  });
});
