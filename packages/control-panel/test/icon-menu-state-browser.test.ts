import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('icon menu keeps its palette choice and changes actions for a custom image', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const fixture = await componentSettingsFixture(t, { plain: { icon: 'icon.png' } });
  const source = path.resolve(import.meta.dirname, '../../../embedded/projects/core/launcher/icon.png');
  const custom = path.join(fixture.plain, 'icon.png');
  await fs.copyFile(source, custom);
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (condition: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(50); }
      assert.fail(condition);
    };
    await navigate(fixture.server.url, `!!document.querySelector('button.proj[data-id="launcher"]') && !!document.querySelector('button.proj[data-id="plain"]')`);
    const open = async (id: string) => {
      await evaluate(`document.querySelector('button.proj[data-id=${JSON.stringify(id)}]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))`);
      await until(`!document.querySelector('#ctx-menu').hidden && document.querySelector('#ctx-menu').dataset.project === ${JSON.stringify(id)}`);
      await evaluate(`document.querySelector('#ctx-menu [data-act="favicon"]').click()`);
      await until(`!document.querySelector('#icon-menu').hidden && document.querySelector('#icon-menu').dataset.project === ${JSON.stringify(id)}`);
    };
    await open('launcher');
    assert.deepEqual(await evaluate(`[document.querySelector('#icon-menu .menu-colors').hidden, document.querySelector('#icon-menu [data-icon-color="blue"]').getAttribute('aria-pressed'), document.querySelector('#icon-menu [data-act="remove-icon"]').hidden]`), [false, 'true', true]);
    await evaluate(`document.querySelector('#icon-menu [data-icon-color="green"]').click()`);
    await until(`document.querySelector('#icon-menu [data-icon-color="green"]').getAttribute('aria-pressed') === 'true'`);
    assert.equal(await evaluate(`document.querySelector('#icon-menu').hidden`), false, 'the palette stays open after choosing a colour');
    assert.equal((await fixture.get('launcher')).manifest.iconColor, 'green', 'the selected colour is saved to the project');
    await open('plain');
    assert.deepEqual(await evaluate(`[document.querySelector('#icon-menu .menu-colors').hidden, document.querySelector('#icon-menu [data-act="upload-icon"]').hidden, document.querySelector('#icon-menu [data-act="remove-icon"]').hidden]`), [true, false, false], 'a custom image replaces the palette with Remove');
    await evaluate(`document.querySelector('#icon-menu [data-act="remove-icon"]').click()`);
    await until(`document.querySelector('#icon-menu').hidden`);
    await until(`document.querySelector('button.proj[data-id="plain"] img')?.src.endsWith('-blue-sphere')`);
    await assert.rejects(fs.access(custom), { code: 'ENOENT' }, 'Remove deletes the custom image');
    await open('plain');
    assert.deepEqual(await evaluate(`[document.querySelector('#icon-menu .menu-colors').hidden, document.querySelector('#icon-menu [data-act="remove-icon"]').hidden]`), [false, true], 'the default palette returns after Remove');
  });
});
