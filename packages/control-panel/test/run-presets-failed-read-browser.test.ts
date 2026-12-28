import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Run settings the panel refuses are read again only when the person asks, by opening the Run presets menu or pressing its
// Retry. A redraw of Settings or of the run dock reads nothing: the presets menu redraws with each, and each read would fail
// again.
test('refused Run settings are read again on opening the presets menu and on Retry, never on a redraw', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60_000 }, async t => {
  const f = await componentSettingsFixture(t);
  const base = '/api/projects/launcher/';
  // A former folder of the app's name left its Run platform, so the panel refuses the app's Run settings.
  const view = (await f.request('GET', base + 'portable-run')).json;
  assert.equal((await f.request('PUT', base + 'active-run-slot', { platform: 'desktop', revision: view.slotRevision })).status, 200);
  const former = path.join(f.workspace, 'former-launcher');
  await fs.rename(f.local, former);
  await fs.cp(former, f.local, { recursive: true });
  const refused = await f.request('GET', base + 'portable-run');
  assert.deepEqual([refused.status, refused.json.details?.reason], [409, 'app-replaced']);

  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (condition: string, label: string) => {
      for (let i = 0; i < 150; i++) { if (await evaluate(condition)) return; await sleep(40); }
      assert.fail(label);
    };
    await navigate(f.server.url, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
    const icon = `document.querySelector('.component-settings-card .run-presets-menu [data-presets-button]')`;
    const retry = `document.querySelector('.component-settings-card .run-presets-menu [data-preset-retry]')`;
    await until(`document.body.dataset.panelLoaded !== undefined && !!document.querySelector('[data-run-settings-reset]') && !!${icon}`, 'Settings shows the refusal with Reset, and the presets icon');
    // Run's and Build's settings both: the menu reads the ones of the tab shown.
    await evaluate(`{
      window.settingsReads = 0;
      const realFetch = window.fetch;
      window.fetch = (url, init) => {
        if ((init?.method ?? 'GET') === 'GET' && new URL(url, location.href).pathname.startsWith('${base}portable-run')) settingsReads++;
        return realFetch(url, init);
      };
    }`);

    // The app starting and stopping redraws Settings and the run dock; the presets icon locks and unlocks with them.
    const run = { ...f.server.panel.runner.state(), projectId: 'launcher', phase: 'running', startedMs: Date.now() };
    (f.server.panel.runner as any).s = run; f.server.hub.send('run', run);
    await until(`${icon}.disabled && ${icon}.dataset.tooltip === 'Stop the app to change its Run presets'`, 'the presets icon locks while the app runs and says why');
    const idle = { ...run, phase: 'idle' };
    (f.server.panel.runner as any).s = idle; f.server.hub.send('run', idle);
    await until(`!${icon}.disabled`, 'the presets icon unlocks once the app stops');
    assert.equal(await evaluate('settingsReads'), 0, 'no redraw reads the refused settings again');

    await evaluate(`${icon}.click()`);
    await until(`!!${retry}`, 'the open menu says its presets could not load and offers Retry');
    assert.equal(await evaluate('settingsReads'), 1, 'opening the menu reads the settings again');
    await evaluate(`${retry}.click()`);
    await until('settingsReads === 2', 'Retry reads the settings again');
  });
});
