import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('project context menu offers Duplicate and creates the named copy', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'project-duplicate-menu' });
  const source = path.join(workspace, 'projects/apps/original');
  await fs.mkdir(path.join(source, 'dist'), { recursive: true });
  await fs.writeFile(path.join(source, 'app.json'), JSON.stringify({ name: 'Original app', kind: 'app', entry: 'dist' }));
  await fs.writeFile(path.join(source, 'dist/index.html'), '<title>Original app</title>');
  const repo = path.resolve(import.meta.dirname, '../../..');
  const port = await freePort();
  const panel = createServer({ repo, workspace, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ navigate, evaluate, send, on }) => {
      const until = async (condition: string) => {
        for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(50); }
        assert.fail(condition);
      };
      await navigate(panel.url, `!!document.querySelector('#projects [data-id="original"]')`);
      await evaluate(`(() => { const original = window.fetch; window.duplicateRequests = []; window.fetch = (url, options) => { if (String(url).endsWith('/duplicate')) window.duplicateRequests.push({ url: String(url), method: options?.method, body: JSON.parse(options.body) }); return original(url, options); }; })()`);
      await evaluate(`document.querySelector('#projects [data-id="original"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))`);
      await until(`!document.querySelector('#ctx-menu').hidden`);
      assert.deepEqual(await evaluate(`(() => { const item = document.querySelector('#ctx-menu [data-act="duplicate"]'); return [item?.textContent.trim(), item?.hidden, item?.getAttribute('role')]; })()`), ['Duplicate', false, 'menuitem']);
      await evaluate(`document.querySelector('#ctx-menu [data-act="duplicate"]').click()`);
      await until(`document.querySelector('#ask').open && document.querySelector('#ask-title').textContent === 'Duplicate project'`);
      assert.equal(await evaluate(`document.querySelector('#ask-input').value`), 'Original app copy');
      let pausedRequest = '';
      const stopListening = on<{ requestId: string }>('Fetch.requestPaused', ({ requestId }) => { pausedRequest = requestId; });
      await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/projects/original/duplicate', requestStage: 'Request' }] });
      await evaluate(`(() => { const input = document.querySelector('#ask-input'); input.value = 'My New App'; input.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#ask-ok').click(); })()`);
      for (let i = 0; i < 100 && !pausedRequest; i++) await sleep(50);
      assert.ok(pausedRequest, 'the real duplicate request is pending');
      assert.deepEqual(await evaluate(`[document.querySelector('#ask-ok').textContent, document.querySelector('#ask-ok').getAttribute('aria-busy'), document.querySelector('#ask-ok').disabled]`), ['Duplicating…', 'true', true]);
      await send('Fetch.continueRequest', { requestId: pausedRequest });
      await until(`!!document.querySelector('#projects [data-id="my-new-app"]')`);
      await send('Fetch.disable');
      stopListening();
      const copy = JSON.parse(await fs.readFile(path.join(workspace, 'projects/apps/my-new-app/app.json'), 'utf8'));
      assert.equal(copy.name, 'My New App');
      assert.equal(await evaluate(`document.querySelector('#projects [data-id="my-new-app"]').getAttribute('aria-current')`), 'true');
      assert.deepEqual(await evaluate('window.duplicateRequests'), [{ url: '/api/projects/original/duplicate', method: 'POST', body: { folder: 'my-new-app', name: 'My New App' } }]);
      await evaluate(`document.querySelector('#projects [data-id="original"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))`);
      await until(`!document.querySelector('#ctx-menu').hidden`);
      await evaluate(`document.querySelector('#ctx-menu [data-act="duplicate"]').click()`);
      await until(`document.querySelector('#ask').open`);
      assert.deepEqual(await evaluate(`[document.querySelector('#ask-ok').textContent, document.querySelector('#ask-ok').getAttribute('aria-busy'), document.querySelector('#ask-ok').disabled]`), ['Duplicate', null, false]);
      await evaluate(`(() => { const input = document.querySelector('#ask-input'); input.value = 'My New App'; input.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#ask-ok').click(); })()`);
      await until(`document.querySelector('#ask-input-error').textContent.includes('already exists')`);
      assert.equal(await evaluate(`document.querySelector('#ask-input-error').textContent`), 'A project with this name already exists.');
      assert.deepEqual(await evaluate(`[document.querySelector('#ask-ok').textContent, document.querySelector('#ask-ok').getAttribute('aria-busy'), document.querySelector('#ask-ok').disabled]`), ['Duplicate', null, false]);
    });
  } finally { await panel.close(); }
});
