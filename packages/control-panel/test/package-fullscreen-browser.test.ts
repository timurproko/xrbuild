import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '../../desktop-package/src/packager.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('Build offers Fullscreen: a choice saved for Desktop, shown checked and fixed for Station', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'package-fullscreen-browser-'));
  const project = path.join(workspace, 'projects/Apps/full-proof');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Full proof', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Full proof</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }, { dir: repo, packager: { ...packager, name: 'station', label: 'Station', standalone: false, fullscreen: true, validate: () => [] } }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(expression); };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Full proof').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`!!document.querySelector('#act-package-fullscreen')`);
      assert.equal(await evaluate(`document.querySelector('#act-package-fullscreen').checked`), false, 'Desktop opens windowed by default');
      await evaluate(`document.querySelector('#act-package-fullscreen').click()`);
      await until(`JSON.stringify(document.querySelector('#act-package-fullscreen')?.checked) === 'true' && !document.querySelector('#act-package-fullscreen').closest('label').hasAttribute('aria-busy')`);
      await sleep(300);
      assert.equal(JSON.parse(await fs.readFile(path.join(project, 'app.json'), 'utf8')).plugins?.['desktop-package']?.fullscreen, 'true', 'the choice is saved for Desktop');
      await evaluate(`document.querySelector('[data-choice="host:station"]').click()`);
      await until(`!!document.querySelector('[data-package-fullscreen-fixed]')`);
      assert.equal(await evaluate(`(() => { const box = document.querySelector('[data-package-fullscreen-fixed] input'); return box.checked && box.disabled; })()`), true, 'Station shows Fullscreen checked and fixed');
      assert.equal(await evaluate(`!!document.querySelector('#act-package-fullscreen')`), false);
    });
  } finally { await server.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
