// Build > Headset explains its publication state with the existing disabled-Build tooltip, a help line and a Go to
// Publish action; the page never decides currentness itself and never starts a job from it.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { readProject } from '../src/projects.ts';
import { writeBuildReceipt } from '../src/publication.ts';
import { publicationMessages } from '../src/headset-publication.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

const TEXT = publicationMessages('Headset');

test('Build > Headset shows never published, current and changed since publishing, and recovers through Publish', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'headset-pub-browser-'));
  const dir = path.join(workspace, 'projects/Apps/glasses');
  const write = async (file: string, value: string) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, value); };
  await write(path.join(dir, 'app.json'), JSON.stringify({ name: 'Glasses', kind: 'app', entry: 'dist', target: 'webxr', platform: 'headset',
    plugins: { headset: { id: 'com.example.glasses', version: '0.2.0' } }, publication: { enabled: true, publisher: 'fixture', id: '11111111-1111-4111-8111-111111111111', slug: 'glasses' } }));
  await write(path.join(dir, 'src/main.js'), 'export const app = 1;');
  await write(path.join(dir, 'dist/index.html'), '<html><head></head><body>glasses</body></html>');
  const project = (await readProject(dir, 'glasses', 'Apps'))!;
  await writeBuildReceipt(workspace, 'glasses', project.manifestMtimeMs, path.join(dir, 'dist'));
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  let status: any = { state: 'unpublished', selectedUrl: '' }, failing = false;
  const publisher: any = { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => { if (failing) throw new Error('publisher offline'); return status; },
    publish: async () => { status = { state: 'published', selectedUrl: 'https://example.test/apps/glasses/', deployedSlug: 'glasses', publishedMs: 1000 }; return {}; }, unpublish: async () => ({}) };
  server.panel.publishers = { found: [{ dir: workspace, publisher }], problems: [] };
  server.panel.packagers = { found: [{ dir: workspace, run: HEADSET_DECLARATION, plugin: { key: 'bundled:platform-headset' }, packager: { name: 'headset', label: 'Headset', target: 'webxr', content: 'published',
    identityFields: [{ key: 'id', label: 'Package ID', kind: 'text', required: true, hidden: true }, { key: 'title', label: 'Title', kind: 'text', required: false }, { key: 'version', label: 'Version', kind: 'version', required: true }],
    validate: () => [], build: async () => { throw new Error('not built in this test'); } } } as any], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        const originalFetch = window.fetch;
        window.__statusRequests = [];
        window.fetch = async (...args) => {
          if (String(args[0]).endsWith('/package-publication-status')) {
            window.__statusRequests.push(JSON.parse(args[1].body));
            // Set before a reload, so it lives in this tab's session storage.
            if (sessionStorage.getItem('holdNextStatus')) {
              sessionStorage.removeItem('holdNextStatus');
              // A late answer claiming "current" for the earlier Run choice.
              await new Promise(resolve => window.__releaseStatus = resolve);
              return new Response(JSON.stringify({ state: 'current' }), { status: 200, headers: { 'content-type': 'application/json' } });
            }
          }
          return originalFetch(...args);
        };
        // The page opens the app it had selected: this one, not the bundled apps.
        localStorage.setItem('panel.view', 'projects'); localStorage.setItem('panel.selected', 'glasses');
        window.__dialogs = 0; for (const name of ['alert', 'confirm', 'prompt']) window[name] = () => { window.__dialogs++; };
      ` });
      const until = async (expression: string, tries = 150) => { for (let i = 0; i < tries; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(`${expression}: ${await evaluate(`document.querySelector('#act-package')?.parentElement?.outerHTML`)}`); };
      const open = async () => {
        await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
        if (!await evaluate(`document.querySelector('[data-surface="build"]').getAttribute('aria-selected') === 'true' && !!document.querySelector('#act-package')`)) {
          await evaluate(`document.querySelector('[data-surface="build"]').click()`);
        }
        await until(`!!document.querySelector('[data-choice="webxr:headset"]')`);
        if (!await evaluate(`!!document.querySelector('[data-choice="webxr:headset"][aria-pressed="true"]')`)) await evaluate(`document.querySelector('[data-choice="webxr:headset"]').click()`);
        await until(`!!document.querySelector('[data-choice="webxr:headset"][aria-pressed="true"]')`);
        await until(`!!document.querySelector('#act-package')`);
      };
      // Another Run choice saved for the app elsewhere (another page): the project event tells this page, which asks again.
      const toggleHandRay = () => evaluate(`fetch('/api/projects/glasses').then(r => r.json()).then(p => fetch('/api/projects/glasses/manifest', { method: 'PUT', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ manifest: { ...p.manifest, headset: { ...p.manifest.headset, handRay: p.manifest.headset?.handRay !== true } }, mtimeMs: p.manifestMtimeMs, revision: p.manifestRevision }) })).then(async r => r.status + ' ' + await r.text())`).then(result => { assert.match(String(result), /^200/, String(result)); server.hub.send('project', { id: 'glasses' }); });
      const shown = (state: string) => `document.querySelector('[data-package-publication]')?.dataset.packagePublication === '${state}'`;
      const jobsBefore = server.panel.jobs.list().length;

      // Never published.
      await open();
      await until(shown('unpublished'));
      assert.equal(await evaluate(`document.querySelector('[data-package-publication-text]').textContent`), TEXT.unpublished);
      assert.equal(await evaluate(`document.querySelector('[data-package-publication]').dataset.tooltip`), TEXT.unpublished);
      assert.equal(await evaluate(`document.querySelector('#act-package').disabled`), true);
      assert.equal(await evaluate(`document.querySelector('[data-go-publish]').textContent.trim()`), 'Go to Publish');
      assert.equal(await evaluate(`document.querySelector('[data-package-publication-text]').classList.contains('xrb-help') && document.querySelector('[data-go-publish]').classList.contains('ghost')`), true, 'existing help and text-button styles');
      assert.equal(await evaluate(`!!document.querySelector('#act-embed')`), false, 'no Embedded choice');
      // Go to Publish opens this app's Publish tab and starts nothing.
      await evaluate(`document.querySelector('[data-go-publish]').click()`);
      await until(`document.querySelector('[data-surface="publish"]')?.getAttribute('aria-selected') === 'true'`);
      assert.equal(server.panel.jobs.list().length, jobsBefore, 'Go to Publish starts no job');

      // Published and current: no warning, Build is available. Publish here runs with the app back on Headset, as
      // Build sees it (Publish from its own tab carries the Headset choice: see the Run propagation tests).
      await open();
      for (let i = 0; i < 100 && JSON.parse(await fs.readFile(path.join(dir, 'app.json'), 'utf8')).platform !== 'headset'; i++) await sleep(100);
      const done = await server.panel.jobs.wait(await server.panel.publish((await readProject(dir, 'glasses', 'Apps'))!));
      assert.equal(done.state, 'done', done.error ?? '');
      await open();
      await until(`!document.querySelector('[data-package-publication]') && !document.querySelector('#act-package').disabled`);
      assert.equal(await evaluate(`!!document.querySelector('[data-package-publication-text]')`), false);

      // Published but changed since: after a reload the page asks again.
      await write(path.join(dir, 'src/main.js'), 'export const app = 2;');
      await open();
      await until(shown('changed'));
      assert.equal(await evaluate(`document.querySelector('[data-package-publication-text]').textContent`), TEXT.changed);
      assert.equal(await evaluate(`document.querySelector('#act-package').disabled && !!document.querySelector('[data-go-publish]')`), true);

      // A late answer for an earlier Run choice is never shown for the current one.
      await write(path.join(dir, 'src/main.js'), 'export const app = 1;');
      await evaluate(`sessionStorage.setItem('holdNextStatus', '1')`);
      await open();
      await until(`!!window.__releaseStatus`);
      const before = await evaluate(`window.__statusRequests.length`);
      await toggleHandRay();
      await until(`window.__statusRequests.length > ${before}`);
      await until(shown('changed'), 100);
      await evaluate(`window.__releaseStatus()`);
      await sleep(400);
      assert.equal(await evaluate(shown('changed')), true, 'the held "current" answer belongs to the earlier choice');
      assert.equal(await evaluate(`document.querySelector('#act-package').disabled`), true);
      await toggleHandRay();

      // Pending and unavailable states use the same disabled Build; only a settled problem offers Publish.
      status = { state: 'pending', selectedUrl: '' };
      await open();
      await until(shown('pending'));
      assert.equal(await evaluate(`!!document.querySelector('[data-go-publish]')`), false);
      failing = true;
      await open();
      await until(shown('unavailable'));
      assert.match(await evaluate(`document.querySelector('[data-package-publication-text]').textContent`), /publisher offline/);
      assert.equal(await evaluate(`!!document.querySelector('[data-go-publish]') && document.querySelector('#act-package').disabled`), true);
      assert.equal(await evaluate(`window.__dialogs + document.querySelectorAll('dialog[open]').length`), 0, 'no new dialog');
      assert.equal(server.panel.jobs.list().length, jobsBefore + 1, 'only the explicit Publish ran a job');
    });
  } finally { await server.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
