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

test('Apps sidebar offers manifest creation for an unregistered project', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'sidebar-unregistered' });
  const dir = path.join(workspace, 'projects', 'unsorted', 'plain');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'plain', scripts: { build: 'vite build', dev: 'vite' } }));
  const port = await freePort(), panel = createServer({ repo: REPO, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ send, evaluate, navigate }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const originalFetch = window.fetch;
      window.sidebarPendingFetches = 0;
      window.fetch = (...args) => {
        window.sidebarPendingFetches++;
        return originalFetch(...args).finally(() => window.sidebarPendingFetches--);
      };
    }` });
    await navigate(panel.url, `!!document.querySelector('[data-create="unsorted/plain"]')`);
    assert.equal(await evaluate(`document.querySelector('#projects .unregistered').textContent`), 'unsorted/plainCreate manifest');
    assert.equal(await evaluate(`document.querySelector('[data-create="unsorted/plain"]').textContent`), 'Create manifest');
    if (process.env.XRB_SIDEBAR_SCREENSHOT) {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(process.env.XRB_SIDEBAR_SCREENSHOT, Buffer.from(shot.data, 'base64'));
    }
    await evaluate(`document.querySelector('[data-create="unsorted/plain"]').click()`);
    for (let i = 0; i < 100 && !await evaluate(`!!document.querySelector('.proj[data-id="plain"]')`); i++) await sleep(100);
    assert.equal(await evaluate(`!!document.querySelector('.proj[data-id="plain"]')`), true);
    assert.equal(JSON.parse(await fs.readFile(path.join(dir, 'app.json'), 'utf8')).name, 'plain');
    await evaluate(`new Promise(resolve => {
      let idleFrames = 0;
      function check() {
        idleFrames = window.sidebarPendingFetches === 0 ? idleFrames + 1 : 0;
        if (idleFrames >= 2) resolve(); else requestAnimationFrame(check);
      }
      requestAnimationFrame(check);
    })`);
  });
});
