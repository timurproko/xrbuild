import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { withBrowser, sleep } from './browser-fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';

// A press on a Settings control completes when a background load answers while the mouse button is down. The defect, found
// while steadying the presets icon test: the load's redraw replaced the pressed control, the browser dropped the click,
// and a press on the presets icon or a switch did nothing.
test('a Settings press completes when a background load answers before its release', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'settings-press' });
  const dir = path.join(workspace, 'projects/unsorted/sample'); await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
  await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: 'sample', kind: 'app', entry: 'dist', target: 'host', display: 'desktop', inputs: ['mouse', 'keyboard'] }));
  await fs.writeFile(path.join(dir, 'dist/index.html'), '<title>sample</title>');
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  const client = runSettingsClient(server.url);
  const duplicate = async (folder: string) => {
    const response = await fetch(`${server.url}api/projects/sample/duplicate`, { method: 'POST', headers: { origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify({ folder, name: folder }) });
    assert.equal(response.status, 201, `another client duplicates the app as ${folder}`);
  };
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1200, deviceScaleFactor: 1, mobile: false });
    const wait = async (expression: string, message = expression) => { for (let i = 0; i < 150; i++) { if (await evaluate(expression)) return; await sleep(40); } assert.fail(message); };
    const at = async (selector: string) => {
      await wait(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});return !!e&&!e.disabled&&e.getBoundingClientRect().width>0})()`, `${selector} is shown`);
      return evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    };
    const click = async (selector: string) => {
      const point = await at(selector);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
    };
    // Another client duplicates the app while the button is down. The panel reloads its app list for it, and the copy shows
    // in the list in the same step that asks for the redraw, so the release comes after the load has answered.
    const pressDuringLoad = async (selector: string, copy: string) => {
      const point = await at(selector);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
      await duplicate(copy);
      await wait(`!!document.querySelector('button.proj[data-id="${copy}"]')`, `the app list shows ${copy} while the button is down`);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
    };
    await navigate(`${server.url}?project=sample`, `!!document.querySelector('[data-id="sample"]')`);
    await evaluate(`document.querySelector('[data-id="sample"]').click()`);
    await wait(`!!document.querySelector('[data-surface="display"]')`);
    await evaluate(`document.querySelector('[data-surface="display"]').click()`);
    // Press on the settled page, so the only load that answers during the press is the one this test starts.
    const output = `document.querySelector('#component-settings [name="display"]')?.closest('.dropdown')?.querySelector('.dropdown-btn')`;
    await wait(`document.body.dataset.panelLoaded !== undefined && !!${output} && ${output}.textContent.trim() !== 'Refreshing' && !!document.querySelector('#component-settings .cursor-preview img') && !!document.querySelector('#act-fullscreen')`, 'Settings has the reads it started');

    const presets = '.component-settings-card .settings-owner-heading .run-presets-menu';
    await evaluate(`void (window.pressedCard = document.querySelector('#act-fullscreen'))`);
    await pressDuringLoad(`${presets} [data-presets-button]`, 'sample-copy-a');
    await wait(`(()=>{const m=document.querySelector(${JSON.stringify(`${presets} .ds-preset-menu`)});if(!m||m.hidden)return false;const r=m.getBoundingClientRect();return r.height>0&&document.elementFromPoint(r.x+r.width/2,r.y+Math.min(12,r.height/2))?.closest('.ds-preset-menu')===m&&/Save preset/.test(m.textContent)})()`, 'the presets menu opens on the press');
    await wait(`!window.pressedCard.isConnected && !!document.querySelector('#act-fullscreen')`, 'the redraw the app list asked for runs after the release');
    await click(`${presets} [data-presets-button]`);
    await wait(`document.querySelector(${JSON.stringify(`${presets} .ds-preset-menu`)})?.hidden !== false`, 'a second click closes the menu');

    assert.equal(await evaluate(`document.querySelector('#act-fullscreen').checked`), false, 'Fullscreen starts off');
    await pressDuringLoad('#act-fullscreen', 'sample-copy-b');
    await wait(`document.querySelector('#act-fullscreen').checked`, 'the Fullscreen switch turns on');
    for (let i = 0; i < 150 && (await client.view('sample')).values?.general?.fullscreen !== true; i++) await sleep(40);
    assert.equal((await client.view('sample')).values?.general?.fullscreen, true, 'the app saves Fullscreen on');
  });
});
