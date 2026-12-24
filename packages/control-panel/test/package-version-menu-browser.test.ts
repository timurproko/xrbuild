import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

test('Build package version menu previews choices and saves the selected bump', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'version-menu-browser' });
  const project = path.join(workspace, 'projects/Apps/version-menu');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Version menu', kind: 'app', entry: 'dist', display: 'desktop', inputs: [], plugins: { 'desktop-package': { id: 'VersionMenu', version: '2.4.7' } } }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Version menu</title>');
  const reserve = http.createServer();
  await new Promise<void>(resolve => reserve.listen(0, '127.0.0.1', resolve));
  const port = (reserve.address() as { port: number }).port;
  await new Promise<void>(resolve => reserve.close(() => resolve()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  const saved = async () => JSON.parse(await fs.readFile(path.join(project, 'app.json'), 'utf8')).plugins['desktop-package'].version;
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      const until = async (condition: string, message: string) => {
        for (let i = 0; i < 100; i++) { if (await evaluate(condition)) return; await sleep(50); }
        assert.fail(message);
      };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(button => button.textContent.trim() === 'Version menu').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`document.querySelector('#act-version')?.value === '2.4.7'`, 'the saved version appears');
      await evaluate(`(() => { const input = document.querySelector('#act-version'); window.versionEvents = []; document.addEventListener('input', event => { if (event.target === input) window.versionEvents.push(event.target.value); }); input.addEventListener('focus', () => window.versionEvents.push('focus')); input.addEventListener('contextmenu', event => window.contextPrevented = event.defaultPrevented); document.querySelector('[data-surface="build"]').focus(); })()`);
      const point = await evaluate(`(() => { const r = document.querySelector('#act-version').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'right', buttons: 2, clickCount: 1, ...point });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'right', buttons: 0, clickCount: 1, ...point });
      await until(`!document.querySelector('#version-menu').hidden`, 'right-click opens the version menu');
      assert.deepEqual(await evaluate(`(() => { const menu = document.querySelector('#version-menu'); return [document.querySelectorAll('#version-menu').length, menu.classList.contains('menu'), menu.classList.contains('xrb-menu')]; })()`), [1, true, true], 'the shared version menu keeps its DOM contract');
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('#version-menu [role="menuitem"]')].map(item => [item.dataset.versionBump, item.textContent.trim(), item.disabled])`), [['patch', 'Patch2.4.8', false], ['minor', 'Minor2.5.0', false], ['major', 'Major3.0.0', false]]);
      assert.equal(await evaluate(`window.contextPrevented`), true, 'the handled context menu prevents the native menu');
      assert.deepEqual(await evaluate(`window.versionEvents`), [], 'right-click does not focus the version input');
      await evaluate(`document.querySelector('#version-menu [data-version-bump="minor"]').click()`);
      await until(`window.versionEvents.includes('2.5.0')`, 'the bubbling input event carries the selected version');
      for (let i = 0; i < 100 && await saved() !== '2.5.0'; i++) await sleep(50);
      assert.equal(await saved(), '2.5.0', 'the bump saves without a second commit');
      await until(`document.querySelector('#act-version')?.value === '2.5.0'`, 'the saved version returns after redraw');
      await evaluate(`(() => { const input = document.querySelector('#act-version'); input.value = '2.4'; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); })()`);
      assert.equal(await evaluate(`document.querySelector('#version-menu').hidden`), true, 'a version without three parts cannot open the increment menu');
      assert.equal(await saved(), '2.5.0', 'an uncommitted invalid menu target does not replace the saved version');
    });
  } finally { await server.close(); }
});
