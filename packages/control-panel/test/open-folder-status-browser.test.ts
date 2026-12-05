import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '../../desktop-package/src/packager.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('Open package folder shows no label when it opens; a failure says Could not open, left of the icon, through redraws', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'open-status-browser-'));
  const project = path.join(workspace, 'projects/Apps/open-status');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Open status', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Open status</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  const opened: string[] = [];
  let fail = false;
  server.panel.openInShell = (target: string) => { if (fail) throw new Error('no shell'); opened.push(target); };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(message); };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Open status').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`!!document.querySelector('#out-path')`, 'the Build tab offers Open package folder');
      await evaluate(`document.querySelector('#out-path').click()`);
      for (let i = 0; i < 20 && !opened.length; i++) await sleep(100);
      assert.deepEqual(opened, [path.join(workspace, 'builds', 'desktop')]);
      assert.equal(await evaluate(`!!document.querySelector('.xrb-action-pill.is-shown')`), false, 'the opened window answers the press; no label');
      fail = true;
      const before: any = await evaluate(`(() => { const r = document.querySelector('#out-path').getBoundingClientRect(); return { x: r.x, y: r.y }; })()`);
      await evaluate(`document.querySelector('#out-path').click()`);
      await until(`!!document.querySelector('.xrb-action-pill.is-shown')`, 'a failure is said');
      const pill: any = await evaluate(`(() => { const p = document.querySelector('.xrb-action-pill.is-shown'), r = p.getBoundingClientRect(), b = document.querySelector('#out-path').getBoundingClientRect(); return { text: p.textContent, err: p.classList.contains('err'), right: r.right, left: b.left, x: b.x, y: b.y }; })()`);
      assert.equal(pill.text, 'Could not open');
      assert.ok(pill.err && pill.right <= pill.left, 'in the error tone, left of the icon');
      assert.deepEqual({ x: pill.x, y: pill.y }, before, 'the icon row does not move');
      server.panel.hub.send('projects-changed', {});
      await sleep(600);
      assert.equal(await evaluate(`document.querySelector('.xrb-action-pill.is-shown')?.textContent`), 'Could not open', 'a redraw does not drop it early');
      await until(`!document.querySelector('.xrb-action-pill.is-shown')`, 'it fades');
    });
  } finally { await server.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
