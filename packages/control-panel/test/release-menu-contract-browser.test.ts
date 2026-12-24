import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('release actions retain the shared menu DOM contract', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const fixture = await componentSettingsFixture(t);
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(fixture.server.url, `!!document.querySelector('#release-menu [data-act="delete-release"]')`);
    const menu = await evaluate(`(() => {
      const menu = document.querySelector('#release-menu');
      const items = [...menu.querySelectorAll('[role="menuitem"]')];
      return {
        count: document.querySelectorAll('#release-menu').length,
        classes: [menu.classList.contains('menu'), menu.classList.contains('xrb-menu')],
        role: menu.getAttribute('role'), label: menu.getAttribute('aria-label'), hidden: menu.hidden,
        items: items.map(item => ({ tag: item.tagName, action: item.dataset.act, text: item.textContent,
          type: item.getAttribute('type'), href: item.getAttribute('href'), target: item.getAttribute('target'),
          rel: item.getAttribute('rel'), danger: item.classList.contains('danger-item') })),
      };
    })()`);
    assert.deepEqual(menu, {
      count: 1, classes: [true, true], role: 'menu', label: 'Version actions', hidden: true,
      items: [
        { tag: 'A', action: 'open-release', text: 'Open…', type: null, href: '#', target: '_blank', rel: 'noopener', danger: false },
        { tag: 'BUTTON', action: 'delete-release', text: 'Delete', type: 'button', href: null, target: null, rel: null, danger: true },
      ],
    });
  });
});
