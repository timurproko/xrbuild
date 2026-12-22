// The Apps page opens its event stream only after its first reads. A publication status refresh its project read
// started can end, and be announced to no page, before the stream connects; the page then showed the old status until
// some other event. Opened at that moment, the page must still show the refreshed status once it connects.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('a publication status announced before the Apps page connects its event stream reaches the page', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'publication-connect' });
  const project = path.join(workspace, 'projects/Apps/sample');
  const manifest = { name: 'Sample', kind: 'app', entry: 'dist', target: 'webxr',
    publication: { enabled: true, publisher: 'fixture', id: '77777777-7777-4777-8777-777777777777', slug: 'sample' } };
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify(manifest));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Sample</title>');
  const reserve = http.createServer();
  await new Promise<void>(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = (reserve.address() as { port: number }).port;
  await new Promise<void>(resolve => reserve.close(() => resolve()));
  const server = createServer({ repo, workspace, port });
  onTeardown(t, () => server.close());

  const url = 'https://example.test/apps/sample/', publishedMs = Date.now() - 60_000;
  let published = false, held: Promise<void> | null = null, heldReads = 0;
  server.panel.publishers = { found: [{ dir: workspace, publisher: {
    name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => {
      if (held) { heldReads++; await held; }
      return published ? { state: 'published', selectedUrl: url, deployedUrl: url, deployedSlug: 'sample', publishedMs } : { state: 'unpublished', selectedUrl: url };
    },
    publish: async () => ({}), unpublish: async () => ({}),
  } }], problems: [] } as any;
  // Each announcement, with how many pages were connected to receive it.
  const announced: number[] = [];
  const send = server.hub.send.bind(server.hub);
  server.hub.send = (type, data) => { if (type === 'publication-status') announced.push(server.hub.size); send(type, data); };
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));

  // The panel holds the unpublished status (read once plugin discovery settled, so later reads refresh it); the app is
  // then published elsewhere, and the next read refreshes it.
  server.panel.awaitPublicationStatus = true;
  const first = await (await fetch(`${server.url}api/projects?afterDiscovery=1`)).json() as { projects: Array<{ id: string; publication: { status: { state: string } | null } }> };
  assert.equal(first.projects.find(p => p.id === 'sample')?.publication.status?.state, 'unpublished');
  server.panel.awaitPublicationStatus = false;
  server.panel.publicationStatusMaxAgeMs = 0;
  published = true;
  let release!: () => void;
  held = new Promise<void>(resolve => { release = resolve; });

  await withBrowser(async ({ evaluate, navigate, send: cdp, on }) => {
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.view', 'projects'); localStorage.setItem('panel.selected', 'sample');` });
    const until = async (expression: string, what: string) => {
      for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); }
      assert.fail(`${what}\n${await evaluate(`document.querySelector('#detail')?.innerText`)}`);
    };
    const liveRows = `[...document.querySelectorAll('#publication-live-list .item .title')].map(title => title.textContent.trim())`;
    // The page's event stream waits in the browser, so its first reads end before it connects.
    let stream: { requestId: string } | undefined;
    const unsubscribe = on<NonNullable<typeof stream>>('Fetch.requestPaused', event => { stream ??= event; });
    try {
      await cdp('Fetch.enable', { patterns: [{ urlPattern: `${server.url}api/events*`, requestStage: 'Request' }] });
      await navigate(server.url, `!!document.querySelector('body[data-panel-loaded] [data-id="sample"][aria-current="true"]')`);
      await until(`(document.querySelector('[data-surface="publish"]')?.click(), document.querySelector('[data-surface="publish"]')?.getAttribute('aria-selected') === 'true')`, 'the Publish tab is shown');
      for (let i = 0; i < 100 && !stream; i++) await sleep(100);
      assert.ok(stream, 'the page asked for its event stream');
      assert.ok(heldReads > 0, 'the page\'s project read started a status refresh');
      assert.deepEqual(await evaluate(liveRows), [], 'the first read answered the unpublished status');

      release();
      for (let i = 0; i < 100 && !announced.length; i++) await sleep(50);
      assert.deepEqual(announced, [0], 'the published status was announced while no page was connected');

      await cdp('Fetch.continueRequest', { requestId: stream.requestId });
    } finally { unsubscribe(); await cdp('Fetch.disable'); }
    await until(`${liveRows}.length === 1`, 'the Live list shows the published app without a reload');
    assert.equal(await evaluate(`document.querySelector('#publication-live-list .publication-live-link').href`), url);
  });
});
