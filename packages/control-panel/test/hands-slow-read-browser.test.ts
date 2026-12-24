import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// Intent: control-panel spec, Hands applies reads slower than its poll.
test('Hands receives its data and its tabs switch when each read takes longer than the poll interval', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'hands-slow' }), app = createServer({ repo: REPO, workspace: root, port: await freePort() });
  app.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] }); app.server.listen(app.port, '127.0.0.1'); await once(app.server, 'listening');
  onTeardown(t, async () => { await app.close(); });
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

// Intent: a page that shows is ready, so a tab chosen as soon as Hands shows switches to it. A Layers tab click made right
// after the page showed was lost on hosted CI: the page showed after its first state read although the read the event
// stream's first run message started had overtaken it, and the provider choices and editors come only from the newer read.
test('Hands shows only once its tabs switch when a newer state read overtakes the first', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'hands-overtaken' }), app = createServer({ repo: REPO, workspace: root, port: await freePort() });
  app.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] }); app.server.listen(app.port, '127.0.0.1'); await once(app.server, 'listening');
  onTeardown(t, async () => { await app.close(); });
  await withBrowser(async ({ send, navigate, evaluate }) => {
    // Each Hands state read answers half a second after the one asked before it, so the overtaken first read answers well
    // before the newer one: longer than the readiness wait takes to see the page and choose the tab.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{ const original = window.fetch; let previous = Promise.resolve();
      window.fetch = (...args) => {
        const url = String(args[0]?.url ?? args[0]), method = (args[1]?.method ?? 'GET').toUpperCase();
        if (method !== 'GET' || new URL(url, location.href).pathname !== '/api/hands') return original(...args);
        const answer = previous.then(() => new Promise(resolve => setTimeout(resolve, 500))).then(() => original(...args));
        previous = answer.catch(() => {});
        return answer; }; }` });
    await navigate(app.url + 'hands/', `!!document.querySelector('.hands-adjustment-tabs [data-tab="post"]')`);
    await evaluate(`document.querySelector('.hands-adjustment-tabs [data-tab="post"]').click()`);
    assert.equal(await evaluate(`document.querySelector('.hands-adjustment-tabs [aria-selected="true"]').dataset.tab`), 'post');
  });
});
