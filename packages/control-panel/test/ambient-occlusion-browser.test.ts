import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// The public build gate exercises the app-runtime spec's per-eye and protected-content scenarios.
test('opaque AO uses the current mono or SBS eye, without modifying protected draws', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = path.dirname(fileURLToPath(import.meta.resolve('@app/runtime'))), entry = path.join(root, 'ao-probe.js');
  const [bundle] = await build({ configFile: false, root, logLevel: 'silent',
    plugins: [{ name: 'ao-probe', resolveId: id => id === entry ? id : null, load: id => id === entry ? `
      import * as THREE from 'three';
      import { createRuntime, excludeFromAmbientOcclusion } from '@app/runtime';
      export default async function probe(phase) {
        phase('WebGL renderer setup');
        const r = new THREE.WebGLRenderer({ antialias: false }), gl = r.getContext(), errors = [];
        if (!r.extensions.has('EXT_color_buffer_float')) throw new Error('test needs WebGL2 float color attachments');
        r.debug.onShaderError = (g,p,v,f) => errors.push(g.getProgramInfoLog(p),g.getShaderInfoLog(v),g.getShaderInfoLog(f));
        const rt = createRuntime(r, { pointer: false });
        const scene = new THREE.Scene(); scene.background = new THREE.Color('#161b21');
        const light = new THREE.AmbientLight(0xffffff, 1.15); scene.add(light);
        function mesh(w,h,d,x,y,z,material) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material); m.position.set(x,y,z); scene.add(m); return m;
        }
        const gray = new THREE.MeshStandardMaterial({ color: '#b0b0b0' });
        mesh(.66,.38,.015,0,0,-.013,gray);
        mesh(.10,.10,.02,0,0,.009,gray);
        const ui = excludeFromAmbientOcclusion(mesh(.10,.075,.02,-.16,.06,.02,new THREE.MeshStandardMaterial({color:'#ee1440'})));
        const glass = mesh(.08,.08,.008,.18,.06,.02,new THREE.MeshPhysicalMaterial({color:'#294fee',transmission: .8, thickness: .014}));
        const transparent = mesh(.1,.1,.02,0,0,.25,new THREE.MeshBasicMaterial({transparent:true,opacity:.2}));
        transparent.visible = false;
        scene.add(rt.handsObject);
        let uiDraws = 0, glassDraws = 0;
        const uiMaterial = ui.material, glassMaterial = glass.material;
        ui.onBeforeRender = () => { if (ui.material !== uiMaterial) errors.push('UI material replaced'); uiDraws++; };
        glass.onBeforeRender = () => { if (glass.material !== glassMaterial) errors.push('glass material replaced'); glassDraws++; };
        const result = [];
        const render = r.render.bind(r), depths = [];
        r.render = (s,c) => {
          const target = r.getRenderTarget();
          if (s !== scene && target?.depthTexture) depths.push({ size:[target.width,target.height], x:c.projectionMatrix.elements[8], ortho:!!c.isOrthographicCamera });
          return render(s,c);
        };
        const read = () => { const p = new Uint8Array(4*r.domElement.width*r.domElement.height); gl.readPixels(0,0,r.domElement.width,r.domElement.height,gl.RGBA,gl.UNSIGNED_BYTE,p); return p; };
        const wait = async passes => {
          for (let i=0;i<120 && !!rt.view.passes !== passes;i++) await new Promise(resolve=>setTimeout(resolve,5));
          if (!!rt.view.passes !== passes) throw new Error('AO render path did not transition');
        };
        // Use the same materials but start with their AO programs cold. The first Off draw then
        // compiles the plain version, and cached Full/Half must still use the current eye textures.
        rt.setStereo(false); rt.view.setEyeSize(160,128); rt.view.applyCanvasSize();
        const firstCamera = new THREE.OrthographicCamera(-.4,.4,.24,-.24,.01,4); firstCamera.position.z=.6;
        const firstFrames = [];
        for (const ambientOcclusion of ['full','off','full','off','half','off','half']) {
          phase('cache transition: ' + ambientOcclusion);
          rt.setRendering({ antialias:'off', ambientOcclusion }); await wait(ambientOcclusion !== 'off');
          phase('cache draw and readback: ' + ambientOcclusion);
          rt.render(scene,firstCamera); firstFrames.push(read());
        }
        // Clear only the gray material's shader cache for an independent Half reference.
        phase('cold Half reference');
        gray.dispose(); rt.render(scene,firstCamera); const coldHalf = read();
        const changed = (a,b) => a.reduce((count,n,i) => count + (Math.abs(n-b[i])>1 ? 1 : 0),0);
        const cacheTransition = {
          fullContact:changed(firstFrames[0],firstFrames[1]), halfContact:changed(firstFrames[4],firstFrames[5]),
          fullMismatch:changed(firstFrames[0],firstFrames[2]), halfMismatch:changed(coldHalf,firstFrames[4])+changed(coldHalf,firstFrames[6]),
          offMismatch:changed(firstFrames[1],firstFrames[3])+changed(firstFrames[1],firstFrames[5]),
        };
        for (const stereo of [false,true]) {
          const view = stereo ? 'SBS' : 'mono';
          phase(view + ': Off reference');
          const w = stereo ? 192 : 160, h = 128;
          rt.setStereo(stereo); rt.view.setEyeSize(w,h); rt.view.applyCanvasSize();
          const c = stereo ? new THREE.PerspectiveCamera(42,w/h,.01,4) : new THREE.OrthographicCamera(-.4,.4,.24,-.24,.01,4);
          c.position.z=.6; c.updateMatrixWorld();
          rt.currentEyes = {left:[-.032,0,.6],right:[.032,0,.6]};
          rt.setRendering({ antialias:'off', ambientOcclusion:'off' }); await wait(false);
          uiDraws = glassDraws = 0;
          rt.render(scene,c); const base = read(), baseCounts = [uiDraws,glassDraws];
          for (const ambientOcclusion of ['half','full']) {
            phase(view + ': ' + ambientOcclusion);
            rt.setRendering({ambientOcclusion}); await wait(true);
            uiDraws = glassDraws = 0; depths.length = 0;
            rt.render(scene,c); const shaded = read(), dark = Array(stereo?2:1).fill(0);
            let uiChanges = 0, uiPixels = 0, maxDark = 0;
            for (let i=0;i<base.length;i+=4) {
              if (base[i]>75 && base[i]>2*base[i+1] && base[i]>2*base[i+2]) {
                uiPixels++;
                if (Math.abs(base[i]-shaded[i])>1 || Math.abs(base[i+1]-shaded[i+1])>1 || Math.abs(base[i+2]-shaded[i+2])>1) uiChanges++;
              } else {
                maxDark=Math.max(maxDark,Math.min(base[i]-shaded[i],base[i+1]-shaded[i+1]));
                if (base[i]-shaded[i]>1 && base[i+1]-shaded[i+1]>1) dark[((i/4)%(w*dark.length))>=w?1:0]++;
              }
            }
            result.push({stereo,ambientOcclusion,w,h,dark,maxDark,uiChanges,uiPixels,counts:[uiDraws,glassDraws],baseCounts,depths:[...depths],error:gl.getError(),restored:gray===scene.children[1].material && r.getRenderTarget()===null});
          }
        }
        // Exercise the colour pass with original material identities, same-depth sort ties and
        // application callbacks/metadata. Depth replay must never invoke those callbacks.
        rt.setStereo(false); rt.view.setEyeSize(160,128); rt.view.applyCanvasSize();
        const camera = new THREE.OrthographicCamera(-.4,.4,.32,-.32,.01,4); camera.position.z=.6;
        const authored = new THREE.Scene(); authored.add(new THREE.AmbientLight(0xffffff,3));
        const circular = new THREE.MeshStandardMaterial({ color: '#00ff00' });
        circular.userData.self = circular.userData;
        const red = new THREE.MeshStandardMaterial({ color: '#ff0000' });
        const hooked = new THREE.MeshStandardMaterial({ color: '#00ff00' });
        let calls = 0, order = [];
        function pane(x, material, tag) {
          const object = new THREE.Mesh(new THREE.PlaneGeometry(.17,.17),material);
          object.position.x = x;
          object.onAfterRender = (_r,_s,_c,_g,drawn) => {
            if (drawn !== material || object.material !== material) errors.push('authored material replaced: '+tag);
            order.push(tag);
          };
          authored.add(object); return object;
        }
        pane(-.2,circular,'lower'); excludeFromAmbientOcclusion(pane(-.2,red,'protected'));
        const hookMesh = pane(.2,hooked,'hook');
        hooked.onBeforeRender = function(_r,_s,_c,_g,object) {
          if (this !== hooked || object !== hookMesh) errors.push('callback used the wrong receiver or object');
          this.color.set('#ff0000'); calls++;
        };
        const authoredFrames = [];
        for (const ambientOcclusion of ['off','full','off','half','off']) {
          phase('authored draws: ' + ambientOcclusion);
          rt.setRendering({ambientOcclusion}); await wait(ambientOcclusion !== 'off');
          order = []; calls = 0; hooked.color.set('#00ff00');
          rt.render(authored,camera);
          const pixels = read(), sample = x => [...pixels.slice(4*(64*160+x),4*(64*160+x)+4)];
          authoredFrames.push({ calls, order, overlap:sample(40), hook:sample(120),
            sameMetadata:circular.userData.self === circular.userData,
            restored:!Object.hasOwn(circular,'onBeforeCompile') && !Object.hasOwn(circular,'customProgramCacheKey') });
        }
        phase('locked material fallback');
        const locked = new THREE.MeshStandardMaterial({ color: '#ffffff' });
        Object.defineProperty(locked,'customProgramCacheKey',{ value:locked.customProgramCacheKey });
        pane(0,locked,'locked');
        let fallbacks = 0;
        const warn = console.warn;
        console.warn = (...args) => { if (String(args[0]).startsWith('Ambient occlusion unavailable')) fallbacks++; else warn(...args); };
        try {
          rt.setRendering({ambientOcclusion:'full'}); await wait(true);
          order = []; calls = 0;
          rt.render(authored,camera);
        } finally { console.warn = warn; }
        const fallback = { count:fallbacks, calls, order,
          restored:!Object.hasOwn(circular,'onBeforeCompile') && !Object.hasOwn(circular,'customProgramCacheKey') && !Object.hasOwn(locked,'onBeforeCompile') };
        phase('final Off transition and disposal');
        rt.setRendering({ambientOcclusion:'half'}); rt.setRendering({ambientOcclusion:'full'}); rt.setRendering({ambientOcclusion:'off'});
        await new Promise(resolve=>setTimeout(resolve,50)); await wait(false);
        rt.dispose(); r.dispose(); r.forceContextLoss();
        return {result, errors, authoredFrames, fallback, cacheTransition};
      }` : null }],
    // The runtime is ES module code, which is always strict. Vite 8's iife output drops strict mode, so a write to
    // the locked material's read-only key would fail silently instead of falling back. The probe keeps the module's semantics.
    build: { write: false, target: 'es2022', lib: { entry, name: 'aoProbe', formats: ['iife'] }, minify: false,
      rollupOptions: { output: { intro: "'use strict';" } } },
  });
  await withBrowser(async ({ evaluate, on, send }) => {
    await send('Runtime.enable');
    const binding = '__xrbReportAoProbe';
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
    // Keep the command deadline for the bundle; the renderer reports completion separately
    // because a cold software draw and synchronous readback can outlast one command.
    const timer = setTimeout(() => reject(new Error('No completion event within 40 seconds')), 40_000);
    const { result, errors, authoredFrames, fallback, cacheTransition } = await Promise.all([
      evaluate(`(() => { ${bundle.output[0].code}
        const report = message => globalThis[${JSON.stringify(binding)}](JSON.stringify(message));
        void scheduler.postTask(async () => {
          try { report({ result: await aoProbe(phase => report({ phase })) }); }
          catch (error) { report({ error: error.stack || String(error) }); }
        });
      })()`),
      promise,
    ]).then(([, outcome]) => outcome, cause => {
      throw new Error(`AO probe failed during ${phase}`, { cause });
    }).finally(() => {
      clearTimeout(timer);
      unsubscribe();
    });
    assert.deepEqual(errors, []);
    assert.ok(cacheTransition.fullContact > 30 && cacheTransition.halfContact > 30, JSON.stringify(cacheTransition));
    assert.equal(cacheTransition.fullMismatch, 0, 'cached Full matches cold Full pixel-for-pixel within rounding');
    assert.equal(cacheTransition.halfMismatch, 0, 'Half still uses current eye samplers after toggles');
    assert.equal(cacheTransition.offMismatch, 0, 'Off still matches the authored frame');
    assert.equal(result.length, 4);
    assert.equal(authoredFrames.length, 5);
    assert.deepEqual(authoredFrames[0].order, ['lower', 'protected', 'hook']);
    assert.deepEqual(fallback, { count: 1, calls: 1, order: ['lower', 'protected', 'hook', 'locked'], restored: true });
    for (const frame of authoredFrames) {
      assert.equal(frame.calls, 1);
      assert.equal(frame.sameMetadata, true); assert.equal(frame.restored, true);
      // three r188 adds ambient light to indirect specular, so lit pure red keeps a faint green and blue sheen.
      // The check is red dominance; exact equality of every frame with the authored one is asserted below.
      for (const pixel of [frame.overlap, frame.hook]) assert.ok(pixel[0] > 170 && pixel[0] - pixel[1] > 150 && pixel[0] - pixel[2] > 150, JSON.stringify(frame));
      assert.deepEqual(frame, authoredFrames[0], 'AO transitions must preserve the authored draw and opaque tie ordering');
    }
    for (const row of result) {
      assert.equal(row.error, 0, JSON.stringify(row)); assert.equal(row.restored, true);
      assert.equal(row.depths.length, row.stereo ? 2 : 1);
      for (const eye of row.depths) { assert.deepEqual(eye.size, [row.w, row.h]); assert.equal(eye.ortho, !row.stereo); }
      if (row.stereo) assert.ok(row.depths[0].x * row.depths[1].x < 0, 'eyes have opposite off-axis shifts');
      assert.ok(row.dark.every((n: number) => n > 10), `opaque contact shading in each eye: ${JSON.stringify(result)}`);
      assert.ok(row.uiPixels > 20); assert.equal(row.uiChanges, 0, `the opaque UI was not shaded: ${JSON.stringify(row)}`);
      assert.deepEqual(row.counts, row.baseCounts, 'protected draws did not replay or move');
    }
    t.diagnostic(`AO readback: ${JSON.stringify({ eyes: result.map(({ stereo, ambientOcclusion, dark, uiPixels, uiChanges, counts, baseCounts }) =>
      ({ view: stereo ? 'SBS' : 'mono', ambientOcclusion, dark, uiPixels, uiChanges, counts, baseCounts })), cacheTransition, authoredFrames: authoredFrames.length, fallback })}`);
  });
});
