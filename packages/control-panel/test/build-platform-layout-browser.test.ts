import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { packager } from '@xr-build/desktop-package/testing';
import { REPO } from '../src/env.ts';
import { withBrowser } from './browser-fixture.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

// The Build layout request puts Embedded opposite the platform buttons, like Dev server on Run.
test('Build aligns Embedded to the same Platform row edge as Run aligns Dev server', { skip: !process.env.XRB_TEST_BROWSER, timeout: 45_000 }, async t => {
  const { server, local } = await componentSettingsFixture(t, {
    launcher: { name: 'Gallery viewer', scripts: { dev: 'dev' }, plugins: { 'desktop-package': { title: 'Gallery viewer', id: 'GalleryViewer' } } },
  });
  await fs.writeFile(path.join(local, 'package.json'), JSON.stringify({ name: 'gallery-viewer', private: true, scripts: { dev: 'vite' } }));
  server.panel.packagers = { found: [{ dir: REPO, packager }], problems: [] };
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 914, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
    await navigate(`${server.url}?project=launcher`, `!!document.querySelector('#act-dev')`);
    const layout = (toggle: string) => evaluate(`(async () => {
      await document.fonts.ready;
      const checkbox = document.querySelector(${JSON.stringify(toggle)});
      const pill = checkbox.labels[0].getBoundingClientRect();
      const row = checkbox.closest('.settings-toolbar').getBoundingClientRect();
      const platforms = document.querySelector('#settings [role="group"][aria-label="Platform"]').getBoundingClientRect();
      return { rightGap: row.right - pill.right, separate: pill.left > platforms.right,
        sameRow: pill.top >= platforms.top && pill.bottom <= platforms.bottom };
    })()`);
    const run = await layout('#act-dev');
    await evaluate(`document.querySelector('[role="tab"][data-surface="build"]').click()`);
    const build = await layout('#act-embed');
    if (process.env.XRB_PROOF_DIR) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await fs.mkdir(process.env.XRB_PROOF_DIR, { recursive: true });
      await fs.writeFile(path.join(process.env.XRB_PROOF_DIR, 'build-embedded-aligned.png'), Buffer.from(data, 'base64'));
    }
    assert.deepEqual(build, { rightGap: run.rightGap, separate: true, sameRow: true }, 'Embedded shares the row edge with Dev server and stays beside the platform buttons');
  });
});
