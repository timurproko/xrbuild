import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('project menu updates actions for local, embedded, legacy and archived projects', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const fixture = await componentSettingsFixture(t);
  for (const owner of [fixture.workspace, path.join(fixture.core, 'embedded')]) {
    const dir = path.join(owner, 'projects/archive/old');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name: 'Old app', kind: 'app', entry: '.' }));
    await fs.writeFile(path.join(dir, 'index.html'), '<title>Old app</title>');
  }
  const legacy = path.join(fixture.workspace, 'projects/unsorted/legacy');
  await fs.mkdir(legacy, { recursive: true });
  await fs.writeFile(path.join(legacy, 'app.json'), JSON.stringify({ name: 'Legacy app', kind: 'app', entry: '.' }));
  await fs.writeFile(path.join(legacy, 'index.html'), '<title>Legacy app</title>');
  const broken = path.join(fixture.workspace, 'projects/unsorted/broken');
  await fs.mkdir(broken, { recursive: true });
  await fs.writeFile(path.join(broken, 'xrb-project.json'), '{');
  await withBrowser(async ({ navigate, evaluate }) => {
    const until = async (condition: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(50); }
      assert.fail(condition);
    };
    await navigate(fixture.server.url, `!!document.querySelector('button.proj[data-id="launcher"]') && !!document.querySelector('button.proj[data-id="bundled:launcher"]')`);
    const open = async (id: string) => {
      await evaluate(`document.querySelector('button.proj[data-id=${JSON.stringify(id)}]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))`);
      await until(`!document.querySelector('#ctx-menu').hidden && document.querySelector('#ctx-menu').dataset.project === ${JSON.stringify(id)}`);
      return evaluate(`(() => { const menu = document.querySelector('#ctx-menu'); return ['rename', 'favicon', 'duplicate', 'delete', 'archive', 'migrate-runtime'].map(action => { const item = menu.querySelector('[data-act="' + action + '"]'); return [item.hidden, item.textContent.trim()]; }); })()`);
    };
    const settled = async (id: string, expected: unknown) => {
      let actual: unknown;
      for (let i = 0; i < 40; i++) { actual = await open(id); if (JSON.stringify(actual) === JSON.stringify(expected)) return; await sleep(100); }
      assert.deepEqual(actual, expected);
    };
    await until(`!!document.querySelector('button.proj[data-id="legacy"]')`);
    const launcherActions = [[false, 'Rename'], [false, 'Favicon'], [false, 'Duplicate'], [false, 'Delete'], [false, 'Archive'], [false, 'Migrate app runtime']];
    await settled('launcher', launcherActions);
    await settled('legacy', [[false, 'Rename'], [false, 'Favicon'], [false, 'Duplicate'], [false, 'Delete'], [false, 'Archive'], [true, 'Migrate app runtime']]);
    assert.deepEqual(await open('bundled:launcher'), [[false, 'Rename'], [false, 'Favicon'], [false, 'Duplicate'], [true, 'Delete'], [false, 'Archive'], [true, 'Migrate app runtime']]);
    assert.deepEqual(await open('launcher'), launcherActions, 'the project menu reflects the selected project again after another origin');
    await until(`!!document.querySelector('button.proj[data-id="broken"]')`);
    const brokenActions = await open('broken');
    assert.deepEqual([brokenActions[0][0], brokenActions[2][0], brokenActions[3][0]], [true, true, false], 'a broken manifest cannot be renamed or duplicated, but can be deleted');
    await evaluate(`document.querySelector('[data-view="archive"]').click()`);
    await until(`!!document.querySelector('button.proj[data-id="archive/old"]') && !!document.querySelector('button.proj[data-id="bundled:archive/old"]')`);
    assert.deepEqual(await open('archive/old'), [[false, 'Rename'], [false, 'Favicon'], [true, 'Duplicate'], [false, 'Delete'], [false, 'Unarchive'], [false, 'Migrate app runtime']]);
    assert.deepEqual(await open('bundled:archive/old'), [[false, 'Rename'], [false, 'Favicon'], [true, 'Duplicate'], [true, 'Delete'], [false, 'Unarchive'], [true, 'Migrate app runtime']]);
  });
});
