import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { HEADER_BYTES } from '@app/runtime';
import { handsMessage } from '@app/runtime/testing';
import { withBrowser } from './browser-fixture.ts';

// Source: apps built on the SDK compile the hand visual's shaders and reflection map ahead of time, so their first frame
// that draws a hand does not stop to compile them. A program is built for the state it draws in, and an app
// draws hands into the canvas, into an anti-aliasing pass's float target or in Upscale's full-output overlay draw.
const PAGES = [
  { name: 'side by side, drawn to the canvas', stereo: true, passes: false, scenePass: false },
  { name: 'mono, MSAA 4x into a float target', stereo: false, rendering: { antialias: 'msaa-4' }, passes: true, scenePass: false },
  { name: 'side by side, Upscale 50% with an overlay draw', stereo: true, rendering: { upscale: '50' }, passes: false, scenePass: true },
];

test('an app compiles its hand shaders before the first frame that draws a hand', { skip: !process.env.XRB_TEST_BROWSER, timeout: 150000 }, async t => {
  const root = path.dirname(fileURLToPath(import.meta.resolve('@app/runtime'))), entry = path.join(root, 'app-hand-shaders-probe.js');
  const [bundle] = await build({ configFile: false, root, logLevel: 'silent',
    plugins: [{ name: 'app-hand-shaders-probe', resolveId: id => id === entry ? id : null, load: id => id === entry ? `
      import * as THREE from 'three';
      import { createRuntime } from '@app/runtime';
      export default async function probe({ pages, emptyFrame, handFrame, headerBytes }, phase) {
        let linked = 0;
        for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) {
          const link = C.prototype.linkProgram;
          C.prototype.linkProgram = function (program) { linked++; return link.call(this, program); };
        }
        const PageSocket = globalThis.WebSocket, results = [];
        const until = async (ready, what, frames, draw) => {
          for (let i = 0; i < frames; i++) { if (ready()) return; await draw(); }
          if (!ready()) throw new Error(what + ' did not happen within ' + frames + ' frames');
        };
        for (const page of pages) {
          phase(page.name);
          const sockets = [];
          globalThis.WebSocket = class { constructor() { this.readyState = 1; sockets.push(this); queueMicrotask(() => this.onopen?.()); } send() {} close() {} };
          globalThis.__APP_HOST__ = { version: 2, stereo: page.stereo, eye: { width: 320, height: 180 },
            display: { widthM: .596736, heightM: .335664, tiltRad: 0, pixelsW: 3840, pixelsH: 2160 },
            channel: { url: 'ws://127.0.0.1:9/' }, hostNow: () => performance.now() };
          const renderer = new THREE.WebGLRenderer({ antialias: false }), errors = [];
          renderer.debug.onShaderError = (gl, program, vs, fs) => errors.push(gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs));
          document.body.append(renderer.domElement);
          const rt = createRuntime(renderer, { pointer: false, ...(page.rendering ? { rendering: page.rendering } : {}) });
          const scene = new THREE.Scene(); scene.background = new THREE.Color('#202428');
          scene.add(new THREE.AmbientLight(0xffffff, .6));
          const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(.3, .5, .8); scene.add(sun);
          scene.add(new THREE.Mesh(new THREE.BoxGeometry(.12, .08, .04), new THREE.MeshStandardMaterial({ color: '#8899aa', roughness: .5 })));
          scene.add(rt.handsObject);
          const camera = new THREE.PerspectiveCamera(42, 16 / 9, .01, 10); camera.position.z = .6;
          let seq = 0, frame = null;
          const send = bytes => {
            const data = new Uint8Array(bytes).buffer, view = new DataView(data), now = performance.now();
            view.setUint32(4, ++seq, true); view.setFloat64(8, now, true); view.setFloat64(headerBytes, now, true);
            sockets[0].onmessage({ data });
          };
          const draw = input => new Promise(resolve => requestAnimationFrame(() => {
            if (input) send(input);
            const before = linked, start = performance.now();
            rt.render(scene, camera);
            frame = { linked: linked - before, ms: performance.now() - start };
            resolve();
          }));
          await until(() => sockets.length && !!rt.view.passes === page.passes && !!rt.view.scenePass === page.scenePass,
            'the page rendering', 300, () => draw(null));
          const started = performance.now();
          // The host's hand frames arrive before a hand is in view; their start is what begins the compile.
          await until(() => rt.handsCompiled, 'the hand compile start', 60, () => draw(emptyFrame));
          let compiledMs = null;
          rt.handsCompiled.then(() => { compiledMs = performance.now() - started; });
          await until(() => compiledMs !== null, 'the hand compile', 1800, () => draw(emptyFrame));
          await until(() => rt.handsObject.visible, 'the first hand', 60, () => draw(handFrame));
          const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
          results.push({ name: page.name, errors, firstHand: frame, compiledMs: Math.round(compiledMs),
            passes: !!rt.view.passes, scenePass: !!rt.view.scenePass, renderer: info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL) });
          rt.dispose(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
        }
        globalThis.WebSocket = PageSocket;
        return results;
      }` : null }],
    build: { write: false, target: 'es2022', lib: { entry, name: 'appHandShadersProbe', formats: ['iife'] }, minify: false },
  });
  const input = {
    pages: PAGES, headerBytes: HEADER_BYTES,
    emptyFrame: [...new Uint8Array(handsMessage([]))],
    handFrame: [...new Uint8Array(handsMessage([{ id: 1, at: [0, -.03, .12] }]))],
  };
  await withBrowser(async ({ evaluate, on, send }) => {
    await send('Runtime.enable');
    const binding = '__xrbReportAppHandShaders';
    await send('Runtime.addBinding', { name: binding });
    let phase = 'bundle load';
    const { promise, resolve, reject } = Promise.withResolvers<any>();
    const unsubscribe = on<{ name: string; payload: string }>('Runtime.bindingCalled', ({ name, payload }) => {
      if (name !== binding) return;
      const message = JSON.parse(payload);
      if ('phase' in message) phase = message.phase;
      else if ('error' in message) reject(new Error(message.error));
      else resolve(message.result);
    });
    const timer = setTimeout(() => reject(new Error('No completion event within 120 seconds')), 120_000);
    const results = await Promise.all([
      evaluate(`(() => { ${bundle.output[0].code}
        const report = message => globalThis[${JSON.stringify(binding)}](JSON.stringify(message));
        void scheduler.postTask(async () => {
          try { report({ result: await appHandShadersProbe(${JSON.stringify(input)}, phase => report({ phase })) }); }
          catch (error) { report({ error: error.stack || String(error) }); }
        });
      })()`),
      promise,
    ]).then(([, outcome]) => outcome, cause => { throw new Error(`App hand shader probe failed during ${phase}`, { cause }); })
      .finally(() => { clearTimeout(timer); unsubscribe(); });
    assert.equal(results.length, PAGES.length);
    for (const [i, result] of results.entries()) {
      assert.deepEqual(result.errors, [], `${result.name}: shaders compile`);
      assert.equal(result.passes, PAGES[i].passes, `${result.name}: draws through anti-aliasing passes`);
      assert.equal(result.scenePass, PAGES[i].scenePass, `${result.name}: draws the scene reduced for Upscale`);
      assert.equal(result.firstHand.linked, 0, `${result.name}: the first frame that draws a hand links no programs`);
      t.diagnostic(`${result.name}: compiled in ${result.compiledMs} ms; first hand frame ${result.firstHand.ms.toFixed(1)} ms; ${result.renderer}`);
    }
  });
});
