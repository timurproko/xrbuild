import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { copyPanelRuntimeModules } from './component-settings.fixture.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('Apps sidebar reports an invalid embedded project root', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'sidebar-problems' });
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.mkdir(workspace, { recursive: true });
  await copyPanelRuntimeModules(core);
  await fs.writeFile(path.join(core, 'embedded'), 'not a directory');
  const port = await freePort(), panel = createServer({ repo: core, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ send, evaluate, navigate }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(panel.url, `!!document.querySelector('#projects .errors[role="alert"]')`);
    assert.equal(await evaluate(`document.querySelector('#projects .errors[role="alert"]').textContent`), `bundled: Extension root must be a plain directory: ${path.join(core, 'embedded')}`);
    if (process.env.XRB_SIDEBAR_SCREENSHOT) {
      await evaluate(`new Promise(resolve => {
        let frames = 0, closed = false;
        function step() {
          const button = document.querySelector('dialog[open] [data-error-close]');
          if (button) { button.click(); closed = true; }
          if ((closed && !document.querySelector('dialog[open]')) || ++frames === 120) requestAnimationFrame(() => resolve());
          else requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
      })`);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(process.env.XRB_SIDEBAR_SCREENSHOT, Buffer.from(shot.data, 'base64'));
    }
  });
});
