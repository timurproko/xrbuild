import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

type Rect = { left: number; right: number; top: number; bottom: number };
const overlaps = (a: Rect, b: Rect) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;

async function openPanel(t: TestContext, prefix: string, plugin?: Record<string, string>) {
  const workspace = await temporaryDirectory(t, { prefix });
  if (plugin) {
    const folder = path.join(workspace, 'plugins/example');
    await fs.mkdir(folder, { recursive: true });
    for (const [name, text] of Object.entries(plugin)) await fs.writeFile(path.join(folder, name), text);
  }
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  if (plugin) {
    // Inert runner-state fixture, not a native app: the Launcher reads as running with frames, so the header's run control
    // is the run contributions' active target, as it is while an app runs.
    const original = server.panel.runner.state.bind(server.panel.runner);
    server.panel.runner.state = () => ({ ...original(), phase: 'running', projectId: 'bundled:launcher', startedMs: 1 });
  }
  await new Promise<void>(r => server.server.listen(server.port, '127.0.0.1', r));
  onTeardown(t, () => server.close());
  return server;
}

// The ask: in a 420 px window the Apps header shows the whole run status, the red recording counter included, where it
// was cut to "Recor" past the window's edge; every status it can show is checked.
test('a 420 px Apps header keeps its whole run status, the recording counter included, inside the window', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  // A workspace plugin's run contribution hands this test the same status setter the Recordings Record button uses.
  const server = await openPanel(t, 'narrow-apps-header', {
    'xrb-plugin.json': JSON.stringify({ type: 'plugin', title: 'Example', version: '0.1.0', exports: { 'panel-extension': './server.mjs' } }),
    'server.mjs': `export function createPanelExtension(){return {version:1,browser:{entry:'browser.mjs',files:['browser.mjs']},request(){return {}}}}`,
    'browser.mjs': `export const version=1;export function mount(host){host.runControls.register(context=>{(window.__extensionRuns??=[]).push(context)});}`,
  });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (js: string) => { for (let i = 0; i < 250; i++) { if (await evaluate(js)) return; await sleep(40); } assert.fail(js); };
    await send('Emulation.setDeviceMetricsOverride', { width: 420, height: 800, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url, '!!document.xrbConsole');
    await until(`!!document.querySelector('#projects button[data-id="bundled:launcher"]')`);
    await evaluate(`document.querySelector('#projects button[data-id="bundled:launcher"]').click()`);
    await until(`(()=>{const h=document.querySelector('#run-dock .ds-run-control');return h&&h.getBoundingClientRect().width>0&&!!h.querySelector('.shot-camera')})()`);
    const runs = `(window.__extensionRuns??[]).filter(c=>c.target.active&&c.element.closest('#run-dock'))`;
    await until(`${runs}.length>0`);
    await evaluate('document.fonts.ready');
    const statuses: [string, string, string][] = [
      ['Running', 'caption', 'Running'], ['Installing', 'caption', 'Installing'], ['Recording', 'caption', 'Recording'],
      ['recording counter', '{"recordingMs":46000}', '00:46'], ['hour-long recording counter', '{"recordingMs":3600000}', '1:00:00'],
      ['Saving', '{"saving":true}', 'Saving'],
    ];
    for (const [name, how, shown] of statuses) {
      // A live run event can restore the running caption at the next frame, before the test reads its temporary sample.
      const paint = how === 'caption'
        ? `run.setStatus(null); setHeaderRunStatus(chip, ${JSON.stringify(shown)});`
        : `run.setStatus(${how});`;
      const m = await evaluate(`(async()=>{
        const {setHeaderRunStatus}=await import('/features/shell/run-status.js');
        const chip=document.querySelector('#run-dock .ds-run-status'),run=${runs}.at(-1);
        ${paint}
        const box=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom}};
        const header=document.querySelector('header.top');
        return {shown:(chip.querySelector('.ds-run-status-value')??chip).textContent,view:document.documentElement.clientWidth,page:document.documentElement.scrollWidth,
          header:box(header),chip:box(chip),pill:box(document.querySelector('#run-dock .ds-run-control')),brand:box(header.querySelector('.ds-brand')),stats:box(document.querySelector('#stats-dock'))};
      })()`) as { shown: string; view: number; page: number; header: Rect; chip: Rect; pill: Rect; brand: Rect; stats: Rect };
      const seen = JSON.stringify(m);
      assert.equal(m.shown, shown, `${name}: the status shows ${shown}`);
      assert.equal(m.page, m.view, `${name}: the page does not scroll sideways ${seen}`);
      assert.ok(m.header.right <= m.view, `${name}: the header ends at the window's edge ${seen}`);
      assert.ok(m.chip.left >= 0 && m.chip.right <= m.view, `${name}: the whole status lies inside the window ${seen}`);
      assert.ok(!overlaps(m.pill, m.brand) && !overlaps(m.pill, m.stats), `${name}: the run control covers neither the brand nor the frame-rate widgets ${seen}`);
    }
  });
});

// The ask: in a 390 px window Desktop Render's two-column field grid fits, with no sideways scrolling and no dropdown
// arrow under the scrollbar; and, from the same ask, the Apps page stops scrolling sideways wherever it no longer fits its
// list beside the app's cards, 700 px included, by stacking the list above them.
test('Apps stacks its list above the app in a narrow window, so Desktop Render fits without sideways scrolling', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await openPanel(t, 'narrow-apps-render');
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (js: string) => { for (let i = 0; i < 250; i++) { if (await evaluate(js)) return; await sleep(40); } assert.fail(js); };
    for (const width of [390, 700]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await navigate(server.url, '!!document.xrbConsole');
      await until(`!!document.querySelector('#projects button[data-id="bundled:launcher"]')`);
      await evaluate(`document.querySelector('#projects button[data-id="bundled:launcher"]').click()`);
      await until(`!!document.querySelector('#settings-tab-render')`);
      await evaluate(`document.querySelector('#settings-tab-render').click()`);
      await until(`(()=>{const s=document.querySelector('[data-settings-section="render"]');return !!s&&s.getClientRects().length>0&&s.querySelectorAll('.dropdown-btn').length>=4})()`);
      const m = await evaluate(`(()=>{
        const view=document.documentElement.clientWidth, box=e=>e.getBoundingClientRect();
        const render=[...document.querySelectorAll('[data-settings-section="render"] .dropdown-btn')].filter(b=>b.getClientRects().length).map(b=>{const r=box(b);return [b.getAttribute('aria-label')||b.textContent.trim(),Math.round(r.left),Math.round(r.right)]});
        return {view,page:document.documentElement.scrollWidth,render,listBottom:box(document.querySelector('#projects')).bottom,detailTop:box(document.querySelector('#detail')).top};
      })()`) as { view: number; page: number; render: [string, number, number][]; listBottom: number; detailTop: number };
      const seen = JSON.stringify(m);
      assert.equal(m.page, m.view, `${width} px: the page does not scroll sideways ${seen}`);
      assert.ok(m.listBottom <= m.detailTop, `${width} px: the app list sits above the app's cards ${seen}`);
      assert.ok(m.render.length >= 4, `${width} px: Render shows its dropdowns ${seen}`);
      for (const [label, left, right] of m.render) assert.ok(left >= 0 && right <= m.view, `${width} px: ${label} and its arrow lie inside the window ${seen}`);
    }
  });
});

// The follow-up to the narrow Apps layout: Settings and Plugins use the same breakpoint as Apps and Debug Tests.
test('Settings and Plugins stack below 758 px without scrolling sideways', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await openPanel(t, 'narrow-settings-plugins');
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const views = [
      { route: 'settings', sidebar: '#settings-nav', details: '#settings-details', ready: '#panel-appearance' },
      { route: 'plugins', sidebar: '#plugin-nav', details: '#plugin-details', ready: '#plugin-detail .plugin-hero-card' },
    ];
    for (const { route, sidebar, details, ready } of views) {
      await send('Emulation.setDeviceMetricsOverride', { width: 420, height: 900, deviceScaleFactor: 1, mobile: false });
      await navigate(`${server.url}${route}/`, `document.querySelector('${ready}')?.getClientRects().length`);
      await evaluate('document.fonts.ready.then(() => true)');
      for (const width of [420, 757, 758]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
        const layout = await evaluate(`(() => {
          const box = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
          return { sidebar: box('${sidebar}'), details: box('${details}'), page: document.documentElement.scrollWidth };
        })()`) as { sidebar: Rect; details: Rect; page: number };
        const label = `${route} at ${width} px: ${JSON.stringify(layout)}`;
        assert.equal(layout.page, width, label);
        assert.ok(layout.sidebar.left >= 0 && layout.details.right <= width, label);
        if (width < 758) assert.ok(layout.sidebar.bottom <= layout.details.top, `sidebar above details: ${label}`);
        else assert.ok(layout.sidebar.right <= layout.details.left && layout.sidebar.top === layout.details.top, `sidebar beside details: ${label}`);
      }
    }
  });
});

// The bug: at 420 px with the Recordings drawer open, the Apps list covered the app's Run/Build card. Any drawer tab gives
// the workspace the same fixed height, and every stackable page shares the layout, so each page is checked with Jobs open.
test('Stacked pages keep the sidebar above the content with the console drawer open', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await openPanel(t, 'narrow-drawer-open');
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (js: string) => { for (let i = 0; i < 250; i++) { if (await evaluate(js)) return; await sleep(40); } assert.fail(js); };
    await send('Emulation.setDeviceMetricsOverride', { width: 420, height: 760, deviceScaleFactor: 1, mobile: false });
    const views = [
      { name: 'Apps', url: server.url, sidebar: '#projects', content: '#project-content', ready: `!!document.querySelector('#settings-tab-render')` },
      { name: 'Settings', url: `${server.url}settings/`, sidebar: '#settings-nav', content: '#settings-details', ready: `!!document.querySelector('#panel-appearance')` },
      { name: 'Plugins', url: `${server.url}plugins/`, sidebar: '#plugin-nav', content: '#plugin-details', ready: `!!document.querySelector('#plugin-detail .plugin-hero-card')` },
      { name: 'Debug Tests', url: `${server.url}debug/#test`, sidebar: '#debug-test-workspace > .ds-workspace-sidebar', content: '#debug-test-workspace > .ds-card-stack', ready: `!!document.querySelector('#debug-test-workspace .ds-card-stack > .card .ds-card-heading')` },
      { name: 'Design', url: `${server.url}design?page=button`, sidebar: '#design-nav', content: '#design-view', ready: `!!document.querySelector('.design-page')` },
    ];
    for (const { name, url, sidebar, content, ready } of views) {
      await navigate(url, '!!document.xrbConsole');
      if (name === 'Apps') {
        await until(`!!document.querySelector('#projects button[data-id="bundled:launcher"]')`);
        await evaluate(`document.querySelector('#projects button[data-id="bundled:launcher"]').click()`);
      }
      await until(ready);
      await evaluate(`document.xrbConsole.show('jobs')`);
      const layout = await evaluate(`(() => {
        const box = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
        return { open: document.body.classList.contains('ds-console-open'), sidebar: box('${sidebar}'), content: box('${content}') };
      })()`) as { open: boolean; sidebar: Rect; content: Rect };
      const seen = `${name}: ${JSON.stringify(layout)}`;
      assert.equal(layout.open, true, `the drawer is open: ${seen}`);
      assert.ok(layout.sidebar.bottom <= layout.content.top, `the sidebar ends above the content: ${seen}`);
    }
  });
});

// The follow-up to the narrow Apps layout: a user-dragged 400 px sidebar must fit on live resize without losing the choice.
test('Apps fits a dragged sidebar on window resize and restores its saved width', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await openPanel(t, 'narrow-apps-splitter');
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const resize = async (width: number) => {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
    };
    await resize(1100);
    await navigate(server.url, `document.querySelector('#projects button[data-id="bundled:launcher"]')`);
    const handle = await evaluate(`(() => {
      const grip = document.querySelector('#dashboard > [role="separator"]').getBoundingClientRect();
      return { x: grip.left + grip.width / 2, y: grip.top + 40, sidebar: document.querySelector('#projects').getBoundingClientRect().width };
    })()`) as { x: number; y: number; sidebar: number };
    const x = handle.x + 400 - handle.sidebar, y = handle.y;
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, x: handle.x, y });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', button: 'left', buttons: 1, x, y });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, x, y });
    const check = async (windowWidth: number, sidebarWidth: number) => {
      const layout = await evaluate(`(() => {
        const sidebar = document.querySelector('#projects').getBoundingClientRect();
        const details = document.querySelector('#project-content').getBoundingClientRect();
        return { sidebar: sidebar.width, details: details.width, beside: sidebar.right <= details.left, page: document.documentElement.scrollWidth };
      })()`);
      assert.deepEqual(layout, { sidebar: sidebarWidth, details: windowWidth - sidebarWidth - 48, beside: true, page: windowWidth }, `side-by-side Apps workspace at ${windowWidth} px`);
    };
    // Under 1200 px, 16 px on each side and a 16 px gap leave 312 px beside the 440 px details at 800 px.
    await check(1100, 400);
    await resize(800);
    await check(800, 312);
    await resize(758);
    await check(758, 270);
    await resize(1100);
    await check(1100, 400);
    await resize(800);
    await navigate(server.url, `document.querySelector('#projects button[data-id="bundled:launcher"]')`);
    await check(800, 312);
    await resize(1100);
    await check(1100, 400);
  });
});

// PR #814 fixed these headers along with Apps; this follow-up keeps the Hands and Debug layout covered at 420 px.
test('Hands and Debug keep their 420 px run controls clear of the brand and other header controls', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await openPanel(t, 'narrow-tool-headers');
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 420, height: 800, deviceScaleFactor: 1, mobile: false });
    for (const [page, neighbor] of [['hands', '#hands-stats'], ['debug', '#debug-mode button']]) {
      await navigate(`${server.url}${page}/`, `document.querySelector('#${page}-live-state')?.textContent.trim() === 'Ready' && document.querySelector('${neighbor}')?.getClientRects().length`);
      await evaluate('document.fonts.ready.then(() => true)');
      const { brand, run, status, other } = await evaluate(`(() => {
        const status = document.querySelector('#${page}-live-state'), name = document.createRange();
        name.selectNodeContents(status);
        return { brand: document.querySelector('.ds-brand').getBoundingClientRect().toJSON(), run: status.closest('.ds-run-control').getBoundingClientRect().toJSON(), status: name.getBoundingClientRect().toJSON(), other: document.querySelector('${neighbor}').getBoundingClientRect().toJSON() };
      })()`) as { brand: Rect; run: Rect; status: Rect; other: Rect };
      const seen = `${page}: ${JSON.stringify({ brand, run, status, other })}`;
      assert.ok(brand.right <= run.left && Math.min(brand.bottom, run.bottom) > Math.max(brand.top, run.top), `run control follows the brand on its line: ${seen}`);
      assert.ok(!overlaps(run, other), `run control does not cover the neighboring controls: ${seen}`);
      assert.ok(run.right <= 420 && status.right > status.left && status.left >= run.left && status.right <= run.right, `the whole Ready status lies inside the run control and viewport: ${seen}`);
    }
  });
});
