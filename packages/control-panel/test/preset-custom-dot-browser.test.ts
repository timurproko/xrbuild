import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// Intent, as requested: a presets button marks Custom values with the same blue dot on every page. The Hands and Debug
// pages drew it grey while the Apps Settings header drew it blue.
test('the Custom dot on a presets button is the accent blue on the Apps, Hands and Debug pages', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'preset-custom-dot' });
  const dir = path.join(workspace, 'projects/unsorted/sample'); await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
  await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: 'sample', kind: 'app', entry: 'dist', target: 'host', display: 'desktop', inputs: ['mouse', 'keyboard', 'hand'] }));
  await fs.writeFile(path.join(dir, 'dist/index.html'), '<title>sample</title>');
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    const wait = async (expression: string, message = expression) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(40); } assert.fail(message); };
    const custom = (button: string) => `document.querySelector(${JSON.stringify(button)})?.classList.contains('xrb-presets-custom')`;
    // The dot's color beside the theme's accent, both as the page computes them.
    const dot = (button: string) => evaluate(`(()=>{const probe=document.createElement('i');probe.style.color='var(--accent)';document.body.append(probe);
      const accent=getComputedStyle(probe).color;probe.remove();return{dot:getComputedStyle(document.querySelector(${JSON.stringify(button)}),'::after').backgroundColor,accent}})()`);

    const apps = '.component-settings-card .run-presets [data-presets-button]';
    await navigate(`${server.url}?project=sample`, `!!document.querySelector('[data-id="sample"]')`);
    await evaluate(`document.querySelector('[data-id="sample"]').click()`);
    await wait(`!!document.querySelector('#component-settings #act-fullscreen') && document.querySelector(${JSON.stringify(apps)})?.disabled === false`);
    if (!(await evaluate(custom(apps)))) await evaluate(`document.querySelector('#act-fullscreen').click()`);
    await wait(custom(apps), 'Apps: Fullscreen differs from every Run preset');
    const onApps = await dot(apps);
    assert.equal(onApps.dot, onApps.accent, 'Apps');

    const hands = '.hands-presets [data-presets-button]';
    await navigate(server.url + 'hands/', `!!document.querySelector(${JSON.stringify(hands)}) && !!document.querySelector('[data-field="sizeFactor"]')?.value`);
    if (!(await evaluate(custom(hands)))) await evaluate(`(()=>{const e=document.querySelector('[data-field="offsetMm.x"]');e.value='32';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    await wait(custom(hands), 'Hands: an offset differs from every Hands preset');
    const onHands = await dot(hands);
    assert.equal(onHands.dot, onHands.accent, 'Hands');

    const debug = '#debug-presets [data-presets-button]';
    await navigate(server.url + 'debug/', `!!document.querySelector(${JSON.stringify(debug)}) && !!document.querySelector('.debug-remove')`);
    if (!(await evaluate(custom(debug)))) await evaluate(`document.querySelector('.debug-remove').click()`);
    await wait(custom(debug), 'Debug: the board shows widgets no preset holds');
    const onDebug = await dot(debug);
    assert.equal(onDebug.dot, onDebug.accent, 'Debug');
  });
});
