// The Apps page reads its jobs first and opens its event stream about a second later, and a dropped stream reconnects
// later still. A job line, stage change or end sent in between reached no page: the package dialog kept the old stage
// and log, and a job that ended looked running. Opened or reopened at that moment, the page must still show them.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { packager } from '@xr-build/desktop-package/testing';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import type { JobContext } from '../src/jobs.ts';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('the package dialog shows a line, stage and end its job sent before the Apps page opened or reopened its event stream', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'job-events-browser' });
  const project = path.join(workspace, 'projects/Apps/progress');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Progress', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Progress</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  onTeardown(t, () => server.close());
  server.panel.packagers = { found: [{ dir: repo, packager }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  // Each job event the panel sent, with how many pages were connected to receive it.
  const sent: Array<[string, number]> = [];
  const send = server.hub.send.bind(server.hub);
  server.hub.send = (type, data) => { if (type === 'job' || type === 'job-line') sent.push([type, server.hub.size]); send(type, data); };
  let context!: JobContext, finish!: () => void;
  const failure = "could not create package archive: Exception calling \"CreateEntryFromFile\" with \"4\" argument(s): \"The process cannot access the file because it is being used by another process.\"";
  await new Promise<void>(resolve => {
    server.panel.jobs.start('package', null, 'build and package (Station): progress 0.1.1', async ctx => {
      context = ctx; resolve();
      await new Promise<void>(done => { finish = done; });
      throw new Error(failure);
    });
  });
  const job = server.panel.jobs.list().find(item => item.kind === 'package')!;
  try {
    await withBrowser(async ({ navigate, evaluate, send: cdp, on }) => {
      await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
        const originalFetch = window.fetch;
        window.fetch = async (...args) => String(args[0]).endsWith('/package') && args[1]?.method === 'POST'
          ? new Response(JSON.stringify(${JSON.stringify({ id: job.id, instance: job.instance, kind: 'package', state: 'running', title: job.title })}), { status: 202, headers: { 'content-type': 'application/json' } })
          : originalFetch(...args);
      ` });
      const until = async (expression: string, message: string) => {
        for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); }
        assert.fail(`${message}: ${await evaluate(`document.querySelector('#job-progress-title')?.textContent + ' | ' + document.querySelector('#job-progress-message')?.textContent + ' | ' + document.querySelector('#job-progress-output')?.textContent`)}`);
      };
      const shows = (title: string, message: string) => until(`document.querySelector('#job-progress-title')?.textContent === ${JSON.stringify(title)} && document.querySelector('#job-progress-message')?.textContent === ${JSON.stringify(message)}`, `${title} / ${message}`);
      const output = `document.querySelector('#job-progress-output').textContent`;
      // Every request for the page's event stream waits in the browser until the test lets it through.
      const streams: Array<{ requestId: string }> = [];
      const unsubscribe = on<{ requestId: string }>('Fetch.requestPaused', event => { streams.push(event); });
      const streamRequests = async (count: number, what: string) => {
        for (let i = 0; i < 150 && streams.length < count; i++) await sleep(100);
        assert.equal(streams.length, count, what);
      };
      try {
        await cdp('Fetch.enable', { patterns: [{ urlPattern: `${server.url}api/events*`, requestStage: 'Request' }] });
        await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
        await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Progress').click()`);
        await evaluate(`document.querySelector('[data-surface="build"]').click()`);
        await until(`!!document.querySelector('#act-package') && !document.querySelector('#act-package').disabled`, 'Build is offered');
        await evaluate(`document.querySelector('#act-package').click()`);
        await until(`document.querySelector('#job-progress')?.open`, 'Build opens the dialog');
        await streamRequests(1, 'the page asked for its event stream');

        context.line('pipeline: resolve');
        context.line('pipeline: stage');
        context.line('closure: 22,900 files, 3,962,403,737 bytes to copy');
        assert.ok(sent.length > 0 && sent.every(([, pages]) => pages === 0), `the lines and stage changes reached no page: ${JSON.stringify(sent)}`);
        await shows('Building', 'Preparing the package…');
        await cdp('Fetch.continueRequest', { requestId: streams[0]!.requestId });
        await shows('Building (2/4)', 'Staging files…');
        await until(`${output}.includes('closure: 22,900 files, 3,962,403,737 bytes to copy')`, 'the line sent before the stream opened is in the log');

        // The stream drops; the job fails before the page's reconnection reaches the panel.
        sent.length = 0;
        server.hub.closeAll();
        await streamRequests(2, 'the page reconnected its event stream');
        finish();
        await server.panel.jobs.wait(server.panel.jobs.get(job.id)!);
        assert.ok(sent.length > 0 && sent.every(([, pages]) => pages === 0), `the failure reached no page: ${JSON.stringify(sent)}`);
        await cdp('Fetch.continueRequest', { requestId: streams[1]!.requestId });
        await shows('Package build failed', 'Could not create package archive');
        await until(`${output}.includes(${JSON.stringify(`FAILED: ${failure}`)})`, 'the failure sent while the stream was down is in the log');
      } finally { unsubscribe(); await cdp('Fetch.disable'); }
    });
  } finally { finish?.(); }
});
