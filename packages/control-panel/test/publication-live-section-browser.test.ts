import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

type State = 'published' | 'unpublished' | 'failed';

// The Publish tab's Live list: one row per publisher where the app is published now, whatever the form selects. A row
// names the publisher and how long ago it was published, links the address (new tab, keyboard, tooltip) and says
// whether it is served, with the reason when it is not. No list when the app is published nowhere; no address in the
// project header on any tab.
test('the Publish tab lists every publisher where the app is live, in place of the header address', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async () => {
  const root = path.resolve(import.meta.dirname, '../../..'), artifacts = path.join(root, '.artifacts');
  await fs.mkdir(artifacts, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(artifacts, 'publication-live-section-'));
  const project = path.join(workspace, 'projects/Apps/sample');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  const manifest = { name: 'Sample', kind: 'app', entry: 'dist', target: 'webxr',
    publication: { enabled: true, publisher: 'alpha', id: '66666666-6666-4666-8666-666666666666', slug: 'sample' } };
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify(manifest));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Sample</title>');
  const reserve = http.createServer();
  await new Promise<void>(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = (reserve.address() as { port: number }).port;
  await new Promise<void>(resolve => reserve.close(() => resolve()));
  const panel = createServer({ repo: root, workspace, port });
  panel.panel.awaitPublicationStatus = true;
  panel.panel.publicationStatusMaxAgeMs = 0;
  const states: Record<string, State> = { alpha: 'published', beta: 'failed', gamma: 'unpublished' };
  const urls: Record<string, string> = { alpha: 'https://alpha.example.test/apps/sample/', beta: 'https://beta.example.test/apps/sample/', gamma: 'https://gamma.example.test/apps/sample/' };
  const publishedMs = Date.now() - 2 * 3600_000;
  const publisher = (name: string) => ({ dir: workspace, publisher: {
    name, origin: new URL(urls[name]).origin, routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: states[name], selectedUrl: urls[name], deployedSlug: 'sample',
      ...(states[name] !== 'unpublished' ? { deployedUrl: urls[name], publishedMs } : {}),
      ...(states[name] === 'failed' ? { error: 'The host did not answer' } : {}) }),
    publish: async () => ({}), unpublish: async () => ({}),
  } });
  panel.panel.publishers = { found: [publisher('alpha'), publisher('beta'), publisher('gamma')], problems: [] } as any;
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ evaluate, navigate }) => {
      const until = async (expression: string, what = expression) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(what + '\n' + await evaluate(`document.querySelector('#detail').innerText`)); };
      const show = async (surface: 'display' | 'publish') => {
        await navigate(panel.url, `!!document.querySelector('[data-id="sample"]') && !document.body.classList.contains('workspace-pending')`);
        await evaluate(`document.querySelector('[data-id="sample"]').click()`);
        await until(`document.querySelector('[data-id="sample"]')?.getAttribute('aria-current') === 'true'`, 'the sample app is selected');
        await evaluate(`document.querySelector('[data-surface="${surface}"]').click()`);
        await until(`document.querySelector('[data-surface="${surface}"]')?.getAttribute('aria-selected') === 'true'`, `the ${surface} tab is shown`);
      };
      const rows = () => evaluate(`[...document.querySelectorAll('#publication-live-list .item')].map(row => { const a = row.querySelector('.publication-live-link'), state = row.querySelector('.publication-live-state');
        return { title: row.querySelector('.title').textContent.trim(), href: a.href, target: a.target, rel: a.rel, tooltip: a.dataset.tooltip ?? '', tab: a.tabIndex,
          served: !!state.querySelector('.xrb-status-dot.ok'), state: state.textContent.trim(), reason: state.dataset.tooltip ?? '', stateTab: state.tabIndex }; })`) as Promise<any[]>;
      // Every address on the page sits in the Live list: the header shows none.
      const strayAddresses = () => evaluate(`[...document.querySelectorAll('a[href]')].filter(a => /(alpha|beta|gamma)\\.example\\.test/.test(a.href) && !a.closest('#publication-live-list')).length`);

      // Two publishers live at once, one served and one not; the form selects the served one.
      await show('publish');
      await until(`document.querySelectorAll('#publication-live-list .item').length === 2`, 'both live publishers are listed');
      assert.equal(await evaluate(`document.querySelector('#publication-live-title').textContent.replace(/\\s+/g, ' ').trim()`), 'Live 2', 'the heading is Live with its count');
      const first = await rows();
      assert.deepEqual(first.map(r => [r.href, r.target, r.rel, r.served, r.state]), [
        [urls.alpha, '_blank', 'noopener', true, 'Served'],
        [urls.beta, '_blank', 'noopener', false, 'Not served'],
      ], 'the selected publisher first, then the other; the unpublished one is not listed');
      assert.match(first[0].title, /alpha.*· 2 h(ours?)? ago|alpha.*· 2h ago/i, `the row names the publisher and its age (${first[0].title})`);
      assert.ok(first.every(r => r.tab === 0 && /^Open .+ in a new tab$/.test(r.tooltip)), 'each address is keyboard reachable with a tooltip');
      assert.equal(first[1].reason, 'The host did not answer', 'a row that is not served gives the reason as its tooltip');
      assert.equal(first[1].stateTab, 0, 'and the reason is reachable with the keyboard');
      await evaluate(`document.querySelector('#publication-live-list .publication-live-link').focus()`);
      assert.equal(await evaluate(`document.activeElement?.classList.contains('publication-live-link')`), true, 'the address takes keyboard focus');
      assert.equal(await strayAddresses(), 0, 'no address in the header on Publish');

      // The form on the other publisher: the same list, in the same place.
      await evaluate(`document.querySelector('[name="publication.publisher"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
      await until(`[...document.querySelectorAll('.dropdown-list [role="option"]')].some(o => /beta/i.test(o.textContent))`, 'the beta option is listed');
      await evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => /beta/i.test(o.textContent)).click()`);
      await until(`document.querySelector('[name="publication.publisher"]').value === 'beta'`, 'beta is chosen');
      await until(`document.querySelectorAll('#publication-live-list .item').length === 2 && document.querySelector('#publication-live-list .publication-live-link').href === ${JSON.stringify(urls.beta)}`, 'the list follows every publisher, the selected one first');
      assert.deepEqual((await rows()).map(r => [r.href, r.served]), [[urls.beta, false], [urls.alpha, true]]);

      // The section folds like Builds.
      await evaluate(`document.querySelector('.publication-live-section [data-collapse-heading] button').click()`);
      await until(`document.querySelector('.publication-live-section')?.hasAttribute('data-collapsed')`, 'the Live section folds');
      await evaluate(`document.querySelector('.publication-live-section [data-collapse-heading] button').click()`);
      await until(`!document.querySelector('.publication-live-section')?.hasAttribute('data-collapsed')`, 'and opens again');

      // Run shows no address anywhere.
      await show('display');
      await sleep(300);
      assert.equal(await strayAddresses(), 0, 'no address in the header on Run');
      assert.equal(await evaluate(`!!document.querySelector('#publication-live-list')`), false, 'the Live list is on Publish only');

      // Published nowhere: no Live section, as Builds has none without a build.
      states.alpha = 'unpublished'; states.beta = 'unpublished';
      await show('publish');
      await until(`!!document.querySelector('[name="publication.publisher"]') && !document.querySelector('.publication-live-section')`, 'the Live section is gone when the app is published nowhere');
      assert.equal(await strayAddresses(), 0);
    });
  } finally { await panel.close(); await fs.rm(workspace, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
});
