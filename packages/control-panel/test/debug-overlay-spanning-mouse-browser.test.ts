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

// Source: the debug-module spec's requirement that the overlay toolbar takes the mouse where a woven 3D display shows
// it, from a reported bug: on such a display, clicks on the toolbar did nothing and the cursor drew behind the toolbar.
test('on a 3D display whose mouse spans the panel, the overlay toolbar takes clicks where both eyes show it and the cursor draws above it', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'overlay-mouse' });
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.cp(path.join(REPO, 'embedded/plugins/debug'), path.join(repo, 'embedded/plugins/debug'), { recursive: true });
  await fs.cp(path.join(REPO, 'packages/charts/src'), path.join(repo, 'packages/charts/src'), { recursive: true });
  await fs.mkdir(path.join(workspace, 'projects/unsorted/sample'), { recursive: true });
  await fs.writeFile(path.join(workspace, 'projects/unsorted/sample/app.json'), JSON.stringify({ name: 'sample', kind: 'app', entry: 'dist', target: 'host' }));
  const server = createServer({ repo, workspace, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());

  // The host a woven 3D display run reports: side-by-side stereo in a 1920 x 1080 window whose mouse spans
  // the whole panel, so each eye half shows the panel point under the mouse at half its window x.
  const runtimeRoot = path.dirname(fileURLToPath(import.meta.resolve('@app/runtime'))), entry = path.join(runtimeRoot, 'overlay-mouse-probe.js');
  const [bundle] = await build({ configFile: false, root: runtimeRoot, logLevel: 'silent',
    plugins: [{ name: 'overlay-mouse-probe', resolveId: id => id === entry ? id : null, load: id => id === entry ? `
      import * as THREE from 'three';
      import { createRuntime } from '@app/runtime';
      export default function start(debugJson) {
        globalThis.__APP_HOST__ = { version: 2, stereo: true, mouseEnabled: true, debugJson, setCursorStyle() {},
          display: { widthM: .596736, heightM: .335664, tiltRad: 0, pixelsW: 3840, pixelsH: 2160, pointerSpansPanel: true },
          eye: { width: 960, height: 1080 }, channel: { url: 'ws://127.0.0.1:9/' }, hostNow: () => performance.now() };
        const renderer = new THREE.WebGLRenderer();
        document.body.append(renderer.domElement);
        const rt = createRuntime(renderer, {});
        const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 960 / 1080, .01, 10);
        camera.position.z = .6; scene.add(rt.cursorObject); rt.bindMouse();
        const loop = () => { rt.render(scene, camera); requestAnimationFrame(loop); }; loop();
        globalThis.__rt = rt;
      }` : null }],
    build: { write: false, target: 'es2022', lib: { entry, name: 'overlayMouseProbe', formats: ['iife'] }, minify: false },
  });
  const config = { shortcut: 'Ctrl+KeyD', module: server.url + 'debug/tools/cards.mjs', charts: server.url + 'charts/index.js',
    preset: { id: 'performance', name: 'Performance', cards: ['core.frame'], overlay: { position: 'bottom', align: 'center', size: 'medium', opacity: .96 } } };

  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    await navigate(server.url + 'debug/', `!!document.querySelector('#debug-root')`);
    await evaluate(`document.documentElement.replaceChildren(document.createElement('head'), document.createElement('body')); document.body.style.cssText = 'margin:0;overflow:hidden'`);
    await evaluate(`${bundle.output[0].code}; overlayMouseProbe(${JSON.stringify(JSON.stringify(config))})`);
    const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(message); };
    const mouse = async (type: string, x: number, y: number, buttons = 0) => {
      const button = type === 'mouseMoved' && !buttons ? 'none' : 'left';
      await send('Input.dispatchMouseEvent', { type, x, y, button, ...(buttons ? { buttons } : {}), ...(type === 'mouseMoved' ? {} : { clickCount: 1 }) });
    };
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', modifiers: 2, key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 2, key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
    const shadow = `document.querySelector('.app-debug-overlay-host').shadowRoot`;
    await until(`!!document.querySelector('.app-debug-overlay-host')?.shadowRoot.querySelector('[aria-label="Overlay size"]')`, 'Ctrl+D opens the overlay');
    // What each eye shows: the visible element in the left (0) or right (1) eye half.
    const inEye = (selector: string) => `[0, 1].map(eye => [...${shadow}.querySelectorAll(${JSON.stringify(selector)})].find(e => {
      const r = e.getBoundingClientRect();
      return e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && r.width && r.left >= eye * 960 && r.right <= (eye + 1) * 960;
    }))`;
    const shown = (selector: string) => `${inEye(selector)}.map(e => e?.getBoundingClientRect().toJSON())`;
    const centres = async (selector: string) => (await evaluate(`${shown(selector)}.map(r => r && { x: r.left + r.width / 2, y: r.top + r.height / 2 })`)) as ({ x: number; y: number } | undefined)[];
    // A person aims at what both eyes show at eye-local x: the mouse is then at window x * 2 on the panel.
    const panelPoint = async (selector: string) => {
      const [left, right] = await centres(selector);
      assert.ok(left && right, `both eyes show ${selector}`);
      assert.ok(Math.abs(right.x - 960 - left.x) < 1 && Math.abs(right.y - left.y) < 1, `${selector} sits at screen depth: the same eye-local place in both eyes`);
      return { x: left.x * 2, y: left.y };
    };
    const cursors = () => evaluate(`[...document.body.children].filter(e => e.localName === 'canvas' && e !== __rt.renderer.domElement && getComputedStyle(e).display !== 'none')
      .map(c => ({ rect: c.getBoundingClientRect().toJSON(), z: Number(getComputedStyle(c).zIndex), afterOverlay: !!(document.querySelector('.app-debug-overlay-host').compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING) }))`);

    const size = await panelPoint('[aria-label="Overlay size"]');
    // In from the canvas, where the scene draws the cursor, onto the toolbar.
    for (const [x, y] of [[size.x, 400], [size.x, 200], [size.x, size.y]]) { await mouse('mouseMoved', x, y); await sleep(50); }
    await until(`__rt.cursorObject.visible === false`, 'the scene cursor, drawn behind the overlay, hides over the toolbar');
    const over = await cursors() as { rect: DOMRect; z: number; afterOverlay: boolean }[];
    assert.equal(over.length, 2, `one cursor per eye over the toolbar: ${JSON.stringify(over)}`);
    over.forEach(({ rect, z, afterOverlay }, eye) => {
      const x = eye * 960 + size.x / 2;
      assert.ok(rect.left <= x && x <= rect.right && rect.top <= size.y && size.y <= rect.bottom, `the ${eye ? 'right' : 'left'} eye's cursor is at the mouse's place in that eye: ${JSON.stringify(rect)}`);
      assert.ok(z >= 2147483646 && afterOverlay, 'the cursor paints above the overlay');
    });

    await mouse('mousePressed', size.x, size.y); await mouse('mouseReleased', size.x, size.y);
    await until(`${shown('[role=listbox][aria-label="Size"]')}.every(Boolean)`, 'a click on Size opens its list in both eyes');
    await panelPoint('[role=listbox][aria-label="Size"]');
    const large = await panelPoint('[aria-label="Size"] [data-value=large]');
    await mouse('mouseMoved', large.x, large.y); await mouse('mousePressed', large.x, large.y); await mouse('mouseReleased', large.x, large.y);
    await until(`${inEye('[aria-label="Overlay size"]')}.every(b => b?.querySelector('span').textContent === 'Large')`, 'choosing Large applies in both eyes');
    assert.match(await evaluate(`${shadow}.querySelector('.app-debug-grid').style.transform`), /scale\(1\.25\)/, 'Large enlarges the overlay');

    // A drag along the slider from its right end to its left end, at panel positions.
    const [track] = await evaluate(`${shown('input[type=range]')}`) as DOMRect[];
    const from = { x: (track.right - track.height / 2) * 2, y: track.top + track.height / 2 }, to = { x: (track.left + track.height / 2) * 2, y: from.y };
    await mouse('mouseMoved', from.x, from.y); await mouse('mousePressed', from.x, from.y);
    for (const f of [.25, .5, .75, 1]) await mouse('mouseMoved', from.x + (to.x - from.x) * f, from.y, 1);
    await mouse('mouseReleased', to.x, to.y);
    await until(`(([left, right]) => left && left === right && Number(left) < 10)(${inEye('input[type=number]')}.map(i => i?.value))`,
      'dragging the opacity slider lowers it to near zero, shown the same in both eyes');

    for (const [x, y] of [[size.x, 300], [size.x, 500]]) { await mouse('mouseMoved', x, y); await sleep(50); }
    await until(`__rt.cursorObject.visible === true`, 'back over the scene, the scene draws the cursor again');
    assert.deepEqual(await cursors(), [], 'the toolbar cursor goes once the mouse leaves the toolbar');
  });
});
