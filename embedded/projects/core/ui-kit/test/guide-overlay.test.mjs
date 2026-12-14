import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

// Run against the same Three renderer as the showcase. A stub of setRenderTarget misses the
// distinction between the canvas viewport, the target's full viewport and the active eye.
function renderGuides(THREE, GuideBar, HandVisual, PanelFrame) {
  const renderer = new THREE.WebGLRenderer();
  renderer.setSize(640, 320);
  const gl = renderer.getContext(), scene = new THREE.Scene();
  const stereo = new THREE.ArrayCamera([0, 320].map(x => {
    const eye = new THREE.PerspectiveCamera(42, 1, 0.01, 4);
    eye.position.z = 0.6;
    eye.updateMatrixWorld();
    eye.viewport = new THREE.Vector4(x, 0, 320, 320);
    return eye;
  }));
  stereo.position.z = 0.6; // The ArrayCamera's own frustum culls objects for both eyes.
  const draws = [];
  const guides = [-0.05, 0.05].map(y => {
    const bar = new GuideBar({ theme: 'glass', text: 'Start', shown: true });
    bar.position.y = y;
    const pane = bar.pane, before = pane.onBeforeRender;
    pane.onBeforeRender = function (...args) {
      before.apply(this, args);
      draws.push({ capture: bar.overlay.backdrop.view.toArray(), current: renderer.getCurrentViewport(new THREE.Vector4()).toArray(),
        gl: Array.from(gl.getParameter(gl.VIEWPORT)), scissor: Array.from(gl.getParameter(gl.SCISSOR_BOX)), enabled: gl.isEnabled(gl.SCISSOR_TEST) });
    };
    scene.add(bar);
    return bar;
  });
  // Observe actual draws, not numeric renderOrder: Three sorts nested groups before meshes.
  const hands = new HandVisual(), panel = new PanelFrame();
  hands.update([{ keypoints: Array.from({ length: 21 }, (_, i) => [i / 1000, 0, 0]), pinching: true }], panel);
  hands.updateMeshes([{ id: 1, topology: 'triangle', positions: new Float32Array([0, 0, 0, 0.01, 0, 0, 0, 0.01, 0]),
    indices: new Uint32Array([0, 1, 2]) }], panel);
  scene.add(hands);
  const events = [];
  const clearDepth = renderer.clearDepth.bind(renderer);
  renderer.clearDepth = () => { events.push('clear'); clearDepth(); };
  for (const root of [...guides, hands]) root.traverse(object => {
    if (!object.isMesh) return;
    const before = object.onBeforeRender;
    object.onBeforeRender = function (...args) {
      before.apply(this, args);
      if (root !== hands) events.push('ui');
      else if (object.name === 'app-hands-depth-clear') events.push('hands');
      else if (object.parent !== hands) events.push('skin');
      else events.push(object.isInstancedMesh ? 'skeleton' : 'indicator');
    };
  });
  const target = new THREE.WebGLRenderTarget(640, 320);
  target.scissor.set(1, 2, 637, 315); target.scissorTest = true;
  renderer.setScissor(3, 4, 632, 311);
  for (const surface of [target, null]) {
    renderer.setRenderTarget(surface);
    for (const guide of guides) guide.update(1 / 60);
    renderer.render(scene, stereo);
  }
  const result = { draws, events, target: target.viewport.toArray(), canvas: renderer.getViewport(new THREE.Vector4()).toArray(), error: gl.getError() };
  hands.disposeMeshes();
  for (const guide of guides) guide.dispose();
  target.dispose(); renderer.dispose(); renderer.forceContextLoss();
  return result;
}

test('two glass guides preserve each ArrayCamera eye and finish before tracked hands on a target and canvas', { skip: !process.env.XRB_TEST_BROWSER }, async () => {
  const { withBrowser } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing')).href);
  const entry = 'guide-overlay-probe.js';
  const [bundle] = await build({ configFile: false, root: fileURLToPath(new URL('../', import.meta.url)), logLevel: 'silent',
    resolve: { dedupe: ['three'] }, plugins: [{ name: 'guide-probe', resolveId: id => id.endsWith(entry) ? id : null,
      load: id => id.endsWith(entry) ? `import * as THREE from 'three'; import { GuideBar } from '@app/runtime/ui';
        import { HandVisual, PanelFrame } from '@app/runtime';
        export default () => (${renderGuides})(THREE, GuideBar, HandVisual, PanelFrame);` : null }],
    build: { write: false, target: 'es2022', lib: { entry, name: 'probe', formats: ['iife'] } } });
  await withBrowser(async ({ evaluate }) => {
    const result = await evaluate(`(() => { ${bundle.output[0].code}\nreturn probe(); })()`);
    assert.equal(result.error, 0);
    assert.deepEqual(result.canvas, [0, 0, 640, 320]);
    assert.deepEqual(result.target, result.canvas);
    assert.equal(result.draws.length, 8);
    // Each guide clears before its pane. All UI must finish before the hand's own clear and draws.
    const eyePass = ['clear', 'ui', 'clear', 'ui', 'clear', 'hands', 'skin', 'skeleton', 'skeleton', 'indicator'];
    const order = result.events.filter((event, i, events) => event !== 'ui' || events[i - 1] !== 'ui');
    assert.deepEqual(order, Array(4).fill(eyePass).flat());
    for (const [i, draw] of result.draws.entries()) {
      const eye = [i % 4 < 2 ? 0 : 320, 0, 320, 320];
      assert.deepEqual(draw.capture, eye);
      assert.deepEqual(draw.current, eye);
      assert.deepEqual(draw.gl, eye);
      assert.deepEqual(draw.scissor, i < 4 ? [1, 2, 637, 315] : [3, 4, 632, 311]);
      assert.equal(draw.enabled, i < 4);
    }
  });
});
