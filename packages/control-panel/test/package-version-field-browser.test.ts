import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '../../desktop-package/src/packager.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('a package version set by hand stays through redraws and is saved for its platform', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'version-field-browser-'));
  const project = path.join(workspace, 'projects/Apps/version-field');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Version field', kind: 'app', entry: 'dist', display: 'desktop', inputs: [],
    plugins: { 'desktop-package': { id: 'VersionField', version: '0.1.3', lastPackaged: '0.1.2' } } }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Version field</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  const saved = async () => JSON.parse(await fs.readFile(path.join(project, 'app.json'), 'utf8')).plugins['desktop-package'].version;
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(message); };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Version field').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`document.querySelector('#act-version')?.value === '0.1.3'`, 'the stored version shows');
      await evaluate(`document.querySelector('#act-version').focus(); document.querySelector('#act-version').select()`);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
      await send('Input.insertText', { text: '0.1.0' });
      // A redraw while it is typed (another save, a package list change) leaves it alone.
      server.panel.hub.send('projects-changed', {}); await sleep(600);
      assert.equal(await evaluate(`document.querySelector('#act-version').value`), '0.1.0', 'a redraw while typing keeps the typed version');
      // A slow save keeps the typed version and shows a spinner on the field until it lands.
      await evaluate(`(() => { const original = window.fetch; window.fetch = async (...a) => { if (String(a[0]).endsWith('/manifest') && a[1]?.method === 'PUT') await new Promise(r => setTimeout(r, 800)); return original(...a); }; })()`);
      await evaluate(`window.__seen = new Set(); window.__watch = setInterval(() => { const i = document.querySelector('#act-version'); window.__seen.add(i?.value); }, 5)`);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await until(`document.querySelector('.version-field')?.getAttribute('aria-busy') === 'true'`, 'Enter saves, with a spinner while the save takes time');
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('.version-field > label'), '::after').animationName`), 'xrb-spin');
      for (let i = 0; i < 60 && await saved() !== '0.1.0'; i++) await sleep(100);
      assert.equal(await saved(), '0.1.0', 'Enter saves the version for this platform');
      await until(`!document.querySelector('.version-field')?.hasAttribute('aria-busy')`, 'the spinner goes once the save lands');
      assert.deepEqual(await evaluate(`(clearInterval(__watch), [...__seen])`), ['0.1.0'], 'the field never shows the earlier version while saving');
      server.panel.hub.send('projects-changed', {}); await sleep(600);
      assert.equal(await evaluate(`document.querySelector('#act-version').value`), '0.1.0', 'later redraws show the saved version');
      // A malformed version is refused and not saved.
      await evaluate(`(() => { const i = document.querySelector('#act-version'); i.focus(); i.value = '0.1.'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await until(`/dotted numbers/.test(document.querySelector('#detail').textContent)`, 'a malformed version shows an error');
      assert.equal(await saved(), '0.1.0');
    });
  } finally { await server.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
