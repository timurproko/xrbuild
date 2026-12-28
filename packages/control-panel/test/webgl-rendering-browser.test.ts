import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

type Browser = Parameters<Parameters<typeof withBrowser>[0]>[0];

async function closeKeyProbeBundle() {
  const root = path.dirname(fileURLToPath(import.meta.resolve('@app/runtime'))), entry = path.join(root, 'close-key-probe.js');
  const [bundle] = await build({ configFile: false, root, logLevel: 'silent',
    plugins: [{ name: 'close-key-probe', resolveId: id => id === entry ? id : null, load: id => id === entry ? `
      import { mountDebugCloseButton } from './debug-close-button.ts';
      import { registerInputCancellation } from './index.ts';
      export default function probe(closed = false) {
        const canvas = document.createElement('canvas'), seen = [], cancellations = [];
        const held = { code: new Set(), keyCode: new Set(), which: new Set() };
        canvas.id = 'app-canvas'; canvas.tabIndex = 0;
        const host = closed ? document.body.appendChild(document.createElement('div')) : null;
        (host ? host.attachShadow({ mode: 'closed' }) : document.body).append(canvas);
        const failing = closed ? registerInputCancellation(() => { cancellations.push('failed'); throw new Error('test callback'); }) : null;
        const clear = closed ? registerInputCancellation(() => {
          cancellations.push('cleared');
          for (const keys of Object.values(held)) keys.clear();
        }) : null;
        const mount = () => mountDebugCloseButton({ fullscreen: true, requestClose() { seen.push('unexpected close'); } }, { option: true });
        let controller = mount();
        canvas.focus();
        for (const [label, target] of [['canvas',canvas],['document',document],['window',window]]) {
          for (const type of ['keydown','keyup']) target.addEventListener(type, event => {
            seen.push([label, type, event.isTrusted, event.key, event.code, event.location, event.keyCode, event.which,
              event.ctrlKey, event.shiftKey, event.altKey, event.metaKey]);
            if (target === canvas) for (const field of Object.keys(held)) held[field][type === 'keydown' ? 'add' : 'delete'](event[field]);
          });
        }
        return { seen, cancellations, held: () => Object.fromEntries(Object.entries(held).map(([field, keys]) => [field, [...keys]])),
          unregister() { failing?.(); clear?.(); },
          disposeOnCancel() { registerInputCancellation(() => { cancellations.push('disposed'); controller.dispose(); }); },
          remount() { controller.dispose(); controller = mount(); canvas.focus(); }
        };
      }` : null }],
    build: { write: false, target: 'es2022', lib: { entry, name: 'closeKeyProbe', formats: ['iife'] }, minify: false },
  });
  return bundle.output[0].code;
}

const arrowKey = (send: Browser['send']) => (type: 'rawKeyDown' | 'keyUp', code = 'ArrowRight', autoRepeat = false) => send('Input.dispatchKeyEvent', {
  type, key: code, code, windowsVirtualKeyCode: code === 'Escape' ? 27 : 39, modifiers: code === 'Escape' ? 0 : 10, autoRepeat,
});
async function openCloseModal({ send, evaluate }: Browser) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 20, y: 20 });
  const point = await evaluate(`(() => { const r=document.querySelector('[aria-label="Close app"]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
}

test('fullscreen close releases a trusted held key at its original focused canvas', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45000 }, async () => {
  const bundle = await closeKeyProbeBundle();
  await withBrowser(async browser => {
    const { evaluate, send } = browser;
    await evaluate(`(() => { ${bundle}\nwindow.keyProbe=closeKeyProbe(); })()`);
    const key = arrowKey(send);
    await key('rawKeyDown');
    const identity = ['ArrowRight', 'ArrowRight', 0, 39, 39, true, true, false, false];
    const downs = ['canvas', 'document', 'window'].map(target => [target, 'keydown', true, ...identity]);
    const releases = ['canvas', 'document', 'window'].map(target => [target, 'keyup', false, ...identity]);
    assert.deepEqual(await evaluate('keyProbe.seen'), downs, 'the focused canvas receives a trusted down edge');
    assert.deepEqual(await evaluate('keyProbe.held()'), { code: ['ArrowRight'], keyCode: [39], which: [39] });
    await openCloseModal(browser);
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

test('fullscreen close calls app input cancellation for a focused closed-shadow canvas', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45000 }, async () => {
  const bundle = await closeKeyProbeBundle();
  await withBrowser(async browser => {
    const { evaluate, send } = browser;
    const key = arrowKey(send);
    await evaluate(`(() => { ${bundle}\nwindow.keyProbe=closeKeyProbe(true); })()`);
    await key('rawKeyDown');
    const held = { code: ['ArrowRight'], keyCode: [39], which: [39] };
    assert.deepEqual(await evaluate('keyProbe.held()'), held, 'the focused, encapsulated canvas holds the trusted key');
    await openCloseModal(browser);
    assert.equal(await evaluate('document.activeElement.textContent'), 'Cancel', 'a failing callback does not interrupt modal focus');
    assert.deepEqual(await evaluate('keyProbe.cancellations'), ['failed', 'cleared'], 'each hook runs once despite a failing earlier hook');
    assert.deepEqual(await evaluate('keyProbe.held()'), { code: [], keyCode: [], which: [] });
    await key('rawKeyDown', 'ArrowRight', true);
    await key('keyUp');
    await key('rawKeyDown', 'Escape');
    await key('keyUp', 'Escape');
    assert.deepEqual(await evaluate(`keyProbe.seen.filter(event=>event[0]==='canvas').map(event=>event[1])`), ['keydown'], 'no synthetic or modal-owned physical release or repeat reaches the inner canvas');
    assert.deepEqual(await evaluate('keyProbe.cancellations'), ['failed', 'cleared'], 'dismissal does not invoke hooks');
    await evaluate('keyProbe.unregister(); keyProbe.remount()');
    await key('rawKeyDown');
    await openCloseModal(browser);
    assert.deepEqual(await evaluate('keyProbe.cancellations'), ['failed', 'cleared'], 'removed hooks do not run on the next takeover');
    assert.deepEqual(await evaluate('keyProbe.held()'), held, 'without the hook the closed shadow boundary still hides the target');
  });
});

test('fullscreen close stops takeover if an input cancellation hook disposes the runtime', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45000 }, async () => {
  const bundle = await closeKeyProbeBundle();
  await withBrowser(async browser => {
    const { evaluate } = browser;
    await evaluate(`(() => { ${bundle}\nwindow.keyProbe=closeKeyProbe(); window.takeoverErrors=[];
      addEventListener('error',event=>takeoverErrors.push(event.message)); keyProbe.disposeOnCancel(); })()`);
    await openCloseModal(browser);
    assert.deepEqual(await evaluate('keyProbe.cancellations'), ['disposed']);
    assert.equal(await evaluate(`!!document.querySelector('[aria-label="Close app"]')`), false);
    assert.deepEqual(await evaluate('window.takeoverErrors'), [], 'takeover must not touch the disposed modal');
  });
});

// Bundle the public runtime like a standalone app, not from the panel's import map.
test('WebGL paints both eyes and mono with each AA mode and compiles transmissive glass', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 45000 }, async () => {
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
            const passes = antialias !== 'auto' && antialias !== 'on';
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
      assert.equal(passes, antialias !== 'auto' && antialias !== 'on', `pass path for ${stereo}/${antialias}`);
      for (const [red, green, blue, alpha] of pixels) assert.ok(red > 32 && red > green && red > blue && alpha > 64, `${stereo}/${antialias}: ${pixels}`);
    }
  });
});
