import * as THREE from 'three';
import { createApp, rendererOptions } from '../../src/index.ts';
import { panelCropPlanes, type PanelFrame } from '../../src/stereo.ts';
import { XR_JOINTS } from '../../src/webxr.ts';
import { drawEyes, eyeViews, type EyePixels } from '../../src/xr-eye-capture.ts';

import { PixelLayer, PixelSession } from './pixel-session.ts';

/** Four times the default layer, so a ray's 2.4 mm beam covers whole pixels. */
class WideLayer extends PixelLayer { static override size = { width: 1024, height: 512 }; }

export interface HandCropVariant {
  /** the hand ray on: the rays draw in the controller pass and hands over the scene draw after it */
  handRay: boolean;
  handsOverScene?: boolean;
}

type Counts = { hand: number; ray: number; edge: number };
type Side = [number, number];

const FINGERS = ['thumb', 'index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
/** Across the hand (metres from its middle); the thumb tip stays 3.5 cm from the index tip, so the hand never pinches. */
const FINGER_OFFSET = [-0.045, -0.01, 0.005, 0.02, 0.035];
const LENGTH_M = 0.1, HAND_Z_M = 0.02, RAY_Z_M = 0.05, RAY_INSIDE_M = 0.08;

/**
 * Two tracked hands and their rays, each reaching across a panel edge (top and bottom, then left and right), and a cyan
 * box across the right edge as the app's content. Each placement is drawn with the runtime's panel crop and again with
 * no clipping at all, in the headset frame and in the eye photo.
 */
export default async function pixels(variant: HandCropVariant) {
  const session = new PixelSession();
  const g = globalThis as Record<string, unknown>;
  g.__APP_HAND_POLICY__ = 'webxr';
  g.__APP_XR_INPUTS__ = { hands: true, controllers: true, handRay: variant.handRay, pointer: { rayColor: '#ffff00' } };
  Object.defineProperty(globalThis, 'XRWebGLBinding', { value: undefined, configurable: true });
  Object.defineProperty(globalThis, 'XRWebGLLayer', { value: WideLayer, configurable: true });
  Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => true, requestSession: async () => session }, configurable: true });
  const renderer = new THREE.WebGLRenderer(rendererOptions());
  document.body.append(renderer.domElement);
  const gl = renderer.getContext();
  Object.defineProperty(gl, 'makeXRCompatible', { value: async () => {} });
  const errors: string[] = [];
  renderer.debug.onShaderError = (g, p, v, f) => errors.push([g.getProgramInfoLog(p), g.getShaderInfoLog(v), g.getShaderInfoLog(f)].join('\n'));
  const app = createApp(renderer, { projection: 'orthographic', runtime: { mouse: false, handsOverScene: variant.handsOverScene,
    hands: { smoothing: false, prediction: false }, xr: { mode: 'immersive-vr', button: false } } });
  app.scene.background = new THREE.Color('#3d424a');
  const runtime = app.runtime as unknown as { xrPanel: { pose: THREE.Matrix4 }; view: { panel: PanelFrame } };
  const hands = app.runtime.handsObject;
  hands.applyAppearance({ jointColorLinear: [0, 1, 0], boneColorLinear: [0, 1, 0], opacity: 1, jointDiameterMm: 30, boneDiameterMm: 30, showPinchGrabIndicator: false });
  const crossing = new THREE.Mesh(new THREE.BoxGeometry(.3, .3, .2), new THREE.MeshBasicMaterial({ color: 0x00ffff, toneMapped: false }));
  crossing.position.set(3.1, -.65, 0);
  app.scene.add(crossing);
  const draw = renderer.render.bind(renderer);
  let control = false;
  renderer.render = (scene, camera) => {
    const clip = renderer.clippingPlanes;
    if (control) renderer.clippingPlanes = [];
    try { draw(scene, camera); } finally { renderer.clippingPlanes = clip; }
  };
  const count = (pixel: (i: number) => [number, number, number], from: number, to: number, rows: number, row: number): Counts => {
    const counts = { hand: 0, ray: 0, edge: 0 };
    for (let y = 0; y < rows; y++) for (let x = from; x < to; x++) {
      const [r, g, b] = pixel((y * row + x) * 4);
      if (g > 100 && g > r + 50 && g > b + 50) counts.hand++;
      if (r > 120 && g > 120 && b < 80) counts.ray++;
      if (r < 30 && g > 200 && b > 200) counts.edge++;
    }
    return counts;
  };
  const eyes = (pixel: (i: number) => [number, number, number], width: number, height: number) =>
    [count(pixel, 0, width / 2, height, width), count(pixel, width / 2, width, height, width)];
  const frame = () => {
    session.frame(); session.frame();
    const { framebufferWidth: width, framebufferHeight: height, framebuffer } = session.renderState.baseLayer!;
    const image = new Uint8Array(width * height * 4);
    const previous = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, framebuffer);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previous);
    return eyes(i => [image[i]!, image[i + 1]!, image[i + 2]!], width, height);
  };
  /** The eye photo of the frame just drawn, with the clipping the runtime gives it. */
  const photo = () => {
    const views = eyeViews(renderer.xr.getCamera().cameras as never, ['left', 'right'])!;
    const clip = renderer.clippingPlanes;
    renderer.clippingPlanes = panelCropPlanes(runtime.view.panel, app.runtime.display);
    let pixels: EyePixels;
    try { pixels = drawEyes(renderer, app.scene, views); } finally { renderer.clippingPlanes = clip; }
    return eyes(i => [pixels.data[i]!, pixels.data[i + 1]!, pixels.data[i + 2]!], pixels.width, pixels.height);
  };
  const read = () => {
    control = false;
    const cropped = frame(), croppedPhoto = photo();
    control = true;
    const uncropped = frame(), uncroppedPhoto = photo();
    control = false;
    return { frame: { cropped, uncropped }, photo: { cropped: croppedPhoto, uncropped: uncroppedPhoto } };
  };
  const toRef = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(runtime.xrPanel.pose);
  const pose = (p: THREE.Vector3, q = new THREE.Quaternion()) => ({ transform: { position: { x: p.x, y: p.y, z: p.z }, orientation: { x: q.x, y: q.y, z: q.z, w: q.w } } });
  const sources = (['left', 'right'] as const).map(handedness => {
    const joints = new Map<string, object>();
    const source = { handedness, targetRayMode: 'tracked-pointer', targetRaySpace: {}, profiles: [],
      hand: { get: (name: string) => { if (!joints.has(name)) joints.set(name, {}); return joints.get(name); } } };
    return source;
  });
  /** Puts a hand across the edge at `base` (panel metres), its fingers pointing `out`, and its ray beside it going `out`. */
  const place = (source: typeof sources[number], base: Side, out: Side, side: Side, raySide: number) => {
    const at = (t: number, across: number, z: number) => toRef(base[0] + out[0] * t + side[0] * across, base[1] + out[1] * t + side[1] * across, z);
    for (const name of XR_JOINTS) {
      const finger = FINGERS.findIndex(f => name.startsWith(f));
      const joints = XR_JOINTS.filter(j => j.startsWith(FINGERS[finger] ?? 'wrist'));
      const t = finger < 0 ? 0 : (joints.indexOf(name) + 1) / joints.length;
      session.poses.set(source.hand.get(name), pose(at(t * LENGTH_M - LENGTH_M / 2, finger < 0 ? 0 : FINGER_OFFSET[finger]!, HAND_Z_M)));
    }
    const origin = at(-RAY_INSIDE_M, raySide, RAY_Z_M), toward = at(-RAY_INSIDE_M + 1, raySide, RAY_Z_M).sub(origin).normalize();
    session.poses.set(source.targetRaySpace, pose(origin, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), toward)));
  };
  const settle = async () => {
    // The hand ray comes on once the hand has stayed away from controls for 150 ms.
    for (let t0 = performance.now(); performance.now() - t0 < 400;) { session.frame(); await new Promise(resolve => setTimeout(resolve, 16)); }
  };
  try {
    for (let n = 0; n < 50 && !app.runtime.xrMode; n++) await new Promise(resolve => setTimeout(resolve, 10));
    if (app.runtime.xrMode !== 'immersive-vr') throw new Error('test session mode was not detected');
    await app.runtime.enterXR();
    if (!session.renderState.baseLayer) throw new Error('test XR layer did not start');
    session.frame();
    const { widthM, heightM } = app.runtime.display, hw = widthM / 2, hh = heightM / 2;
    session.inputSources.push(...sources);
    const [left, right] = sources as [typeof sources[number], typeof sources[number]];
    place(left, [0.1, hh], [0, 1], [1, 0], 0.08);
    place(right, [0.1, -hh], [0, -1], [1, 0], 0.08);
    await settle();
    const topAndBottom = read();
    place(left, [-hw, 0.08], [-1, 0], [0, 1], -0.08);
    place(right, [hw, 0.08], [1, 0], [0, 1], -0.08);
    await settle();
    const leftAndRight = read();
    return { placements: { topAndBottom, leftAndRight }, errors, glError: gl.getError() };
  } finally {
    await app.runtime.exitXR();
    app.dispose();
    crossing.geometry.dispose(); crossing.material.dispose();
    renderer.dispose();
    Reflect.deleteProperty(g, '__APP_HAND_POLICY__'); Reflect.deleteProperty(g, '__APP_XR_INPUTS__');
  }
}
