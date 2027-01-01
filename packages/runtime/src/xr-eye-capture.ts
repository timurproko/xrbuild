// A still of the headset's two eyes, taken from the same XR frame: the app's own scene drawn once through each eye's view
// into an offscreen target. Nothing the browser does not hand the page can appear in it (the room's passthrough, the
// system's hands, menus and guardian), and the page never reads the session's opaque framebuffer or the cameras. So it is
// taken only while the wearer sees the app alone (VR); while the room shows, the page says so and the panel takes the
// headset's own photo, which holds the room.
import * as THREE from 'three';
import { managedSettingsEndpoint } from './component-settings-client.ts';

/** What a capture leaves out, in the words a person reads next to the photo. */
export const EYE_CAPTURE_OMITS = ['passthrough', 'system hands and menus', 'controller rays and models', 'post effects'] as const;

/** Eyes closer than this are one view drawn twice, not two views; real headsets sit near 60 mm. */
export const MIN_EYE_SEPARATION_MM = 20;

export interface EyePixels { width: number; height: number; /** RGBA, first row at the top */ data: Uint8ClampedArray }

/** One eye's view as the XR frame gave it. */
export interface EyeView { eye: 'left' | 'right'; viewport: { x: number; y: number; width: number; height: number }; matrixWorld: THREE.Matrix4; projectionMatrix: THREE.Matrix4 }

type ViewCamera = THREE.Camera & { viewport: THREE.Vector4 };

/** The XR array camera's two views by the eye each view names, or null when the frame has not two distinct eye views. */
export function eyeViews(cameras: readonly ViewCamera[], labels: readonly ('left' | 'right' | 'none')[]): { left: EyeView; right: EyeView; separationMm: number } | null {
  if (cameras.length !== 2 || labels.length !== 2) return null;
  const at = (eye: 'left' | 'right') => labels.indexOf(eye);
  const l = at('left'), r = at('right');
  if (l < 0 || r < 0) return null;
  const make = (cam: ViewCamera, eye: 'left' | 'right'): EyeView => ({ eye, viewport: { x: cam.viewport.x, y: cam.viewport.y, width: cam.viewport.z, height: cam.viewport.w }, matrixWorld: cam.matrixWorld, projectionMatrix: cam.projectionMatrix });
  const left = make(cameras[l]!, 'left'), right = make(cameras[r]!, 'right');
  if (left.viewport.width !== right.viewport.width || left.viewport.height !== right.viewport.height || left.viewport.width < 1 || left.viewport.height < 1) return null;
  const separationMm = new THREE.Vector3().setFromMatrixPosition(left.matrixWorld).distanceTo(new THREE.Vector3().setFromMatrixPosition(right.matrixWorld)) * 1000;
  return { left, right, separationMm };
}

/** Left then right, side by side, as the Recordings viewer reads a stereo still. */
export function packEyes(left: EyePixels, right: EyePixels): EyePixels {
  if (left.width !== right.width || left.height !== right.height) throw new Error('The two eyes are not the same size');
  const { width, height } = left, row = width * 4, out = new Uint8ClampedArray(row * 2 * height);
  for (let y = 0; y < height; y++) {
    out.set(left.data.subarray(y * row, (y + 1) * row), y * row * 2);
    out.set(right.data.subarray(y * row, (y + 1) * row), y * row * 2 + row);
  }
  return { width: width * 2, height, data: out };
}

/** WebGL reads rows bottom first. */
export function topDown(read: Uint8Array, width: number, height: number): EyePixels {
  const row = width * 4, data = new Uint8ClampedArray(read.length);
  for (let y = 0; y < height; y++) data.set(read.subarray((height - 1 - y) * row, (height - y) * row), y * row);
  return { width, height, data };
}

/** Three's own convention for an XR array camera: layer 1 is drawn by the left view only, layer 2 by the right. */
const EYE_LAYER = { left: 1, right: 2 } as const;
/** The colours of the test-only eye markers, one per eye (read back by tools/pc-checks/eye-halves.mjs). */
export const EYE_MARKER_COLORS = { left: 0xff00ff, right: 0x00ffff } as const;

/**
 * Test-only: puts one small box 0.8 m ahead of the head in each eye's own layer, so the left box can only come from the left
 * view and the right box from the right. Returns what removes them again.
 */
export function addEyeMarkers(scene: THREE.Scene, views: { left: EyeView; right: EyeView }): () => void {
  const left = new THREE.Vector3().setFromMatrixPosition(views.left.matrixWorld), right = new THREE.Vector3().setFromMatrixPosition(views.right.matrixWorld);
  const ahead = new THREE.Vector3(0, 0, -1).transformDirection(views.left.matrixWorld), at = left.add(right).multiplyScalar(0.5).addScaledVector(ahead, 0.8);
  const boxes = (['left', 'right'] as const).map(eye => {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), new THREE.MeshBasicMaterial({ color: EYE_MARKER_COLORS[eye], toneMapped: false }));
    box.layers.set(EYE_LAYER[eye]); box.position.copy(at); scene.add(box);
    return box;
  });
  return () => { for (const box of boxes) { scene.remove(box); box.geometry.dispose(); (box.material as THREE.Material).dispose(); } };
}

/** Draws what sits behind the scene in this eye (the Environment); the scene then draws over it. */
export type EyeBackdrop = (renderer: THREE.WebGLRenderer, camera: THREE.Camera) => void;

function drawEye(renderer: THREE.WebGLRenderer, scene: THREE.Scene, view: EyeView, target: THREE.WebGLRenderTarget, backdrop?: EyeBackdrop): EyePixels {
  const camera = new THREE.PerspectiveCamera();
  camera.layers.enable(EYE_LAYER[view.eye]);
  camera.matrixAutoUpdate = false; camera.matrixWorldAutoUpdate = false;
  camera.matrixWorld.copy(view.matrixWorld); camera.matrixWorldInverse.copy(view.matrixWorld).invert();
  camera.projectionMatrix.copy(view.projectionMatrix); camera.projectionMatrixInverse.copy(view.projectionMatrix).invert();
  renderer.setRenderTarget(target);
  renderer.clear();
  if (backdrop) {
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    try { backdrop(renderer, camera); renderer.render(scene, camera); } finally { renderer.autoClear = autoClear; }
  } else renderer.render(scene, camera);
  const read = new Uint8Array(target.width * target.height * 4);
  renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, read);
  return topDown(read, target.width, target.height);
}

/**
 * The scene of this frame through both eyes. XR rendering is switched off for the two offscreen draws and restored. The
 * caller sets the clipping planes as for the frame it just drew.
 */
export function drawEyes(renderer: THREE.WebGLRenderer, scene: THREE.Scene, views: { left: EyeView; right: EyeView }, markers = false, renderScale = 1, backdrop?: EyeBackdrop): EyePixels {
  // Each eye is drawn at 2x the recommended eye size (the viewport at Render scale 1), and never below the viewport the
  // wearer sees. When that frame cannot be drawn, the next size down is tried, ending at the viewport itself.
  const scales = [...new Set([Math.max(EYE_PHOTO_SCALE, renderScale), Math.max(1.5, renderScale), renderScale])];
  for (let i = 0; ; i++) {
    try { return drawEyesAt(renderer, scene, views, markers, scales[i]! / renderScale, backdrop); }
    catch (error) { if (i === scales.length - 1) throw error; }
  }
}

/** How much of the recommended eye size a photo draws, with 4x anti-aliasing. */
export const EYE_PHOTO_SCALE = 2;

function drawEyesAt(renderer: THREE.WebGLRenderer, scene: THREE.Scene, views: { left: EyeView; right: EyeView }, markers: boolean, grow: number, backdrop?: EyeBackdrop): EyePixels {
  const width = Math.round(views.left.viewport.width * grow), height = Math.round(views.left.viewport.height * grow);
  const gl = renderer.getContext();
  gl.getError();
  const target = new THREE.WebGLRenderTarget(width, height, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: true, samples: 4 });
  target.texture.colorSpace = THREE.SRGBColorSpace;
  const xr = renderer.xr.enabled, previousTarget = renderer.getRenderTarget();
  renderer.xr.enabled = false;
  const removeMarkers = markers ? addEyeMarkers(scene, views) : null;
  try {
    const packed = packEyes(drawEye(renderer, scene, views.left, target, backdrop), drawEye(renderer, scene, views.right, target, backdrop));
    // A frame too large for the GPU shows as a GL error, not an exception.
    if (gl.getError() !== gl.NO_ERROR) throw new Error('The headset could not draw the eyes at this size');
    return packed;
  } finally { removeMarkers?.(); renderer.xr.enabled = xr; renderer.setRenderTarget(previousTarget); target.dispose(); }
}

export interface EyeUpload { requestId: string; mode: 'mr' | 'vr'; separationMm: number; width: number; height: number }

export function eyeCaptureEndpoint(href: string): URL | null { return managedSettingsEndpoint(href, '/api/headset-eyes'); }

/** The upload as the panel reads it: the capture's facts in the query, the PNG as the body. */
export function eyeUploadUrl(endpoint: URL, upload: EyeUpload): URL {
  const url = new URL(endpoint);
  url.searchParams.set('request', upload.requestId); url.searchParams.set('mode', upload.mode);
  url.searchParams.set('separationMm', upload.separationMm.toFixed(1));
  url.searchParams.set('width', String(upload.width)); url.searchParams.set('height', String(upload.height));
  return url;
}

export async function encodePng(pixels: EyePixels): Promise<Blob> {
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(pixels.width, pixels.height) : Object.assign(document.createElement('canvas'), { width: pixels.width, height: pixels.height });
  (canvas.getContext('2d') as CanvasRenderingContext2D).putImageData(new ImageData(pixels.data as Uint8ClampedArray<ArrayBuffer>, pixels.width, pixels.height), 0, 0);
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type: 'image/png' });
  return new Promise((resolve, reject) => (canvas as HTMLCanvasElement).toBlob(blob => blob ? resolve(blob) : reject(new Error('The capture could not be encoded')), 'image/png'));
}

/** Why the page could not take the capture, said to the panel so the person is not left waiting for its timeout. */
export type EyeRefusal = 'no-session' | 'paused' | 'no-views' | 'same-view' | 'failed';

/** Tells the panel this request will not get a capture. */
export async function refuseEyeCapture(href: string, requestId: string, reason: EyeRefusal, send: typeof fetch = globalThis.fetch): Promise<void> {
  const endpoint = eyeCaptureEndpoint(href);
  if (!endpoint || typeof send !== 'function') return;
  endpoint.searchParams.set('request', requestId); endpoint.searchParams.set('refused', reason);
  try { await send(endpoint, { method: 'POST', credentials: 'omit', body: '', signal: AbortSignal.timeout(5_000) }); } catch { /* the panel's own timeout ends the request */ }
}

/** Tells the panel the wearer sees the room behind the app, which two app-drawn eyes cannot hold. */
export async function sayRoomShows(href: string, requestId: string, send: typeof fetch = globalThis.fetch): Promise<void> {
  const endpoint = eyeCaptureEndpoint(href);
  if (!endpoint || typeof send !== 'function') return;
  endpoint.searchParams.set('request', requestId); endpoint.searchParams.set('view', 'room');
  try { await send(endpoint, { method: 'POST', credentials: 'omit', body: '', signal: AbortSignal.timeout(5_000) }); } catch { /* the panel's own timeout ends the request */ }
}

/** Sends one capture; false when the panel did not take it (the request ended or was refused). */
export async function sendEyeCapture(href: string, upload: EyeUpload, png: Blob, send: typeof fetch = globalThis.fetch): Promise<boolean> {
  const endpoint = eyeCaptureEndpoint(href);
  if (!endpoint || typeof send !== 'function') return false;
  // text/plain keeps the cross-origin POST a simple request: the panel answers no preflight on this route.
  try { return (await send(eyeUploadUrl(endpoint, upload), { method: 'POST', credentials: 'omit', body: new Blob([png], { type: 'text/plain' }), signal: AbortSignal.timeout(20_000) })).ok; } catch { return false; }
}

export interface EyeRequestInput {
  renderer: THREE.WebGLRenderer; scene: THREE.Scene; href: string; requestId: string;
  clipping: THREE.Plane[];
  /** the run's Render scale: a photo is never smaller than the frame it gives */ renderScale?: number;
  /** test-only: draw one box per eye, each in that eye's own layer */
  markers?: boolean;
  backdrop?: EyeBackdrop;
}

/**
 * Answers the panel's still request from inside the XR frame that was just drawn, while the wearer sees the app alone: the
 * scene through both eyes, or a refusal. The capture is the app's own scene only, without the system hands and menus,
 * controller overlay and post effects the headset or the page adds around it.
 */
export function answerEyeRequest(input: EyeRequestInput): void {
  const { renderer, scene, href, requestId } = input;
  const frame = renderer.xr.getFrame() as unknown as { getViewerPose(space: unknown): { views: readonly { eye: 'left' | 'right' | 'none' }[] } | null | undefined } | null, space = renderer.xr.getReferenceSpace();
  const pose = frame && space ? frame.getViewerPose(space) : null;
  const views = pose ? eyeViews(renderer.xr.getCamera().cameras as never, pose.views.map(v => v.eye)) : null;
  if (!views) { void refuseEyeCapture(href, requestId, 'no-views'); return; }
  if (views.separationMm < MIN_EYE_SEPARATION_MM) { void refuseEyeCapture(href, requestId, 'same-view'); return; }
  const clipping = renderer.clippingPlanes;
  let pixels: EyePixels;
  try {
    renderer.clippingPlanes = input.clipping;
    pixels = drawEyes(renderer, scene, views, input.markers, input.renderScale, input.backdrop);
  } catch { void refuseEyeCapture(href, requestId, 'failed'); return; }
  finally { renderer.clippingPlanes = clipping; }
  const upload = { requestId, mode: 'vr' as const, separationMm: views.separationMm, width: pixels.width, height: pixels.height };
  void encodePng(pixels).then(png => sendEyeCapture(href, upload, png)).then(sent => { if (!sent) return refuseEyeCapture(href, requestId, 'failed'); }, () => refuseEyeCapture(href, requestId, 'failed'));
}
