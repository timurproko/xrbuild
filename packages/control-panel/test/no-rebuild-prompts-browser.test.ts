import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep, EVENTS_OPEN } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { fixture as updateFixture } from './helpers/update-fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

async function pendingPanel(t: Parameters<typeof temporaryDirectory>[0], repos?: { repo: string; workspace: string }) {
  const repo = repos?.repo ?? path.resolve(import.meta.dirname, '../../..');
  const workspace = repos?.workspace ?? await temporaryDirectory(t, { prefix: 'no-rebuild-prompts' });
  const project = path.join(workspace, 'projects/Apps/pending');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Pending', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Pending</title>');
  const port = await freePort();
  const server = createServer({ askOrigin: repos !== undefined, repo, workspace, port });
  onTeardown(t, () => server.close());
  server.panel.packagers = { found: [], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  return server;
}

// Automatic rebuilds ask for nothing (XR2-693), but an independently available Update can still appear.
test('pending plugin services show no Rebuild prompts while Update is available', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { core, workspace } = await updateFixture(t);
  await core.publish();
  const server = await pendingPanel(t, { repo: core.checkout, workspace: workspace.checkout });
  const panel = server.panel as unknown as { servicesPending: boolean; servicesProblem: string | null };
  Object.assign(panel, { servicesPending: true, servicesProblem: 'Plugin discovery unavailable: plugins/sample-input/xrb-plugin.json is not valid JSON' });
  const host = await fetch(new URL('/api/host', server.url)).then(r => r.json());
  assert.equal(host.componentsNeedRebuild, true, 'the panel still reports that components are out of date');
  await withBrowser(async ({ navigate, evaluate }) => {
    const build = `document.querySelector('[data-surface="build"]')`;
    const buildSelected = `${build}?.getAttribute('aria-selected') === 'true'`;
    const update = `document.querySelector('.ds-status-bar [data-status-item="update"]:not([hidden])')`;
    await navigate(server.url, `!!${build} && !!${update}`);
    await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Pending').click()`);
    await evaluate(`${build}.click()`);
    for (let i = 0; i < 100 && !await evaluate(buildSelected); i++) await sleep(100);
    const shown = await evaluate(`({
      buildSelected: ${buildSelected},
      update: ${update}?.textContent.trim(),
      rebuildItem: !!document.querySelector('[data-status-item="rebuild"]'),
      rebuildToast: !!document.querySelector('[data-toast-id="components-rebuild"]'),
      rebuildLock: /rebuild/i.test(document.querySelector('[data-services-wait]')?.dataset.tooltip ?? '') ||
        /Locked until rebuild/i.test(document.querySelector('#detail').innerText),
      openDialog: !!document.querySelector('dialog[open]'),
    })`);
    assert.deepEqual(shown, { buildSelected: true, update: 'Update', rebuildItem: false, rebuildToast: false, rebuildLock: false, openDialog: false });
    t.diagnostic(`Components need a rebuild; Apps > Pending > Build shows ${JSON.stringify(shown)}`);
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

test('background input churn has no notice; real failures only offer Open logs and close', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await pendingPanel(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(70); } assert.fail(message); };
    const notice = `document.querySelector('[data-toast-id^="background-failed-"]')`;
    const retired = `document.querySelector('[data-status-item="build-failed"]')`;
    const state = (id: number) => `document.xrbConsole?.jobs.get(${id})?.state`;
    await navigate(server.url, `!!document.xrbConsole`);
    assert.equal(await evaluate(`!!${retired}`), false, 'even the idle markup has no failure item');
    const { JobIssue } = await import('../src/jobs.ts');
    const start = (body: Parameters<typeof server.panel.jobs.start>[3]) => server.panel.jobs.start('host-rebuild', null, 'Background: application components', body, null, null, null, { background: true });
    const changed = start(async () => { throw new JobIssue('Embedded inputs changed during operation; retry', 'inputs-changed'); });
    await until(`${state(changed.id)}==='cancelled'`, 'the superseded job ends without a failure');
    assert.deepEqual(await evaluate(`[!!${notice}, !!${retired}]`), [false, false]);
    const detail = 'src/scene.ts: error TS1005: Missing semicolon';
    const fail = (line: string) => start(async ctx => { ctx.line(line); throw new Error('Compiler exited with status 1'); });
    const failed = fail(detail);
    await until(`!!${notice}`, 'one toast announces the real failure');
    assert.equal(await evaluate(`document.querySelectorAll('[data-toast-id^="background-failed-"]').length`), 1);
    assert.equal(await evaluate(`!!${retired}`), false);
    assert.deepEqual(await evaluate(`[...${notice}.querySelectorAll('button')].map(b=>b.getAttribute('aria-label')||b.textContent.trim())`), ['Open logs', 'Dismiss']);
    assert.equal(await evaluate(`!!${notice}.querySelector('.ds-toast-action.small:not(.primary)')`), true);
    if (process.env.XRB_BACKGROUND_PROOF && process.env.XRB_TEST_ROOT) {
      await sleep(250); // Capture the settled toast, not its entrance animation.
      const png = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, `${process.env.XRB_BACKGROUND_PROOF}.png`), Buffer.from(png.data, 'base64'));
    }
    await evaluate(`${notice}.querySelector('.ds-toast-action').click()`);
    await until(`!!document.querySelector('.ds-console:not([hidden])') && document.querySelector('.ds-console').textContent.includes(${JSON.stringify(detail)})`, 'Open logs opens the failed job and its complete diagnostic');
    await until(`!${notice}`, 'the action closes the toast');
    const repeated = fail(detail);
    await until(`${state(repeated.id)}==='failed'`, 'the retry is still a failed job');
    assert.deepEqual(await evaluate(`[!!${notice}, !!${retired}, ${state(failed.id)}]`), [false, false, 'failed']);
    const distinct = fail('src/scene.ts: error TS2304: Symbol not found');
    await until(`!!document.querySelector('[data-toast-id="background-failed-${distinct.id}"]')`, 'a different compile diagnostic is reported');
    await evaluate(`${notice}.querySelector('[aria-label="Dismiss"]').click()`);
    await until(`!${notice}`, 'X closes the notice');
    assert.equal(await evaluate(`${state(distinct.id)}`), 'failed');
  });
});

// Suspected defect: a tool page opens its event stream without waiting for its jobs read, and a stream that opens first
// gets every job from the panel, finished ones included. A page reloaded after a background failure must not announce it
// again. The reloaded page holds its jobs read until the stream's catch-up has arrived, so the replay wins.
test('a tool page reloaded after a background failure does not announce it again when its stream replays the jobs first', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const server = await pendingPanel(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expression: string, message: string) => { for (let i = 0; i < 250; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(message); };
    const notice = `document.querySelector('[data-toast-id^="background-failed-"]')`;
    const page = new URL('/calibration/', server.url).href;
    await navigate(page, `${EVENTS_OPEN} && !!document.xrbConsole.jobsRevision`);
    const failed = server.panel.jobs.start('host-rebuild', null, 'Background: application components', async ctx => {
      ctx.line('src/scene.ts: error TS1005: Missing semicolon'); throw new Error('Compiler exited with status 1');
    }, null, null, null, { background: true });
    await server.panel.jobs.wait(failed);
    await until(`!!document.querySelector('[data-toast-id="background-failed-${failed.id}"]')`, 'the page that watches the failure announces it');
    // The events route writes a connecting page's catch-up before the Debug test hold (server.ts).
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      const request = window.fetch, Source = window.EventSource;
      let caughtUp; const replayed = new Promise(resolve => { caughtUp = resolve; });
      window.replayedJobs = [];
      window.EventSource = class extends Source {
        constructor(url, init) {
          super(url, init);
          const listening = new AbortController();
          this.addEventListener('job', event => { window.replayedJobs.push(JSON.parse(event.data)); }, { signal: listening.signal });
          this.addEventListener('debug-test-hold', () => { listening.abort(); caughtUp(); }, { once: true });
        }
      };
      window.fetch = (url, init) => new URL(url, location.href).pathname === '/api/jobs' ? replayed.then(() => request(url, init)) : request(url, init);
    }` });
    await navigate(page, `!!document.xrbConsole?.jobsRevision`);
    assert.deepEqual(await evaluate(`window.replayedJobs.filter(job => job.background).map(job => [job.id, job.state])`),
      [[failed.id, 'failed']], 'the stream replays the failure before the jobs read answers');
    assert.equal(await evaluate(`!!${notice}`), false, 'the reloaded page does not announce the failure again');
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
    const chip = `[...document.querySelectorAll('.ds-status-bar [data-status-item]:not([hidden])')].map(b=>b.dataset.statusItem).join()`;
    const until = async (condition: string, label: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(50); }
      assert.fail(label);
    };
    const ready = `document.xrbConsole?.events?.readyState===1`;
    const page = new URL('/calibration/', server.url).href;
    await navigate(page, '!!document.xrbConsole', { loading: true });
    await until('!!window.captureJobsSnapshot', 'the jobs read is waiting to take a snapshot');
    await until(ready, 'the job event stream is open');
    // Put the known Update offer in place before testing the held jobs GET, independently of page-start poll timing.
    await evaluate(`document.xrbStatusBar.set('update', {needed:true,reason:'New commits on core'})`);
    assert.equal(await evaluate(chip), 'update');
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
 * While a rebuild or an Update runs, the owner asked for its text and spinner in the bar, as a restart shows Restarting,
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
