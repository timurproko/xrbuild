import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
// @ts-expect-error plain module of the development launcher
import { startPreparingPage } from '@xr-build/dev-panel/preparing';

const ui = path.resolve(import.meta.dirname, '../ui');
const until = async (read: () => Promise<unknown>, expected: unknown, what: string) => {
  let last: unknown;
  for (let i = 0; i < 80; i++) { last = await read(); if (JSON.stringify(last) === JSON.stringify(expected)) return; await sleep(100); }
  assert.deepEqual(last, expected, what);
};

test('preparation uses the shared build-style title counter and named steps before handing off the same path', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async () => {
  const page = await startPreparingPage({ port: 0, ui });
  let panel: http.Server | undefined;
  try {
    await withBrowser(async browser => {
      await browser.navigate(`http://127.0.0.1:${page.port}/hands/`, `document.querySelector('.xrb-loading-card h3')?.textContent === 'Preparing workspace (1/4)'`, { loading: false });
      const card = await browser.evaluate(`(() => { const c = document.querySelector('.xrb-loading-card'), r = c.getBoundingClientRect(); return { centered: Math.abs(r.left + r.width / 2 - innerWidth / 2) < 2, spinner: getComputedStyle(c.querySelector('.xrb-progress-spinner')).animationName, bar: document.querySelector('.xrb-brand').textContent }; })()`);
      assert.deepEqual(card, { centered: true, spinner: 'xrb-spin', bar: 'XR Build' });
      const shown = () => browser.evaluate(`[...document.querySelectorAll('.xrb-loading-card h3, .xrb-loading-card p:not([hidden])')].map(e => e.textContent)`);
      // The quick check is part of the first of four steps, so the count starts at 1, where a person sees it.
      await until(shown, ['Preparing workspace (1/4)', 'Checking workspace.'], 'initial real phase');
      page.phase(1); page.files(87872);
      await until(shown, ['Preparing workspace (1/4)', 'Copying workspace.'], 'the title shows the step counter, not a file estimate');
      assert.equal(await browser.evaluate(`document.title`), 'XR Build · Preparing workspace (1/4)');
      assert.equal(await browser.evaluate(`document.querySelector('#preparing-title .xrb-title-progress').textContent`), '(1/4)', 'same progress span as builds');
      page.phase(2);
      await until(shown, ['Preparing workspace (2/4)', 'Copying prepared runtimes.'], 'runtimes are part of preparation');
      page.phase(3); page.step('Rebuild: compile the host and selected plugins…');
      await until(shown, ['Preparing workspace (3/4)', 'Compile the host and selected plugins.'], 'real runtime readiness step');
      page.phase(4);
      await until(shown, ['Preparing workspace (4/4)', 'Starting panel.'], 'only then start the panel');
      await page.close(); await sleep(700);
      assert.equal(await browser.evaluate(`document.querySelector('.xrb-loading-card h3')?.textContent`), 'Preparing workspace (4/4)', 'keeps waiting through handoff');
      panel = http.createServer((req, res) => {
        if (req.url?.startsWith('/api/')) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"Not found"}'); return; }
        res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<title>panel</title><p id="panel">${req.url}</p>`);
      });
      await new Promise<void>((resolve, reject) => { panel!.once('error', reject); panel!.listen(page.port, '127.0.0.1', resolve); });
      await until(() => browser.evaluate(`document.getElementById('panel')?.textContent ?? null`), '/hands/', 'panel opens with the original path');
    });
  } finally { await page.close(); panel?.closeAllConnections(); await new Promise(resolve => panel ? panel.close(resolve) : resolve(null)); }
});

test('the preparing page shows a real failure instead of progress and stops waiting', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async () => {
  const page = await startPreparingPage({ port: 0, ui, failureHoldMs: 10_000 });
  try {
    await withBrowser(async browser => {
      await browser.navigate(`http://127.0.0.1:${page.port}/`, `document.querySelector('.xrb-loading-card h3')?.textContent === 'Preparing workspace (1/4)'`, { loading: false });
      page.phase(4); page.step('CMake Error at CMakeLists.txt:12 (message):'); page.step('  CEF not found');
      const started = Date.now(); await page.fail('Snapshot runtime prerequisites are unavailable');
      assert.ok(Date.now() - started < 5000);
      // The failure replaces the loading card with the shared progress dialog template in its failed state.
      const shown = () => browser.evaluate(`(() => { const d = document.getElementById('preparing-failed'); return d ? [d.open, d.className, d.querySelector('[data-state]').dataset.state, d.querySelector('h3').textContent, d.querySelector('p').textContent, document.getElementById('preparing').hidden, document.title] : null; })()`);
      await until(shown, [true, 'xrb-dialog xrb-progress-dialog xrb-rebuild-dialog', 'failed', 'Preparation failed', 'Snapshot runtime prerequisites are unavailable. Fix it and run the command again.', true, 'XR Build · Preparation failed'], 'real failure remains visible');
      await sleep(1200); assert.equal((await shown() as unknown[])[3], 'Preparation failed');
      // The output that led to the failure stays in the dialog with the shared Copy log action.
      const output = await browser.evaluate(`(() => { const block = document.getElementById('preparing-output'), log = document.getElementById('preparing-log');
        return [block.hidden, log.textContent, !!document.querySelector('#preparing-copy svg'), getComputedStyle(document.querySelector('#preparing-failed .xrb-progress-error')).display]; })()`);
      assert.deepEqual(output, [false, 'CMake Error at CMakeLists.txt:12 (message):\n  CEF not found', true, 'block']);
      // Close hides the dialog; the page keeps the failure with its reason and reopens the log on request.
      await browser.evaluate(`document.getElementById('preparing-failed-close').click()`); await sleep(50);
      const closed = await browser.evaluate(`(() => { const card = document.getElementById('preparing');
        return [document.getElementById('preparing-failed').open, card.hidden, card.querySelector('h3').textContent, card.querySelector('#preparing-step').textContent, card.querySelector('[data-state]').dataset.state]; })()`);
      assert.deepEqual(closed, [false, false, 'Preparation failed', 'Snapshot runtime prerequisites are unavailable. Fix it and run the command again.', 'failed']);
      await sleep(1200); assert.equal(await browser.evaluate(`document.getElementById('preparing-failed').open`), false, 'a closed failure stays closed');
      assert.deepEqual(await browser.evaluate(`(() => { document.getElementById('preparing-show-log').click(); return [document.getElementById('preparing-failed').open, document.getElementById('preparing').hidden]; })()`), [true, true]);
    });
  } finally { await page.close(); }
});
