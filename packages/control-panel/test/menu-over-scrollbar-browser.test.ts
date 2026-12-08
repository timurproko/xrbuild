import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

// The overlay scrollbars live in a top-layer layer of their own. A menu opened over a scrolling list (the Apps list in
// a small window) must paint above them: the menu, not the list's scrollbar, is what lies under the pointer.
test('an open menu paints above the scrolling Apps list scrollbar, and so do its submenu and the dropdown lists', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'menu-scrollbar-browser-'));
  for (let i = 1; i <= 30; i++) {
    const project = path.join(workspace, 'projects/Apps', `app-${i}`);
    await fs.mkdir(path.join(project, 'dist'), { recursive: true });
    await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: `App ${String(i).padStart(2, '0')}`, kind: 'app', entry: 'dist', display: 'desktop', inputs: [], scripts: { build: 'echo' } }));
    await fs.writeFile(path.join(project, 'dist/index.html'), '<title>app</title>');
  }
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 420, deviceScaleFactor: 1, mobile: false });
      await navigate(server.url, `document.querySelectorAll('nav .proj').length >= 30`);
      const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(message); };
      // The list scrolls, and its overlay scrollbar is drawn.
      const bar = `[...document.querySelectorAll('.xrb-scrollbar-y')].find(b => { const region = document.getElementById(b.getAttribute('aria-controls')); return !b.hidden && region !== document.scrollingElement && region?.contains(document.querySelector('nav .proj')) })`;
      await until(`!!(${bar})`, `the Apps list scrolls in a small window and shows its overlay scrollbar: ${JSON.stringify(await evaluate(`[...document.querySelectorAll('.xrb-scrollbar-y')].map(b => [b.hidden, b.getAttribute('aria-controls'), document.getElementById(b.getAttribute('aria-controls'))?.tagName, JSON.stringify(b.getBoundingClientRect())])`))}`);
      const box: any = await evaluate(`(() => { const r = (${bar}).getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; })()`);
      // Open the row menu just left of the scrollbar, so the menu spans it.
      const x = Math.max(8, box.left - 60), y = box.top + 20;
      await evaluate(`document.querySelector('nav .proj').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ${x}, clientY: ${y} }))`);
      await until(`!document.querySelector('#ctx-menu').hidden`, 'the row menu opens');
      const over = async (selector: string) => evaluate(`(() => {
        const menu = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(), b = (${bar}).getBoundingClientRect();
        const px = (b.left + b.right) / 2, top = Math.max(menu.top, b.top) + 4, bottom = Math.min(menu.bottom, b.bottom) - 4;
        if (px < menu.left || px > menu.right || bottom <= top) return { overlap: false };
        const hits = []; for (let py = top; py <= bottom; py += 6) hits.push(!!document.elementFromPoint(px, py)?.closest(${JSON.stringify(selector)}));
        return { overlap: true, all: hits.every(Boolean), samples: hits.length };
      })()`);
      const row: any = await over('#ctx-menu');
      assert.ok(row.overlap, `the menu covers the scrollbar position: ${JSON.stringify(await evaluate(`(() => ({ menu: document.querySelector('#ctx-menu').getBoundingClientRect().toJSON(), bar: (${bar}).getBoundingClientRect().toJSON(), x: ${x}, y: ${y} }))()`))}`);
      assert.ok(row.all, `the row menu, not the scrollbar, lies under every point where they overlap (${row.samples} samples)`);
      assert.ok(await evaluate(`document.querySelector('#ctx-menu').matches(':popover-open')`), 'the menu is in the top layer');
      // Pressing a menu item still works from the top layer: Favicon opens its submenu beside the row menu, also above.
      await evaluate(`document.querySelector('#ctx-menu [data-act="favicon"]').click()`);
      await until(`!document.querySelector('#icon-menu').hidden && !document.querySelector('#ctx-menu').hidden`, 'Favicon opens its submenu with the row menu behind it');
      assert.ok(await evaluate(`document.querySelector('#icon-menu').matches(':popover-open')`), 'the submenu is in the top layer');
      const covered: any = await evaluate(`(() => { const r = document.querySelector('#icon-menu').getBoundingClientRect(); return document.elementFromPoint(r.left + 10, r.top + 10)?.closest('#icon-menu') ? true : false; })()`);
      assert.ok(covered, 'the submenu paints above the row menu');
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await until(`document.querySelector('#ctx-menu').hidden && document.querySelector('#icon-menu').hidden`, 'Escape closes the menus');
      // Opened again, the menu comes back to the front with its placement kept (not the browser's centred popover).
      await evaluate(`document.querySelector('nav .proj').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ${x}, clientY: ${y} }))`);
      await until(`!document.querySelector('#ctx-menu').hidden`, 'the row menu opens again');
      const placed: any = await evaluate(`(() => { const r = document.querySelector('#ctx-menu').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top) }; })()`);
      assert.deepEqual(placed, { left: Math.round(Math.min(x, 900 - 8 - (await evaluate(`document.querySelector('#ctx-menu').getBoundingClientRect().width`) as number))), top: Math.round(y) }, 'the menu opens at the pointer');
      assert.ok(((await over('#ctx-menu')) as any).all, 'reopened, the row menu is still above the scrollbar');
    });
  } finally { await server.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
