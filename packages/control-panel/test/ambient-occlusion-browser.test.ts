import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { withBrowser } from './browser-fixture.ts';

test('opaque AO uses the current mono or SBS eye, without modifying protected draws', { skip: !process.env.XRB_TEST_BROWSER, timeout: 60000 }, async () => {
  const root = path.dirname(fileURLToPath(import.meta.resolve('@app/runtime'))), entry = path.join(root, 'ao-probe.js');
  const [bundle] = await build({ configFile: false, root, logLevel: 'silent',
    plugins: [{ name: 'ao-probe', resolveId: id => id === entry ? id : null, load: id => id === entry ? `
      import * as THREE from 'three';
      import { createRuntime, excludeFromAmbientOcclusion } from '@app/runtime';
      export default async function probe() {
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
        const render = r.render.bind(r), depths = [], masks = [];
        const setTarget = r.setRenderTarget.bind(r);
        r.setRenderTarget = (...args) => {
          const last = r.getRenderTarget();
          if (last?.texture.name === 'app-ao-visibility' && !args[0]) {
            const pixels = new Uint8Array(last.width*last.height*4);
            r.readRenderTargetPixels(last,0,0,last.width,last.height,pixels);
            masks.push(pixels.reduce((lo,x,i)=>i%4===0?Math.min(lo,x):lo,255));
          }
          setTarget(...args);
        };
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
        for (const stereo of [false,true]) {
          const w = stereo ? 192 : 160, h = 128;
          rt.setStereo(stereo); rt.view.setEyeSize(w,h); rt.view.applyCanvasSize();
          const c = stereo ? new THREE.PerspectiveCamera(42,w/h,.01,4) : new THREE.OrthographicCamera(-.4,.4,.24,-.24,.01,4);
          c.position.z=.6; c.updateMatrixWorld();
          rt.currentEyes = {left:[-.032,0,.6],right:[.032,0,.6]};
          rt.setRendering({ antialias:'off', ambientOcclusion:'off' }); await wait(false);
          uiDraws = glassDraws = 0;
          rt.render(scene,c); const base = read(), baseCounts = [uiDraws,glassDraws];
          for (const ambientOcclusion of ['half','full']) {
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
            result.push({stereo,ambientOcclusion,w,h,dark,maxDark,uiChanges,uiPixels,counts:[uiDraws,glassDraws],baseCounts,depths:[...depths],masks:[...masks],error:gl.getError(),restored:gray===scene.children[1].material && r.getRenderTarget()===null});
          }
        }
        rt.setRendering({ambientOcclusion:'half'}); rt.setRendering({ambientOcclusion:'full'}); rt.setRendering({ambientOcclusion:'off'});
        await new Promise(resolve=>setTimeout(resolve,50)); await wait(false);
        rt.dispose(); r.dispose(); r.forceContextLoss();
        return {result, errors};
      }` : null }],
    build: { write: false, target: 'es2022', lib: { entry, name: 'aoProbe', formats: ['iife'] }, minify: false },
  });
  await withBrowser(async ({ evaluate }) => {
    const { result, errors } = await evaluate(`(() => { ${bundle.output[0].code}\nreturn aoProbe(); })()`);
    assert.deepEqual(errors, []);
    assert.equal(result.length, 4);
    for (const row of result) {
      assert.equal(row.error, 0, JSON.stringify(row)); assert.equal(row.restored, true);
      assert.equal(row.depths.length, row.stereo ? 2 : 1);
      for (const eye of row.depths) { assert.deepEqual(eye.size, [row.w, row.h]); assert.equal(eye.ortho, !row.stereo); }
      if (row.stereo) assert.ok(row.depths[0].x * row.depths[1].x < 0, 'eyes have opposite off-axis shifts');
      assert.ok(row.dark.every((n: number) => n > 10), `opaque contact shading in each eye: ${JSON.stringify(result)}`);
      assert.ok(row.uiPixels > 20); assert.equal(row.uiChanges, 0, `the opaque UI was not shaded: ${JSON.stringify(row)}`);
      assert.deepEqual(row.counts, row.baseCounts, 'protected draws did not replay or move');
    }
  });
});
