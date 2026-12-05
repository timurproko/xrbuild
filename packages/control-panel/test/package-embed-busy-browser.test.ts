import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '../../desktop-package/src/packager.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('Embedded spins while its choice saves and ignores presses until it is saved', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'embed-busy-browser-'));
  const project = path.join(workspace, 'projects/Apps/embed-busy');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Embed busy', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Embed busy</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      // Hold the manifest write so the save is observably in progress.
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        const originalFetch = window.fetch;
        window.__manifestWrites = [];
        window.fetch = async (...args) => {
          if (String(args[0]).endsWith('/api/projects/embed-busy/manifest') && args[1]?.method === 'PUT') {
            window.__manifestWrites.push(JSON.parse(args[1].body).manifest);
            if (window.__holdNextManifest) { window.__holdNextManifest = false; await new Promise(resolve => window.__releaseManifest = resolve); }
          }
          return originalFetch(...args);
        };
      ` });
      const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(expression); };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Embed busy').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`!!document.querySelector('#act-embed:checked')`);
      const pill = `document.querySelector('#act-embed').closest('label')`;
      await evaluate(`window.__holdNextManifest = true; document.querySelector('#act-embed').click()`);
      await until(`!!window.__releaseManifest`);
      assert.equal(await evaluate(`${pill}.getAttribute('aria-busy')`), 'true', 'the pill is busy while its choice saves');
      assert.equal(await evaluate(`getComputedStyle(${pill}).pointerEvents`), 'none', 'it takes no pointer press while busy');
      assert.equal(await evaluate(`getComputedStyle(${pill}, '::before').animationName`), 'xrb-spin', 'a spinner stands in for its box');
      assert.equal(await evaluate(`document.querySelector('#act-embed').checked`), false, 'the new choice is shown at once');
      // A second press that still reaches the box (keyboard) is undone, not saved.
      await evaluate(`document.querySelector('#act-embed').click()`);
      await sleep(150);
      assert.equal(await evaluate(`document.querySelector('#act-embed').checked`), false, 'a press during the save does not flip it back');
      await evaluate(`window.__releaseManifest()`);
      await until(`!document.querySelector('#act-embed').closest('label').hasAttribute('aria-busy')`);
      await sleep(300);
      assert.equal(await evaluate(`document.querySelector('#act-embed').checked`), false, 'the saved choice stays');
      assert.equal(await evaluate(`window.__manifestWrites.length`), 1, 'one press, one save');
      const saved = JSON.parse(await fs.readFile(path.join(project, 'app.json'), 'utf8'));
      assert.equal(saved.plugins?.['desktop-package']?.embed, 'false');
    });
  } finally { await server.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
