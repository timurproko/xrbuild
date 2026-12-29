import * as THREE from 'three';
import { createRuntime } from '../../src/index.ts';
import { Label } from '../../src/ui/index.ts';

const EYE_W = 256, EYE_H = 144;

/** Edge, depth and grain readings of one Upscaler type through the runtime's stereo Upscale pass, per eye, for each Eye width and level. */
async function run(upscaler: 'linear' | 'fsr1', upscale: string, widthShare: number | null) {
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  document.body.append(renderer.domElement);
  const gl = renderer.getContext(), errors: string[] = [];
  renderer.debug.onShaderError = (g, p, v, f) => errors.push([g.getProgramInfoLog(p), g.getShaderInfoLog(v), g.getShaderInfoLog(f)].join('\n'));
  const rt = createRuntime(renderer, { pointer: false });
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#000000');
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(.12, .12), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  plate.position.set(-.1, .03, 0); plate.rotation.z = .35; scene.add(plate);
  // One label inside the plate's outline but behind it, one beside the plate in front of the black background.
  const hidden = new Label('XR', { size: .05, color: '#ffcc00' }); hidden.position.set(-.1, .03, -.03); scene.add(hidden);
  const shown = new Label('XR', { size: .05, color: '#ffcc00' }); shown.position.set(.12, .03, .01); scene.add(shown);
  const camera = new THREE.PerspectiveCamera(42, EYE_W / EYE_H, .01, 4); camera.position.z = .6; camera.updateMatrixWorld();
  rt.setStereo(true); rt.view.setEyeSize(EYE_W, EYE_H); rt.view.setWidthShare(widthShare); rt.view.applyCanvasSize();
  rt.currentEyes = { left: [-.032, 0, .6], right: [.032, 0, .6] };
  rt.view.syncHeadCamera(camera);
  const W = renderer.domElement.width, H = renderer.domElement.height, drawW = W / 2;
  const read = () => { const p = new Uint8Array(4 * W * H); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
  const frame = () => { rt.render(scene, camera); return read(); };
  const at = (image: Uint8Array, x: number, y: number) => { const i = ((H - 1 - y) * W + x) * 4; return [image[i], image[i + 1], image[i + 2]]; };
  const project = (point: THREE.Vector3Tuple, eye: number) => {
    const v = new THREE.Vector3(...point).project(eye ? rt.view.rightCamera : rt.view.leftCamera);
    return [Math.round((v.x + 1) / 2 * drawW) + eye * drawW, Math.round((1 - v.y) / 2 * EYE_H)];
  };
  try {
    rt.setRendering({ antialias: 'off', ambientOcclusion: 'off', upscale, upscaler } as never);
    for (let n = 0; n < 400 && !rt.view.scenePass; n++) await new Promise(resolve => setTimeout(resolve, 5));
    // The labels' faces arrive after their first draw.
    let image = frame();
    for (let n = 0; n < 100; n++) { const again = frame(); if (again.every((v, i) => v === image[i])) break; image = again; await new Promise(resolve => setTimeout(resolve, 20)); }
    const eyes = [0, 1].map(eye => {
      const [px, py] = project([-.1, .03, 0], eye), [lx, ly] = project([.12, .03, .01], eye);
      let soft = 0, hard = 0, labelInk = 0;
      for (let y = Math.max(0, py - 40); y < Math.min(EYE_H, py + 40); y++) for (let x = Math.max(eye * drawW, px - 40); x < Math.min((eye + 1) * drawW, px + 40); x++) {
        const v = at(image, x, y)[0];
        if (v > 40 && v < 215) soft++; else if (v >= 215) hard++;
      }
      for (let y = Math.max(0, ly - 14); y < Math.min(EYE_H, ly + 14); y++) for (let x = Math.max(eye * drawW, lx - 14); x < Math.min((eye + 1) * drawW, lx + 14); x++) if (at(image, x, y)[2] < 120 && at(image, x, y)[0] > 150) labelInk++;
      return { plateCentre: at(image, px, py), softEdge: soft, plateInk: hard, labelInk };
    });
    // A dark flat scene with the asked grain: the output must vary at single-pixel scale and by the asked amount, whatever the type.
    scene.remove(plate, hidden, shown); scene.background = new THREE.Color('#303030');
    const flat = frame();
    rt.postProcess.setGrain(.017);
    const grained = frame();
    let low = 255, high = 0, pairs = 0, changed = 0;
    for (let y = 8; y < EYE_H - 8; y++) for (let x = 8; x < drawW - 8; x++) {
      const v = at(grained, x, y)[0], before = at(flat, x, y)[0];
      low = Math.min(low, v); high = Math.max(high, v);
      pairs++; if (v !== at(grained, x - 1, y)[0]) changed++;
      if (before !== at(flat, x, y)[0]) throw new Error('the flat frame is not flat');
    }
    return { eyes, grain: { spread: high - low, changedShare: changed / pairs }, types: rt.upscaleReport.types, errors, glError: gl.getError() };
  } finally { rt.dispose(); renderer.dispose(); }
}

export default async () => {
  const out: Record<string, unknown> = {};
  for (const upscaler of ['linear', 'fsr1'] as const) {
    for (const upscale of ['75', '50', '25']) out[`${upscaler} ${upscale} full`] = await run(upscaler, upscale, null);
    out[`${upscaler} 50 panel`] = await run(upscaler, '50', .5);
  }
  return out;
};
