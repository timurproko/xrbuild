import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { addEyeMarkers, drawEyes, eyeUploadUrl, eyeViews, packEyes, topDown, type EyePixels } from '../src/xr-eye-capture.ts';

// Intent: a Headset photo holds two distinct eyes of one frame, left then right (task: Quest stereo photos).
const solid = (width: number, height: number, rgba: [number, number, number, number]): EyePixels => ({ width, height, data: Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) => rgba[i % 4]!) });

test('packEyes puts the left eye in the left half and the right eye in the right half, row by row', () => {
  const packed = packEyes(solid(2, 2, [200, 0, 0, 255]), solid(2, 2, [0, 0, 200, 255]));
  assert.deepEqual([packed.width, packed.height], [4, 2]);
  const pixel = (x: number, y: number) => [...packed.data.subarray((y * 4 + x) * 4, (y * 4 + x) * 4 + 4)];
  assert.deepEqual([pixel(0, 0), pixel(1, 1), pixel(2, 0), pixel(3, 1)], [[200, 0, 0, 255], [200, 0, 0, 255], [0, 0, 200, 255], [0, 0, 200, 255]]);
  assert.throws(() => packEyes(solid(2, 2, [0, 0, 0, 0]), solid(3, 2, [0, 0, 0, 0])), /not the same size/);
});

test('topDown turns the bottom-first rows WebGL reads into a top-first image', () => {
  const read = Uint8Array.from([1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4]);
  assert.deepEqual([...topDown(read, 2, 2).data], [3, 3, 3, 3, 4, 4, 4, 4, 1, 1, 1, 1, 2, 2, 2, 2]);
});

const camera = (x: number, size = [1680, 1760]) => {
  const cam = new THREE.PerspectiveCamera() as THREE.PerspectiveCamera & { viewport: THREE.Vector4 };
  cam.viewport = new THREE.Vector4(x < 0 ? 0 : size[0]!, 0, size[0]!, size[1]!);
  cam.matrixWorld.makeTranslation(x, 1.6, 0);
  return cam;
};

test('eyeViews names each view by the eye the frame gave it, whatever its order, and measures how far apart they are', () => {
  const views = eyeViews([camera(0.032), camera(-0.032)], ['right', 'left'])!;
  assert.equal(views.left.matrixWorld.elements[12], -0.032);
  assert.equal(views.right.matrixWorld.elements[12], 0.032);
  assert.ok(Math.abs(views.separationMm - 64) < 1e-6);
  assert.equal(views.left.viewport.width, 1680);
});

test('eyeViews refuses a frame without two named eyes or with views of different sizes', () => {
  assert.equal(eyeViews([camera(0.03)], ['none']), null);
  assert.equal(eyeViews([camera(-0.03), camera(0.03)], ['left', 'left']), null);
  assert.equal(eyeViews([camera(-0.03), camera(0.03, [1000, 1000])], ['left', 'right']), null);
});

test('eyeViews reports one view drawn twice as no separation, so the capture is refused rather than labelled stereo', () => {
  assert.equal(eyeViews([camera(0.01), camera(0.01)], ['left', 'right'])!.separationMm, 0);
});

test('the upload names its request, mode and size in the managed endpoint\'s query', () => {
  const url = eyeUploadUrl(new URL('http://127.0.0.1:5173/api/headset-eyes?project=launcher&run=r1'), { requestId: 'a'.repeat(8), mode: 'mr', separationMm: 63.04, width: 3360, height: 1760 });
  assert.deepEqual([url.searchParams.get('project'), url.searchParams.get('mode'), url.searchParams.get('separationMm'), url.searchParams.get('width'), url.searchParams.get('height')], ['launcher', 'mr', '63.0', '3360', '1760']);
});

// Intent (captain, XR2-980): Debug Tests tells a real left/right route from one view drawn twice with a box only one eye can see.
test('the test-only eye markers are one box per eye, each in its own eye layer, 0.8 m ahead of the head, and are removed again', () => {
  const views = eyeViews([camera(-0.032), camera(0.032)], ['left', 'right'])!, scene = new THREE.Scene();
  const remove = addEyeMarkers(scene, views);
  const [left, right] = scene.children as THREE.Mesh[];
  const sees = (eye: 1 | 2, mesh: THREE.Mesh) => { const cam = new THREE.PerspectiveCamera(); cam.layers.enable(eye); return cam.layers.test(mesh.layers); };
  assert.deepEqual([sees(1, left!), sees(2, left!), sees(1, right!), sees(2, right!)], [true, false, false, true]);
  assert.deepEqual([left!.position.x, left!.position.y, left!.position.z].map(v => Math.round(v * 1000) / 1000), [0, 1.6, -0.8]);
  remove();
  assert.equal(scene.children.length, 0);
});

// Intent (captain): a headset photo draws each eye at 2x the recommended size with 4x anti-aliasing, never below the run's own frame.
function fakeRenderer(tooBig = Infinity) {
  const drawn: THREE.WebGLRenderTarget[] = [];
  let current: THREE.WebGLRenderTarget | null = null;
  const renderer = { xr: { enabled: true }, getRenderTarget: () => null, clear() {}, getContext: () => ({ getError: () => 0, NO_ERROR: 0 }),
    setRenderTarget(target: THREE.WebGLRenderTarget | null) { current = target; if (target) drawn.push(target); },
    render() { if (current!.width > tooBig) throw new Error('out of memory'); },
    readRenderTargetPixels(_t: unknown, _x: number, _y: number, w: number, h: number, out: Uint8Array) { out.fill(255, 0, w * h * 4); } };
  return { renderer: renderer as unknown as THREE.WebGLRenderer, drawn };
}
const eyeViewsAt = (width: number, height: number) => eyeViews([camera(-0.032, [width, height]), camera(0.032, [width, height])], ['left', 'right'])!;

test('drawEyes draws 2x the recommended eye size with 4x anti-aliasing, and never less than the Render scale gives', () => {
  for (const [scale, eye] of [[1, 3360], [1.5, 3360], [3, 5040]] as const) {
    const { renderer, drawn } = fakeRenderer();
    const packed = drawEyes(renderer, new THREE.Scene(), eyeViewsAt(1680 * scale, 1760 * scale), false, scale);
    assert.equal(packed.width, eye * 2, `Render scale ${scale}`);
    assert.ok(drawn.length > 0 && drawn.every(t => t.samples === 4));
  }
});

test('drawEyes takes the next size down when the large frame cannot be drawn', () => {
  const { renderer } = fakeRenderer(3000);
  assert.equal(drawEyes(renderer, new THREE.Scene(), eyeViewsAt(1680, 1760), false, 1).width, 2520 * 2);
});
