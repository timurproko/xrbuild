import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// A publish always ends visibly: the job dialog follows it, then shows why it failed (with Retry and the log) or the
// version that is live and where it is reachable. Never a silent return to the form.
test('Publish follows its job: a failure shows the reason and Retry; a success shows the live version and address', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const root = path.resolve(import.meta.dirname, '../../..'), artifacts = process.env.XRB_TEST_ROOT ?? path.join(root, '.artifacts');
  await fs.mkdir(artifacts, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(artifacts, 'publish-visible-'));
  const project = path.join(workspace, 'projects/Apps/sample');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist', target: 'webxr',
    publication: { enabled: true, publisher: 'fixture', id: '66666666-6666-4666-8666-666666666666', slug: 'sample' } }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Sample</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const panel = createServer({ repo: root, workspace, port });
  let live = false, fail = true, release = () => {};
  let gate = new Promise<void>(r => { release = r; });
  panel.panel.awaitPublicationStatus = true;
  // The browser build is not what this checks: the built output is the fixture's dist.
  (panel.panel as any).ensureBrowserBuild = async () => {}; (panel.panel as any).rebuildBrowserOutput = async () => {};
  (panel.panel as any).publicationApp = async () => path.join(project, 'dist');
  panel.panel.publicationStatusMaxAgeMs = 0;
  panel.panel.publishers = { found: [{ dir: workspace, publisher: {
    name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: live ? 'published' : 'unpublished', selectedUrl: '', deployedSlug: 'sample', ...(live ? { deployedUrl: 'https://example.test/apps/sample/' } : {}) }),
    publish: async () => { await gate; if (fail) throw new Error('Set up the local certificate and key before publishing'); live = true; return {}; },
    unpublish: async () => { live = false; return {}; },
  } as any }], problems: [] } as any;
  await new Promise<void>(r => panel.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ evaluate, navigate }) => {
      const until = async (expression: string, message: string) => { for (let i = 0; i < 300; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(`${message}: ${await evaluate(`document.querySelector("#job-progress")?.innerText`)}`); };
      await navigate(panel.url, `!!document.querySelector('[data-surface="publish"]') && !document.body.classList.contains('workspace-pending')`);
      await evaluate(`localStorage.setItem('panel.progressAutoclose', '0')`);
      await evaluate(`document.querySelector('[data-id="sample"]')?.click()`);
      await until(`document.querySelector('[data-id="sample"]')?.getAttribute('aria-current') === 'true' || document.querySelector('[data-id="sample"]')?.classList.contains('selected')`, 'the sample app is selected');
      await evaluate(`document.querySelector('[data-surface="publish"]').click()`);
      await until(`!!document.querySelector('#act-publish:not(:disabled)')`, 'Publish is offered');
      const dialog = () => evaluate(`({ open: document.querySelector('#job-progress').open, title: document.querySelector('#job-progress-title').textContent.trim(), message: document.querySelector('#job-progress-message').textContent.trim(), retry: !document.querySelector('#job-progress-retry').hidden, close: !document.querySelector('#job-progress-close').hidden })`) as Promise<any>;

      // Failure: the dialog stays with the reason and Retry.
      await evaluate(`document.querySelector('#act-publish').click()`);
      await until(`document.querySelector('#job-progress').open`, 'Publish opens the job dialog');
      // While it publishes, the app's card names the work quietly; the run badge means only that the app runs.
      await until(`document.querySelector('[data-id="sample"] .pub-mark')?.textContent === 'publishing'`, 'the card says publishing');
      assert.deepEqual(await evaluate(`(() => { const card = document.querySelector('[data-id="sample"]'), mark = card.querySelector('.pub-mark');
        return { live: !!card.querySelector('.state.live, .state.run, .run-dot'), text: card.innerText.includes('running'), neutral: mark.classList.contains('neutral'), dot: getComputedStyle(mark, '::before').content };
      })()`), { live: false, text: false, neutral: true, dot: 'none' }, 'no running badge or blinking dot on the card while it publishes');
      release();
      await until(`document.querySelector('#job-progress-title').textContent.includes('Publish failed')`, 'the dialog ends with the failure');
      const failed = await dialog();
      assert.match(failed.message, /certificate and key/, 'the reason shows');
      assert.equal(failed.retry, true, 'Retry is offered');

      // Retry, now succeeding: the dialog ends with the live version and where it is reachable.
      fail = false;
      await evaluate(`document.querySelector('#job-progress-retry').click()`);
      await until(`document.querySelector('#job-progress').open && document.querySelector('#job-progress-title').textContent.includes('Published')`, 'the retried publish ends published');
      const done = await dialog();
      // An unversioned publisher: the app is live, at its address.
      assert.match(done.message, /^The app is live at https:\/\/example\.test\/apps\/sample\/\.$/);
      assert.equal(done.close, true);
    });
  } finally { await panel.close(); await fs.rm(workspace, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
});
