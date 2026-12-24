import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// The requested App alignment keeps the first label at the same origin when the card changes view.
test('Application first tab and expanded heading share their text origin', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const { server } = await componentSettingsFixture(t, { launcher: {
    appSettings: [{ id: 'music', label: 'Music', type: 'toggle', default: true }],
  } });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await navigate(`${server.url}?project=launcher`, `!!document.querySelector('.app-settings-card [data-collapse="app"]')`);
    await evaluate(`(async () => { await document.fonts.ready; document.querySelector('.app-settings-card').scrollIntoView({ block: 'center', behavior: 'instant' }); })()`);
    const origin = (selector: string) => evaluate(`(() => {
      const heading = document.querySelector('.app-settings-card .settings-owner-heading');
      const label = heading.querySelector(${JSON.stringify(selector)});
      const range = new Range(); range.selectNodeContents(label);
      const text = range.getBoundingClientRect(), row = heading.getBoundingClientRect();
      return [text.x - row.x, text.y - row.y];
    })()`);
    const capture = async (name: string) => {
      if (!process.env.XRB_PROOF_DIR) return;
      await mkdir(process.env.XRB_PROOF_DIR, { recursive: true });
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(path.join(process.env.XRB_PROOF_DIR, name), Buffer.from(data, 'base64'));
    };
    const heading = await origin('#app-settings-title');
    await capture('app-heading-expanded.png');
    await evaluate(`document.querySelector('[data-collapse="app"]').click()`);
    const tab = await origin('.app-section-tabs [role="tab"]');
    await capture('app-heading-folded.png');
    assert.deepEqual(tab, heading, 'App text does not move when changing views');
  });
});
