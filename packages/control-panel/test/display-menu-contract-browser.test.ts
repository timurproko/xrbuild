import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('display refresh keeps its shared menu action', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const fixture = await componentSettingsFixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(fixture.server.url, `!!document.querySelector('#display-menu [data-act="refresh-displays"]')`);
    assert.deepEqual(await evaluate(`(() => {
      const menu = document.querySelector('#display-menu');
      const action = menu.querySelector('[data-act="refresh-displays"]');
      return [document.querySelectorAll('#display-menu').length, menu.hidden,
        action.tagName, action.getAttribute('type'), action.getAttribute('role'), action.textContent];
    })()`), [1, true, 'BUTTON', 'button', 'menuitem', 'Refresh displays']);
  });
});
