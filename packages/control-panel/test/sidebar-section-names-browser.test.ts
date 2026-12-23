import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('Apps sidebar preserves section names and inline renaming', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'sidebar-section-names' });
  const dir = path.join(workspace, 'projects', 'studio', 'planet');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: 'Planet', kind: 'app', entry: 'dist' }));
  await fs.writeFile(path.join(workspace, 'xrb-panel.json'), JSON.stringify({ sections: [{ name: 'studio', items: ['planet'] }] }));
  const port = await freePort(), panel = createServer({ repo: REPO, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ send, evaluate, navigate }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(panel.url, `!!document.querySelector('.sec[data-sec="0"] .sec-name')`);
    assert.equal(await evaluate(`document.querySelector('.sec[data-sec="0"] .sec-name').textContent`), 'studio');
    if (process.env.XRB_SIDEBAR_SCREENSHOT) {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(process.env.XRB_SIDEBAR_SCREENSHOT, Buffer.from(shot.data, 'base64'));
    }
    await evaluate(`document.querySelector('.sec[data-sec="0"] .sec-head').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`);
    await evaluate(`const input=document.querySelector('#projects [data-name-input]'); input.value='experiments'; input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`);
    for (let i = 0; i < 100 && !await evaluate(`document.querySelector('.sec[data-sec="0"] .sec-name')?.textContent === 'experiments'`); i++) await sleep(100);
    assert.equal(await evaluate(`document.querySelector('.sec[data-sec="0"] .sec-name')?.textContent`), 'experiments');
    let saved = '';
    for (let i = 0; i < 100 && saved !== 'experiments'; i++) {
      const inventory = await (await fetch(`${panel.url}api/projects`)).json() as { layout: { sections: { name: string }[] } };
      saved = inventory.layout.sections[0]?.name;
      if (saved !== 'experiments') await sleep(100);
    }
    assert.equal(saved, 'experiments');
  });
});
