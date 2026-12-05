import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '../../desktop-package/src/packager.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('Open package folder says Opening at once, left of the icon, holds it, and the row does not move', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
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
  server.panel.openInShell = (target: string) => { opened.push(target); };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      // The request is held, so the pill must come from the press itself, not from the answer.
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        const originalFetch = window.fetch;
        let release; const held = new Promise(r => { release = r; }); window.__release = release;
        window.fetch = async (...args) => { if (String(args[0]).endsWith('/packages/open-folder')) await held; return originalFetch(...args); };
      ` });
      const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(message); };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Open status').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`!!document.querySelector('#out-path')`, 'the Build tab offers Open package folder');
      const before: any = await evaluate(`(() => { const r = document.querySelector('#out-path').getBoundingClientRect(); return { x: r.x, y: r.y }; })()`);
      await evaluate(`document.querySelector('#out-path').click()`);
      const pill: any = await evaluate(`(() => { const p = document.querySelector('.xrb-action-pill.is-shown'); if (!p) return null; const r = p.getBoundingClientRect(), b = document.querySelector('#out-path').getBoundingClientRect(); return { text: p.textContent, right: r.right, left: b.left, x: b.x, y: b.y }; })()`);
      assert.equal(pill?.text, 'Opening', 'the press is answered before the panel replies');
      assert.ok(pill.right <= pill.left, 'the pill sits left of the icon');
      assert.deepEqual({ x: pill.x, y: pill.y }, before, 'the icon row does not move');
      await evaluate(`window.__release()`);
      // Watch every frame for two seconds, through the redraw that follows the folder opening: the label never blinks out.
      await evaluate(`window.__gaps = 0; window.__watching = true; (function watch() { const p = document.querySelector('.xrb-action-pill'); if (!p || !p.classList.contains('is-shown') || getComputedStyle(p).opacity !== '1') window.__gaps++; if (window.__watching) requestAnimationFrame(watch); })()`);
      server.panel.hub.send('projects-changed', {});
      await sleep(2000);
      assert.equal(await evaluate(`(window.__watching = false, window.__gaps)`), 0, 'the label holds steady, without a flash, long enough to be noticed');
      await until(`!document.querySelector('.xrb-action-pill.is-shown')`, 'the pill fades after the folder was opened');
      assert.deepEqual(opened, [path.join(workspace, 'builds', 'desktop')]);
    });
  } finally { await server.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
