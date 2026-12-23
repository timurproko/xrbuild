import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { storeDebugLayouts } from './run-settings.client.ts';

// Source: the requests that overlay settings changed while an app runs apply to it at once, and that a gear on the Runtime
// card's DEBUG tab opens a dialog like the Hands one holding only the overlay settings, without the widgets.
test('the gear on the DEBUG tab opens the overlay settings alone, and a running app shows a change made there at once', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'overlay-dialog' });
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.cp(path.join(REPO, 'embedded/plugins/debug'), path.join(repo, 'embedded/plugins/debug'), { recursive: true });
  await fs.cp(path.join(REPO, 'packages/charts/src'), path.join(repo, 'packages/charts/src'), { recursive: true });
  await fs.mkdir(path.join(workspace, 'projects/unsorted/sample'), { recursive: true });
  await fs.writeFile(path.join(workspace, 'projects/unsorted/sample/app.json'), JSON.stringify({ name: 'sample', kind: 'app', entry: 'dist', target: 'host' }));
  await storeDebugLayouts(workspace);
  const server = createServer({ repo, workspace, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());

  const runtimeRoot = path.dirname(fileURLToPath(import.meta.resolve('@app/runtime'))), entry = path.join(runtimeRoot, 'overlay-dialog-probe.js');
  const [bundle] = await build({ configFile: false, root: runtimeRoot, logLevel: 'silent',
    plugins: [{ name: 'overlay-dialog-probe', resolveId: id => id === entry ? id : null, load: id => id === entry ? `
      import * as THREE from 'three';
      import { createRuntime } from '@app/runtime';
      export default function start(debugJson) {
        globalThis.__APP_HOST__ = { version: 2, stereo: false, mouseEnabled: true, debugJson, setCursorStyle() {},
          display: { widthM: .596736, heightM: .335664, tiltRad: 0, pixelsW: 1280, pixelsH: 720, pointerSpansPanel: false },
          eye: { width: 1280, height: 720 }, channel: { url: 'ws://127.0.0.1:9/' }, hostNow: () => performance.now() };
        const renderer = new THREE.WebGLRenderer();
        document.body.append(renderer.domElement);
        const rt = createRuntime(renderer, {});
        const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 16 / 9, .01, 10);
        const loop = () => { rt.render(scene, camera); requestAnimationFrame(loop); }; loop();
      }` : null }],
    build: { write: false, target: 'es2022', lib: { entry, name: 'overlayDialogProbe', formats: ['iife'] }, minify: false },
  });

  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(message); };
    const click = async (expression: string) => {
      const r = await evaluate(`(${expression}).getBoundingClientRect().toJSON()`), x = r.left + r.width / 2, y = r.top + r.height / 2;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    };
    const dialog = `document.querySelector('.debug-overlay-dialog[open]')`;
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('panel.selected', 'sample'); localStorage.setItem('panel.appSettingsCollapsed', '1');` });
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    // The CI runners report reduced motion; asking for it here makes every machine hide the overlay the same way.
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await navigate(server.url, `!!document.querySelector('#settings-tab-debug')`);
    await click(`document.querySelector('#settings-tab-debug')`);
    await until(`!document.querySelector('#settings-section-debug').hidden`, 'the DEBUG tab shows');
    await click(`document.querySelector('#settings-section-debug [data-debug-overlay-settings]')`);
    await until(`!!${dialog}?.querySelector('.debug-overlay-body:not(.is-loading) #debug-overlay-dialog-toolbar')`, 'the gear opens the overlay settings');
    assert.deepEqual(await evaluate(`[${dialog}.querySelector('h3').textContent, ${dialog}.querySelector('.debug-overlay-heading p').textContent]`), ['Debug', 'Overlay']);
    assert.deepEqual(await evaluate(`Array.from(${dialog}.querySelectorAll('#debug-overlay-dialog-root > .xrb-field-label'), field => field.firstChild.textContent)`),
      ['Position', 'Bar position', 'Size', 'Opacity', 'Shortcut'], 'the overlay settings, in the Debug page\'s order');
    assert.equal(await evaluate(`${dialog}.querySelectorAll('.debug-widget-item, #debug-board, [data-presets-button]').length`), 0, 'no widgets and no presets');

    // The app starts while the dialog is open: a managed run of this panel, its overlay shown with its shortcut.
    const run = { ...server.panel.runner.state(), phase: 'running' as const, projectId: 'sample', channelUrl: 'ws://127.0.0.1:9/', startedMs: 123, pid: null, debugLayoutIds: ['performance'] };
    server.panel.runner.state = () => run;
    server.panel.componentSettingsScope = params => params.get('project') === 'sample' && params.get('run') === 'secret';
    const config = await (server.panel as any).debugTools.composed(['performance'], server.url);
    await evaluate(`new Promise(resolve => {
      const frame = document.createElement('iframe');
      frame.id = 'app-frame'; frame.style.cssText = 'position:fixed;left:0;top:0;width:1280px;height:720px;border:0;pointer-events:none';
      frame.src = ${JSON.stringify(`${server.url}charts/index.js?app-panel=${encodeURIComponent(server.url)}&app-project=sample&app-hand-profile-run=secret`)};
      frame.onload = resolve; document.body.prepend(frame);
    })`);
    const app = `document.querySelector('#app-frame').contentWindow`, shadow = `${app}.document.querySelector('.app-debug-overlay-host')?.shadowRoot`;
    await evaluate(`${app}.document.documentElement.replaceChildren(${app}.document.createElement('head'), ${app}.document.createElement('body')); ${app}.document.body.style.cssText = 'margin:0;overflow:hidden';
      ${app}.eval(${JSON.stringify(`${bundle.output[0].code}; overlayDialogProbe(${JSON.stringify(JSON.stringify(config))})`)})`);
    const shortcut = (code: string) => evaluate(`${app}.document.dispatchEvent(new (${app}.KeyboardEvent)('keydown', { code: ${JSON.stringify(code)}, key: ${JSON.stringify(code.slice(-1).toLowerCase())}, ctrlKey: true, bubbles: true }))`);
    await shortcut('KeyD');
    await until(`${shadow}?.querySelectorAll('.app-debug-card').length >= 4`, 'the app shows its overlay');
    assert.equal(await evaluate(`${shadow}.querySelector('[role=toolbar]').dataset.edge`), 'top', 'the run started with the toolbar at the top');

    const field = (key: string) => `${dialog}.querySelector('#debug-overlay-dialog-${key}').closest('.dropdown')`;
    await click(`${field('toolbar')}.querySelector('.dropdown-btn')`);
    await until(`Array.from(document.querySelectorAll('.dropdown-list [role="option"]')).some(option => option.textContent.trim() === 'Bottom' && option.checkVisibility())`, 'Bar position opens its list');
    await click(`Array.from(document.querySelectorAll('.dropdown-list [role="option"]')).find(option => option.textContent.trim() === 'Bottom')`);
    await until(`${shadow}.querySelector('[role=toolbar]').dataset.edge === 'bottom'`, 'the running app moves its toolbar to the bottom');
    assert.equal(await evaluate(`${shadow}.querySelectorAll('.app-debug-card').length`), 4, 'its cards stay');

    await click(`${dialog}.querySelector('#debug-overlay-dialog-shortcut')`);
    await until(`${dialog}.querySelector('#debug-overlay-dialog-shortcut').getAttribute('aria-pressed') === 'true'`, 'the shortcut records');
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', modifiers: 2, key: 'g', code: 'KeyG', windowsVirtualKeyCode: 71 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 2, key: 'g', code: 'KeyG', windowsVirtualKeyCode: 71 });
    await until(`${dialog}.querySelector('.xrb-help').textContent === 'Shortcut saved.'`, 'the new shortcut is saved');
    // Three more completed reads of the app's live state. The second began after the save, but a read's timing entry is
    // recorded when its body arrives, before the app has handled it; the app starts the third only after handling the second.
    const reads = `${app}.performance.getEntriesByType('resource').filter(entry => entry.name.includes('/api/debug/overlay?') && !/[?&]presets?=/.test(entry.name)).length`, seen = await evaluate(reads);
    await until(`${reads} >= ${seen + 3}`, 'the app reads its live state again');
    // With reduced motion a hidden overlay is removed at once, so the next read sees it gone.
    const hidden = `!${app}.document.querySelector('.app-debug-overlay-host')`;
    await shortcut('KeyD');
    assert.equal(await evaluate(hidden), false, 'the old shortcut no longer hides the overlay');
    await shortcut('KeyG');
    assert.equal(await evaluate(hidden), true, 'the new shortcut hides it');
  });
});
