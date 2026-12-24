import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// Choosing another publisher on the Publish tab shows it in the Publisher field and first in the Live list from the first
// frame on, while the save is still under way, and a save that fails shows the saved publisher again. A projects read that
// has landed but not been drawn yet (its redraw waits for the app's Run settings) leaves the page holding a newer copy of
// the app than the one the form was drawn from; the choice once drew that copy, with the old publisher, until the save
// answered.
test('a publisher chosen while a projects read waits to be drawn shows at once, and again the saved one if the save fails', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const root = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'publisher-choice' });
  const project = path.join(workspace, 'projects/Apps/sample');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist', target: 'webxr',
    publication: { enabled: true, publisher: 'alpha', id: '77777777-7777-4777-8777-777777777777', slug: 'sample' } }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Sample</title>');
  const reserve = http.createServer();
  await new Promise<void>(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = (reserve.address() as { port: number }).port;
  await new Promise<void>(resolve => reserve.close(() => resolve()));
  const panel = createServer({ repo: root, workspace, port });
  onTeardown(t, () => panel.close());
  panel.panel.awaitPublicationStatus = true;
  panel.panel.publicationStatusMaxAgeMs = 0;
  const urls: Record<string, string> = { alpha: 'https://alpha.example.test/apps/sample/', beta: 'https://beta.example.test/apps/sample/' };
  const publishedMs = Date.now() - 2 * 3600_000;
  const publisher = (name: string) => ({ dir: workspace, publisher: {
    name, origin: new URL(urls[name]).origin, routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'published', selectedUrl: urls[name], deployedSlug: 'sample', deployedUrl: urls[name], publishedMs }),
    publish: async () => ({}), unpublish: async () => ({}),
  } });
  panel.panel.publishers = { found: [publisher('alpha'), publisher('beta')], problems: [] } as any;
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ evaluate, navigate }) => {
      await navigate(panel.url, `!!document.querySelector('[data-id="sample"]') && !document.body.classList.contains('workspace-pending')`);
      // Once armed, the page holds the app's Run settings reads that follow a projects answer, which holds that read's
      // redraw, and holds the publication save, so nothing but the choice itself draws the app until the test releases them.
      // An armed failing save answers as a panel that could not write the app.
      await evaluate(`(() => {
        const realFetch = window.fetch;
        window.__inflight = 0;
        window.__arm = failSave => {
          let releaseRun, releaseSave;
          const runGo = new Promise(resolve => { releaseRun = resolve; }), saveGo = new Promise(resolve => { releaseSave = resolve; });
          window.__hold = { failSave, projectsAnswered: false, runHeld: false, saveHeld: false, saveAnswered: false, done: false, runGo, saveGo, releaseSave,
            releaseRun: () => { window.__hold.done = true; releaseRun(); } };
        };
        window.fetch = async (url, options) => {
          const method = options?.method ?? 'GET', route = new URL(String(url), location.href).pathname, hold = window.__hold?.done === false ? window.__hold : null;
          window.__inflight++;
          try {
            if (hold && method === 'GET' && hold.projectsAnswered && /^\\/api\\/projects\\/sample\\/portable-run(\\/build)?$/.test(route)) { hold.runHeld = true; await hold.runGo; }
            const save = hold && method === 'PUT' && route === '/api/projects/sample/manifest';
            if (save) { hold.saveHeld = true; await hold.saveGo; }
            if (save && hold.failSave) {
              hold.saveAnswered = true;
              return new Response(JSON.stringify({ error: 'The app could not be written' }), { status: 500, headers: { 'content-type': 'application/json' } });
            }
            const response = await realFetch(url, options);
            if (hold && method === 'GET' && route === '/api/projects') hold.projectsAnswered = true;
            if (save) hold.saveAnswered = true;
            return response;
          } finally { window.__inflight--; }
        };
      })()`);
      const until = async (expression: string, what = expression) => {
        for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(50); }
        assert.fail(`${what}\n${await evaluate(`document.querySelector('#detail')?.innerText`)}`);
      };
      const frame = () => evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
      // What a person sees: the Publisher field's label and the publisher of the Live list's first row.
      const shown = `({ field: document.querySelector('[name="publication.publisher"]')?.closest('.dropdown')?.querySelector('.xrb-option-label')?.textContent.trim() ?? null,
        first: document.querySelector('#publication-live-list .publication-live-unpublish')?.dataset.publisher ?? null })`;
      const showing = (name: string) => ({ field: `${name}.example.test`, first: name });
      // A projects read lands and waits to be drawn; then the publisher is chosen, recording every frame from the choice on.
      const choose = async (name: string, failSave = false) => {
        for (let quiet = 0; quiet < 6;) { quiet = await evaluate(`window.__inflight === 0`) ? quiet + 1 : 0; await sleep(50); }
        await evaluate(`window.__arm(${failSave})`);
        panel.panel.hub.send('project', {});
        await until(`window.__hold.projectsAnswered && window.__hold.runHeld`, 'the projects answer has landed and its redraw waits for the Run settings read');
        await evaluate(`document.querySelector('[name="publication.publisher"]').closest('.dropdown').querySelector('.dropdown-btn').click()`);
        await until(`[...document.querySelectorAll('.dropdown-list [role="option"]')].some(o => o.textContent.includes('${name}.example.test'))`, `the ${name} option is listed`);
        await evaluate(`(() => {
          const frames = window.__frames = [];
          const sample = () => { const now = ${shown}, last = frames.at(-1);
            if (!last || last.field !== now.field || last.first !== now.first) frames.push(now);
            if (window.__frames === frames) requestAnimationFrame(sample); };
          [...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => o.textContent.includes('${name}.example.test')).click();
          requestAnimationFrame(sample);
        })()`);
        await until(`window.__hold.saveHeld`, 'the save has been sent');
        await frame();
        return await evaluate(shown);
      };
      const frames = async () => { const seen = await evaluate(`window.__frames`); await evaluate(`window.__frames = null`); return seen; };
      const settle = async () => { await evaluate(`window.__hold.releaseRun()`); await until(`window.__inflight === 0`, 'the held reads have finished'); await frame(); };
      const savedPublisher = async () => JSON.parse(await fs.readFile(path.join(project, 'xrb-project.json'), 'utf8')).publication.publisher;

      await evaluate(`document.querySelector('[data-id="sample"]').click()`);
      await until(`document.querySelector('[data-id="sample"]')?.getAttribute('aria-current') === 'true'`, 'the sample app is selected');
      await evaluate(`document.querySelector('[data-surface="publish"]').click()`);
      await until(`document.querySelectorAll('#publication-live-list .item').length === 2`, 'both live publishers are listed');
      assert.deepEqual(await evaluate(shown), showing('alpha'), 'the form starts on alpha, first in the Live list');

      assert.deepEqual(await choose('beta'), showing('beta'), 'while the save is under way the form shows beta, first in the Live list');
      await evaluate(`window.__hold.releaseSave()`);
      await until(`window.__hold.saveAnswered`, 'the save has answered');
      await settle();
      assert.deepEqual(await evaluate(shown), showing('beta'), 'once saved and read again the form keeps beta, first in the Live list');
      assert.deepEqual(await frames(), [showing('beta')], 'no frame from the choice on shows alpha');
      assert.equal(await savedPublisher(), 'beta', 'the choice was saved');

      assert.deepEqual(await choose('alpha', true), showing('alpha'), 'while the failing save is under way the form shows alpha, first in the Live list');
      await evaluate(`window.__hold.releaseSave()`);
      await until(`[...document.querySelectorAll('[data-xrb-error-dialog][open]')].some(dialog => dialog.textContent.includes('The app could not be written'))`, 'the failure is shown');
      await frame();
      assert.deepEqual(await evaluate(shown), showing('beta'), 'after the save failed the form shows beta again, first in the Live list');
      await settle();
      assert.deepEqual(await evaluate(shown), showing('beta'), 'and keeps it once the held reads have finished');
      assert.deepEqual(await frames(), [showing('alpha'), showing('beta')], 'from the choice on: alpha until the save failed, then beta');
      assert.equal(await savedPublisher(), 'beta', 'the failed choice was not saved');
    });
  } finally { await panel.close(); }
});
