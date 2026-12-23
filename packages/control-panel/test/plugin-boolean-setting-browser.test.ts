import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('a boolean plugin setting takes one column of its settings card, with its description in that column', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'plugin-boolean' }), core = path.join(root, 'core'), plugin = path.join(root, 'plugins/mock-input');
  await fs.mkdir(core); await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Mock tracking', type: 'input', version: '1.0.0', settings: [
    { key: 'calibration', label: 'Calibration data path', section: 'Tracking', type: 'text', default: '', hint: 'Rig calibration file; empty uses the default calibration.' },
    { key: 'area', label: 'Interaction area', section: 'Tracking', type: 'text', default: '', hint: 'Tracked box in calibration metres; empty uses the library default.' },
    { key: 'turnWait', label: 'Turn wait', section: 'Tracking', type: 'boolean', default: false,
      hint: 'Each hand pass waits for the rendered frame, so tracking and rendering take turns on the GPU; works only while rendering is synced with tracking.' },
  ] }));
  const port = await freePort(), panel = createServer({ repo: core, workspace: root, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(panel.url + 'settings/', `!!document.querySelector('[data-plugin-settings] [name=turnWait]')`);
    const layout = await evaluate(`(() => {
      const field = name => document.querySelector('[data-plugin-settings] [name=' + name + ']').closest('.xrb-field-label');
      const box = element => element.getBoundingClientRect();
      const toggle = field('turnWait'), text = field('calibration'), form = box(toggle.closest('form'));
      const help = box(toggle.querySelector(':scope > .xrb-help'));
      return { width: box(toggle).width, column: box(text).width, left: box(toggle).left - box(text).left, form: form.width, helpLeft: help.left - box(toggle).left, helpRight: box(toggle).right - help.right };
    })()`);
    assert.ok(layout.column < layout.form / 2, 'the card has two columns');
    assert.ok(Math.abs(layout.width - layout.column) < 0.5, 'the boolean field is as wide as the text field above it');
    assert.ok(Math.abs(layout.left) < 0.5, 'it starts a row in the first column');
    assert.ok(layout.helpLeft > -0.5 && layout.helpRight > -0.5, 'its description stays inside its column');
  });
});
