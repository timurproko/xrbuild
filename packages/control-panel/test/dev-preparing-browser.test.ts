import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { withBrowser, sleep } from './browser-fixture.ts';
// @ts-expect-error plain module of the development launcher
import { startPreparingPage } from '../../../tools/dev-panel/preparing.mjs';

const ui = path.resolve(import.meta.dirname, '../ui');
const until = async (read: () => Promise<unknown>, expected: unknown, what: string) => {
  let last: unknown;
  for (let i = 0; i < 80; i++) { last = await read(); if (JSON.stringify(last) === JSON.stringify(expected)) return; await sleep(100); }
  assert.deepEqual(last, expected, what);
};

test('the preparing page shows the step and file count, then loads the panel at the opened path', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const page = await startPreparingPage({ port: 0, ui });
  let panel: http.Server | undefined;
  try {
    await withBrowser(async browser => {
      await browser.navigate(`http://127.0.0.1:${page.port}/hands/`, `document.querySelector('.xrb-loading-card h3')?.textContent === 'Preparing your workspace'`, { loading: false });
      const card = await browser.evaluate(`(() => { const c = document.querySelector('.xrb-loading-card'), r = c.getBoundingClientRect(); return { centered: Math.abs(r.left + r.width / 2 - innerWidth / 2) < 2, spinner: getComputedStyle(c.querySelector('.xrb-progress-spinner')).animationName, bar: document.querySelector('.xrb-brand').textContent }; })()`);
      assert.deepEqual(card, { centered: true, spinner: 'xrb-spin', bar: 'XR Build' });
      const shown = () => browser.evaluate(`[...document.querySelectorAll('.xrb-loading-card h3, .xrb-loading-card p:not([hidden])')].map(e => e.textContent)`);
      page.step('[dev-panel] Copying workspace…');
      await until(shown, ['Preparing your workspace', 'Copying your workspace.'], 'title and the step before any file is copied');
      page.files(1234);
      await until(shown, ['Preparing your workspace', '1,234 files copied.'], 'title and the count, one line');
      page.files(5678);
      await until(shown, ['Preparing your workspace', '5,678 files copied.'], 'the count grows');
      // Handoff: the page goes away, the port is briefly free, then the panel answers on it.
      await page.close();
      await sleep(700);
      assert.equal(await browser.evaluate(`document.querySelector('.xrb-loading-card h3')?.textContent`), 'Preparing your workspace', 'keeps waiting through the gap');
      panel = http.createServer((req, res) => {
        if (req.url?.startsWith('/api/')) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"Not found"}'); return; }
        res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<title>panel</title><p id="panel">${req.url}</p>`);
      });
      await new Promise<void>((resolve, reject) => { panel!.once('error', reject); panel!.listen(page.port, '127.0.0.1', resolve); });
      await until(() => browser.evaluate(`document.getElementById('panel')?.textContent ?? null`), '/hands/', 'the panel loads at the opened path');
    });
  } finally { await page.close(); panel?.closeAllConnections(); await new Promise(resolve => panel ? panel.close(resolve) : resolve(null)); }
});

test('the preparing page shows a failure in place of the progress and stops waiting', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const page = await startPreparingPage({ port: 0, ui, failureHoldMs: 10_000 });
  try {
    await withBrowser(async browser => {
      await browser.navigate(`http://127.0.0.1:${page.port}/`, `document.querySelector('.xrb-loading-card h3')?.textContent === 'Preparing your workspace'`, { loading: false });
      page.files(40);
      const started = Date.now();
      await page.fail('Snapshot is in use by another development panel');
      assert.ok(Date.now() - started < 5000, 'the command goes on as soon as the page has read the failure');
      const shown = () => browser.evaluate(`[[...document.querySelectorAll('.xrb-loading-card h3, .xrb-loading-card p:not([hidden])')].map(e => e.textContent), document.getElementById('preparing-spinner').hidden, document.title]`);
      await until(shown, [['Preparation failed', 'Snapshot is in use by another development panel. Fix it and run the command again.'], true, 'XR Build · Preparation failed'], 'failure shown on two lines');
      await sleep(1200);
      assert.equal((await shown())[0][0], 'Preparation failed', 'does not reload into nothing after the command exits');
    });
  } finally { await page.close(); }
});
