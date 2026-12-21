import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';

test('project menu updates archive, duplicate and delete actions for local and embedded projects', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const fixture = await componentSettingsFixture(t);
  for (const owner of [fixture.workspace, path.join(fixture.core, 'embedded')]) {
    const dir = path.join(owner, 'projects/archive/old');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name: 'Old app', kind: 'app', entry: '.' }));
    await fs.writeFile(path.join(dir, 'index.html'), '<title>Old app</title>');
  }
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (condition: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(50); }
      assert.fail(condition);
    };
    await navigate(fixture.server.url, `!!document.querySelector('button.proj[data-id="launcher"]') && !!document.querySelector('button.proj[data-id="bundled:launcher"]')`);
    const open = async (id: string) => {
      await evaluate(`document.querySelector('button.proj[data-id=${JSON.stringify(id)}]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))`);
      await until(`!document.querySelector('#ctx-menu').hidden && document.querySelector('#ctx-menu').dataset.project === ${JSON.stringify(id)}`);
      return evaluate(`(() => { const menu = document.querySelector('#ctx-menu'); return ['rename', 'favicon', 'duplicate', 'delete', 'archive'].map(action => { const item = menu.querySelector('[data-act="' + action + '"]'); return [item.hidden, item.textContent.trim()]; }); })()`);
    };
    assert.deepEqual(await open('launcher'), [[false, 'Rename'], [false, 'Favicon'], [false, 'Duplicate'], [false, 'Delete'], [false, 'Archive']]);
    assert.deepEqual(await open('bundled:launcher'), [[false, 'Rename'], [false, 'Favicon'], [false, 'Duplicate'], [true, 'Delete'], [false, 'Archive']]);
    assert.deepEqual(await open('launcher'), [[false, 'Rename'], [false, 'Favicon'], [false, 'Duplicate'], [false, 'Delete'], [false, 'Archive']]);
    await evaluate(`document.querySelector('[data-view="archive"]').click()`);
    await until(`!!document.querySelector('button.proj[data-id="archive/old"]') && !!document.querySelector('button.proj[data-id="bundled:archive/old"]')`);
    assert.deepEqual(await open('archive/old'), [[false, 'Rename'], [false, 'Favicon'], [true, 'Duplicate'], [false, 'Delete'], [false, 'Unarchive']]);
    assert.deepEqual(await open('bundled:archive/old'), [[false, 'Rename'], [false, 'Favicon'], [true, 'Duplicate'], [true, 'Delete'], [false, 'Unarchive']]);
  });
});
