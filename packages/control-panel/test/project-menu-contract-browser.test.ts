import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('project row menu exposes Rebuild and opens Favicon as a submenu', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const fixture = await componentSettingsFixture(t, { launcher: { scripts: { build: 'build' } } });
  const broken = path.join(fixture.workspace, 'projects/unsorted/broken');
  await fs.mkdir(broken, { recursive: true });
  await fs.writeFile(path.join(broken, 'xrb-project.json'), '{');
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (condition: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(50); }
      assert.fail(condition);
    };
    await navigate(fixture.server.url, `!!document.querySelector('button.proj[data-id="launcher"]')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))`);
    await until(`!document.querySelector('#ctx-menu').hidden`);
    assert.deepEqual(await evaluate(`(() => {
      const menu = document.querySelector('#ctx-menu');
      const favicon = menu.querySelector('[data-act="favicon"]');
      const rebuild = menu.querySelector('[data-act="rebuild-app"]');
      return [favicon.textContent, favicon.hidden, favicon.classList.contains('submenu-item'),
        favicon.getAttribute('aria-haspopup'), favicon.getAttribute('aria-expanded'),
        rebuild.textContent, rebuild.hidden, rebuild.getAttribute('role')];
    })()`), ['Favicon', false, true, 'menu', 'false', 'Rebuild', false, 'menuitem']);
    await evaluate(`document.querySelector('#ctx-menu [data-act="favicon"]').click()`);
    await until(`!document.querySelector('#icon-menu').hidden`);
    assert.deepEqual(await evaluate(`[document.querySelector('#ctx-menu').hidden, document.querySelector('#ctx-menu [data-act="favicon"]').getAttribute('aria-expanded')]`), [false, 'true']);
    const placement = await evaluate(`(() => {
      const item = document.querySelector('#ctx-menu [data-act="favicon"]').getBoundingClientRect();
      const menu = document.querySelector('#icon-menu').getBoundingClientRect();
      return { gap: menu.left - item.right, top: menu.top - item.top };
    })()`);
    assert.ok(Math.abs(placement.gap - 4) < 1 && Math.abs(placement.top) < 1, 'the icon menu opens beside its Favicon item');
    await evaluate(`document.querySelector('button.proj[data-id="plain"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))`);
    await until(`!document.querySelector('#ctx-menu').hidden && document.querySelector('#ctx-menu').dataset.project === 'plain'`);
    assert.equal(await evaluate(`document.querySelector('#ctx-menu [data-act="rebuild-app"]').hidden`), true, 'a project without a build script offers no Rebuild');
    await until(`!!document.querySelector('button.proj[data-id="broken"]')`);
    await evaluate(`document.querySelector('button.proj[data-id="broken"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))`);
    await until(`!document.querySelector('#ctx-menu').hidden && document.querySelector('#ctx-menu').dataset.project === 'broken'`);
    assert.deepEqual(await evaluate(`['favicon', 'rebuild-app'].map(action => document.querySelector('#ctx-menu [data-act="' + action + '"]').hidden)`), [true, true], 'a broken manifest offers neither Favicon nor Rebuild');
  });
});
