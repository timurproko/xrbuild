import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { withBrowser } from './browser-fixture.ts';

// Debug Tests polish: the run control must not cover the Debug page name in a 390 px window.
test('the 390 px Debug header keeps the page menu clear of the Overlay and Tests run controls', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-header' });
  const panel = createServer({ repo: REPO, workspace, port: await freePort() });
  panel.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  panel.panel.headsetStatus = async () => ({ tools: true, quest: null });
  panel.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());

  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 1, mobile: false });
    const ready = `!document.body.hasAttribute('data-page-shell-pending') && !!document.querySelector('#debug-mode .dropdown-btn')`;
    for (const [view, route, control] of [['Overlay', 'debug/', '.debug-header-run'], ['Tests', 'debug/?view=tests#test', '#test-run-controls .ds-run-control']]) {
      await navigate(`${panel.url}${route}`, `${ready} && !!document.querySelector('${control}:not([hidden])')?.getClientRects().length`);
      await evaluate(`document.fonts.ready`);
      const layout = await evaluate(`(() => {
        const menu = document.getElementById('debug-menu-button'), name = menu.getBoundingClientRect();
        const run = document.querySelector('${control}').getBoundingClientRect();
        return {
          name: menu.textContent.trim(),
          overlap: run.left < name.right && name.left < run.right && run.top < name.bottom && name.top < run.bottom,
          fits: run.width > 0 && run.left >= 0 && run.right <= innerWidth,
          reachable: menu.contains(document.elementFromPoint(name.x + name.width / 2, name.y + name.height / 2)),
        };
      })()`);
      assert.deepEqual(layout, { name: 'Debug', overlap: false, fits: true, reachable: true }, view);
    }
  });
});
