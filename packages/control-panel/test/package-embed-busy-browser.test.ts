import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { packager } from '@xr-build/desktop-package/testing';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { choosePackageMode, PACKAGE_MODE, PACKAGE_MODE_BUSY, PACKAGE_MODE_LABEL, PACKAGE_MODE_READY } from './package-mode.fixture.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

test('the package mode dropdown spins in its chevron\'s place while its choice saves, keeps its width and ignores presses until it is saved', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '../../..');
  const workspace = await temporaryDirectory(t, { prefix: 'embed-busy-browser' });
  const project = path.join(workspace, 'projects/Apps/embed-busy');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'app.json'), JSON.stringify({ name: 'Embed busy', kind: 'app', entry: 'dist', display: 'desktop', inputs: [] }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<title>Embed busy</title>');
  const reserve = http.createServer(); await new Promise<void>(r => reserve.listen(0, '127.0.0.1', r));
  const port = (reserve.address() as { port: number }).port; await new Promise<void>(r => reserve.close(() => r()));
  const server = createServer({ repo, workspace, port });
  server.panel.packagers = { found: [{ dir: repo, packager }], problems: [] };
  server.panel.publishers = { found: [], problems: [] };
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  try {
    await withBrowser(async ({ navigate, evaluate, send }) => {
      // The spinner stands still when motion is turned off, as Windows runners report it, so it is read with motion on.
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
      // Hold the manifest write so the save is observably in progress.
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `
        const originalFetch = window.fetch;
        window.__manifestWrites = [];
        window.fetch = async (...args) => {
          if (String(args[0]).endsWith('/api/projects/embed-busy/manifest') && args[1]?.method === 'PUT') {
            window.__manifestWrites.push(JSON.parse(args[1].body).manifest);
            if (window.__holdNextManifest) { window.__holdNextManifest = false; await new Promise(resolve => window.__releaseManifest = resolve); }
          }
          return originalFetch(...args);
        };
      ` });
      const until = async (expression: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(100); } assert.fail(expression); };
      await navigate(server.url, `!!document.querySelector('[data-surface="build"]')`);
      await evaluate(`[...document.querySelectorAll('nav button')].find(b => b.textContent.trim() === 'Embed busy').click()`);
      await evaluate(`document.querySelector('[data-surface="build"]').click()`);
      await until(`${PACKAGE_MODE_LABEL} === 'Embedded' && ${PACKAGE_MODE_READY}`);
      // The owner asked that the pill not grow while its choice saves: the spinner takes the chevron's place, and the
      // chevron returns after. Centres are measured from the button's end edge, where both marks sit.
      const pill = async () => evaluate(`(() => {
        const button = ${PACKAGE_MODE}, chevron = getComputedStyle(button, '::after'), spinner = getComputedStyle(button, '::before');
        return { width: button.getBoundingClientRect().width, chevron: chevron.visibility,
          chevronCentre: parseFloat(chevron.right) + (parseFloat(chevron.width) + parseFloat(chevron.borderRightWidth)) / 2,
          spinnerCentre: spinner.content === 'none' ? null : parseFloat(spinner.right) + parseFloat(spinner.width) / 2 };
      })()`) as Promise<{ width: number; chevron: string; chevronCentre: number; spinnerCentre: number | null }>;
      const idle = await pill();
      assert.equal(idle.chevron, 'visible', 'the idle pill shows its chevron');
      await evaluate(`window.__holdNextManifest = true`);
      await choosePackageMode(evaluate, 'Published');
      await until(`!!window.__releaseManifest`);
      assert.equal(await evaluate(PACKAGE_MODE_BUSY), true, 'the dropdown is busy while its choice saves');
      assert.equal(await evaluate(`${PACKAGE_MODE}.disabled`), true, 'it takes no press while busy');
      assert.equal(await evaluate(`getComputedStyle(${PACKAGE_MODE}, '::before').animationName`), 'ds-spin', 'a spinner shows in the pill');
      const saving = await pill();
      assert.equal(saving.width, idle.width, 'the pill keeps its width while its choice saves');
      assert.deepEqual([saving.chevron, saving.spinnerCentre], ['hidden', idle.chevronCentre], 'the spinner takes the chevron\'s place');
      assert.equal(await evaluate(PACKAGE_MODE_LABEL), 'Published', 'the new choice is shown at once');
      // A second press during the save opens no list, so it cannot choose again.
      await evaluate(`${PACKAGE_MODE}.click()`);
      await sleep(150);
      assert.equal(await evaluate(`[...document.querySelectorAll('.dropdown-list')].some(list => list.getClientRects().length && list.querySelector('[role="option"]'))`), false, 'a press during the save opens no list');
      await evaluate(`window.__releaseManifest()`);
      await until(`!${PACKAGE_MODE_BUSY}`);
      await sleep(300);
      assert.equal(await evaluate(PACKAGE_MODE_LABEL), 'Published', 'the saved choice stays');
      const after = await pill();
      assert.deepEqual([after.width, after.chevron], [idle.width, 'visible'], 'the chevron returns and the pill keeps its width after the save');
      assert.equal(await evaluate(`window.__manifestWrites.length`), 1, 'one press, one save');
      const saved = JSON.parse(await fs.readFile(path.join(project, 'app.json'), 'utf8'));
      assert.equal(saved.plugins?.['desktop-package']?.embed, 'false');
    });
  } finally { await server.close(); }
});
