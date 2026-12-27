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

/*
 * XR2-693 part 3: the captain asked not to be bothered with labels and modals while XR Build rebuilds by itself.
 * Real panel and page; only the job a Run starts is stood in for, because a real preparation needs a desktop toolchain.
 */
async function pendingPanel(t: Parameters<typeof temporaryDirectory>[0]) {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'no-rebuild-prompts' });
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
  return server;
}

test('pending plugin services show no Rebuild item, no Rebuild needed toast and no locked Build', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await pendingPanel(t);
  const panel = server.panel as unknown as { servicesPending: boolean; servicesProblem: string | null };
  Object.assign(panel, { servicesPending: true, servicesProblem: 'Plugin discovery unavailable: plugins/sample-input/xrb-plugin.json is not valid JSON' });
  const host = await fetch(new URL('/api/host', server.url)).then(r => r.json());
  assert.equal(host.componentsNeedRebuild, true, 'the panel still reports that components are out of date');
  await withBrowser(async ({ navigate, evaluate }) => {
    await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
    await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Pending').click()`);
    await evaluate(`document.querySelector('[data-surface="build"]').click()`);
    await sleep(1500);
    assert.deepEqual(await evaluate(`({
      item: !!document.querySelector('[data-status-item="rebuild"]'),
      toast: !!document.querySelector('[data-toast-id="components-rebuild"]'),
      wait: /rebuild/i.test(document.querySelector('[data-services-wait]')?.dataset.tooltip ?? ''),
      dialog: !!document.querySelector('dialog[open]'),
      visible: [...document.querySelectorAll('.ds-status-bar [data-status-item]')].filter(b => !b.hidden).map(b => b.dataset.statusItem),
    })`), { item: false, toast: false, wait: false, dialog: false, visible: [] });
  });
});

test('Run over out-of-date components names its step in the header and opens no dialog until it fails', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await pendingPanel(t);
  await withBrowser(async ({ send, navigate, evaluate }) => {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const realFetch = window.fetch;
      window.__prep = { state: 'running', lines: ['Rebuild: compile the host'] };
      const job = () => ({ id: 9001, kind: 'run', projectId: 'Apps/pending', title: 'Run Pending', ...window.__prep });
      window.fetch = async (url, init) => {
        const route = new URL(url, location.href).pathname;
        if (route.endsWith('/run') && init?.method === 'POST') return Response.json(job(), { status: 202 });
        if (route === '/api/jobs') { const real = await (await realFetch(url, init)).json(); return Response.json({ ...real, jobs: [...(real.jobs ?? []), job()] }); }
        return realFetch(url, init);
      };
    }` });
    const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(`${message}: ${await evaluate(`document.querySelector('#run-state')?.textContent`)}`); };
    await navigate(server.url, `!!document.querySelector('#run-dock .ds-run-button')`);
    await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Pending').click()`);
    await sleep(500);
    await evaluate(`document.querySelector('#run-dock .ds-run-button').click()`);
    await until(`document.querySelector('#run-state')?.textContent === 'Compiling'`, 'the header names the preparation step');
    assert.equal(await evaluate(`!!document.querySelector('dialog[open]')`), false, 'no dialog opens for the preparation');
    await evaluate(`window.__prep = { state: 'failed', error: 'compile failed', lines: ['Rebuild: compile the host', 'error: compile failed'] }`);
    await until(`!!document.querySelector('dialog[open]')`, 'the dialog opens with the failure');
    assert.match(await evaluate(`document.querySelector('dialog[open]').textContent`), /Compile failed/);
  });
});

test('a typed background build failure shows plain copy, keeps the full log and offers retry', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await pendingPanel(t);
  let retries = 0;
  (server.panel as unknown as { retryBackgroundRebuild: () => boolean }).retryBackgroundRebuild = () => { retries++; return true; };
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(message); };
    await navigate(server.url, `!!document.querySelector('.ds-status-bar')`);
    assert.equal(await evaluate(`[...document.querySelectorAll('.ds-status-bar [data-status-item]')].some(b => !b.hidden)`), false, 'a quiet bar before any failure');
    const { JobIssue } = await import('../src/jobs.ts');
    const detail = 'Embedded inputs changed during operation; retry';
    const failed = server.panel.jobs.start('web-build', 'Apps/pending', 'Background: build Pending', async () => { throw new JobIssue(detail, 'inputs-changed'); }, null, null, null, { background: true });
    await server.panel.jobs.wait(failed).catch(() => undefined);
    await until(`!!document.querySelector('[data-toast-id="background-failed"]')`, 'one toast announces the failure ' + await evaluate(`JSON.stringify([...(document.xrbConsole?.jobs?.values?.() ?? [])].map(j => [j.id, j.state, j.background, j.title])) + document.querySelector('.ds-toast-region, [data-toast-region]')?.innerHTML`));
    assert.equal(await evaluate(`document.querySelectorAll('[data-toast-id="background-failed"]').length`), 1);
    const notice = `document.querySelector('[data-toast-id="background-failed"]')`;
    assert.match(await evaluate(`${notice}.textContent`), /Files changed while building, so try again\..*Show log/s);
    assert.equal(await evaluate(`!!${notice}.querySelector('.ds-toast-action.small:not(.primary)')`),true);
    assert.equal(failed.failureCode,'inputs-changed');
    assert.ok(failed.lines.some(line=>line.includes(detail)));
    if(process.env.XRB_TEST_ROOT){const png=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile(path.join(process.env.XRB_TEST_ROOT,'133-after-build-toast.png'),Buffer.from(png.data,'base64'));}
    await evaluate(`${notice}.querySelector('.ds-toast-action').click()`);
    await until(`!!document.querySelector('.ds-console:not([hidden])') && document.querySelector('.ds-console').textContent.includes(${JSON.stringify(detail)})`, 'Show log opens the complete diagnostic');
    await until(`(() => { const b = document.querySelector('[data-status-item="build-failed"]'); return !!b && !b.hidden && b.textContent.trim() === 'Build failed'; })()`, 'the status bar shows Build failed');
    await evaluate(`document.querySelector('[data-status-item="build-failed"]').click()`);
    await until(`document.querySelector('[data-status-item="build-failed"]').hidden`, 'a click hides the item');
    for (let i = 0; i < 50 && !retries; i++) await sleep(100);
    assert.equal(retries, 1, 'a click asked the panel to build again');
  });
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
    const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(message); };
    // The label's text, with its spinner, and its right edge; empty while it is hidden.
    const working = `(() => { const l = document.querySelector('[data-status-working]'); return l && !l.hidden ? [l.textContent.trim(), !!l.querySelector('.ds-status-reloading-spinner'), Math.round(l.getBoundingClientRect().right)] : []; })()`;
    await navigate(server.url, `!!document.querySelector('.ds-status-bar')`);
    assert.equal(await evaluate(`!!document.querySelector('[data-status-item="rebuild"]')`), false, 'the bar has no Rebuild item');
    assert.deepEqual(await evaluate(working), [], 'no label while nothing runs');

    // A full Rebuild the person started keeps its label.
    let finish = held('host-rebuild', 'Rebuild');
    await until(`${working}.length === 3`.replace('${working}', working), 'Rebuilding shows while the rebuild runs');
    assert.deepEqual((await evaluate(working)).slice(0, 2), ['Rebuilding', true]);
    await finish();
    await until(`${working}.length === 0`.replace('${working}', working), 'the label goes when the rebuild ends');
    assert.equal(await evaluate(`!!document.querySelector('[data-status-item="rebuild"]')`), false, 'and no Rebuild item returns');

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
