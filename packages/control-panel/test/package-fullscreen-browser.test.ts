import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

test('Build takes Fullscreen from the Run values: no Build toggle, General shows what the package starts with', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'package-fullscreen' });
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
      await until(`!!document.querySelector('#component-settings #act-fullscreen') && !!document.querySelector('.component-settings-card .run-presets-menu [data-presets-button]')`);
      assert.equal(await evaluate(`!!document.querySelector('#act-package-fullscreen')`), false, 'Build has no Fullscreen toggle of its own');
      assert.equal(await evaluate(`!!document.querySelector('#build-settings #act-fullscreen, [name="runPreset"], .run-chips')`), false, 'Fullscreen is General\'s, with no Run preset dropdown or chips');
      assert.equal(await evaluate(`document.querySelector('#component-settings #act-fullscreen').checked`), false);
      await evaluate(`document.querySelector('[data-surface="display"]').click()`);
      await until(`document.querySelector('[data-surface="display"]').getAttribute('aria-selected')==='true' && !!document.querySelector('#component-settings #act-fullscreen') && !!document.querySelector('.run-presets-menu [data-presets-button]')`);
      await evaluate(`document.querySelector('#component-settings #act-fullscreen').click()`);
      await until(`document.querySelector('.run-presets-menu [data-presets-button]').classList.contains('xrb-presets-custom')`);
      // The page shows the edit before its save lands. A save still in flight when the panel closes writes config/ into the
      // workspace during teardown removal, so the test waits for the saved Run values first.
      await until(`fetch('/api/projects/full-proof/portable-run').then(r=>r.json()).then(v=>v.values?.general?.fullscreen===true)`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`document.querySelector('[data-surface="build"]').getAttribute('aria-selected')==='true' && document.querySelector('#component-settings #act-fullscreen')?.checked === true`);
    });
  } finally { await server.close(); }
});
