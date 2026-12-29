import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { withBrowser } from './browser-fixture.ts';

// Source: the app-runtime spec's Upscale scenarios (XR2-258): standard apps get Upscale from the runtime, which draws the
// scene at the reduced size and keeps UI, hands and the cursor at full output.
test('Upscale draws the scene reduced in both eyes while a Kit label and a hand keep full-output edges', { skip: !process.env.XRB_TEST_BROWSER, timeout: 90000 }, async t => {
  const root = path.dirname(fileURLToPath(import.meta.resolve('@app/runtime'))), entry = path.join(root, 'upscale-probe.js');
  const [bundle] = await build({ configFile: false, root, logLevel: 'silent',
    plugins: [{ name: 'upscale-probe', resolveId: id => id === entry ? id : null, load: id => id === entry ? `
      import * as THREE from 'three';
      import { createRuntime } from '@app/runtime';
      import { Label } from '@app/runtime/ui';
      export default async function probe(phase) {
        const EYE_W = 320, EYE_H = 180;
        const r = new THREE.WebGLRenderer({ antialias: false }), gl = r.getContext(), errors = [], logs = [];
        if (!r.extensions.has('EXT_color_buffer_float')) throw new Error('test needs WebGL2 float color attachments');
        r.debug.onShaderError = (g, p, v, f) => errors.push(g.getProgramInfoLog(p), g.getShaderInfoLog(v), g.getShaderInfoLog(f));
        const log = console.log;
        console.log = (...args) => { if (String(args[0]).startsWith('[render] upscale')) logs.push(String(args[0])); else log(...args); };
        const rt = createRuntime(r, { pointer: false });
        const scene = new THREE.Scene(); scene.background = new THREE.Color('#000000');
        scene.add(new THREE.AmbientLight(0xffffff, 1.2));
        // A white plate turned off the pixel grid: its edge is hard at full size and soft once enlarged.
        const plate = new THREE.Mesh(new THREE.PlaneGeometry(.12, .12), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
        plate.position.set(-.15, .06, 0); plate.rotation.z = .35; scene.add(plate);
        // Ambient occlusion only runs when a lit material is drawn; this one sits clear of the regions compared below.
        const lit = new THREE.Mesh(new THREE.BoxGeometry(.1, .05, .03), new THREE.MeshStandardMaterial({ color: '#b0b0b0' }));
        lit.position.set(.02, .1, -.015); scene.add(lit);
        const label = new Label('XR', { size: .06, color: '#ffcc00' }); label.position.set(0, -.08, .01); scene.add(label);
        const keypoints = Array.from({ length: 21 }, (_, i) => [.13 + (i % 5) * .03, -.07 + Math.floor(i / 5) * .03, .02]);
        scene.add(rt.handsObject);
        rt.handsObject.style.jointDiameterM = .03;
        const camera = new THREE.PerspectiveCamera(42, EYE_W / EYE_H, .01, 4); camera.position.z = .6; camera.updateMatrixWorld();
        rt.setStereo(true); rt.view.setEyeSize(EYE_W, EYE_H); rt.view.applyCanvasSize();
        rt.currentEyes = { left: [-.032, 0, .6], right: [.032, 0, .6] };
        rt.view.syncHeadCamera(camera);
        // Every runtime frame refreshes the hands from its input, which has none here: feed one tracked hand instead.
        const updateHands = rt.handsObject.update.bind(rt.handsObject);
        rt.handsObject.update = (_hands, panel) => updateHands([{ keypoints, pinching: false, grabbing: false }], panel);
        const W = r.domElement.width, H = r.domElement.height;
        const targets = [];
        const render = r.render.bind(r);
        r.render = (s, c) => {
          const target = r.getRenderTarget();
          if (target?.depthTexture) targets.push([target.width, target.height]);
          return render(s, c);
        };
        const read = () => { const p = new Uint8Array(4 * W * H); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
        const wait = async (ready, what) => {
          for (let i = 0; i < 600 && !ready(); i++) await new Promise(resolve => setTimeout(resolve, 5));
          if (!ready()) throw new Error(what + ' did not become ready');
        };
        const frame = () => { targets.length = 0; rt.render(scene, camera); return { pixels: read(), targets: targets.slice() }; };
        const same = (a, b) => a.pixels.every((v, i) => v === b.pixels[i]);

        phase('Off reference');
        rt.setRendering({ antialias: 'off', ambientOcclusion: 'off', upscale: 'off' });
        let off = frame();
        // The label's face may arrive after its first draw; only a settled label can be compared.
        for (let i = 0; i < 100; i++) { const again = frame(); if (same(again, off)) break; off = again; await new Promise(resolve => setTimeout(resolve, 20)); }
        const settled = same(frame(), off);

        const project = (point, eye) => {
          const v = new THREE.Vector3(...point).project(eye ? rt.view.rightCamera : rt.view.leftCamera);
          return [(v.x + 1) / 2 * EYE_W + eye * EYE_W, (1 - v.y) / 2 * EYE_H];
        };
        const region = (points, eye, pad) => {
          const px = points.map(p => project(p, eye));
          return { x0: Math.max(eye * EYE_W, Math.floor(Math.min(...px.map(p => p[0])) - pad)), x1: Math.min((eye + 1) * EYE_W - 1, Math.ceil(Math.max(...px.map(p => p[0])) + pad)),
            y0: Math.max(0, Math.floor(Math.min(...px.map(p => p[1])) - pad)), y1: Math.min(EYE_H - 1, Math.ceil(Math.max(...px.map(p => p[1])) + pad)) };
        };
        const over = (reg, visit) => { for (let y = reg.y0; y <= reg.y1; y++) for (let x = reg.x0; x <= reg.x1; x++) visit(((H - 1 - y) * W + x) * 4); };
        const soft = (f, reg) => { let n = 0; over(reg, i => { if (f.pixels[i] > 40 && f.pixels[i] < 215) n++; }); return n; };
        const ink = (f, reg) => { let n = 0; over(reg, i => { if (Math.max(f.pixels[i], f.pixels[i + 1], f.pixels[i + 2]) > 40) n++; }); return n; };
        const diff = (a, b, reg) => { let m = 0; over(reg, i => { for (let k = 0; k < 3; k++) m = Math.max(m, Math.abs(a.pixels[i + k] - b.pixels[i + k])); }); return m; };
        const corners = (w, h) => [[-w, -h, 0], [w, -h, 0], [-w, h, 0], [w, h, 0]];
        const regions = [0, 1].map(eye => ({
          plate: region(corners(.09, .09).map(c => [-.15 + c[0], .06 + c[1], 0]), eye, 3),
          label: region(corners(.05, .045).map(c => [c[0], -.08 + c[1], .01]), eye, 3),
          hand: region(keypoints, eye, 12),
        }));

        phase('Upscale 50%');
        rt.setRendering({ upscale: '50' });
        await wait(() => rt.view.scenePass, 'the scene pass');
        const up = frame();
        const eyes = regions.map(reg => ({
          offSoft: soft(off, reg.plate), upSoft: soft(up, reg.plate),
          labelInk: ink(off, reg.label), labelDiff: diff(off, up, reg.label),
          handInk: ink(off, reg.hand), handDiff: diff(off, up, reg.hand),
        }));
        const report = rt.upscaleReport, sceneSize = rt.sceneSize;

        phase('Upscale 50% with ambient occlusion');
        rt.setRendering({ ambientOcclusion: 'half' });
        await wait(() => rt.view.scenePass, 'the scene pass with ambient occlusion');
        const occluded = frame();

        phase('Back to Off');
        rt.setRendering({ ambientOcclusion: 'off', upscale: 'off' });
        const scenePassAfterOff = rt.view.scenePass;
        const back = frame();
        const result = { errors, logs, settled, eyes, report, sceneSize, occludedTargets: occluded.targets, upTargets: up.targets, offTargets: off.targets,
          backTargets: back.targets, backIdentical: same(back, off), scenePassAfterOff: !!scenePassAfterOff, glError: gl.getError() };
        console.log = log;
        rt.dispose(); r.dispose(); r.forceContextLoss();
        return result;
      }` : null }],
    build: { write: false, target: 'es2022', lib: { entry, name: 'upscaleProbe', formats: ['iife'] }, minify: false },
  });
  await withBrowser(async ({ evaluate, on, send }) => {
    await send('Runtime.enable');
    const binding = '__xrbReportUpscaleProbe';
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
    const timer = setTimeout(() => reject(new Error('No completion event within 60 seconds')), 60_000);
    const result = await Promise.all([
      evaluate(`(() => { ${bundle.output[0].code}
        const report = message => globalThis[${JSON.stringify(binding)}](JSON.stringify(message));
        void scheduler.postTask(async () => {
          try { report({ result: await upscaleProbe(phase => report({ phase })) }); }
          catch (error) { report({ error: error.stack || String(error) }); }
        });
      })()`),
      promise,
    ]).then(([, outcome]) => outcome, cause => { throw new Error(`Upscale probe failed during ${phase}`, { cause }); })
      .finally(() => { clearTimeout(timer); unsubscribe(); });
    assert.deepEqual(result.errors, []);
    assert.equal(result.glError, 0);
    assert.equal(result.settled, true, 'the Off frame is stable before it is compared');
    assert.deepEqual(result.report, { applied: 'runtime', types: ['linear', 'fsr1'] });
    assert.deepEqual(result.sceneSize, { width: 160, height: 90 }, '50% of a 320x180 eye');
    assert.deepEqual(result.logs, ['[render] upscale 50% fsr1: scene 160x90 of 320x180 per eye (runtime)', '[render] upscale off: scene 320x180 of 320x180 per eye (runtime)'],
      'one line for the reduced size and one for the return to full size');
    result.eyes.forEach((eye: any, i: number) => {
      const name = i ? 'right eye' : 'left eye';
      assert.equal(eye.offSoft, 0, `${name}: the scene edge is hard at full size`);
      assert.ok(eye.upSoft >= 12, `${name}: the scene edge is soft once the reduced scene is enlarged: ${JSON.stringify(eye)}`);
      assert.ok(eye.labelInk > 40 && eye.handInk > 100, `${name}: the label and the hand are drawn: ${JSON.stringify(eye)}`);
      assert.ok(eye.labelDiff <= 1, `${name}: the Kit label keeps its full-output edges: ${JSON.stringify(eye)}`);
      assert.ok(eye.handDiff <= 1, `${name}: the hand joints keep their full-output edges: ${JSON.stringify(eye)}`);
    });
    assert.deepEqual(result.offTargets, [], 'Off draws each eye directly');
    assert.deepEqual(result.upTargets, [[160, 90], [160, 90]], 'each eye draws its scene into a 160x90 target');
    assert.ok(result.occludedTargets.length >= 4 && result.occludedTargets.every((size: number[]) => size[0] === 160 && size[1] === 90),
      `ambient occlusion runs at the reduced size: ${JSON.stringify(result.occludedTargets)}`);
    assert.equal(result.scenePassAfterOff, false);
    assert.deepEqual(result.backTargets, []);
    assert.equal(result.backIdentical, true, 'Off draws exactly as before');
    t.diagnostic(`Upscale readback: ${JSON.stringify(result.eyes)}`);
  });
});
