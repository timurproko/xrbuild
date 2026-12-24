import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// Asked for so a tracker's calibration path and interaction area fold under Advanced inside their own Tracking section,
// with no divider line, as the publisher configuration's Advanced sits. The calibration path folds through the
// manifest's top-level advancedSettings list, asked for so the plugin still loads on a core older than the per-setting
// flag; the interaction area keeps that flag, and both land in the same fold.
test('a folded Advanced ends its own section without a line, keeps two columns and saves its fields', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'plugin-advanced' }), core = path.join(root, 'core'), plugin = path.join(root, 'plugins/mock-tracker');
  await fs.mkdir(core); await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Mock tracking', type: 'input', version: '1.0.0', advancedSettings: ['calibrationPath'], settings: [
    { key: 'calibrationPath', label: 'Calibration data path', section: 'Tracking', type: 'text', default: '', targetMachinePath: true, hint: 'Rig calibration file; empty uses the default calibration.' },
    { key: 'interactionArea', label: 'Interaction area', type: 'text', default: '', advanced: true, hint: 'Tracked box in calibration metres; empty uses the library default.' },
    { key: 'takeTurns', label: 'Take turns with rendering on GPU', type: 'boolean', default: false, hint: 'Tracking and rendering take turns on the GPU.' },
    { key: 'minCameras', label: 'Minimum cameras', section: 'Cameras', type: 'number', default: 0, min: 0, max: 8, step: 1, hint: 'Calibrated cameras needed to start, 0 for all.' },
  ] }));
  const port = await freePort(), panel = createServer({ repo: core, workspace: root, port });
  await new Promise<void>(resolve => panel.server.listen(port, '127.0.0.1', resolve));
  onTeardown(t, () => panel.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await navigate(panel.url + 'plugins/', `!!document.querySelector('[data-plugin-settings] details > summary')`);
    await evaluate(`document.querySelector('[data-plugin-settings] details > summary').click()`);
    const layout = await evaluate(`(() => {
      const form = document.querySelector('[data-plugin-settings]'), details = form.querySelector('details'), style = getComputedStyle(details);
      const box = name => form.querySelector('[name=' + name + ']').closest('.xrb-field-label').getBoundingClientRect();
      const item = name => [...form.children].find(child => child.contains(form.querySelector('[name=' + name + ']'))).getBoundingClientRect();
      const calibration = box('calibrationPath'), area = box('interactionArea'), cameras = box('minCameras'), fold = details.getBoundingClientRect();
      return { open: details.open, next: details.nextElementSibling?.textContent, line: style.borderTopWidth + ' ' + style.borderTopStyle,
        gap: fold.top - item('takeTurns').bottom - parseFloat(getComputedStyle(form).rowGap), width: fold.width, form: form.getBoundingClientRect().width,
        calibration: calibration.width, cameras: cameras.width, row: area.top - calibration.top, left: calibration.left - cameras.left };
    })()`);
    assert.equal(layout.open, true, 'the summary opens it');
    assert.equal(layout.next, 'Cameras', 'it ends Tracking, right before the next section heading');
    assert.equal(layout.line, '0px none', 'no divider line above it');
    assert.ok(Math.abs(layout.gap) < 0.5, 'it sits one field gap under Tracking\'s last field, with no section spacing');
    assert.ok(Math.abs(layout.width - layout.form) < 0.5, 'it spans the whole card');
    assert.ok(Math.abs(layout.calibration - layout.cameras) < 0.5 && Math.abs(layout.left) < 0.5, 'its fields take the card\'s columns');
    assert.ok(Math.abs(layout.row) < 0.5, 'its two fields share a row');
    await evaluate(`{ const input = document.querySelector('[data-plugin-settings] [name=calibrationPath]'); input.value = 'D:/rig/calibration.json'; input.dispatchEvent(new Event('change', { bubbles: true })); }`);
    const saved = async () => JSON.parse(await fs.readFile(path.join(root, 'xrb-plugins.json'), 'utf8').catch(() => '{}')).settings?.['mock-tracker'];
    for (const deadline = Date.now() + 10000; (await saved())?.calibrationPath !== 'D:/rig/calibration.json' && Date.now() < deadline;) await sleep(50);
    assert.deepEqual(await saved(), { calibrationPath: 'D:/rig/calibration.json' }, 'the folded field saves as any runtime setting does, storing only the chosen value');
  });
});
