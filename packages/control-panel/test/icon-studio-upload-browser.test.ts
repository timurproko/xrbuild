import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { sleep, withBrowser } from './browser-fixture.ts';

test('icon studio uploads and saves a framed PNG for the selected project', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const fixture = await componentSettingsFixture(t);
  const image = path.resolve(import.meta.dirname, '../../../embedded/projects/core/launcher/icon.png');
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (condition: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(50); }
      assert.fail(condition);
    };
    await navigate(fixture.server.url, `!!document.querySelector('button.proj[data-id="launcher"]')`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))`);
    await until(`!document.querySelector('#ctx-menu').hidden`);
    await evaluate(`document.querySelector('#ctx-menu [data-act="favicon"]').click()`);
    await until(`!document.querySelector('#icon-menu').hidden`);
    await evaluate(`document.querySelector('#icon-menu [data-act="upload-icon"]').click()`);
    await until(`document.querySelector('#studio').open`);
    const { root } = await send('DOM.getDocument', {}) as { root: { nodeId: number } };
    const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#studio-file' }) as { nodeId: number };
    await send('DOM.setFileInputFiles', { nodeId, files: [image] });
    await until(`!document.querySelector('#studio-image').hidden && !document.querySelector('#studio-take').disabled`);
    await evaluate(`document.querySelector('#studio-take').click()`);
    await until(`document.querySelector('#studio-current').src.includes('/api/projects/launcher/icon?') && !document.querySelector('#studio-take').disabled`);
    const png = await fs.readFile(path.join(fixture.workspace, 'projects/unsorted/launcher/icon.png'));
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [512, 512]);
  });
});
