import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { withBrowser, sleep } from './browser-fixture.ts';

test('pending plugin services show Rebuild in the status bar, so closing the toast keeps it at hand', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(scratch, 'status-rebuild-browser-'));
  const project = path.join(workspace, 'projects/Apps/pending');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Pending', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Pending</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  const pending = (value: boolean) => { (server.panel as unknown as { servicesPending: boolean }).servicesPending = value; };
  try {
    pending(true);
    const host = await fetch(new URL('/api/host', server.url)).then(r => r.json());
    assert.equal(host.componentsNeedRebuild, true, 'the host route reports what locks Publish and Build');
    pending(false);
    const settled = await fetch(new URL('/api/host', server.url)).then(r => r.json());
    pending(true);
    await withBrowser(async ({ navigate, evaluate }) => {
      const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(message); };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Pending').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`!!document.querySelector('[data-locked-by-rebuild]')`, 'Build is locked until rebuild');
      // A rebuild in progress already answers the notice: it hides while the job runs and returns if still needed.
      const toastShown = `!!document.querySelector('[data-toast-id="components-rebuild"]')`;
      await until(toastShown, 'the notice shows on the locked surface');
      let finish!: () => void;
      const rebuild = server.panel.jobs.start('host-rebuild', null, 'Rebuild', () => new Promise<void>(r => { finish = r; }));
      await until(`!${toastShown}`, 'the notice hides while the rebuild runs');
      await evaluate(`document.querySelector('[data-surface="publish"]').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await sleep(300);
      assert.equal(await evaluate(toastShown), false, 'and stays hidden when the surface renders again');
      finish(); await server.panel.jobs.wait(rebuild);
      await until(toastShown, 'the notice returns when the rebuild ends and the rebuild is still needed');
      // Closing the toast leaves the status bar's Rebuild to start it.
      await evaluate(`document.querySelector('[data-toast-id="components-rebuild"] .xrb-toast-close, [data-toast-id="components-rebuild"] button[aria-label="Close"], [data-toast-id="components-rebuild"] button[aria-label="Dismiss"]')?.click()`);
      await until(`(() => { const b = document.querySelector('[data-status-item="rebuild"]'); return !!b && !b.hidden && b.dataset.needed === 'true'; })()`, 'the status bar shows Rebuild');
      assert.match(await evaluate(`document.querySelector('[data-status-item="rebuild"]').dataset.tooltip`), /Components changed|Stop the running app/);

      // Changed page files want a Restart too: with both pending the badge reads Rebuild (it restarts the panel), and
      // Restart shows only once the rebuild is done and a restart is still needed.
      const shown = `[...document.querySelectorAll('[data-status-item]')].filter(b => !b.hidden && b.dataset.needed === 'true').map(b => b.dataset.statusItem)`;
      await evaluate(`document.xrbPanelAssetsChanged = true; document.xrbStatusBar.syncBlocked()`);
      await sleep(200);
      assert.deepEqual(await evaluate(shown), ['rebuild'], 'Rebuild, not Restart, while both are pending');
      await evaluate(`document.xrbStatusBar.set('rebuild', { needed: false, reason: '' })`);
      await until(`JSON.stringify(${shown}) === '["restart"]'`, 'Restart once the rebuild is done and a restart is still needed');
    });
    assert.equal(settled.componentsNeedRebuild, false, 'settled services need no rebuild');
  } finally { pending(false); await server.close(); await fs.rm(workspace, { recursive: true, force: true }); }
});
