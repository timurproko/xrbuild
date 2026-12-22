import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { build } from 'vite';
import { withBrowser } from './browser-fixture.ts';

// Source: the task's Eye width intent (XR2-362 part panel-width-eyes): on a display whose window shows each eye narrower
// than its page width, Panel draws the canvas buffer at the shown width and the canvas keeps its CSS size with nearest
// sampling, so the host's 2:1 squeeze returns exactly the drawn pixels; pointer mapping and CSS sizes do not change.
const EYE_W = 320, EYE_H = 180, SHOWN = 160;

/** The pixels of an 8-bit, non-interlaced RGB or RGBA PNG as RGBA rows. */
function decodePng(png: Buffer): { width: number; height: number; data: Uint8Array } {
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  let width = 0, height = 0, channels = 0;
  const idat: Buffer[] = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at), type = png.toString('ascii', at + 4, at + 8), body = png.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); channels = body[9] === 6 ? 4 : 3; assert.equal(body[8], 8); assert.equal(body[12], 0); }
    if (type === 'IDAT') idat.push(body);
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat)), stride = width * channels, rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? rows[y * stride + x - channels] : 0, b = y ? rows[(y - 1) * stride + x] : 0, c = x >= channels && y ? rows[(y - 1) * stride + x - channels] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const predictor = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      rows[y * stride + x] = (line[x] + predictor) & 255;
    }
  }
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) for (let k = 0; k < 4; k++) data[i * 4 + k] = k < 3 || channels === 4 ? rows[i * channels + k] : 255;
  return { width, height, data };
}

/** What the host's linear squeeze does to a side-by-side page: every two neighbouring pixels of a row become their mean. */
const squeeze = (image: { width: number; height: number; data: Uint8Array }) => {
  const out = new Uint8Array(image.width / 2 * image.height * 4);
  for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width / 2; x++) for (let k = 0; k < 4; k++)
    out[(y * image.width / 2 + x) * 4 + k] = Math.round((image.data[(y * image.width + 2 * x) * 4 + k] + image.data[(y * image.width + 2 * x + 1) * 4 + k]) / 2);
  return { width: image.width / 2, height: image.height, data: out };
};

test('Eye width Panel draws each eye at the shown width, keeps the canvas CSS size and the pointer mapping', { skip: !process.env.XRB_TEST_BROWSER, timeout: 120000 }, async t => {
  const root = path.dirname(fileURLToPath(import.meta.resolve('@app/runtime'))), entry = path.join(root, 'eye-width-probe.js');
  const [bundle] = await build({ configFile: false, root, logLevel: 'silent',
    plugins: [{ name: 'eye-width-probe', resolveId: id => id === entry ? id : null, load: id => id === entry ? `
      import * as THREE from 'three';
      import { createRuntime } from '@app/runtime';
      export default function probe(eyeW, eyeH, shown) {
        globalThis.__APP_HOST__ = { version: 2, stereo: true, mouseEnabled: true, setCursorStyle() {},
          display: { widthM: .596736, heightM: .335664, tiltRad: 0, pixelsW: eyeW, pixelsH: eyeH },
          eye: { width: eyeW, height: eyeH, shownWidth: shown }, channel: { url: 'ws://127.0.0.1:9/' }, hostNow: () => performance.now() };
        document.body.style.cssText = 'margin:0;background:#000';
        const r = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }), gl = r.getContext(), errors = [], logs = [];
        r.debug.onShaderError = (g, p, v, f) => errors.push(g.getProgramInfoLog(p), g.getShaderInfoLog(v), g.getShaderInfoLog(f));
        document.body.append(r.domElement);
        r.domElement.style.cssText = 'position:fixed;left:0;top:0';
        const log = console.log;
        console.log = (...args) => { if (String(args[0]).startsWith('[render] eye width')) logs.push(String(args[0])); else log(...args); };
        const rt = createRuntime(r, { rendering: { eyeWidth: 'panel', antialias: 'off' } });
        const scene = new THREE.Scene(); scene.background = new THREE.Color('#000000');
        // Plates turned off the pixel grid, so their edges cover pixels partly at any drawing width.
        const plate = (color, x, y, size, turn) => {
          const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ color }));
          m.position.set(x, y, 0); m.rotation.z = turn; m.updateMatrixWorld(); scene.add(m); return m;
        };
        const white = plate('#ffffff', -.1, .04, .14, .35), red = plate('#ff3010', .12, -.05, .1, -.2);
        const camera = new THREE.PerspectiveCamera(42, eyeW / eyeH, .01, 4); camera.position.z = .6; camera.updateMatrixWorld();
        rt.currentEyes = { left: [-.032, 0, .6], right: [.032, 0, .6] };
        const hits = [];
        rt.bindMouse();
        rt.onMouseButton(e => { if (e.type === 'down') hits.push({ u: e.u, v: e.v, ray: e.ray, plate: [white, red].map(m => !!new THREE.Raycaster(e.ray.origin, e.ray.direction).intersectObject(m).length) }); });
        const read = () => {
          const W = r.domElement.width, H = r.domElement.height, p = new Uint8Array(4 * W * H);
          gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, p);
          const out = new Uint8Array(p.length);
          for (let y = 0; y < H; y++) out.set(p.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
          let text = ''; for (let i = 0; i < out.length; i += 8192) text += String.fromCharCode(...out.subarray(i, i + 8192));
          return { width: W, height: H, data: btoa(text) };
        };
        const project = (m, eye) => {
          const v = m.position.clone().project(eye ? rt.view.rightCamera : rt.view.leftCamera);
          return [(v.x + 1) / 2 * eyeW + eye * eyeW, (1 - v.y) / 2 * eyeH];
        };
        const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        globalThis.eyeProbe = {
          async draw(mode) {
            if (mode) rt.setRendering({ eyeWidth: mode });
            rt.render(scene, camera);
            await nextFrame();
            const rect = r.domElement.getBoundingClientRect();
            return { buffer: read(), css: [rect.width, rect.height], style: [r.domElement.style.width, r.domElement.style.height], imageRendering: r.domElement.style.imageRendering,
              view: rt.viewSize(), rendering: rt.rendering.eyeWidth, sceneSize: rt.sceneSize, plates: { white: project(white, 0), red: project(red, 1) }, glError: gl.getError(), errors, logs: logs.slice() };
          },
          hits: () => hits.map(h => ({ u: h.u, v: h.v, plate: h.plate })),
          timer: () => !!r.extensions.has('EXT_disjoint_timer_query_webgl2'),
        };
      }` : null }],
    build: { write: false, target: 'es2022', lib: { entry, name: 'eyeWidthProbe', formats: ['iife'] }, minify: false },
  });
  const frame = (r: any) => ({ width: r.buffer.width as number, height: r.buffer.height as number, data: new Uint8Array(Buffer.from(r.buffer.data, 'base64')) });
  await withBrowser(async ({ evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: EYE_W * 2, height: EYE_H, deviceScaleFactor: 1, mobile: false });
    await evaluate(`(() => { ${bundle.output[0].code}\neyeWidthProbe(${EYE_W}, ${EYE_H}, ${SHOWN}); })()`);
    // The app starts at Panel (an authored choice): a canvas that never had Full's sizing must already keep the page's CSS box.
    const started = await evaluate('eyeProbe.draw()');
    assert.deepEqual(started.css, [EYE_W * 2, EYE_H], 'the canvas box is the page eye width from the first Panel draw');
    assert.deepEqual(started.logs, ['[render] eye width panel: drawn 160x180 per eye (window shows 160 of 320)']);
    const full = await evaluate(`eyeProbe.draw('full')`), panel = await evaluate(`eyeProbe.draw('panel')`);
    assert.deepEqual([full.errors, panel.errors, full.glError, panel.glError], [[], [], 0, 0]);

    // Full is today's behaviour: the buffer is the whole page eye width and the canvas has no special sampling.
    assert.deepEqual([full.buffer.width, full.buffer.height], [EYE_W * 2, EYE_H]);
    assert.equal(full.imageRendering, '');
    // Panel: the buffer is the shown width, the canvas keeps the page's CSS box and enlarges the buffer without blending.
    assert.deepEqual([panel.buffer.width, panel.buffer.height], [SHOWN * 2, EYE_H], 'two eyes of the shown width');
    assert.deepEqual(panel.css, [EYE_W * 2, EYE_H], 'the canvas box is unchanged');
    assert.equal(panel.imageRendering, 'pixelated');
    assert.deepEqual(panel.view, { width: EYE_W, height: EYE_H }, 'viewSize() keeps CSS sizes');
    assert.deepEqual(panel.sceneSize, { width: SHOWN, height: EYE_H }, 'passes and Upscale work from the drawing size');
    assert.equal(panel.rendering, 'panel');
    assert.deepEqual(panel.logs, ['[render] eye width panel: drawn 160x180 per eye (window shows 160 of 320)', '[render] eye width full', '[render] eye width panel: drawn 160x180 per eye (window shows 160 of 320)'], 'one line per change');

    // Against a full-width draw downsampled the way the host squeezes it.
    const expected = squeeze(frame(full)), drawn = frame(panel);
    let interior = 0, interiorWrong = 0, edge = 0, edgeFar = 0;
    for (let y = 1; y < EYE_H - 1; y++) for (let x = 1; x < expected.width - 1; x++) {
      const at = (xx: number, yy: number, k: number) => expected.data[(yy * expected.width + xx) * 4 + k];
      let spread = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (let k = 0; k < 3; k++) spread = Math.max(spread, Math.abs(at(x + dx, y + dy, k) - at(x, y, k)));
      let worst = 0;
      for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(drawn.data[(y * drawn.width + x) * 4 + k] - at(x, y, k)));
      if (spread <= 2) { interior++; if (worst > 2) interiorWrong++; } else { edge++; if (worst > 140) edgeFar++; }
    }
    assert.ok(interior > 20000 && edge > 100, `the scene has flat areas and edges: ${interior} and ${edge}`);
    assert.equal(interiorWrong, 0, 'flat areas match the downsampled full-width draw exactly');
    assert.ok(edgeFar / edge < .1, `edge pixels differ only by their coverage: ${edgeFar} of ${edge}`);

    // The page as the compositor shows it, squeezed 2:1, is the drawn buffer.
    const shot = decodePng(Buffer.from((await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: EYE_W * 2, height: EYE_H, scale: 1 } })).data, 'base64'));
    assert.deepEqual([shot.width, shot.height], [EYE_W * 2, EYE_H]);
    const squeezed = squeeze(shot);
    let off = 0;
    for (let i = 0; i < squeezed.data.length; i++) off = Math.max(off, Math.abs(squeezed.data[i] - drawn.data[i]));
    assert.ok(off <= 2, `the squeezed page returns the drawn pixels (largest difference ${off})`);

    // Pointer: a click at the CSS position of a plate hits that plate at Panel, as it does at Full.
    const clicks = [panel.plates.white, panel.plates.red] as number[][];
    for (const mode of ['full', 'panel']) {
      await evaluate(`eyeProbe.draw(${JSON.stringify(mode)})`);
      for (const [x, y] of clicks) {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
      }
    }
    const hits = await evaluate('eyeProbe.hits()');
    assert.equal(hits.length, 4);
    hits.forEach((hit: any, i: number) => {
      const point = clicks[i % 2], mode = i < 2 ? 'full' : 'panel';
      assert.ok(Math.abs(hit.u - point[0] / (EYE_W * 2)) < 1e-6 && Math.abs(hit.v - point[1] / EYE_H) < 1e-6, `${mode} click ${i % 2}: u and v are CSS fractions of the unchanged canvas box: ${JSON.stringify(hit)}`);
      assert.equal(hit.plate[i % 2], true, `${mode} click ${i % 2}: the ray hits the plate under the pointer: ${JSON.stringify(hit)}`);
      assert.equal(hit.plate[1 - i % 2], false, `${mode} click ${i % 2}: and not the other plate`);
    });
    t.diagnostic(`flat ${interior}, edge ${edge}, edge far ${edgeFar}; squeezed page differs by at most ${off}; GPU timer ${await evaluate('eyeProbe.timer()')}`);
  });
});
