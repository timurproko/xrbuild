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

// Source: the request for a Bar position dropdown (Top, Bottom) on the Debug page that sets where the debug overlay's bar
// shows, as one setting for every app that shows the overlay; until then the bar was always at the top of the screen.
test('Bar position on the Debug page puts every app\'s overlay toolbar at the bottom, with its cards above it and its lists opening upward', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'overlay-bar-position' });
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.cp(path.join(REPO, 'embedded/plugins/debug'), path.join(repo, 'embedded/plugins/debug'), { recursive: true });
  await fs.cp(path.join(REPO, 'packages/charts/src'), path.join(repo, 'packages/charts/src'), { recursive: true });
  await fs.mkdir(path.join(workspace, 'projects/unsorted/sample'), { recursive: true });
  await fs.writeFile(path.join(workspace, 'projects/unsorted/sample/app.json'), JSON.stringify({ name: 'sample', kind: 'app', entry: 'dist', target: 'host' }));
  // The built-in presets as a workspace saved them before Bar position existed: Performance's cards at the bottom.
  await storeDebugLayouts(workspace);
  const server = createServer({ repo, workspace, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());

  const runtimeRoot = path.dirname(fileURLToPath(import.meta.resolve('@app/runtime'))), entry = path.join(runtimeRoot, 'overlay-bar-position-probe.js');
  const [bundle] = await build({ configFile: false, root: runtimeRoot, logLevel: 'silent',
    plugins: [{ name: 'overlay-bar-position-probe', resolveId: id => id === entry ? id : null, load: id => id === entry ? `
      import * as THREE from 'three';
      import { createRuntime } from '@app/runtime';
      export default function start(debugJson, { stereo, eye, spans }) {
        globalThis.__APP_HOST__ = { version: 2, stereo, mouseEnabled: true, debugJson, setCursorStyle() {},
          display: { widthM: .596736, heightM: .335664, tiltRad: 0, pixelsW: 1280, pixelsH: 720, pointerSpansPanel: spans },
          eye, channel: { url: 'ws://127.0.0.1:9/' }, hostNow: () => performance.now() };
        const renderer = new THREE.WebGLRenderer();
        document.body.append(renderer.domElement);
        const rt = createRuntime(renderer, {});
        const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, eye.width / eye.height, .01, 10);
        const loop = () => { rt.render(scene, camera); requestAnimationFrame(loop); }; loop();
      }` : null }],
    build: { write: false, target: 'es2022', lib: { entry, name: 'overlayBarPositionProbe', formats: ['iife'] }, minify: false },
  });

  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(message); };
    const click = async (expression: string) => {
      const r = await evaluate(`(${expression}).getBoundingClientRect().toJSON()`), x = r.left + r.width / 2, y = r.top + r.height / 2;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    };
    const barField = `document.querySelector('#debug-overlay-toolbar').closest('.dropdown')`;
    const openOverlayTab = async () => {
      await navigate(server.url + 'debug/', `!!document.querySelector('#debug-root') && !document.querySelector('#debug-root').hidden && !!document.querySelector('#debug-overlay-tab')`);
      await click(`document.querySelector('#debug-overlay-tab')`);
      await until(`!document.querySelector('#debug-overlay').hidden && !!document.querySelector('#debug-overlay-toolbar')`, 'the Overlay tab shows Bar position');
    };
    const stored = async () => (await fetch(server.url + 'api/debug/presets').then(r => r.json()) as any).document.overlay;

    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await openOverlayTab();
    assert.deepEqual(await evaluate(`[${barField}.closest('.xrb-field-label').firstChild.textContent, ${barField}.querySelector('.dropdown-btn').textContent.trim()]`), ['Bar position', 'Top'], 'a workspace saved before the choice existed reads Top');
    await click(`${barField}.querySelector('.dropdown-btn')`);
    await until(`document.querySelectorAll('.dropdown-list [role="option"]').length === 2`, 'Bar position opens its list');
    assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.dropdown-list [role="option"]'), option => option.textContent.trim())`), ['Top', 'Bottom']);
    await click(`Array.from(document.querySelectorAll('.dropdown-list [role="option"]')).find(option => option.textContent.trim() === 'Bottom')`);
    for (let i = 0; i < 100 && (await stored()).toolbar !== 'bottom'; i++) await sleep(30);
    assert.deepEqual(await stored(), { position: 'bottom', opacity: 0.35, size: 'medium', toolbar: 'bottom' }, 'Bottom is saved with the other shared overlay options, which keep their values');
    await openOverlayTab();
    assert.equal(await evaluate(`${barField}.querySelector('.dropdown-btn').textContent.trim()`), 'Bottom', 'the Debug page shows the saved choice again');

    // Every app run takes the shared choice, whichever presets the app shows.
    const tools = (server.panel as any).debugTools;
    assert.equal((await tools.operationState()).overlay.toolbar, 'bottom');
    for (const layouts of [['performance'], ['cameras'], ['cameras', 'everything']]) assert.equal((await tools.composed(layouts, server.url)).preset.overlay.toolbar, 'bottom', `an app showing ${layouts.join(' and ')}`);

    const shadow = `document.querySelector('.app-debug-overlay-host').shadowRoot`;
    const geometry = `(() => {
      const rect = e => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; };
      return { bars: Array.from(${shadow}.querySelectorAll('[role=toolbar]'), rect), cards: Array.from(${shadow}.querySelectorAll('.app-debug-card'), rect) };
    })()`;
    const run = async (page: { width: number; height: number }, host: { stereo: boolean; spans: boolean; eye: { width: number; height: number } }) => {
      await send('Emulation.setDeviceMetricsOverride', { ...page, deviceScaleFactor: 1, mobile: false });
      await navigate(server.url + 'debug/', `!!document.querySelector('#debug-root')`);
      await evaluate(`document.documentElement.replaceChildren(document.createElement('head'), document.createElement('body')); document.body.style.cssText = 'margin:0;overflow:hidden'`);
      await evaluate(`${bundle.output[0].code}; overlayBarPositionProbe(${JSON.stringify(JSON.stringify(await tools.composed(['performance'], server.url)))}, ${JSON.stringify(host)})`);
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', modifiers: 2, key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 2, key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
      await until(`document.querySelector('.app-debug-overlay-host')?.shadowRoot.querySelectorAll('.app-debug-card').length >= ${host.stereo ? 8 : 4}`, 'Ctrl+D shows the overlay');
      await sleep(300);
    };

    // A 720-pixel output draws at Medium's normal size: the toolbar keeps 8 px from the bottom edge, and the cards, also at
    // the bottom, end 16 px above the toolbar (8 px apart plus the card sheet's 8 px padding), as they sit below a top toolbar.
    await run({ width: 1280, height: 720 }, { stereo: false, spans: false, eye: { width: 1280, height: 720 } });
    const flat = await evaluate(geometry);
    assert.equal(flat.bars.length, 1);
    assert.equal(flat.bars[0].bottom, 712, 'the toolbar sits at the bottom edge');
    assert.ok(Math.abs(Math.max(...flat.cards.map((card: any) => card.bottom)) - (flat.bars[0].top - 16)) < .5, `the cards end above the toolbar: ${JSON.stringify(flat)}`);
    await click(`${shadow}.querySelector('[aria-label="Overlay position"]')`);
    await until(`!!${shadow}.querySelector('[role=listbox][aria-label="Position"]')?.checkVisibility()`, 'the Position list opens');
    const list = await evaluate(`(() => { const l = ${shadow}.querySelector('[role=listbox][aria-label="Position"]').getBoundingClientRect(), b = ${shadow}.querySelector('[aria-label="Overlay position"]').getBoundingClientRect(); return { top: l.top, bottom: l.bottom, button: b.top }; })()`);
    assert.ok(list.bottom <= list.button && list.top >= 0, `the list opens upward inside the output: ${JSON.stringify(list)}`);
    // Cards moved to the top leave the bottom toolbar and reach the top edge, 8 px in as below a top toolbar.
    await click(`${shadow}.querySelector('[role=listbox][aria-label="Position"] [data-value="vertical:top"]')`);
    await until(`Math.min(...Array.from(${shadow}.querySelectorAll('.app-debug-card'), card => card.getBoundingClientRect().top)) === 8`, 'cards at the top reach the top edge');
    assert.equal((await evaluate(geometry)).bars[0].bottom, 712, 'the toolbar stays at the bottom');

    // In 3D each eye shows its own toolbar at its bottom edge.
    await run({ width: 2560, height: 720 }, { stereo: true, spans: false, eye: { width: 1280, height: 720 } });
    const stereo = await evaluate(geometry);
    assert.deepEqual(stereo.bars.map((bar: any) => [bar.bottom, bar.left < 1280 ? 'left eye' : 'right eye']), [[712, 'left eye'], [712, 'right eye']]);
    // On a woven display the mouse spans the panel: each eye shows a copy of one shared toolbar, also at its bottom edge.
    await run({ width: 2560, height: 720 }, { stereo: true, spans: true, eye: { width: 1280, height: 720 } });
    const woven = await evaluate(`Array.from(${shadow}.querySelectorAll('[role=toolbar][data-mirror]'), bar => { const r = bar.getBoundingClientRect(); return [r.bottom, r.left < 1280 ? 'left eye' : 'right eye']; })`);
    assert.deepEqual(woven, [[712, 'left eye'], [712, 'right eye']]);
  });
});
