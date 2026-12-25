import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Review finding on the Agents change: the AI tab drew before the app's run settings were read, was the only tab,
// and the tab selection overwrote the saved settings tab with it.
test('opening an app while its run settings are held keeps the saved settings tab', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t);
  await withBrowser(async ({ evaluate, navigate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      localStorage.setItem('panel.appSettingsTab', 'mouse');
      const realFetch = window.fetch;
      window.fetch = async (input, options) => {
        const response = await realFetch(input, options);
        if (new URL(input, location.href).pathname.endsWith('/portable-run') && window.holdRunSettings && !window.releaseRunSettings) await new Promise(resolve => { window.releaseRunSettings = resolve; });
        return response;
      };
    ` });
    const until = async (expr: string, message: string) => { for (let i = 0; i < 160; i++) { if (await evaluate(expr)) return; await sleep(50); } assert.fail(message); };
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    await evaluate(`window.holdRunSettings = true; document.querySelector('[data-id="launcher"]')?.click()`);
    await until(`!!window.releaseRunSettings`, 'the run settings read is held');
    await sleep(1500);
    assert.deepEqual(await evaluate(`[localStorage.getItem('panel.appSettingsTab'), !!document.querySelector('.settings-section-tabs [data-tab="ai"]')]`), ['mouse', false], 'the held read shows no AI tab and keeps the saved tab');
    await evaluate(`window.releaseRunSettings()`);
    await until(`!!document.querySelector('.settings-section-tabs [data-tab="ai"]')`, 'the AI tab appears once the run settings are read');
    assert.equal(await evaluate(`localStorage.getItem('panel.appSettingsTab')`), 'mouse');
  });
});
