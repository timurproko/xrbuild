import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// A publisher save that takes noticeable time spins on the Publisher dropdown, and the spinner goes when the save ends. The
// card draws the spinner from the save's busy state, so a redraw while the save runs draws it on the dropdown; the save must
// take it off the dropdown itself, because a publisher whose status answers within the save's own projects read leaves no
// later redraw to do it.
test('the Publisher dropdown stops spinning once its save ends, with no later redraw', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 30000 }, async t => {
  const root = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'publisher-spinner' });
  const project = path.join(workspace, 'projects/Apps/sample');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Sample', kind: 'app', entry: 'dist', target: 'webxr',
    publication: { enabled: true, publisher: 'alpha', id: '88888888-8888-4888-8888-888888888888', slug: 'sample' } }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Sample</title>');
  const reserve = http.createServer();
  await new Promise<void>(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = (reserve.address() as { port: number }).port;
  await new Promise<void>(resolve => reserve.close(() => resolve()));
  const panel = createServer({ repo: root, workspace, port });
  onTeardown(t, () => panel.close());
  // Each projects read answers with the publisher's status, so its answer is the last thing that draws the form.
  panel.panel.awaitPublicationStatus = true;
  panel.panel.publicationStatusMaxAgeMs = 0;
  const publisher = (name: string) => ({ dir: workspace, publisher: {
    name, origin: `https://${name}.example.test`, routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'unpublished', selectedUrl: `https://${name}.example.test/apps/sample/` }),
    publish: async () => ({}), unpublish: async () => ({}),
  } });
  panel.panel.publishers = { found: [publisher('alpha'), publisher('beta')], problems: [] } as any;
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  try {
    await withBrowser(async ({ evaluate, navigate }) => {
      await navigate(panel.url, `!!document.querySelector('[data-id="sample"]') && !document.body.classList.contains('workspace-pending')`);
      // The page holds the publisher save until the test releases it, so it lasts well past the 150 ms after which a save spins.
      await evaluate(`(() => {
        const realFetch = window.fetch;
        window.__inflight = 0;
        let releaseSave;
        window.__save = { held: false, answered: false, go: new Promise(resolve => { releaseSave = resolve; }), release: () => releaseSave() };
        window.fetch = async (url, options) => {
          const save = (options?.method ?? 'GET') === 'PUT' && new URL(String(url), location.href).pathname === '/api/projects/sample/manifest';
          window.__inflight++;
          try {
            if (save) { window.__save.held = true; await window.__save.go; }
            const response = await realFetch(url, options);
            if (save) window.__save.answered = true;
            return response;
          } finally { window.__inflight--; }
        };
      })()`);
      const until = async (expression: string, what = expression) => {
        for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(50); }
        assert.fail(`${what}\n${await evaluate(`document.querySelector('#detail')?.innerText`)}`);
      };
      const dropdown = `document.querySelector('[name="publication.publisher"]')?.closest('.dropdown')`;
      // What a person sees: the publisher the field names, and whether the spinner is drawn on it.
      const shown = `(() => { const button = ${dropdown}?.querySelector('.dropdown-btn');
        return { field: button?.querySelector('.xrb-option-label')?.textContent.trim() ?? null, spinning: !!button && getComputedStyle(button, '::before').content !== 'none' }; })()`;

      await evaluate(`document.querySelector('[data-id="sample"]').click()`);
      await until(`document.querySelector('[data-id="sample"]')?.getAttribute('aria-current') === 'true'`, 'the sample app is selected');
      await evaluate(`document.querySelector('[data-surface="publish"]').click()`);
      await until(`${dropdown}?.querySelector('.xrb-option-label')?.textContent.trim() === 'alpha.example.test' && !${dropdown}.querySelector('.dropdown-btn').disabled`, 'the Publish form shows alpha, ready to change');
      for (let quiet = 0; quiet < 6;) { quiet = await evaluate(`window.__inflight === 0`) ? quiet + 1 : 0; await sleep(50); }
      assert.deepEqual(await evaluate(shown), { field: 'alpha.example.test', spinning: false }, 'the form starts on alpha, not spinning');

      await evaluate(`${dropdown}.querySelector('.dropdown-btn').click()`);
      await until(`[...document.querySelectorAll('.dropdown-list [role="option"]')].some(o => o.textContent.includes('beta.example.test'))`, 'the beta option is listed');
      // Every change of what the field shows, from the choice on.
      await evaluate(`(() => {
        const frames = window.__frames = [];
        const sample = () => { const now = ${shown}, last = frames.at(-1);
          if (!last || last.field !== now.field || last.spinning !== now.spinning) frames.push(now);
          if (window.__frames === frames) requestAnimationFrame(sample); };
        [...document.querySelectorAll('.dropdown-list [role="option"]')].find(o => o.textContent.includes('beta.example.test')).click();
        requestAnimationFrame(sample);
      })()`);
      await until(`window.__save.held`, 'the save has been sent');
      await sleep(400);
      await evaluate(`window.__save.release()`);
      await until(`window.__save.answered`, 'the save has answered');
      for (let quiet = 0; quiet < 10;) { quiet = await evaluate(`window.__inflight === 0`) ? quiet + 1 : 0; await sleep(50); }
      await evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
      const frames = await evaluate(`window.__frames`);
      await evaluate(`window.__frames = null`);

      assert.equal(JSON.parse(await fs.readFile(path.join(project, 'xrb-project.json'), 'utf8')).publication.publisher, 'beta', 'the choice was saved');
      assert.ok(frames.some((frame: { spinning: boolean }) => frame.spinning), `the slow save spun on the Publisher dropdown: ${JSON.stringify(frames)}`);
      assert.deepEqual(await evaluate(shown), { field: 'beta.example.test', spinning: false }, `once the save and its read end, the Publisher dropdown shows beta and no spinner: ${JSON.stringify(frames)}`);
    });
  } finally { await panel.close(); }
});
