import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { createServer } from '../src/server.ts';
import type { Job } from '../src/jobs.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

/** The panel on a workspace holding one app whose Desktop package is at version 0.1.3, its 0.1.2 already built. */
async function versionFieldPanel(t: TestContext, prefix: string) {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix });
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
  return { server, project, saved };
}

test('a package version set by hand stays through redraws and is saved for its platform', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { server, saved } = await versionFieldPanel(t, 'version-field-browser');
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
  } finally { await server.close(); }
});

// Reported bug: after a package build the Package version box kept the version just built, and showed the next one only
// once the platform tab was switched away and back.
test('a finished package build shows the next package version on the Build tab without a tab switch', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { server, project } = await versionFieldPanel(t, 'version-after-build');
  // The page's real Build request reaches the panel; only the build itself is stood in for. It waits for the test, then
  // leaves app.json as a finished build does: lastPackaged is the version built and version the next one.
  let release!: () => void, job: Job | undefined;
  const released = new Promise<void>(resolve => { release = resolve; });
  server.panel.packageBuild = async p => (job = server.panel.jobs.start('package', p.id, 'build and package: VersionField 0.1.3', async () => {
    await released;
    const manifest = JSON.parse(await fs.readFile(path.join(project, 'app.json'), 'utf8'));
    manifest.plugins['desktop-package'] = { ...manifest.plugins['desktop-package'], lastPackaged: '0.1.3', version: '0.1.4' };
    await fs.writeFile(path.join(project, 'app.json'), JSON.stringify(manifest));
  }));
  try {
    await withBrowser(async ({ navigate, evaluate }) => {
      const until = async (expression: string, message: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(message); };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Version field').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`document.querySelector('#act-version')?.value === '0.1.3' && document.querySelector('#act-package')?.disabled === false`, 'the stored version shows beside Build');
      await evaluate(`document.querySelector('#act-package').click()`);
      for (let i = 0; i < 200 && !job; i++) await sleep(50);
      assert.ok(job, 'Build asks the panel to build the package');
      release();
      assert.equal((await server.panel.jobs.wait(job)).state, 'done');
      await until(`document.querySelector('#act-version').value === '0.1.4'`, 'the next version shows once the build has finished');
      assert.equal(await evaluate(`document.querySelector('[data-surface="build"]').getAttribute('aria-selected')`), 'true', 'the Build tab stays the one shown');
    });
  } finally { release?.(); await server.close(); }
});
