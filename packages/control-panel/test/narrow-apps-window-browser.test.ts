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

async function openApps(t: TestContext, prefix: string, plugin?: Record<string, string>) {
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
  const server = await openApps(t, 'narrow-apps-header', {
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
      const m = await evaluate(`(async()=>{
        const chip=document.querySelector('#run-dock .ds-run-status'),run=${runs}.at(-1);
        if (${JSON.stringify(how)}==='caption') { run.setStatus(null); const {setHeaderRunStatus}=await import('/features/shell/run-status.js'); setHeaderRunStatus(chip,${JSON.stringify(shown)}); }
        else run.setStatus(${how});
        await new Promise(requestAnimationFrame);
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
  const server = await openApps(t, 'narrow-apps-render');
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
