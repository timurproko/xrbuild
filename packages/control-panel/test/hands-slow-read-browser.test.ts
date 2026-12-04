import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('Hands receives its data and its tabs switch when each read takes longer than the poll interval', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const root = await fs.mkdtemp(path.join(REPO, '.artifacts/hands-slow-')), app = createServer({ repo: REPO, workspace: root, port: await freePort() });
  app.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] }); app.server.listen(app.port, '127.0.0.1'); await once(app.server, 'listening');
  t.after(async () => { await app.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5 }); });
  await withBrowser(async ({ send, navigate, evaluate }) => {
    // Every Hands state read answers after 1.6 s, longer than the page's 1 s poll.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{ const original = window.fetch; window.fetch = async (...args) => {
      const url = String(args[0]?.url ?? args[0]), method = (args[1]?.method ?? 'GET').toUpperCase();
      if (method === 'GET' && new URL(url, location.href).pathname === '/api/hands') await new Promise(resolve => setTimeout(resolve, 1600));
      return original(...args); }; }` });
    await navigate(app.url + 'hands/', `!!document.querySelector('.hands-adjustment-tabs [data-tab="appearance"]')`);
    for (let i = 0; i < 80 && !await evaluate(`!!document.querySelector('[data-field="sizeFactor"]')`); i++) await sleep(100);
    assert.equal(await evaluate(`!!document.querySelector('[data-field="sizeFactor"]')`), true, 'the adjustment editor mounts from a slow read');
    await evaluate(`document.querySelector('.hands-adjustment-tabs [data-tab="appearance"]').click()`);
    assert.equal(await evaluate(`document.querySelector('.hands-adjustment-tabs [aria-selected="true"]').dataset.tab`), 'appearance');
  });
});
