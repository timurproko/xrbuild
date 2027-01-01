import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { build, type Rollup } from 'vite';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

// The captain's ask: Anti-aliasing and Render scale change while a headset app runs and show in the headset without
// Stop, as Foveation does: the same session takes a layer made with the new values, keeps Foveation and its reference
// space, and frees the old layer's target. Real three.js and WebGL2; the WebXR session and layers are stand-ins.
test('a running headset session takes a new layer for Render scale and Anti-aliasing and keeps the session and Foveation', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const root = path.resolve(import.meta.dirname, '../../runtime');
  const [bundle] = await build({ root, configFile: false, logLevel: 'silent', build: { write: false, target: 'es2022',
    lib: { entry: path.join(root, 'test/fixtures/xr-layer-refresh.ts'), name: 'xrLayerRefresh', formats: ['iife'] }, minify: false } }) as Rollup.RollupOutput[];
  const chunk = bundle.output.find(asset => asset.type === 'chunk')!;
  await withBrowser(async ({ evaluate }) => {
    await evaluate(`(() => { ${chunk.code}\n void xrLayerRefresh().then(value=>{window.layerProof=value},error=>{window.layerProof={error:String(error.stack||error)}}); })()`);
    for (let i = 0; i < 300 && !await evaluate(`!!window.layerProof`); i++) await sleep(50);
    const proof = await evaluate(`window.layerProof`);
    assert.ok(proof && !proof.error, proof?.error);
    t.diagnostic(JSON.stringify(proof));
    // 128 px per eye at 100%, both eyes side by side; Foveation 0.3 is the app's own.
    const eyes = (scale: number) => [Math.round(256 * scale), Math.round(128 * scale)];
    for (const [name, run] of Object.entries(proof) as [string, any][]) {
      assert.deepEqual(run.errors, [], `${name}: no shader errors`);
      assert.equal(run.glError, 0, `${name}: no WebGL error`);
      assert.deepEqual(run.kept, { sessions: 1, ended: false, sameSession: true, sameSpace: true, posedSpaces: 1, firstDestroyed: name === 'projection' ? true : null, deletedLayerTextures: 0 },
        `${name}: one session from start to the last change, posed in its first reference space, the old projection layer destroyed and no browser texture deleted`);
      for (const [step, scale, antialias] of [['startup', 1, 'auto'], ['scaled', 1.5, 'auto'], ['off', 1.5, 'off'], ['on', 1.5, 'on']] as const) {
        const state = run[step], multisampled = antialias !== 'off';
        assert.deepEqual([state.width, state.height], eyes(scale), `${name} ${step}: the active layer is made at ${scale * 100}%`);
        assert.equal(state.foveationAtFirstDraw, 0.3, `${name} ${step}: the layer first draws at the app's Foveation`);
        assert.ok(state.box > 0, `${name} ${step}: the scene draws into the active layer`);
        assert.deepEqual(state.readback, { scale, layerAntialias: multisampled, width: eyes(scale)[0], chosen: { antialias, renderScale: scale, foveation: 0.3 } },
          `${name} ${step}: the page reports the layer it drew`);
        if (name === 'base') assert.equal(state.layerAntialias, multisampled, `base ${step}: the browser's layer is asked for antialias ${multisampled}`);
        else assert.equal(state.between > 0, multisampled, `projection ${step}: edge pixels between the box and the background only with 4 samples (${state.between})`);
      }
      // A projection layer at 4 samples draws through two multisampled renderbuffers (colour and depth) of three.js's own.
      const own = name === 'projection' ? [0, -2, 0] : [0, 0, 0];
      assert.deepEqual(['scaled', 'off', 'on'].map(step => run[step].ownBuffers - run.startup.ownBuffers), own, `${name}: each old layer's target is freed`);
      assert.equal(run.targetAfterExit, null, `${name}: leaving the session draws to the page again`);
      assert.equal(run.presentingAfterExit, false);
    }
  });
});

// XR2-1151 part foveation-readings: Foveation reaches the Quest's drawing only when three.js draws into the layer, so the readback names
// the path. A layer that keeps depth makes three.js draw into its own buffer and copy; the test-only page marker makes the layer
// without a depth format, and three.js then draws into it multisampled, also after the layer is made again for a new Render scale.
test('the readback names how three.js draws into the projection layer, and the no-depth marker changes it', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async () => {
  const root = path.resolve(import.meta.dirname, '../../runtime');
  const [bundle] = await build({ root, configFile: false, logLevel: 'silent', build: { write: false, target: 'es2022',
    lib: { entry: path.join(root, 'test/fixtures/xr-layer-refresh.ts'), name: 'xrLayerRefresh', formats: ['iife'] }, minify: false } }) as Rollup.RollupOutput[];
  const chunk = bundle.output.find(asset => asset.type === 'chunk')!;
  await withBrowser(async ({ evaluate }) => {
    await evaluate(`(() => { ${chunk.code}\n void xrLayerRefresh('draw-paths').then(value=>{window.pathProof=value},error=>{window.pathProof={error:String(error.stack||error)}}); })()`);
    for (let i = 0; i < 300 && !await evaluate(`!!window.pathProof`); i++) await sleep(50);
    const proof = await evaluate(`window.pathProof`);
    assert.ok(proof && !proof.error, proof?.error);
    const seen = (step: any) => ({ ignoreDepthValues: step.ignoreDepthValues, extension: step.multisampledRenderToTexture, path: step.drawPath, copies: step.blits > 0 });
    for (const step of ['startup', 'remade']) {
      assert.deepEqual(seen(proof.keepsDepth[step]), { ignoreDepthValues: false, extension: true, path: 'copy', copies: true }, `layer with depth, ${step}: three.js copies its picture in`);
      assert.deepEqual(seen(proof.off[step]), { ignoreDepthValues: false, extension: true, path: 'direct', copies: false }, `Anti-aliasing Off, ${step}: drawn straight in`);
      assert.deepEqual(seen(proof.withoutDepth[step]), { ignoreDepthValues: true, extension: true, path: 'direct-multisampled', copies: false }, `marker, ${step}: drawn straight in, multisampled`);
    }
  });
});
