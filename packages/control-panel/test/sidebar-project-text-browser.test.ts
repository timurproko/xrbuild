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

test('Apps sidebar keeps project names and manifest error details while searching', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'sidebar-project-text' });
  for (const [name, manifest] of [['planet', JSON.stringify({ name: 'Planet Explorer', kind: 'app', entry: 'dist' })], ['broken', '{ not json']]) {
    const dir = path.join(workspace, 'projects', 'Demos', name);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'app.json'), manifest);
  }
  const port = await freePort(), panel = createServer({ repo: REPO, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ send, evaluate, navigate }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const originalFetch = window.fetch, originalError = console.error;
      window.sidebarErrors = [];
      console.error = (...args) => { window.sidebarErrors.push(args.map(String).join(' ')); originalError(...args); };
      window.sidebarPendingFetches = 0;
      window.fetch = (...args) => {
        window.sidebarPendingFetches++;
        return originalFetch(...args).finally(() => window.sidebarPendingFetches--);
      };
    }` });
    await navigate(panel.url, `!!document.querySelector('.proj[data-id="planet"]') && !!document.querySelector('.proj[data-id="broken"]')`);
    assert.equal(await evaluate(`document.querySelector('.proj[data-id="planet"] .name').textContent`), 'Planet Explorer');
    assert.equal(await evaluate(`document.querySelector('.proj[data-id="broken"] .name').textContent`), 'broken');
    assert.equal(await evaluate(`document.querySelector('.proj[data-id="broken"] .meta').textContent`), 'manifest has errors');
    if (process.env.XRB_SIDEBAR_SCREENSHOT) {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(process.env.XRB_SIDEBAR_SCREENSHOT, Buffer.from(shot.data, 'base64'));
    }
    await evaluate(`document.querySelector('#search-open').click()`);
    for (const character of 'planet') await send('Input.insertText', { text: character });
    for (let i = 0; i < 100 && !await evaluate(`document.querySelectorAll('#projects .proj').length === 1`); i++) await sleep(100);
    assert.equal(await evaluate(`document.querySelector('#projects .proj .name').textContent`), 'Planet Explorer');
    assert.deepEqual(await evaluate(`(() => { const input = document.querySelector('#projects .xrb-search-input'); return [document.activeElement === input, input.selectionStart, input.selectionEnd]; })()`), [true, 6, 6]);
    if (process.env.XRB_SIDEBAR_SEARCH_SCREENSHOT) {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(process.env.XRB_SIDEBAR_SEARCH_SCREENSHOT, Buffer.from(shot.data, 'base64'));
    }
    await evaluate(`document.querySelector('#projects .proj').click()`);
    assert.equal(await evaluate(`document.querySelector('#projects .proj').getAttribute('aria-current')`), 'true');
    await evaluate(`document.querySelector('#search-close').click()`);
    await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 420, deviceScaleFactor: 1, mobile: false });
    for (let i = 0; i < 100 && !await evaluate(`(() => { const list = document.querySelector('#projects .nav-list'); return list.scrollHeight > list.clientHeight; })()`); i++) await sleep(100);
    const scroll = await evaluate(`(() => { const list = document.querySelector('#projects .nav-list'); list.scrollTop = 50; return list.scrollTop; })()`);
    assert.ok(scroll > 0, 'the project list scrolls in the constrained viewport');
    await evaluate(`document.querySelector('.proj[data-id="planet"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#projects .nav-list').scrollTop`), scroll, 'selecting a project preserves list scroll');
    await evaluate(`document.querySelector('#projects .nav-list').scrollTop = 0`);
    await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 240, deviceScaleFactor: 1, mobile: false });
    for (let i = 0; i < 100 && !await evaluate(`!!document.querySelector('#projects .nav-list > #new-project')`); i++) await sleep(100);
    assert.equal(await evaluate(`!!document.querySelector('#projects .nav-list > #new-project')`), true);
    if (process.env.XRB_SIDEBAR_NARROW_SCREENSHOT) {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(process.env.XRB_SIDEBAR_NARROW_SCREENSHOT, Buffer.from(shot.data, 'base64'));
    }
    await evaluate(`document.querySelector('#projects [data-view="archive"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#projects [data-view="archive"]').getAttribute('aria-selected')`), 'true');
    await evaluate(`document.querySelector('#projects [data-view="projects"]').click()`);
    assert.equal(await evaluate(`document.querySelector('#projects [data-view="projects"]').getAttribute('aria-selected')`), 'true');
    assert.equal(await evaluate(`!!document.querySelector('#projects .nav-list > #new-project')`), true);
    await evaluate(`document.querySelector('#new-project').click()`);
    assert.deepEqual(await evaluate(`({ open: document.querySelector('#ask').open, title: document.querySelector('#ask-title').textContent })`), { open: true, title: 'New project' });
    await evaluate(`document.querySelector('#ask-cancel').click()`);
    assert.equal(await evaluate(`document.querySelector('#ask').open`), false);
    await evaluate(`new Promise(resolve => {
      let idleFrames = 0;
      function check() {
        idleFrames = window.sidebarPendingFetches === 0 ? idleFrames + 1 : 0;
        if (idleFrames >= 2) resolve(); else requestAnimationFrame(check);
      }
      requestAnimationFrame(check);
    })`);
    assert.deepEqual(await evaluate('window.sidebarErrors'), [], 'sidebar interactions report no console errors');
  });
});
