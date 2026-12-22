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

// Source: the debug-module spec's requirement that the cursor is drawn above the overlay's widgets in 2D and 3D, from a
// reported defect: widgets pass the mouse through to the app, so the app's cursor drew behind every widget card.
test('while the debug overlay is shown, the cursor over a widget is drawn above it in 2D and 3D and clicks still reach the app', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'widget-cursor' });
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.cp(path.join(REPO, 'embedded/plugins/debug'), path.join(repo, 'embedded/plugins/debug'), { recursive: true });
  await fs.cp(path.join(REPO, 'packages/charts/src'), path.join(repo, 'packages/charts/src'), { recursive: true });
  await fs.mkdir(path.join(workspace, 'projects/unsorted/sample'), { recursive: true });
  await fs.writeFile(path.join(workspace, 'projects/unsorted/sample/app.json'), JSON.stringify({ name: 'sample', kind: 'app', entry: 'dist', target: 'host' }));
  const server = createServer({ repo, workspace, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());

  // A Desktop run in a 1920 x 1080 window on a 16:9 panel; in 3D each eye half is 960 wide and shows the whole panel.
  const runtimeRoot = path.dirname(fileURLToPath(import.meta.resolve('@app/runtime'))), entry = path.join(runtimeRoot, 'widget-cursor-probe.js');
  const [bundle] = await build({ configFile: false, root: runtimeRoot, logLevel: 'silent',
    plugins: [{ name: 'widget-cursor-probe', resolveId: id => id === entry ? id : null, load: id => id === entry ? `
      import * as THREE from 'three';
      import { createRuntime } from '@app/runtime';
      export default function start(debugJson, { stereo, pointerSpansPanel, cursor }) {
        globalThis.__APP_HOST__ = { version: 2, stereo, mouseEnabled: true, debugJson, setCursorStyle() {},
          display: { widthM: .596736, heightM: .335664, tiltRad: 0, pixelsW: 3840, pixelsH: 2160, pointerSpansPanel },
          eye: { width: 960, height: 1080 }, channel: { url: 'ws://127.0.0.1:9/' }, hostNow: () => performance.now() };
        const renderer = new THREE.WebGLRenderer();
        document.body.append(renderer.domElement);
        const rt = createRuntime(renderer, { cursor });
        const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 960 / 1080, .01, 10);
        camera.position.z = .6; scene.add(rt.cursorObject); rt.bindMouse();
        globalThis.__presses = [];
        rt.onMouseButton(change => { if (change.type === 'down') __presses.push(change.button); });
        const loop = () => { rt.render(scene, camera); requestAnimationFrame(loop); }; loop();
        globalThis.__rt = rt;
      }` : null }],
    build: { write: false, target: 'es2022', lib: { entry, name: 'widgetCursorProbe', formats: ['iife'] }, minify: false },
  });
  const config = { shortcut: 'Ctrl+KeyD', module: server.url + 'debug/tools/cards.mjs', charts: server.url + 'charts/index.js',
    preset: { id: 'performance', name: 'Performance', cards: ['core.frame', 'core.renderer', 'core.session'], overlay: { position: 'bottom', align: 'center', size: 'medium', opacity: .96 } } };
  // 2D shows the app's cursor in the scene only for a drawn style; `auto` there is the system pointer, above everything.
  const views = [
    { name: 'woven 3D display', host: { stereo: true, pointerSpansPanel: true, cursor: 'auto' } },
    { name: 'side-by-side 3D whose mouse stays in one eye', host: { stereo: true, pointerSpansPanel: false, cursor: 'arrow' } },
    { name: '2D', host: { stereo: false, pointerSpansPanel: false, cursor: 'arrow' } },
  ];

  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(message); };
    for (const { name, host } of views) {
      await navigate(server.url + 'debug/', `!!document.querySelector('#debug-root')`);
      await evaluate(`document.documentElement.replaceChildren(document.createElement('head'), document.createElement('body')); document.body.style.cssText = 'margin:0;overflow:hidden'`);
      await evaluate(`${bundle.output[0].code}; widgetCursorProbe(${JSON.stringify(JSON.stringify(config))}, ${JSON.stringify(host)})`);
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', modifiers: 2, key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 2, key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
      const shadow = `document.querySelector('.app-debug-overlay-host').shadowRoot`;
      await until(`document.querySelector('.app-debug-overlay-host')?.shadowRoot.querySelectorAll('.app-debug-card').length >= 3`, `${name}: Ctrl+D opens the overlay`);
      await sleep(300);
      const eyes = host.stereo ? 2 : 1;
      // The renderer card as the left eye (or the one view) shows it, in window pixels that are also eye-local there.
      const card = await evaluate(`[...${shadow}.querySelectorAll('.app-debug-card')].map(c => c.getBoundingClientRect().toJSON()).filter(r => r.width && r.left < 960)[1]`) as DOMRect;
      assert.ok(card, `${name}: the overlay shows the renderer card`);
      // A woven display shows the panel point under the mouse at half its window x in each eye.
      const mouseAt = (x: number, y: number) => ({ x: host.pointerSpansPanel ? x * 2 : x, y });
      const move = async (x: number, y: number) => {
        const to = mouseAt(x, y);
        for (const [dx, dy] of [[-80, -160], [-40, -80], [0, 0]]) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: to.x + dx, y: to.y + dy, button: 'none' }); await sleep(50); }
      };
      const drawnCursors = `[...document.body.children].filter(e => e.localName === 'canvas' && e !== __rt.renderer.domElement && getComputedStyle(e).display !== 'none')`;
      const cursors = () => evaluate(`${drawnCursors}
        .map(c => ({ rect: c.getBoundingClientRect().toJSON(), z: Number(getComputedStyle(c).zIndex), afterOverlay: !!(document.querySelector('.app-debug-overlay-host').compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING) }))`) as Promise<{ rect: DOMRect; z: number; afterOverlay: boolean }[]>;
      const above = async (x: number, y: number, where: string) => {
        await until(`__rt.cursorObject.visible === false`, `${name}: the scene cursor, drawn behind the overlay, hides ${where}`);
        const drawn = await cursors();
        assert.equal(drawn.length, eyes, `${name}: one cursor per eye ${where}: ${JSON.stringify(drawn)}`);
        drawn.forEach(({ rect, z, afterOverlay }, eye) => {
          const tip = eye * 960 + x;
          assert.ok(rect.left <= tip && tip <= rect.right && rect.top <= y && y <= rect.bottom, `${name}: eye ${eye}'s cursor is at the mouse's place in that eye ${where}: ${JSON.stringify(rect)}`);
          assert.ok(z >= 2147483646 && afterOverlay, `${name}: the cursor paints above the overlay ${where}`);
        });
      };

      // The tip just above the card's top edge, with the arrow below it over the card, then the middle of the card.
      await move(card.left + 60, card.top - 3);
      await above(card.left + 60, card.top - 3, 'with its arrow over the card');
      const middle = { x: card.left + card.width / 2, y: card.top + card.height / 2 };
      await move(middle.x, middle.y);
      await above(middle.x, middle.y, 'over the middle of the card');

      const press = mouseAt(middle.x, middle.y);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: press.x, y: press.y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: press.x, y: press.y, button: 'left', buttons: 0, clickCount: 1 });
      await until(`__presses.includes('left')`, `${name}: a click over the card reaches the app`);

      if (host.pointerSpansPanel) {
        // The arrow hides 2 s after the mouse stops; the cursor above the card goes with it.
        await until(`${drawnCursors}.length === 0`, `${name}: the cursor above the card hides when the resting arrow does`);
        assert.equal(await evaluate(`__rt.cursorObject.visible`), false, `${name}: the scene cursor stays hidden too`);
      }

      await move(300, 300);
      await until(`__rt.cursorObject.visible === true`, `${name}: back over the scene, the scene draws the cursor again`);
      assert.deepEqual(await cursors(), [], `${name}: the cursor above the overlay goes once it leaves the cards`);
    }
  });
});
