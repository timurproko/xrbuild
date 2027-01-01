import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '@xr-build/desktop-package/testing';
import type { JobContext } from '../src/jobs.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

test('the package dialog keeps its pipeline (X/4) through the archive, names the current activity with its count and reads Cancelled after a Cancel', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'package-progress-browser' });
  const project = path.join(workspace, 'projects/Apps/progress');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Progress', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Progress</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  // The build job is the panel's own job runner, fed the lines a real Station build writes, one step at a time.
  let context!: JobContext, finish!: () => void, failWith = '';
  const started = new Promise<void>(resolve => {
    server.panel.jobs.start('package', null, 'build and package (Station): progress 0.1.1', async ctx => {
      context = ctx; resolve();
      await new Promise<void>(done => { finish = done; });
      if (failWith) throw new Error(failWith);
    });
  });
  await started;
  const job = server.panel.jobs.list().find(item => item.kind === 'package')!;
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        const originalFetch = window.fetch;
        window.fetch = async (...args) => String(args[0]).endsWith('/package') && args[1]?.method === 'POST'
          ? new Response(JSON.stringify(window.__packageJob ?? ${JSON.stringify({ id: job.id, instance: job.instance, kind: 'package', state: 'running', title: job.title })}), { status: 202, headers: { 'content-type': 'application/json' } })
          : originalFetch(...args);
      ` });
      const until = async (expression: string, message: string) => {
        for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); }
        assert.fail(`${message}: ${await evaluate(`document.querySelector('#job-progress-title')?.textContent + ' | ' + document.querySelector('#job-progress-message')?.textContent`)}`);
      };
      const shows = (title: string, message: string) => until(`document.querySelector('#job-progress-title')?.textContent === ${JSON.stringify(title)} && document.querySelector('#job-progress-message')?.textContent === ${JSON.stringify(message)}`, `${title} / ${message}`);
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Progress').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`!!document.querySelector('#act-package') && !document.querySelector('#act-package').disabled`, 'Build is offered');
      await evaluate(`document.querySelector('#act-package').click()`);
      await until(`document.querySelector('#job-progress')?.open`, 'Build opens the dialog');

      // The page opens its event stream only after its first reads, and Build is offered before then. Its job came
      // from the jobs read, so a line sent before the stream connects never reaches the page.
      for (let i = 0; i < 100 && !server.hub.size; i++) await sleep(100);
      assert.ok(server.hub.size > 0, 'the page listens for panel events');
      context.line('pipeline: resolve');
      // Asked for: the running title reads Building, like Starting and Updating, with the step count after it.
      await shows('Building (1/4)', 'Resolving the package inputs…');
      context.line('pipeline: stage'); context.line('closure: 22,900 files, 3,962,403,737 bytes to copy');
      await shows('Building (2/4)', 'Staging files…');
      context.line('stage: copying [12,400/22,900]  37.4%  1,482 MB  52 MB/s  ~48 s left  runtime/hand-mesh/torch_cpu.dll');
      // The description names the activity; its count shows once, in the log.
      await shows('Building (2/4)', 'Staging files…');
      context.line('stage: copying done: 22,900 files, 3,779 MB in 230 s');
      // Between counted activities the description names the step that runs then, not the stage's generic text.
      await shows('Building (2/4)', 'Checking prerequisites and plugins…');
      // The log lists the copy under one header line, its progress line without the phase prefix; the stored log keeps it.
      const staged = String(await evaluate(`document.querySelector('#job-progress-output').textContent`)).split('\n');
      assert.deepEqual(staged.slice(staged.indexOf('stage: copying') - 1, staged.indexOf('stage: copying') + 2), ['', 'stage: copying', '[12,400/22,900]  37.4%  1,482 MB  52 MB/s  ~48 s left  runtime/hand-mesh/torch_cpu.dll']);
      assert.ok(server.panel.jobs.list().find(item => item.id === job.id)!.lines.includes('stage: copying [12,400/22,900]  37.4%  1,482 MB  52 MB/s  ~48 s left  runtime/hand-mesh/torch_cpu.dll'));
      context.line('pipeline: target station');
      // Two lines per archive entry, far more than the last twenty lines and the job's line limit.
      for (let i = 1; i <= 2100; i++) { context.line(`[${i}/22186]  ${(i / 221.86).toFixed(1)}%  ${i} MB  26 MB/s  ~120 s left  files/${i}`); context.line(''); }
      await shows('Building (4/4)', 'Writing the archive…');
      // The dialog's log keeps the latest entry of each whole percent (0 % to 9 % here) and none of the blank lines.
      const output = `document.querySelector('#job-progress-output').textContent`;
      await until(`${output}.includes('[2100/22186]')`, 'the latest entry reaches the log');
      const log = String(await evaluate(output)).split('\n');
      const entries = log.filter(line => /^\[\d+\/22186\]/.test(line));
      // The latest entry of each whole percent: the last n of 1..2100 with floor(n * 100 / 22186) equal to that percent.
      const latest = Array.from({ length: 2100 }, (_, i) => i + 1).filter(n => n === 2100 || Math.floor((n + 1) * 100 / 22186) > Math.floor(n * 100 / 22186));
      assert.deepEqual(entries.map(line => Number(/^\[(\d+)\//.exec(line)![1])), latest);
      assert.equal(latest.length, 10);
      assert.equal(log.filter(line => line === 'target: writing the archive').length, 1, 'the entries sit under one header');
      const after = log.slice(log.indexOf('target: writing the archive'));
      assert.equal(after.filter(line => !line.trim()).length, 0, 'no blank lines between the entries');
      // A failure: the description is its short summary, the log keeps the whole error on its FAILED line.
      failWith = "could not create package archive: Exception calling \"CreateEntryFromFile\" with \"4\" argument(s): \"The process cannot access the file because it is being used by another process.\"";
      finish();
      await shows('Package build failed', 'Could not create package archive');
      await until(`${output}.includes(${JSON.stringify(`FAILED: ${failWith}`)})`, 'the full error stays in the log');
      assert.equal(await evaluate(`document.querySelector('#job-progress-message').textContent.includes('…')`), false, 'no ellipsis');
      // Asked for: a build its Cancel stopped reads Cancelled, never a success, and says how to start it again.
      const stopped = server.panel.jobs.start('package', null, 'build and package (Station): progress 0.1.1', ctx => new Promise<never>((_, reject) => ctx.signal!.addEventListener('abort', () => reject(new Error('stopped')), { once: true })));
      await evaluate(`document.querySelector('#job-progress').close(); window.__packageJob = ${JSON.stringify({ id: stopped.id, instance: stopped.instance, kind: 'package', state: 'running', title: stopped.title })}; document.querySelector('#act-package').click()`);
      await until(`document.querySelector('#job-progress')?.open && !document.querySelector('#job-progress-cancel').disabled`, 'the running build offers Cancel');
      await evaluate(`document.querySelector('#job-progress-cancel').click()`);
      await shows('Cancelled', 'Stopped. Build again when ready.');
      assert.equal(server.panel.jobs.list().find(item => item.id === stopped.id)!.state, 'cancelled');
    });
  } finally { finish?.(); await server.close(); }
});
