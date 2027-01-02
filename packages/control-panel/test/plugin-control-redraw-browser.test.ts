import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

for (const page of ['settings', 'plugins'] as const) {
  test(`${page} keeps an open plugin dropdown through an inventory redraw`, { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
    const root = await temporaryDirectory(t, { prefix: 'plugin-control-redraw' });
    const core = path.join(root, 'core'), plugin = path.join(root, 'plugins/mock-tracker');
    await fs.mkdir(core);
    await fs.mkdir(plugin, { recursive: true });
    await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Mock tracking', type: 'input', version: '1.0.0', settings: [
      { key: 'mode', label: 'Mode', type: 'select', default: 'standard', options: [{ value: 'standard', label: 'Standard' }, { value: 'precise', label: 'Precise' }] },
      { key: 'smoothing', label: 'Smoothing', type: 'boolean', default: false },
    ] }));
    const prefs = path.join(root, 'xrb-plugins.json');
    const panel = createServer({ repo: core, workspace: root, port: await freePort() });
    await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
    onTeardown(t, () => panel.close());

    await withBrowser(async ({ navigate, evaluate, send }) => {
      await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });
      const form = 'document.querySelector("[data-plugin-settings]")';
      const button = `${form}.querySelector('.dropdown-btn')`, smoothing = `${form}.querySelector('[name=smoothing]')`;
      const option = `[...document.querySelectorAll('.dropdown-list [role=option]')].find(item => item.textContent.trim() === 'Precise')`;
      const sidebar = `import('/state/panel-store.ts').then(({ panelStore }) => panelStore.${page === 'settings' ? 'settingsFilters' : 'pluginList'}.getSnapshot())`;
      const wait = async (js: string, message: string) => {
        for (let i = 0; i < 150; i++) { if (await evaluate(js)) return; await sleep(30); }
        assert.fail(message);
      };
      const click = async (js: string) => {
        const point = await evaluate(`(() => { const r = (${js}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
      };
      await navigate(`${panel.url}${page}/`, `!!${form} && document.body.hasAttribute('data-panel-loaded')`);
      for (let i = 0; i < 150 && !panel.hub.size; i++) await sleep(30);
      assert.ok(panel.hub.size, 'the page is listening for project changes');
      await click(button);
      await wait(`!!(${option})`, 'the dropdown is open');
      await evaluate(`${sidebar}.then(snapshot => { window.__sidebar = snapshot; window.__button = ${button}; window.__option = ${option}; })`);
      // A newer inventory contains a saved change to another field, while the dropdown still shows the old form.
      await fs.writeFile(prefs, JSON.stringify({ settings: { 'mock-tracker': { smoothing: true } } }));
      panel.hub.send('projects-changed', {});
      await wait(`${sidebar}.then(snapshot => snapshot !== window.__sidebar)`, 'the page received a fresh inventory');
      assert.equal(await evaluate(`${button} === window.__button && (${option}) === window.__option && ${button}.getAttribute('aria-expanded') === 'true'`), true, 'the same open dropdown and option survived the redraw');
      assert.equal(await evaluate(`${smoothing}.checked`), false, 'the open form still shows the last drawn value');
      await click(option);
      await wait(`${button}.textContent.trim() === 'Precise' && ${smoothing}.checked && !document.querySelector('.dropdown-list')`, 'the choice and the newer saved value both appear when the list closes');
      const saved = JSON.parse(await fs.readFile(prefs, 'utf8'));
      assert.deepEqual(saved.settings['mock-tracker'], { mode: 'precise', smoothing: true });
    });
  });
}
