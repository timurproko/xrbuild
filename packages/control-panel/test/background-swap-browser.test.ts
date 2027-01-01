import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { APP_RUNTIME_SOURCE, copyAppRuntime } from '../src/app-runtime.ts';
import { PANEL_DIR, REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createHandoffSupervisor } from '../src/panel-handoff.ts';
import { BACKGROUND_SETTLE_MS } from '../ui/features/shell/background-swap.js';
import { BACKGROUND_SWAP_KEY } from '../ui/features/shell/page-loading.js';
import { withBrowser, sleep } from './browser-fixture.ts';

const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 };
const label = `document.querySelector('[data-status-reloading]')`;
// The hidden page stamps its reports with Date.now(), which follows the system clock, and Chrome stamps the switch on
// the page's monotonic performance clock, so the two can disagree slightly. A switch on the drawn report would come a
// whole settle wait early.
const CLOCK_SLACK_MS = 1000;

// The ask: a reload must not freeze the page; the old version keeps working until the updated one is ready, then the
// page switches to it without a noticeable difference.
test('a restart with changed files keeps Apps working while the updated page loads, then shows it finished in place', options, async t => {
  const root = await temporaryDirectory(t, { prefix: 'apps-background-swap' });
  const local = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = root;
  onTeardown(t, () => { if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local; });
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace'), uiDir = path.join(root, 'ui');
  const index = path.join(uiDir, 'pages/index.html');
  await fs.cp(path.join(PANEL_DIR, 'ui'), uiDir, { recursive: true });
  const runtime = path.join(repo, APP_RUNTIME_SOURCE);
  await fs.mkdir(path.dirname(runtime), { recursive: true });
  await copyAppRuntime(REPO, root, runtime);
  await fs.cp(path.join(REPO, 'embedded/projects/core/ui-kit'), path.join(repo, 'embedded/projects/core/ui-kit'), { recursive: true });
  const port = await freePort();
  const panel = createHandoffSupervisor({ port, repo, workspace, projects: workspace, uiDir });
  onTeardown(t, () => panel.close());
  await panel.start();

  // The page Chrome loads out of sight sends `Sec-Purpose: prefetch;prerender` with its requests. Holding its projects
  // read keeps it loading while the test works the page in view, however fast the machine is. The panel accepts only
  // its own Host and Origin, so the proxy presents them.
  let releaseHidden!: () => void, hiddenRead = false;
  const hiddenHeld = new Promise<void>(resolve => { releaseHidden = resolve; });
  const proxy = http.createServer((request, response) => {
    const headers = { ...request.headers, host: `127.0.0.1:${port}`, ...(request.headers.origin ? { origin: `http://127.0.0.1:${port}` } : {}) };
    const forward = () => {
      const upstream = http.request({ host: '127.0.0.1', port, method: request.method, path: request.url, headers }, reply => {
        response.writeHead(reply.statusCode ?? 502, reply.headers);
        reply.pipe(response);
      });
      upstream.on('error', () => response.destroy());
      request.pipe(upstream);
    };
    const hidden = String(request.headers['sec-purpose'] ?? '').includes('prerender');
    if (hidden && new URL(request.url ?? '/', 'http://proxy').pathname === '/api/projects') { hiddenRead = true; void hiddenHeld.then(forward); }
    else forward();
  });
  await new Promise<void>(resolve => proxy.listen(0, '127.0.0.1', () => resolve()));
  onTeardown(t, () => { releaseHidden(); proxy.closeAllConnections(); proxy.close(); });
  const url = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}/`;

  await withBrowser(async ({ navigate, evaluate, send }) => {
    const waitFor = async (condition: string, what: string, ms = 20000) => {
      const deadline = Date.now() + ms;
      while (Date.now() < deadline) {
        // The page in view is replaced during the wait: a command sent to the leaving page can fail.
        try { if (await evaluate(`Boolean(${condition})`)) return; } catch { /* Asked again below. */ }
        await sleep(30);
      }
      assert.fail(`Apps did not reach: ${what}`);
    };
    await navigate(url, `!!document.xrbUiRevision && !!document.xrbStatusBar && document.querySelector('#projects').innerText.includes('UI Kit')`);
    await waitFor(`document.body.hasAttribute('data-panel-loaded')`, 'its startup reads');
    // The project's settings column scrolls in the browser's default window.
    const pane = await evaluate(`(() => {
      for (let el = document.querySelector('#detail'); el; el = el.parentElement)
        if (el.id && el.scrollHeight > el.clientHeight + 100 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return '#' + el.id;
      return null;
    })()`);
    assert.ok(pane, 'Apps has a scrolling settings column');
    const historySize = await evaluate('history.length');
    await evaluate('window.firstApps = true');

    const html = await fs.readFile(index, 'utf8');
    await fs.writeFile(index, html.replace('aria-label="Projects"', 'aria-label="Available projects"'));
    const switched = once(panel.events, 'switched', { signal: AbortSignal.timeout(20000) });
    await evaluate(`document.xrbStatusBar.set('restart', { needed: true, reason: 'Panel files changed' });
      document.querySelector('[data-status-menu="more"]').click();
      document.querySelector('[data-status-item="restart"]').click()`);
    await switched;
    for (const deadline = Date.now() + 20000; !hiddenRead; await sleep(30)) assert.ok(Date.now() < deadline, 'Chrome did not load the updated page out of sight');

    // While the updated page loads, the first page is still the one in view, says Restarting and scrolls under the wheel.
    assert.deepEqual(await evaluate(`({ first: window.firstApps === true, label: ${label}?.hidden === false && ${label}.textContent.trim() })`), { first: true, label: 'Restarting' });
    // Captain report: the first page kept reading the new panel with its old code and showed an error dialog for it.
    assert.equal(await evaluate('document.xrbConsole.events.readyState'), 2, 'the first page no longer listens to the new panel while it waits');
    const box = await evaluate(`(() => { const r = document.querySelector('${pane}').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: box.x, y: box.y, deltaX: 0, deltaY: 240 });
    await waitFor(`window.firstApps === true && document.querySelector('${pane}').scrollTop > 0`, 'a scrolled settings column on the first page', 5000);
    const scrolled = await evaluate(`document.querySelector('${pane}').scrollTop`);
    assert.equal(await evaluate('window.firstApps'), true, 'the first page stays while the updated page is held');

    releaseHidden();
    await waitFor(`!window.firstApps`, 'the updated page');
    const { told, waited, startupFinished, ...shown } = await evaluate(`(() => {
      const root = document.documentElement, reloading = ${label}, activated = performance.getEntriesByType('navigation')[0].activationStart;
      const told = JSON.parse(localStorage.getItem('${BACKGROUND_SWAP_KEY}') ?? 'null');
      const toldAt = told && told.at - (Date.now() - performance.now());
      return {
        told: told?.nonce === document.xrbBackgroundSwap ? told.state : null, waited: told && activated - toldAt,
        startupFinished: document.body.hasAttribute('data-panel-loaded'),
        fromBackground: activated > 0,
        heldFrame: root.hasAttribute('data-restart-handoff') || root.matches(':active-view-transition'),
        reloading: !!reloading && !reloading.hidden,
        projects: document.querySelector('#projects').ariaLabel,
        scrollTop: document.querySelector('${pane}').scrollTop,
        href: location.href, history: history.length,
      };
    })()`);
    assert.deepEqual(shown, { fromBackground: true, heldFrame: false, reloading: false, projects: 'Available projects',
      scrollTop: scrolled, href: url, history: historySize });
    // The hidden page tells ready once its startup reads have finished. One that drew but is still reading, as when the
    // screen listing is slow on a busy machine, is shown as it is after the settle wait, with only the waiting control
    // saying Refreshing, and finishes its reads in view.
    if (told === 'ready') assert.equal(startupFinished, true, 'a page that told ready shows its startup reads finished');
    else {
      assert.equal(told, 'drawn', 'the updated page was shown only after it drew');
      assert.ok(waited >= BACKGROUND_SETTLE_MS - CLOCK_SLACK_MS, `a page still reading was shown ${Math.round(waited)} ms after it drew, before the settle wait ended`);
      await waitFor(`document.body.hasAttribute('data-panel-loaded')`, 'its startup reads after the switch');
    }
    t.diagnostic(`Apps kept scrolling while the updated page loaded, then showed it ${told === 'ready' ? 'finished' : `${Math.round(waited)} ms after it drew, finishing its startup reads in view`}, scrolled to ${scrolled} px, at the same address.`);
  }, { tab: true });
});
