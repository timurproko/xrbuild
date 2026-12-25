import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('pending plugin services show Rebuild in the status bar, so closing the toast keeps it at hand', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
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
  // Pending with a problem only a rebuild clears; pending alone is a reload the panel finishes by itself and asks for no rebuild.
  const pending = (value: boolean) => Object.assign(server.panel as unknown as { servicesPending: boolean; servicesProblem: string | null },
    { servicesPending: value, servicesProblem: value ? 'Plugin discovery unavailable: plugins/sample-input/xrb-plugin.json is not valid JSON' : null });
  try {
    pending(true);
    const host = await fetch(new URL('/api/host', server.url)).then(r => r.json());
    assert.equal(host.componentsNeedRebuild, true, 'the host route reports what Publish and Build wait for');
    pending(false);
    const settled = await fetch(new URL('/api/host', server.url)).then(r => r.json());
    pending(true);
    await withBrowser(async ({ navigate, evaluate }) => {
      const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(message); };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Pending').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`document.querySelector('[data-services-wait]')?.dataset.tooltip === 'Build is available after the rebuild.'`, 'Build waits for the rebuild');
      // A rebuild in progress already answers the notice: it hides while the job runs and returns if still needed.
      const toastShown = `!!document.querySelector('[data-toast-id="components-rebuild"]')`;
      await until(toastShown, 'the notice shows on the waiting surface');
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

      // Pending unswapped browser assets give Restart priority over a simultaneously needed Rebuild.
      const shown = `[...document.querySelectorAll('[data-status-item]')].filter(b => !b.hidden && b.dataset.needed === 'true').map(b => b.dataset.statusItem)`;
      await evaluate(`document.xrbPanelAssetsChanged = true; document.xrbStatusBar.syncBlocked()`);
      assert.deepEqual(await evaluate(shown), ['restart'], 'Restart has priority while both are pending');
      await evaluate(`document.xrbPanelAssetsChanged = false; document.xrbStatusBar.syncBlocked()`);
      assert.deepEqual(await evaluate(shown), ['rebuild'], 'Rebuild remains once the Restart need clears');
    });
    assert.equal(settled.componentsNeedRebuild, false, 'settled services need no rebuild');
  } finally { pending(false); await server.close(); }
});

/*
 * The status bar's Rebuild follows the apps that are out of date live: when an app's Rebuild (a web build) ends, the panel
 * reads which apps need it again at once and the page hides Rebuild without a reload. The host itself stands in as built
 * and current (a fixture core has no host), so only the apps decide Rebuild here.
 */
test('the status bar hides Rebuild as soon as the app Rebuild that cleared it ends, without a reload', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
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

for (const clearBeforeReply of [false, true]) test(`Jobs Clear keeps Update recovery with an older job snapshot ${clearBeforeReply ? 'after' : 'before'} Clear`, { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'jobs-clear-recovery' });
  const server = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port: await freePort() });
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(r => server.server.listen(server.port, '127.0.0.1', r));
  onTeardown(t, () => server.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const realFetch=window.fetch;
      window.fetch=async (url,init)=>{
        const route=new URL(url,location.href).pathname;
        if(route==='/api/host')return Response.json({exists:true,outdated:true});
        if(route==='/api/update/available')return Response.json({available:true});
        if(route==='/api/jobs' && !sessionStorage.jobsSnapshotReleased) {
          await new Promise(resolve=>{window.captureJobsSnapshot=resolve;});
          const response=await realFetch(url,init);
          window.capturedJobsSnapshot=(await response.clone().json()).latestMaintenance;
          await new Promise(resolve=>{window.releaseJobsSnapshot=()=>{sessionStorage.jobsSnapshotReleased='1';resolve();};});
          return response;
        }
        const response=await realFetch(url,init);
        if(route==='/api/panel' && response.ok)return Response.json({...await response.json(),outdated:false});
        return response;
      };
    }` });
    const chip = `[...document.querySelectorAll('[data-status-item]:not([hidden])')].map(b=>b.dataset.statusItem).join()`;
    const until = async (condition: string, label: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(50); }
      assert.fail(label);
    };
    const ready = `document.xrbConsole?.events?.readyState===1`;
    const page = new URL('/calibration/', server.url).href;
    await navigate(page, '!!document.xrbConsole', { loading: true });
    await until('!!window.captureJobsSnapshot', 'the jobs read is waiting to take a snapshot');
    await until(ready, 'the job event stream is open');
    let failRebuild!: (error: Error) => void;
    server.panel.jobs.beforeStart = () => {};
    const rebuild = server.panel.jobs.start('host-rebuild', null, 'Rebuild', () => new Promise((_, reject) => { failRebuild = reject; }));
    try {
      await evaluate(`window.captureJobsSnapshot()`);
      await until(`!!window.releaseJobsSnapshot`, 'the running GET response is held');
      assert.deepEqual(await evaluate('window.capturedJobsSnapshot'), { id: rebuild.id, kind: 'host-rebuild', state: 'running' });
    } finally { failRebuild(new Error('test rebuild failed')); }
    await server.panel.jobs.wait(rebuild);
    await until(`document.xrbConsole.jobs.get(${rebuild.id})?.state==='failed' && (${chip})==='update'`, 'the failed live event offers Update before the older GET returns');
    const releaseSnapshot = async (expectedState: string | null) => {
      await evaluate(`window.releaseJobsSnapshot(); document.xrbConsole.jobsReady.then(()=>true)`);
      assert.equal(await evaluate(chip), 'update', 'a delayed running snapshot cannot displace Update');
      assert.equal(await evaluate(`document.xrbConsole.jobs.get(${rebuild.id})?.state ?? null`), expectedState);
    };
    if (!clearBeforeReply) await releaseSnapshot('failed');
    await evaluate(`document.xrbConsole.show('jobs'); document.querySelector('#jobs-clear').click()`);
    await until(`!document.xrbConsole.jobs.has(${rebuild.id})`, 'the clear response removes the failed job');
    assert.equal(server.panel.jobs.get(rebuild.id), undefined);
    assert.equal(await evaluate(chip), 'update', 'clear does not change the chip');
    if (clearBeforeReply) await releaseSnapshot(null);
    await navigate(page, `${ready} && (${chip})==='update'`, { loading: true });
    assert.equal(await evaluate(`document.xrbConsole.jobs.has(${rebuild.id})`), false);
    await server.panel.jobs.wait(server.panel.jobs.start('update', null, 'Update', async () => { throw new Error('test update failed'); }));
    await until(`(${chip})==='rebuild'`, 'a newer failed Update restores normal priority');
  });
});

/*
 * While a rebuild or an Update runs, the owner asked for its text and spinner in the bar, as a restart shows Reloading,
 * never a greyed Rebuild or a lit Update: Rebuilding or Updating stands where that item was. With the maintenance items at
 * the bar's right end (asked for later), the label keeps that end: it ends where the item did.
 */
test('item 25: Rebuilding or Updating stands in the needed item\'s place while its job runs, and the item returns only if the need remains', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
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
  // A remote update check in progress holds new jobs in the queue; none reaches the network here.
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  // A job that runs until the test ends it. Its work may start late (see above), so its gate exists before it does.
  const held = (kind: 'host-rebuild' | 'update', title: string) => {
    const gate = Promise.withResolvers<void>(), job = server.panel.jobs.start(kind, null, title, () => gate.promise);
    return async () => { gate.resolve(); await server.panel.jobs.wait(job); };
  };
  await withBrowser(async ({ navigate, evaluate, send }) => {
    // The page's host status is the test's: only Components changed decides whether Rebuild is needed.
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__needed=true;const realFetch=window.fetch.bind(window);window.fetch=(input,init)=>{const u=String(input instanceof Request?input.url:input);if(new URL(u,location.href).pathname==='/api/host')return Promise.resolve(new Response(JSON.stringify({exists:true,outdated:false,componentsNeedRebuild:window.__needed,rebuildReasons:window.__needed?['Example']:[],appsNeedRebuild:[]}),{headers:{'content-type':'application/json'}}));return realFetch(input,init)};` });
    const pending = (value: boolean) => evaluate(`window.__needed=${value}`);
    const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(message); };
    const shown = `(() => { const b = document.querySelector('[data-status-item="rebuild"]'); return !!b && !b.hidden; })()`;
    // Record every moment Rebuild is visible, so a flash between two reads is caught too.
    const watch = `(() => { window.__seen = []; const b = document.querySelector('[data-status-item="rebuild"]'); new MutationObserver(() => { if (!b.hidden) window.__seen.push(Date.now()); }).observe(b, { attributes: true }); })()`;
    // The label's text, with its spinner, and its right edge; empty while it is hidden.
    const working = `(() => { const l = document.querySelector('[data-status-working]'); return l && !l.hidden ? [l.textContent.trim(), !!l.querySelector('.xrb-status-reloading-spinner'), Math.round(l.getBoundingClientRect().right)] : []; })()`;
    await navigate(server.url, `!!document.querySelector('[data-status-item="rebuild"]')`);
    await until(shown, 'Rebuild shows while needed');
    assert.deepEqual(await evaluate(working), [], 'no label while nothing runs');
    const place = await evaluate(`Math.round(document.querySelector('[data-status-item="rebuild"]').getBoundingClientRect().right)`);

    let finish = held('host-rebuild', 'Rebuild');
    await until(`!${shown}`, 'Rebuild hides as soon as the rebuild starts');
    assert.deepEqual(await evaluate(working), ['Rebuilding', true, place], 'Rebuilding and its spinner stand where Rebuild was');
    await evaluate(watch);
    await evaluate(`document.xrbStatusBar.refresh()`); await sleep(500);
    assert.deepEqual(await evaluate(`window.__seen`), [], 'it stays hidden through status reads while the rebuild runs');
    await finish();
    await until(shown, 'it returns when the rebuild ends and the need remains');
    assert.deepEqual(await evaluate(working), [], 'the label goes when the rebuild ends');

    finish = held('update', 'Update');
    await until(`!${shown}`, 'an Update in progress does not leave Rebuild greyed in the bar');
    assert.deepEqual(await evaluate(working), ['Updating', true, place], 'Updating and its spinner stand where Rebuild was');
    await finish();
    await until(shown, 'Rebuild returns when the Update ends and the need remains');
    assert.deepEqual(await evaluate(working), [], 'the label goes when the Update ends');

    finish = held('host-rebuild', 'Rebuild');
    await until(`!${shown}`, 'hidden again for the second rebuild');
    await evaluate(watch);
    await pending(false);
    await finish();
    await sleep(1500);
    assert.deepEqual(await evaluate(`window.__seen`), [], 'a rebuild that cleared the need never shows Rebuild again, not even briefly');
    assert.equal(await evaluate(shown), false);
    assert.deepEqual(await evaluate(working), [], 'nor its label');

    const update = `(() => { const b = document.querySelector('[data-status-item="update"]'); return !!b && !b.hidden; })()`;
    // The panel last found new core commits; its checks here cannot reach the remote, so it keeps that knowledge.
    server.panel.remoteUpdates.status = { available: true, core: { available: true, branch: 'main', tip: 'a'.repeat(40), checkedMs: Date.now() }, workspace: null };
    await evaluate(`document.xrbStatusBar.refresh()`);
    await until(update, 'Update shows for new core commits');
    const updatePlace = await evaluate(`Math.round(document.querySelector('[data-status-item="update"]').getBoundingClientRect().right)`);
    finish = held('update', 'Update');
    await until(`!${update}`, 'Update hides as soon as its job starts');
    assert.deepEqual(await evaluate(working), ['Updating', true, updatePlace], 'Updating and its spinner stand where Update was');
    await finish();
    await until(update, 'Update returns when its job ends and the commits are still new');
    assert.deepEqual(await evaluate(working), [], 'the label goes when the Update ends');
  });
});
