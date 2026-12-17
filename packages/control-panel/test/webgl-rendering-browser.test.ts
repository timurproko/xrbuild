import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { withBrowser } from './browser-fixture.ts';

test('fullscreen close releases a trusted held key at its original focused canvas', { skip: !process.env.XRB_TEST_BROWSER, timeout: 45000 }, async () => {
  const root = path.dirname(fileURLToPath(import.meta.resolve('@app/runtime'))), entry = path.join(root, 'close-key-probe.js');
  const [bundle] = await build({ configFile: false, root, logLevel: 'silent',
    plugins: [{ name: 'close-key-probe', resolveId: id => id === entry ? id : null, load: id => id === entry ? `
      import { mountDebugCloseButton } from './debug-close-button.ts';
      export default function probe() {
        const canvas = document.createElement('canvas'), seen = [];
        const held = { code: new Set(), keyCode: new Set(), which: new Set() };
        canvas.id = 'app-canvas'; canvas.tabIndex = 0; document.body.append(canvas); canvas.focus();
        mountDebugCloseButton({ fullscreen: true, requestClose() { seen.push('unexpected close'); } }, { option: true });
        for (const [label, target] of [['canvas',canvas],['document',document],['window',window]]) {
          for (const type of ['keydown','keyup']) target.addEventListener(type, event => {
            seen.push([label, type, event.isTrusted, event.key, event.code, event.location, event.keyCode, event.which,
              event.ctrlKey, event.shiftKey, event.altKey, event.metaKey]);
            if (target === canvas) for (const field of Object.keys(held)) held[field][type === 'keydown' ? 'add' : 'delete'](event[field]);
          });
        }
        return { seen, held: () => Object.fromEntries(Object.entries(held).map(([field, keys]) => [field, [...keys]])) };
      }` : null }],
    build: { write: false, target: 'es2022', lib: { entry, name: 'closeKeyProbe', formats: ['iife'] }, minify: false },
  });
  await withBrowser(async ({ evaluate, send }) => {
    await evaluate(`(() => { ${bundle.output[0].code}\nwindow.keyProbe=closeKeyProbe(); })()`);
    const key = (type: 'rawKeyDown' | 'keyUp', code = 'ArrowRight', autoRepeat = false) => send('Input.dispatchKeyEvent', {
      type, key: code, code, windowsVirtualKeyCode: code === 'Escape' ? 27 : 39, modifiers: code === 'Escape' ? 0 : 10, autoRepeat,
    });
    await key('rawKeyDown');
    const identity = ['ArrowRight', 'ArrowRight', 0, 39, 39, true, true, false, false];
    const downs = ['canvas', 'document', 'window'].map(target => [target, 'keydown', true, ...identity]);
    const releases = ['canvas', 'document', 'window'].map(target => [target, 'keyup', false, ...identity]);
    assert.deepEqual(await evaluate('keyProbe.seen'), downs, 'the focused canvas receives a trusted down edge');
    assert.deepEqual(await evaluate('keyProbe.held()'), { code: ['ArrowRight'], keyCode: [39], which: [39] });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 20, y: 20 });
    const point = await evaluate(`(() => { const r=document.querySelector('[aria-label="Close app"]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
    assert.equal(await evaluate('document.activeElement.textContent'), 'Cancel');
    assert.deepEqual(await evaluate('keyProbe.held()'), { code: [], keyCode: [], which: [] }, 'takeover clears modern and legacy held-key maps');
    assert.deepEqual(await evaluate('keyProbe.seen'), [...downs, ...releases], 'one matching release bubbles through the original canvas');
    await key('rawKeyDown', 'ArrowRight', true);
    await key('keyUp');
    await key('rawKeyDown', 'Escape');
    await key('keyUp', 'Escape');
    assert.equal(await evaluate('document.activeElement.id'), 'app-canvas');
    assert.deepEqual(await evaluate('keyProbe.seen'), [...downs, ...releases], 'the app gets no duplicate release or modal repeats');
  });
});

// Bundle the public runtime like a standalone app, not from the panel's import map.
test('WebGL paints both eyes and mono with each AA mode and compiles transmissive glass', { skip: !process.env.XRB_TEST_BROWSER, timeout: 45000 }, async () => {
  const root = path.dirname(fileURLToPath(import.meta.resolve('@app/runtime'))), entry = path.join(root, 'render-probe.js');
  const [bundle] = await build({ configFile: false, root, logLevel: 'silent',
    plugins: [{ name: 'render-probe', resolveId: id => id === entry ? id : null, load: id => id === entry ? `
      import * as THREE from 'three';
      import { createRuntime, ANTIALIAS_MODES } from '@app/runtime';
      export default async function probe() {
        const renderer = new THREE.WebGLRenderer({ antialias: true });
        const gl = renderer.getContext(), errors = [];
        renderer.debug.onShaderError = (g, program, vertex, fragment) => errors.push(g.getProgramInfoLog(program), g.getShaderInfoLog(vertex), g.getShaderInfoLog(fragment));
        const draw = createRuntime(renderer, { pointer: false });
        const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, .01, 4);
        camera.position.z = .6;
        const box = new THREE.Mesh(new THREE.BoxGeometry(.4,.4,.04), new THREE.MeshStandardMaterial({ color: '#ff4010' }));
        const glass = new THREE.MeshPhysicalMaterial({ transmission: .9, thickness: .025, roughness: .3 });
        glass.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight *= 0.9;\\n#include <opaque_fragment>'); };
        const pane = new THREE.Mesh(new THREE.BoxGeometry(.22,.22,.02), glass); pane.position.z = .10;
        scene.add(box, pane, new THREE.HemisphereLight(0xffffff,0x444444,3));
        const results = [];
        const pixel = (x, y) => { const p = new Uint8Array(4); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return [...p]; };
        for (const stereo of [false, true]) {
          draw.setStereo(stereo); draw.view.setEyeSize(96, 96); draw.view.applyCanvasSize();
          const eyeCamera = stereo ? camera : new THREE.OrthographicCamera(-.3,.3,.3,-.3,.01,4);
          eyeCamera.position.z = .6;
          for (const antialias of ANTIALIAS_MODES) {
            const previousPass = draw.view.passes;
            draw.setRendering({ antialias });
            // Wait for dynamic module import and SMAA's lookup images before readback.
            const passes = antialias !== 'auto';
            const ready = () => passes ? draw.view.passes && draw.view.passes !== previousPass : !draw.view.passes;
            for (let tries = 0; tries < 120 && !ready(); tries++) await new Promise(r => setTimeout(r,5));
            if (!ready()) throw new Error('AA pass did not transition to '+antialias);
            if (antialias === 'smaa') await new Promise(r => setTimeout(r,20));
            draw.render(scene, eyeCamera);
            results.push({ stereo, antialias, passes: !!draw.view.passes, error: gl.getError(), pixels: stereo ? [pixel(48,48),pixel(144,48)] : [pixel(48,48)] });
          }
        }
        draw.dispose(); box.geometry.dispose(); box.material.dispose(); pane.geometry.dispose(); glass.dispose(); renderer.dispose(); renderer.forceContextLoss();
        return { results, errors };
      }` : null }],
    build: { write: false, target: 'es2022', lib: { entry, name: 'renderProbe', formats: ['iife'] }, minify: false },
  });
  await withBrowser(async ({ evaluate }) => {
    const { results, errors } = await evaluate(`(() => { ${bundle.output[0].code}\nreturn renderProbe(); })()`);
    assert.deepEqual(errors, [], 'custom and physical WebGL shaders compiled');
    assert.equal(results.length, 14);
    for (const { stereo, antialias, passes, error, pixels } of results) {
      assert.equal(error, 0, `${stereo}/${antialias}`);
      assert.equal(passes, antialias !== 'auto', `pass path for ${stereo}/${antialias}`);
      for (const [red, green, blue, alpha] of pixels) assert.ok(red > 32 && red > green && red > blue && alpha > 64, `${stereo}/${antialias}: ${pixels}`);
    }
  });
});
