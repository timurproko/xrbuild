import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { packager } from '@xr-build/desktop-package/testing';
import { REPO } from '../src/env.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

// The Build layout request puts Embedded opposite the platform buttons, like Dev server on Run.
test('Build aligns Embedded to the same Platform row edge as Run aligns Dev server', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45_000 }, async t => {
  const { server, local } = await componentSettingsFixture(t, {
    launcher: { name: 'Gallery viewer', scripts: { dev: 'dev' }, plugins: { 'desktop-package': { title: 'Gallery viewer', id: 'GalleryViewer' } } },
  });
  await fs.writeFile(path.join(local, 'package.json'), JSON.stringify({ name: 'gallery-viewer', private: true, scripts: { dev: 'vite' } }));
  server.panel.packagers = { found: [{ dir: REPO, packager }], problems: [] };
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 914, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
    const launcher = `document.querySelector('button.proj[data-id="launcher"]')`;
    await navigate(server.url, `!!${launcher}`);
    await evaluate(`${launcher}.click()`);
    const until = async (selector: string) => {
      for (let i = 0; i < 100; i++) {
        if (await evaluate(`!!document.querySelector(${JSON.stringify(selector)})?.getClientRects().length`)) return;
        await sleep(50);
      }
      assert.fail(`${selector} did not appear on Gallery viewer: ${await evaluate(`document.querySelector('#detail')?.innerText.slice(0, 400)`)}`);
    };
    const capture = async (name: string) => {
      const proof = process.env.XRB_PROOF_DIR;
      if (!proof) return;
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await fs.mkdir(proof, { recursive: true });
      await fs.writeFile(path.join(proof, `${name}.png`), Buffer.from(data, 'base64'));
    };
    const layout = (control: string) => evaluate(`(async () => {
      await document.fonts.ready;
      const control = document.querySelector(${JSON.stringify(control)});
      const pill = (control.labels?.[0] ?? control).getBoundingClientRect();
      const row = control.closest('.settings-toolbar').getBoundingClientRect();
      const platforms = document.querySelector('#settings [role="group"][aria-label="Platform"]').getBoundingClientRect();
      return { rightGap: row.right - pill.right, separate: pill.left > platforms.right,
        sameRow: pill.top >= platforms.top && pill.bottom <= platforms.bottom };
    })()`);
    await until('#act-dev');
    const run = await layout('#act-dev');
    await capture('run-dev-server-aligned');
    await evaluate(`document.querySelector('[role="tab"][data-surface="build"]').click()`);
    await until('#act-embed');
    const build = await layout('#act-embed');
    assert.deepEqual(build, { rightGap: run.rightGap, separate: true, sameRow: true }, 'Embedded shares the row edge with Dev server and stays beside the platform buttons');
    await capture('build-embedded-aligned');
  });
});
