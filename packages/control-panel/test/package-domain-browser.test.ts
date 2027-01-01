import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { packageDataFolder } from '../src/package-data-folder.ts';
import type { PackageStorage } from '../src/package-storage.ts';

test('Other shows Domain first in Desktop Run settings, saves it with the Run values, opens its folder and leaves App without it', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45000 }, async t => {
  const fixture = await componentSettingsFixture(t, { launcher: { name: 'Showroom', appSettings: [] } });
  fixture.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  fixture.server.panel.packagers = { found: [{ dir: fixture.core, packager }], problems: [] };
  // Temporary folders stand in for LocalAppDataLow and LocalAppData, so the test makes and removes the folders itself.
  const known = await temporaryDirectory(t, { prefix: 'domain-folder' });
  const low = path.join(known, 'LocalLow'), local = path.join(known, 'Local');
  await Promise.all([fs.mkdir(low), fs.mkdir(local)]);
  fixture.server.panel.packageDataFolder = (storage: PackageStorage) => packageDataFolder(storage, async isLow => isLow ? low : local);
  const opened: string[] = [];
  fixture.server.panel.openInShell = (target: string) => { opened.push(target); };
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const key = async (name: string, code: string, keyCode: number, modifiers = 0) => {
      for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: name, code, windowsVirtualKeyCode: keyCode, modifiers });
    };
    // Asked for: a folder button inside the Domain input, like the API key's eye, opens the folder the field names. Until
    // that folder exists it stays in the tab order but is disabled, says why on hover, on keyboard focus and to screen
    // readers, and a press opens nothing and shows no notice.
    const button = `document.querySelector('[name="domain"]').closest('.ds-input-with-action').querySelector(':scope > .ds-input-action > button')`;
    const look = () => evaluate(`(() => { const b = ${button}; return [b.getAttribute('aria-label'), b.dataset.tooltip, b.getAttribute('aria-disabled'), b.getAttribute('aria-description'), b.disabled]; })()`);
    const missing = ['Open folder', 'Folder not created yet', 'true', 'Folder not created yet', false];
    const present = ['Open folder', 'Open folder', null, null, false];
    const until = async (wanted: unknown[], why: string, ms = 10000) => {
      for (let i = 0; i < ms / 50 && JSON.stringify(await look()) !== JSON.stringify(wanted); i++) await sleep(50);
      assert.deepEqual(await look(), wanted, why);
    };
    const notice = `!!document.querySelector('.ds-toast:not([data-leaving])')`;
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

    // Without a Domain the button shows the app's folder under Local AppData's Apps, which the app makes on its first start.
    await until(missing, 'no app folder yet');
    await evaluate(`document.querySelector('[name="domain"]').focus()`);
    await key('Tab', 'Tab', 9);
    assert.equal(await evaluate(`document.activeElement === ${button}`), true, 'the disabled button keeps its place in the tab order');
    for (let i = 0; i < 40 && !await evaluate(`document.querySelector('.ds-tooltip')?.isConnected`); i++) await sleep(50);
    assert.equal(await evaluate(`document.querySelector('.ds-tooltip')?.textContent`), 'Folder not created yet', 'keyboard focus shows the reason');
    await key('Enter', 'Enter', 13);
    await evaluate(`${button}.click()`);
    await sleep(500);
    assert.deepEqual([opened, await evaluate(notice)], [[], false], 'a press opens nothing and shows no notice');
    await fs.mkdir(path.join(local, 'Apps', 'Showroom'), { recursive: true });
    await until(present, 'the first start made the folder, and the button enables without a reload');
    await evaluate(`${button}.click()`);
    for (let i = 0; i < 100 && !opened.length; i++) await sleep(50);
    assert.deepEqual([opened, await evaluate(notice)], [[path.join(local, 'Apps', 'Showroom')], false]);
    opened.length = 0;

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
    await until(missing, 'the new Domain\'s folder is read at once, sooner than the wait while missing', 3000);
    assert.equal((await fixture.get()).manifest.domain, undefined);
    assert.equal(await evaluate(`document.querySelector('[data-settings-section="main"]').parentElement.firstElementChild.dataset.settingsSection`), 'main', 'Other, saved as main, is the first tab');
    assert.equal(await evaluate(`!!document.querySelector('[data-settings-key="app"] [name="domain"]')`), false, 'App has no Domain');
    await navigate(`${fixture.server.url}?project=launcher`, `document.querySelector('[name="domain"]')?.value === 'Example Company'`);
    assert.equal(await evaluate(hint), '%LOCALAPPDATA%\\..\\LocalLow\\Example Company\\Showroom', 'the path under the field still names the app folder');

    // With a Domain the button shows the Domain's own folder, which any app of that Domain makes; Showroom's folder inside
    // it need not exist.
    const company = path.join(low, 'Example Company');
    await until(missing, 'the Domain folder does not exist yet, though the app folder under Apps does');
    await fs.mkdir(company);
    await until(present, 'another app made the Domain folder');
    await evaluate(`${button}.click()`);
    for (let i = 0; i < 100 && !opened.length; i++) await sleep(50);
    assert.deepEqual([opened, await evaluate(notice)], [[company], false], 'the Domain folder opens, with no notice');
    opened.length = 0;
    // The folder went away after the last check: the press finds it missing, opens nothing and disables the button.
    await fs.rm(company, { recursive: true });
    await evaluate(`${button}.click()`);
    await until(missing, 'a press that finds the folder gone disables the button', 3000);
    assert.deepEqual([opened, await evaluate(notice)], [[], false]);
  });
});
