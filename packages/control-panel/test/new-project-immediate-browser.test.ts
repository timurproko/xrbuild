import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('a newly created project appears and is selected before the project inventory refresh returns', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'new-project-immediate' });
  const panel = createServer({ repo: path.resolve(import.meta.dirname, '../../..'), workspace, port: await freePort() });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate, send, on }) => {
      const until = async (condition: string) => {
        for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(50); }
        assert.fail(condition);
      };
      await navigate(panel.url, `!!document.querySelector('#new-project') && !document.querySelector('[data-page-pending]')`);
      await evaluate(`document.querySelector('#new-project').click()`);
      await until(`document.querySelector('#ask').open`);
      let created = '', paused = '';
      const stopListening = on<{ requestId: string; request: { url: string; method: string } }>('Fetch.requestPaused', event => {
        if (event.request.url.endsWith('/api/projects/new')) created = event.requestId;
        else if (created && event.request.method === 'GET') paused = event.requestId;
        else void send('Fetch.continueRequest', { requestId: event.requestId });
      });
      await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/projects/new', requestStage: 'Response' }, { urlPattern: '*/api/projects', requestStage: 'Request' }] });
      try {
        await evaluate(`(() => { const input = document.querySelector('#ask-input'); input.value = 'Sample project'; input.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#ask-ok').click(); })()`);
        for (let i = 0; i < 100 && !created; i++) await sleep(50);
        assert.ok(created, 'the real creation request has answered');
        await send('Fetch.continueRequest', { requestId: created });
        for (let i = 0; i < 100 && !paused; i++) await sleep(50);
        assert.ok(paused, 'the real inventory refresh is held');
        await until(`!!document.querySelector('#projects [data-id="sample-project"]')`);
        assert.equal(await evaluate(`document.querySelector('#projects [data-id="sample-project"]').getAttribute('aria-current')`), 'true');
        await until(`!document.querySelector('#ask').open`);
      } finally {
        await send('Fetch.disable');
        stopListening();
      }
    });
  } finally { await panel.close(); }
});
