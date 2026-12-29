// The Pointer tab's preview: a small three.js view of what a headset shows, drawn by the runtime's own ControllerRays (the
// beam and the dot) and ControllerModels (the vendored controller model, from this panel's /controller-preview/ route). A
// press on the view presses the controller's trigger, so the beam brightens, the dot dips and the model's trigger moves.
// The background is transparent: the card behind it shows through.
import * as THREE from 'three';
import { ControllerRays } from '/sdk/xr-controller-rays.js';
import { ControllerModels } from '/sdk/xr-controller-models.js';

/** Positions in the panel's frame, metres: the glass at z = 0, the viewer on +z. */
const GLASS = { width: 0.2, height: 0.12 };
const BUTTON = { x: 0.025, y: -0.005, width: 0.07, height: 0.035 };
const GRIP = new THREE.Vector3(0.12, -0.09, 0.17);
const TRIGGER = 0;
const PROFILES = ['meta-quest-touch-plus', 'oculus-touch-v3', 'generic-trigger-squeeze-thumbstick'];

async function gltfScene(url: string): Promise<THREE.Object3D> {
  // A variable specifier: the panel serves this vendored loader by URL, so no folder of ours holds its types.
  const loaderUrl = '/vendor/three-addons/loaders/GLTFLoader.js';
  const { GLTFLoader } = await import(loaderUrl) as { GLTFLoader: new () => { loadAsync(url: string): Promise<{ scene: THREE.Object3D }> } };
  return (await new GLTFLoader().loadAsync(url)).scene;
}

const glassMaterial = (opacity: number) => new THREE.MeshBasicMaterial({ color: '#8a94ab', transparent: true, opacity, depthWrite: false });
const box = (width: number, height: number, opacity: number, z: number) => {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), glassMaterial(opacity));
  mesh.position.z = z; mesh.renderOrder = 1;
  return mesh;
};

export interface PointerPreviewState {
  models: 'off' | 'simple' | 'realistic';
  beam: boolean;
  look: { rayColor: string; rayDot: boolean; dotStyle: 'dot' | 'ring' | 'ring-dot'; dotScale: number; dotColor: string };
}

export function createPointerPreview(canvas: HTMLCanvasElement): { show(state: PointerPreviewState): void; dispose(): void } {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.02, 5);
  camera.position.set(0.06, -0.005, 0.5); camera.lookAt(0.06, -0.07, 0);
  const glass = box(GLASS.width, GLASS.height, 0.2, 0), button = box(BUTTON.width, BUTTON.height, 0.45, 0.0005);
  button.position.set(BUTTON.x, BUTTON.y, 0.0005);
  scene.add(glass, button, new THREE.HemisphereLight('#ffffff', '#445', 2.4));
  const rays = new ControllerRays(), models = new ControllerModels({
    base: `${location.origin}/controller-preview/`, loadModel: gltfScene, warn: () => {}, debug: () => {},
  });
  scene.add(rays, models);

  const aim = new THREE.Vector3(BUTTON.x, BUTTON.y, 0), origin = GRIP.clone();
  const grip = new THREE.Matrix4().lookAt(origin, aim, new THREE.Vector3(0, 1, 0)), orientation = new THREE.Quaternion().setFromRotationMatrix(grip);
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(orientation);
  const ray = new THREE.Ray(origin.clone().addScaledVector(forward, 0.03), aim.clone().sub(origin).normalize());
  const hit = new THREE.Vector3();
  ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit);
  const onButton = Math.abs(hit.x - BUTTON.x) < BUTTON.width / 2 && Math.abs(hit.y - BUTTON.y) < BUTTON.height / 2;
  const pointer = { hit, target: onButton ? {} : null, down: false };
  const interaction = { rayPointer: () => pointer, surfaceUnder: () => null } as never;
  const buttons = Array.from({ length: 6 }, () => ({ value: 0, pressed: false, touched: false }));
  const controller = { id: 1, handedness: 'right' as const, profiles: PROFILES, grip: { position: [origin.x, origin.y, origin.z] as [number, number, number], orientation: [orientation.x, orientation.y, orientation.z, orientation.w] as [number, number, number, number] }, gamepad: { buttons, axes: [0, 0, 0, 0] } };
  const identity = new THREE.Matrix4();
  let state: PointerPreviewState = { models: 'off', beam: false, look: { rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' } }, frame = 0, disposed = false;

  const press = (down: boolean) => { pointer.down = down; buttons[TRIGGER] = { value: down ? 1 : 0, pressed: down, touched: down }; };
  const onDown = (event: PointerEvent) => { canvas.setPointerCapture?.(event.pointerId); press(true); };
  const onUp = () => press(false);
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp);

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) renderer.setSize(w, h, false);
    const aspect = w / h;
    if (camera.aspect !== aspect) { camera.aspect = aspect; camera.updateProjectionMatrix(); }
  };
  const watch = new ResizeObserver(resize); watch.observe(canvas);

  const draw = () => {
    if (disposed) return;
    frame = requestAnimationFrame(draw);
    if (!canvas.isConnected || !canvas.clientWidth) return;
    models.setEnabled(state.models === 'realistic');
    rays.setLook(state.look);
    models.update(state.models === 'realistic' ? [controller] : [], identity, false);
    rays.update([{ id: 1, ray, beam: state.beam }], interaction, 1);
    renderer.render(scene, camera);
  };
  draw();

  return {
    show(next: PointerPreviewState) { state = next; },
    dispose() {
      disposed = true; cancelAnimationFrame(frame); watch.disconnect();
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointercancel', onUp);
      rays.dispose(); models.dispose(); glass.geometry.dispose(); button.geometry.dispose(); renderer.dispose();
    },
  };
}
