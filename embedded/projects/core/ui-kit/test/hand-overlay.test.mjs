import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

// Observe actual draws, not numeric renderOrder: Three sorts nested groups before meshes.
function renderHands(THREE, HandVisual, PanelFrame) {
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
  stereo.position.z = 0.6;
  const hands = new HandVisual(), panel = new PanelFrame();
  hands.update([{ keypoints: Array.from({ length: 21 }, (_, i) => [i / 1000, 0, 0]), pinching: true }], panel);
  hands.updateMeshes([{ id: 1, topology: 'triangle', positions: new Float32Array([0, 0, 0, 0.01, 0, 0, 0, 0.01, 0]),
    indices: new Uint32Array([0, 1, 2]) }], panel);
  const events = [];
  const overlay = new THREE.Group();
  overlay.renderOrder = Number.MAX_SAFE_INTEGER;
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  pane.onBeforeRender = () => events.push('ui');
  overlay.add(pane);
  scene.add(hands, overlay);
  const clearDepth = renderer.clearDepth.bind(renderer);
  renderer.clearDepth = () => { events.push('clear'); clearDepth(); };
  hands.traverse(object => {
    if (!object.isMesh) return;
    const before = object.onBeforeRender;
    object.onBeforeRender = function (...args) {
      before.apply(this, args);
      if (object.name === 'app-hands-depth-clear') events.push('hands');
      else if (object.parent !== hands) events.push('skin');
      else events.push(object.isInstancedMesh ? 'skeleton' : 'indicator');
    };
  });
  const target = new THREE.WebGLRenderTarget(640, 320);
  for (const surface of [target, null]) {
    renderer.setRenderTarget(surface);
    renderer.render(scene, stereo);
  }
  const result = { events, error: gl.getError() };
  hands.disposeMeshes(); pane.geometry.dispose(); pane.material.dispose();
  target.dispose(); renderer.dispose(); renderer.forceContextLoss();
  return result;
}

test('tracked hands clear depth and draw after UI in each eye on a target and canvas', { skip: !process.env.XRB_TEST_BROWSER }, async () => {
  const { withBrowser } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing')).href);
  const entry = 'hand-overlay-probe.js';
  const [bundle] = await build({ configFile: false, root: fileURLToPath(new URL('../', import.meta.url)), logLevel: 'silent',
    resolve: { dedupe: ['three'] }, plugins: [{ name: 'hand-probe', resolveId: id => id.endsWith(entry) ? id : null,
      load: id => id.endsWith(entry) ? `import * as THREE from 'three'; import { HandVisual, PanelFrame } from '@app/runtime';
        export default () => (${renderHands})(THREE, HandVisual, PanelFrame);` : null }],
    build: { write: false, target: 'es2022', lib: { entry, name: 'probe', formats: ['iife'] } } });
  await withBrowser(async ({ evaluate }) => {
    const result = await evaluate(`(() => { ${bundle.output[0].code}\nreturn probe(); })()`);
    assert.equal(result.error, 0);
    const eyePass = ['ui', 'clear', 'hands', 'skin', 'skeleton', 'skeleton', 'indicator'];
    assert.deepEqual(result.events, Array(4).fill(eyePass).flat());
  });
});
