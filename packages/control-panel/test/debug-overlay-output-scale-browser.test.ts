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

// Source: the debug-module spec's requirement that the overlay grows with the output's height, from a reported defect: on
// a 4K display the overlay drew at its 1080p pixel size, too small to read, and the ask was twice that size there.
test('the debug overlay draws at twice its 1080p size on a 4K output, Size still multiplies it, and on a woven 4K display its toolbar and the cursor above a widget keep working', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'overlay-scale' });
  const repo = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.cp(path.join(REPO, 'embedded/plugins/debug'), path.join(repo, 'embedded/plugins/debug'), { recursive: true });
  await fs.cp(path.join(REPO, 'packages/charts/src'), path.join(repo, 'packages/charts/src'), { recursive: true });
  await fs.mkdir(path.join(workspace, 'projects/unsorted/sample'), { recursive: true });
  await fs.writeFile(path.join(workspace, 'projects/unsorted/sample/app.json'), JSON.stringify({ name: 'sample', kind: 'app', entry: 'dist', target: 'host' }));
  const server = createServer({ repo, workspace, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());

  // The page a run draws on: as large as its output in 2D, and in 3D one output-sized eye per half.
  const runtimeRoot = path.dirname(fileURLToPath(import.meta.resolve('@app/runtime'))), entry = path.join(runtimeRoot, 'overlay-scale-probe.js');
  const [bundle] = await build({ configFile: false, root: runtimeRoot, logLevel: 'silent',
    plugins: [{ name: 'overlay-scale-probe', resolveId: id => id === entry ? id : null, load: id => id === entry ? `
      import * as THREE from 'three';
      import { createRuntime } from '@app/runtime';
      export default function start(debugJson, { stereo, pointerSpansPanel, eye }) {
        globalThis.__APP_HOST__ = { version: 2, stereo, mouseEnabled: true, debugJson, setCursorStyle() {},
          display: { widthM: .596736, heightM: .335664, tiltRad: 0, pixelsW: 3840, pixelsH: 2160, pointerSpansPanel },
          eye, channel: { url: 'ws://127.0.0.1:9/' }, hostNow: () => performance.now() };
        const renderer = new THREE.WebGLRenderer();
        document.body.append(renderer.domElement);
        const rt = createRuntime(renderer, {});
        const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, eye.width / eye.height, .01, 10);
        camera.position.z = .6; scene.add(rt.cursorObject); rt.bindMouse();
        const loop = () => { rt.render(scene, camera); requestAnimationFrame(loop); }; loop();
        globalThis.__rt = rt;
      }` : null }],
    build: { write: false, target: 'es2022', lib: { entry, name: 'overlayScaleProbe', formats: ['iife'] }, minify: false },
  });
  const config = { shortcut: 'Ctrl+KeyD', module: server.url + 'debug/tools/cards.mjs', charts: server.url + 'charts/index.js',
    preset: { id: 'performance', name: 'Performance', cards: ['core.frame', 'core.renderer', 'core.session', 'core.machine'], overlay: { position: 'bottom', align: 'center', size: 'medium', opacity: .96 } } };

  await withBrowser(async ({ navigate, evaluate, send }) => {
    const until = async (expression: string, message: string) => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await sleep(50); } assert.fail(message); };
    const shadow = `document.querySelector('.app-debug-overlay-host').shadowRoot`;
    let eyeWidth = 0;
    const open = async (page: { width: number; height: number }, host: { stereo: boolean; pointerSpansPanel: boolean; eye: { width: number; height: number } }) => {
      eyeWidth = host.eye.width;
      await send('Emulation.setDeviceMetricsOverride', { ...page, deviceScaleFactor: 1, mobile: false });
      await navigate(server.url + 'debug/', `!!document.querySelector('#debug-root')`);
      await evaluate(`document.documentElement.replaceChildren(document.createElement('head'), document.createElement('body')); document.body.style.cssText = 'margin:0;overflow:hidden'`);
      await evaluate(`${bundle.output[0].code}; overlayScaleProbe(${JSON.stringify(JSON.stringify(config))}, ${JSON.stringify(host)})`);
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', modifiers: 2, key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 2, key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
      await until(`document.querySelector('.app-debug-overlay-host')?.shadowRoot.querySelectorAll('.app-debug-card').length >= 4`, `${page.width} x ${page.height}: Ctrl+D opens the overlay`);
      await sleep(300);
    };
    // What each eye shows, in window pixels: the visible elements inside the eye half (or the one view) at `eye`.
    const inEye = (selector: string, eye = 0) => evaluate(`[...${shadow}.querySelectorAll(${JSON.stringify(selector)})].filter(e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .map(e => e.getBoundingClientRect().toJSON()).filter(r => r.width && r.left >= ${eye * eyeWidth} && r.right <= ${(eye + 1) * eyeWidth})`) as Promise<DOMRect[]>;
    const near = (actual: number, expected: number, message: string) => assert.ok(Math.abs(actual - expected) <= 1, `${message}: ${actual} is not ${expected}`);
    const scaled = (actual: DOMRect, base: DOMRect, factor: number, what: string) => {
      for (const key of ['left', 'top', 'width', 'height'] as const) near(actual[key], base[key] * factor, `${what} ${key}`);
    };
    // The toolbar keeps its small gap below the top edge at every size; its size and centre scale.
    const scaledToolbar = (actual: DOMRect, base: DOMRect, factor: number, what: string) => {
      near(actual.width, base.width * factor, `${what} width`); near(actual.height, base.height * factor, `${what} height`);
      near(actual.left + actual.width / 2, (base.left + base.width / 2) * factor, `${what} centre`);
    };
    const mouse = async (type: string, x: number, y: number) =>
      send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', ...(type === 'mouseMoved' ? {} : { clickCount: 1 }) });
    const click = async (x: number, y: number) => { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y); await mouse('mouseReleased', x, y); };
    const centre = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

    // A 1080p output, the size the overlay is designed at.
    await open({ width: 1920, height: 1080 }, { stereo: false, pointerSpansPanel: false, eye: { width: 1920, height: 1080 } });
    const [toolbar1080] = await inEye('.app-debug-overlay-controls'), cards1080 = await inEye('.app-debug-card');
    assert.ok(toolbar1080 && cards1080.length === 4, 'at 1080p the overlay shows its toolbar and four cards');

    // A 4K output in 2D: everything twice as large and twice as far from the top-left corner, so the overlay covers the
    // same share of the screen with the same cards per row.
    await open({ width: 3840, height: 2160 }, { stereo: false, pointerSpansPanel: false, eye: { width: 3840, height: 2160 } });
    const [toolbar4k] = await inEye('.app-debug-overlay-controls'), cards4k = await inEye('.app-debug-card');
    scaledToolbar(toolbar4k, toolbar1080, 2, '4K toolbar');
    assert.equal(cards4k.length, 4, 'at 4K the overlay shows the same four cards');
    cards4k.forEach((card, i) => scaled(card, cards1080[i], 2, `4K card ${i}`));
    // Large is 1.25 times Medium, on top of the output's 2.
    const [sizeButton] = await inEye('[aria-label="Overlay size"]');
    await click(centre(sizeButton).x, centre(sizeButton).y);
    await until(`!!${shadow}.querySelector('[role=listbox][aria-label="Size"]')?.checkVisibility()`, 'a click on Size opens its list at 4K');
    const [large] = await inEye('[aria-label="Size"] [data-value=large]');
    await click(centre(large).x, centre(large).y);
    await until(`${shadow}.querySelector('[aria-label="Overlay size"] span').textContent === 'Large'`, 'choosing Large applies at 4K');
    const [largeToolbar] = await inEye('.app-debug-overlay-controls');
    near(largeToolbar.width, toolbar1080.width * 2.5, '4K Large toolbar width');
    near(largeToolbar.height, toolbar1080.height * 2.5, '4K Large toolbar height');

    // A woven 4K display in 3D: each eye is a whole 4K output, and the mouse at window x on the panel reaches eye-local x / 2.
    await open({ width: 7680, height: 2160 }, { stereo: true, pointerSpansPanel: true, eye: { width: 3840, height: 2160 } });
    for (const eye of [0, 1]) {
      const [toolbar] = await inEye('.app-debug-overlay-controls', eye), cards = await inEye('.app-debug-card', eye);
      const local = (r: DOMRect) => ({ ...r, left: r.left - eye * 3840 }) as DOMRect;
      scaledToolbar(local(toolbar), toolbar1080, 2, `woven eye ${eye} toolbar`);
      cards.forEach((card, i) => scaled(local(card), cards1080[i], 2, `woven eye ${eye} card ${i}`));
    }
    const [sizeLeft] = await inEye('[aria-label="Overlay size"]', 0), [sizeRight] = await inEye('[aria-label="Overlay size"]', 1);
    near(sizeRight.left - 3840, sizeLeft.left, 'both eyes show Size at the same eye-local place');
    const size = { x: centre(sizeLeft).x * 2, y: centre(sizeLeft).y };
    for (const y of [600, 300, size.y]) { await mouse('mouseMoved', size.x, y); await sleep(50); }
    await mouse('mousePressed', size.x, size.y); await mouse('mouseReleased', size.x, size.y);
    await until(`[0, 1].every(eye => [...${shadow}.querySelectorAll('[role=listbox][aria-label="Size"]')].some(e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().left >= eye * 3840 && e.getBoundingClientRect().right <= (eye + 1) * 3840))`,
      'on the woven 4K display a click where both eyes show Size opens its list in both eyes');
    const [small] = await inEye('[aria-label="Size"] [data-value=small]', 0);
    await click(centre(small).x * 2, centre(small).y);
    await until(`[...${shadow}.querySelectorAll('[aria-label="Overlay size"] span')].every(s => s.textContent === 'Small')`, 'choosing Small applies in both eyes');
    for (const eye of [0, 1]) {
      const [toolbar] = await inEye('.app-debug-overlay-controls', eye);
      near(toolbar.height, toolbar1080.height * 1.5, `woven eye ${eye} Small toolbar height`);
    }

    // The cursor over the middle of a widget card is drawn above it, at the mouse's place in each eye.
    const [card] = await inEye('.app-debug-card', 0), middle = centre(card);
    for (const [dx, dy] of [[-160, -320], [-80, -160], [0, 0]]) { await mouse('mouseMoved', (middle.x + dx) * 2, middle.y + dy); await sleep(50); }
    await until(`__rt.cursorObject.visible === false`, 'the scene cursor, drawn behind the overlay, hides over the card');
    const drawn = await evaluate(`[...document.body.children].filter(e => e.localName === 'canvas' && e !== __rt.renderer.domElement && getComputedStyle(e).display !== 'none')
      .map(c => ({ rect: c.getBoundingClientRect().toJSON(), z: Number(getComputedStyle(c).zIndex) }))`) as { rect: DOMRect; z: number }[];
    assert.equal(drawn.length, 2, `one cursor per eye over the card: ${JSON.stringify(drawn)}`);
    drawn.forEach(({ rect, z }, eye) => {
      const tip = eye * 3840 + middle.x;
      assert.ok(rect.left <= tip && tip <= rect.right && rect.top <= middle.y && middle.y <= rect.bottom, `eye ${eye}'s cursor is at the mouse's place in that eye: ${JSON.stringify(rect)}`);
      assert.ok(z >= 2147483646, 'the cursor paints above the overlay');
    });
  });
});
