import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('pending plugin services show Rebuild in the status bar, so closing the toast keeps it at hand', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'status-rebuild-browser' });
  const project = path.join(workspace, 'projects/Apps/pending');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Pending', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Pending</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  onTeardown(t, () => server.close());
  server.panel.packagers = { found: [], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  const pending = (value: boolean) => { (server.panel as unknown as { servicesPending: boolean }).servicesPending = value; };
  try {
    pending(true);
    const host = await fetch(new URL('/api/host', server.url)).then(r => r.json());
    assert.equal(host.componentsNeedRebuild, true, 'the host route reports what locks Publish and Build');
    pending(false);
    const settled = await fetch(new URL('/api/host', server.url)).then(r => r.json());
    pending(true);
    await withBrowser(async ({ navigate, evaluate }) => {
      const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(message); };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Pending').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`!!document.querySelector('[data-locked-by-rebuild]')`, 'Build is locked until rebuild');
      // A rebuild in progress already answers the notice: it hides while the job runs and returns if still needed.
      const toastShown = `!!document.querySelector('[data-toast-id="components-rebuild"]')`;
      await until(toastShown, 'the notice shows on the locked surface');
      let finish!: () => void;
      const rebuild = server.panel.jobs.start('host-rebuild', null, 'Rebuild', () => new Promise<void>(r => { finish = r; }));
      await until(`!${toastShown}`, 'the notice hides while the rebuild runs');
      await evaluate(`document.querySelector('[data-surface="publish"]').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await sleep(300);
      assert.equal(await evaluate(toastShown), false, 'and stays hidden when the surface renders again');
      finish(); await server.panel.jobs.wait(rebuild);
      await until(toastShown, 'the notice returns when the rebuild ends and the rebuild is still needed');
      // Closing the toast leaves the status bar's Rebuild to start it.
      await evaluate(`document.querySelector('[data-toast-id="components-rebuild"] .xrb-toast-close, [data-toast-id="components-rebuild"] button[aria-label="Close"], [data-toast-id="components-rebuild"] button[aria-label="Dismiss"]')?.click()`);
      await until(`(() => { const b = document.querySelector('[data-status-item="rebuild"]'); return !!b && !b.hidden && b.dataset.needed === 'true'; })()`, 'the status bar shows Rebuild');
      assert.match(await evaluate(`document.querySelector('[data-status-item="rebuild"]').dataset.tooltip`), /Components changed|Stop the running app/);

      // Changed page files want a Restart too: with both pending the badge reads Rebuild (it restarts the panel), and
      // Restart shows only once the rebuild is done and a restart is still needed.
      const shown = `[...document.querySelectorAll('[data-status-item]')].filter(b => !b.hidden && b.dataset.needed === 'true').map(b => b.dataset.statusItem)`;
      await evaluate(`document.xrbPanelAssetsChanged = true; document.xrbStatusBar.syncBlocked()`);
      await sleep(200);
      assert.deepEqual(await evaluate(shown), ['rebuild'], 'Rebuild, not Restart, while both are pending');
      await evaluate(`document.xrbStatusBar.set('rebuild', { needed: false, reason: '' })`);
      await until(`JSON.stringify(${shown}) === '["restart"]'`, 'Restart once the rebuild is done and a restart is still needed');
    });
    assert.equal(settled.componentsNeedRebuild, false, 'settled services need no rebuild');
  } finally { pending(false); await server.close(); }
});

/*
 * The status bar's Rebuild follows the apps that are out of date live: when an app's Rebuild (a web build) ends, the panel
 * reads which apps need it again at once and the page hides Rebuild without a reload. The host itself stands in as built
 * and current (a fixture core has no host), so only the apps decide Rebuild here.
 */
test('the status bar hides Rebuild as soon as the app Rebuild that cleared it ends, without a reload', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'status-rebuild' }), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  const dir = path.join(workspace, 'projects/unsorted/example'); await fs.mkdir(dir, { recursive: true }); await fs.mkdir(core);
  await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name: 'Example', kind: 'app', entry: 'dist', display: 'desktop', scripts: { build: 'build' } }));
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'example', private: true, scripts: { build: 'vite build' } }));
  const app = createServer({ repo: core, workspace, port: await freePort() });
  // Out of date until its Rebuild has run (stands in for core copies and the build receipt).
  let rebuilt = false;
  (app.panel as unknown as { appRebuildReasons: () => Promise<string[]> }).appRebuildReasons = async () => rebuilt ? [] : ['not built yet'];
  await new Promise<void>(resolve => app.server.listen(Number(new URL(app.url).port), '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ send, navigate, evaluate }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `{const original=fetch;window.fetch=async(url,init)=>{const response=await original(url,init);if(new URL(url,location.href).pathname!=='/api/host'||!response.ok)return response;const host=await response.json();window.hostReads=(window.hostReads||0)+1;return Response.json({...host,exists:true,outdated:false,componentsNeedRebuild:false,rebuildReasons:[]});};}` });
      const rebuild = `document.querySelector('[data-status-item="rebuild"]')`;
      const until = async (expression: string, message: string) => {
        for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await sleep(50); }
        assert.fail(`${message}: ${await evaluate(`${rebuild}?.dataset.needed + ' | ' + ${rebuild}?.dataset.tooltip`)}`);
      };
      await navigate(app.url, `${rebuild}?.dataset.needed==='true'`);
      assert.match(await evaluate(`${rebuild}.dataset.tooltip`), /Apps out of date: Example/);
      await evaluate(`window.loadedAt=performance.timeOrigin`);
      // The app's Rebuild runs and finishes; nothing polls in between (the next poll is far away).
      const job = (app.panel as unknown as { startJob(kind: string, id: string, title: string, run: () => Promise<void>): { id: string } })
        .startJob('web-build', 'example', 'rebuild: Example', async () => { rebuilt = true; });
      assert.ok(job.id);
      await until(`${rebuild}.dataset.needed==='false'`, 'Rebuild is hidden once the app Rebuild ends');
      assert.equal(await evaluate(`window.loadedAt===performance.timeOrigin`), true, 'the page was not reloaded');
      assert.doesNotMatch(await evaluate(`${rebuild}.dataset.tooltip`), /Apps out of date/);
    });
  } finally { await app.close(); }
});

test('item 25: Rebuild hides while a rebuild runs and returns only if the need remains when it ends', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'status-rebuilding' });
  const project = path.join(workspace, 'projects/Apps/pending');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Pending', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Pending</title>');
  const port = await freePort();
  const server = createServer({ repo, workspace, port });
  onTeardown(t, () => server.close());
  server.panel.packagers = { found: [], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  await withBrowser(async ({ navigate, evaluate, send }) => {
    // The page's host status is the test's: only Components changed decides whether Rebuild is needed.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__needed=true;const realFetch=window.fetch.bind(window);window.fetch=(input,init)=>{const u=String(input instanceof Request?input.url:input);if(new URL(u,location.href).pathname==='/api/host')return Promise.resolve(new Response(JSON.stringify({exists:true,outdated:false,componentsNeedRebuild:window.__needed,rebuildReasons:window.__needed?['Example']:[],appsNeedRebuild:[]}),{headers:{'content-type':'application/json'}}));return realFetch(input,init)};` });
    const pending = (value: boolean) => evaluate(`window.__needed=${value}`);
    const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(message); };
    const shown = `(() => { const b = document.querySelector('[data-status-item="rebuild"]'); return !!b && !b.hidden; })()`;
    // Record every moment Rebuild is visible, so a flash between two reads is caught too.
    const watch = `(() => { window.__seen = []; const b = document.querySelector('[data-status-item="rebuild"]'); new MutationObserver(() => { if (!b.hidden) window.__seen.push(Date.now()); }).observe(b, { attributes: true }); })()`;
    await navigate(server.url, `!!document.querySelector('[data-status-item="rebuild"]')`);
    await until(shown, 'Rebuild shows while needed');

    let finish!: () => void;
    let job = server.panel.jobs.start('host-rebuild', null, 'Rebuild', () => new Promise<void>(r => { finish = r; }));
    await until(`!${shown}`, 'Rebuild hides as soon as the rebuild starts');
    await evaluate(watch);
    await evaluate(`document.xrbStatusBar.refresh()`); await sleep(500);
    assert.deepEqual(await evaluate(`window.__seen`), [], 'it stays hidden through status reads while the rebuild runs');
    finish(); await server.panel.jobs.wait(job);
    await until(shown, 'it returns when the rebuild ends and the need remains');

    job = server.panel.jobs.start('host-rebuild', null, 'Rebuild', () => new Promise<void>(r => { finish = r; }));
    await until(`!${shown}`, 'hidden again for the second rebuild');
    await evaluate(watch);
    await pending(false);
    finish(); await server.panel.jobs.wait(job);
    await sleep(1500);
    assert.deepEqual(await evaluate(`window.__seen`), [], 'a rebuild that cleared the need never shows Rebuild again, not even briefly');
    assert.equal(await evaluate(shown), false);
  });
});
