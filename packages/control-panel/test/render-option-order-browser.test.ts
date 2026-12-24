import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

// The Render menu order request applies to the options as shown, not the order of the runtime's modes.
test('Render lists Off before Auto without changing the selected value', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45_000 }, async t => {
  const { server } = await componentSettingsFixture(t, { launcher: { rendering: { antialias: 'off', ambientOcclusion: 'off' } } });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url, `!!document.querySelector('[data-id="launcher"]')`);
    await evaluate(`document.querySelector('[data-id="launcher"]').click()`);
    const until = async (condition: string, message: string) => {
      for (let i = 0; i < 80; i++) {
        if (await evaluate(condition)) return;
        await sleep(50);
      }
      assert.fail(message);
    };
    const renderTab = `document.querySelector('#settings-tab-render')`;
    await until(`!!${renderTab}`, 'Render is available for this app');
    await evaluate(`${renderTab}.click()`);

    const button = (field: string) => `document.querySelector('[name="rendering.${field}"]')?.closest('.dropdown')?.querySelector('.dropdown-btn')`;
    await until(`${button('antialias')}?.textContent.trim() === 'Off'`, 'the app’s configured Anti-aliasing value is displayed');
    const open = async (field: string) => {
      await evaluate(`${button(field)}.click()`);
      // A late read can redraw Settings between the click and this read. The redraw makes a new button that says
      // aria-expanded false, and the open list rebinds to it on the next frame. Wait for that instead of reading at once.
      await until(`${button(field)}?.getAttribute('aria-expanded') === 'true' && !!document.querySelector('.dropdown-list')`, `the ${field} list opens`);
      return evaluate(`[...document.querySelectorAll('.dropdown-list [role="option"]')].map(option => option.textContent.trim())`);
    };
    assert.deepEqual(await open('antialias'), ['Off', 'Auto', 'MSAA 2x', 'MSAA 4x', 'MSAA 8x', 'FXAA', 'SMAA']);
    assert.equal(await evaluate(`document.querySelector('.dropdown-list [aria-selected="true"]').textContent.trim()`), 'Off');
    const proof = process.env.XRB_PROOF_DIR;
    if (proof) {
      const clip = await evaluate(`(() => {
        const field = ${button('antialias')}.getBoundingClientRect();
        const list = document.querySelector('.dropdown-list').getBoundingClientRect();
        const x = Math.min(field.left, list.left) - 16, y = Math.min(field.top - 24, list.top) - 16;
        return { x, y, width: Math.max(field.right, list.right) + 16 - x, height: Math.max(field.bottom, list.bottom) + 16 - y, scale: 1 };
      })()`);
      const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
      await fs.mkdir(proof, { recursive: true });
      await fs.writeFile(path.join(proof, 'render-antialias-order.png'), Buffer.from(data, 'base64'));
    }
    assert.deepEqual(await open('ambientOcclusion'), ['Off', 'Half', 'Full']);
  });
});
