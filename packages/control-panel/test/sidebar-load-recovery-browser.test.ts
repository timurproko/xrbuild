import assert from 'node:assert/strict';
import { test } from 'node:test';
import { writeFile } from 'node:fs/promises';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('Apps sidebar preserves first-load error and retry recovery', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'sidebar-recovery' });
  const port = await freePort(), panel = createServer({ repo: REPO, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ send, evaluate, navigate }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const originalFetch = window.fetch; let failed = false;
      window.fetch = function(url, options) {
        if (!failed && String(url) === '/api/projects') {
          failed = true;
          return Promise.resolve(new Response(JSON.stringify({error:'Project list unavailable'}), {status:400,headers:{'content-type':'application/json'}}));
        }
        return originalFetch.call(this, url, options);
      };
    }` });
    await navigate(panel.url, `!!document.querySelector('#projects-retry')`);
    assert.match(await evaluate(`document.querySelector('#projects .empty-note').textContent`), /Project list unavailable/);
    assert.equal(await evaluate(`document.querySelector('#projects-retry').textContent`), 'Retry');
    for (let i = 0; i < 100 && !await evaluate(`!!document.querySelector('dialog[open] [data-error-close]')`); i++) await sleep(50);
    await evaluate(`document.querySelector('dialog[open] [data-error-close]')?.click()`);
    for (let i = 0; i < 100 && await evaluate(`!!document.querySelector('dialog[open] [data-error-close]')`); i++) await sleep(50);
    if (process.env.XRB_SIDEBAR_SCREENSHOT) {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(process.env.XRB_SIDEBAR_SCREENSHOT, Buffer.from(shot.data, 'base64'));
    }
    await evaluate(`document.querySelector('#projects-retry').click()`);
    for (let i = 0; i < 100 && !await evaluate(`!!document.querySelector('#projects .nav-tabs')`); i++) await sleep(100);
    assert.equal(await evaluate(`!!document.querySelector('#projects .nav-tabs')`), true);
    assert.equal(await evaluate(`!!document.querySelector('#projects-retry')`), false);
  });
});
