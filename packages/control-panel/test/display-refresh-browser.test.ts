import assert from 'node:assert/strict';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// The Apps loading fix distinguishes an inventory read from a confirmed missing saved display.
test('Display shows disabled Refreshing while its choice or screens load', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { server } = await componentSettingsFixture(t, { plain: { name: 'Viewer', display: 'stereo-panel' } });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const scope = `document.querySelector('#component-settings[data-dropdown-scope="plain:host:"]')`;
  const owner = `${scope}?.querySelector('[name="display"]')?.closest('.dropdown')`;
  const button = `${owner}?.querySelector('.dropdown-btn')`;
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      const realFetch = window.fetch;
      window.fetch = async (input, options) => {
        const path = new URL(input, location.href).pathname;
        const response = await realFetch(input, options);
        // The saved Run settings and the per-platform previews that may paint them are all held until released.
        if (!window.runSettingsReleased && (path === '/api/projects/plain/portable-run' || path.startsWith('/api/projects/plain/portable-run/platform/'))) {
          window.heldRunSettings ??= [];
          window.releaseRunSettings ??= () => { window.runSettingsReleased = true; for (const release of window.heldRunSettings.splice(0)) release(); };
          await new Promise(resolve => window.heldRunSettings.push(resolve));
        }
        if (path === '/api/monitors' && window.holdMonitors) {
          window.holdMonitors = false;
          await new Promise(resolve => { window.releaseMonitors = resolve; });
        }
        return response;
      };
    ` });
    const until = async (expression: string, message: string) => {
      for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(message);
    };
    const state = () => evaluate(`[${button}.textContent.trim(), ${button}.disabled, ${button}.getAttribute('aria-busy')]`);
    const unavailable = `${button}?.textContent.trim() === 'stereo-panel (not available)' && !${button}.disabled`;
    await navigate(`${server.url}?project=launcher`, `document.body?.hasAttribute('data-panel-loaded') && !!document.querySelector('.proj[data-id="plain"]')`);
    await evaluate(`document.querySelector('.proj[data-id="plain"]').click()`);
    await until(`!!window.releaseRunSettings && !!${button}`, 'Viewer shows Display while its saved settings read is held');
    assert.deepEqual(await state(), ['Refreshing', true, 'true']);
    assert.equal(await evaluate(`${button}.click(); ${button}.getAttribute('aria-expanded')`), 'false');

    await evaluate('window.releaseRunSettings()');
    await until(unavailable, 'a genuinely missing display is named after the settings response');
    await evaluate(`window.holdMonitors = true;
      ${button}.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
      document.querySelector('#display-menu [data-act="refresh-displays"]').click();`);
    await until('!!window.releaseMonitors', 'Refresh displays reads the screen inventory again');
    assert.deepEqual(await state(), ['Refreshing', true, 'true']);

    await evaluate('window.releaseMonitors()');
    await until(unavailable, 'the saved missing display returns after inventory refresh');
    assert.equal(await evaluate(`${button}.click(); ${button}.getAttribute('aria-expanded')`), 'true');
  });
});
