import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '../../desktop-package/src/packager.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('one press on Build right after typing a package title builds, with that title saved first', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'build-click-browser-'));
  const project = path.join(workspace, 'projects/Apps/build-click');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Build click', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Build click</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      // Record the writes in order; the package request itself never reaches the server (no real build runs).
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        const originalFetch = window.fetch;
        window.__writes = [];
        window.fetch = async (...args) => {
          const url = String(args[0]), method = args[1]?.method ?? 'GET';
          if (method !== 'GET') window.__writes.push({ url, title: url.endsWith('/manifest') ? JSON.parse(args[1].body).manifest?.plugins?.['desktop-package']?.title : undefined });
          if (url.endsWith('/package')) throw new Error('package request held by the test');
          return originalFetch(...args);
        };
      ` });
      const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(message); };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Build click').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`!!document.querySelector('#act-package') && !!document.querySelector('input[name="plugins.desktop-package.title"]')`, 'Build tab shows the title and Build');
      await evaluate(`{ const t = document.querySelector('input[name="plugins.desktop-package.title"]'); t.focus(); t.select(); }`);
      await send('Input.insertText', { text: 'Renamed build' });
      // A real press and release: the press blurs the title, which saves it.
      const point: any = await evaluate(`(() => { const r = document.querySelector('#act-package').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await sleep(50);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
      await until(`document.querySelector('#job-progress')?.open`, 'the first press on Build opens the build dialog');
      await until(`window.__writes.some(w => w.url.endsWith('/package'))`, 'the build is requested');
      const writes: any = await evaluate(`window.__writes`);
      const saved = writes.findIndex((w: any) => w.title === 'Renamed build'), built = writes.findIndex((w: any) => w.url.endsWith('/package'));
      assert.ok(saved >= 0 && saved < built, `the new title is saved before the build is requested: ${JSON.stringify(writes)}`);
    });
  } finally { await server.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});

test('a press on Build while the packager is checked again disables Build and opens the dialog at once; the build waits for the check', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'build-recheck-browser-'));
  const project = path.join(workspace, 'projects/Apps/build-recheck');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Build recheck', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Build recheck</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  // A packager with tools to check: the panel asks for their status whenever the page loads.
  const checked = { ...packager, setup: async () => {}, setupStatus: async () => ({ state: 'ready' as const }) };
  server.panel.packagers = { found: [{ dir: repo, packager: checked as any }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      // After a reload the status request is held until the test releases it: the packager is being checked again.
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        const originalFetch = window.fetch;
        window.__writes = [];
        let release; const held = new Promise(r => { release = r; }); window.__release = release;
        window.fetch = async (...args) => {
          const url = String(args[0]), method = args[1]?.method ?? 'GET';
          if (method !== 'GET') window.__writes.push(url);
          if (url.endsWith('/package')) throw new Error('package request held by the test');
          if (url.endsWith('/package/setup-status') && sessionStorage.getItem('hold')) await held;
          return originalFetch(...args);
        };
      ` });
      const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(message); };
      const open = async () => {
        await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Build recheck').click()`);
        await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await open();
      await until(`document.querySelector('#act-package')?.disabled === false`, 'the first check answers ready and enables Build');
      await evaluate(`sessionStorage.setItem('hold', '1'); location.reload()`);
      await until(`!!document.querySelector('[data-surface="build"]')`, 'the panel reloads');
      await open();
      await until(`!!document.querySelector('#act-package')`, 'the Build tab shows Build');
      assert.equal(await evaluate(`document.querySelector('#act-package').disabled`), false, 'a packager last known ready keeps Build pressable while it is checked again');
      // The page keeps its content inert and hidden until it has loaded (page loading), so a real press can only reach
      // Build once the page is revealed and Build is what lies under the pointer.
      const centre = `(() => { const r = document.querySelector('#act-package').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`;
      await until(`!document.querySelector('[data-page-pending]') && (() => { const c = ${centre}; return document.elementFromPoint(c.x, c.y) === document.querySelector('#act-package'); })()`, 'the loaded page shows Build under the pointer');
      const point: any = await evaluate(centre);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
      await until(`document.querySelector('#job-progress')?.open && document.querySelector('#act-package').disabled`, 'the press disables Build and opens the build dialog at once');
      await sleep(300);
      assert.deepEqual(await evaluate(`window.__writes.filter(u => u.endsWith('/package'))`), [], 'the build waits for the check');
      await evaluate(`window.__release()`);
      await until(`window.__writes.some(u => u.endsWith('/package'))`, 'the build is requested once the check answers ready');
    });
  } finally { await server.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
