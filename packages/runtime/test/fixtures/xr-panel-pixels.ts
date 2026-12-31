import * as THREE from 'three';
import { createApp, rendererOptions } from '../../src/index.ts';

import { PixelLayer, PixelSession, viewport, width, height } from './pixel-session.ts';

export default async function pixels() {
  const session = new PixelSession();
  Object.defineProperty(globalThis, 'XRWebGLBinding', { value: undefined, configurable: true });
  Object.defineProperty(globalThis, 'XRWebGLLayer', { value: PixelLayer, configurable: true });
  Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => true, requestSession: async () => session }, configurable: true });
  const renderer = new THREE.WebGLRenderer(rendererOptions());
  document.body.append(renderer.domElement);
  const gl = renderer.getContext();
  Object.defineProperty(gl, 'makeXRCompatible', { value: async () => {} });
  const errors: string[] = [];
  renderer.debug.onShaderError = (g, p, v, f) => errors.push([g.getProgramInfoLog(p), g.getShaderInfoLog(v), g.getShaderInfoLog(f)].join('\n'));
  const app = createApp(renderer, { projection: 'orthographic', handVisual:false, runtime:{ mouse:false, xr:{ mode:'immersive-vr', button:false } } });
  app.scene.background = new THREE.Color('#3d424a');
  const box = (size: number, x: number, color: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, .2), new THREE.MeshBasicMaterial({ color, toneMapped:false }));
    mesh.position.set(x, -.65, 0);
    app.scene.add(mesh);
    return mesh;
  };
  const inside = box(.8, -1.25, 0xff00ff), crossing = box(.3, 3.1, 0x00ffff);
  const draw = renderer.render.bind(renderer);
  let control = false;
  renderer.render = (scene, camera) => {
    const clip = renderer.clippingPlanes;
    if (control) renderer.clippingPlanes = [];
    try { draw(scene, camera); } finally { renderer.clippingPlanes = clip; }
  };
  const read = () => {
    session.frame(); session.frame();
    const image = new Uint8Array(width * height * 4);
    const previous = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, session.renderState.baseLayer!.framebuffer);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previous);
    return ['left', 'right'].map(eye => {
      const { x, width: w } = viewport(eye);
      let centre = 0, edge = 0;
      for (let y = 0; y < height; y++) for (let i = (y * width + x) * 4, end = i + w * 4; i < end; i += 4) {
        const r=image[i],g=image[i+1],b=image[i+2];
        if (r > 200 && g < 30 && b > 200) centre++;
        if (r < 30 && g > 200 && b > 200) edge++;
      }
      return { centre, edge };
    });
  };
  try {
    for (let n = 0; n < 50 && !app.runtime.xrMode; n++) await new Promise(resolve => setTimeout(resolve, 10));
    if (app.runtime.xrMode !== 'immersive-vr') throw new Error('test session mode was not detected');
    await app.runtime.enterXR();
    if (!session.renderState.baseLayer) throw new Error('test XR layer did not start');
    const cropped = read();
    // Prove the crossing marker would be larger in these very same views without the crop.
    control = true;
    return { cropped, uncropped:read(), errors, glError:gl.getError() };
  } finally {
    await app.runtime.exitXR();
    app.dispose();
    for (const mesh of [inside, crossing]) { mesh.geometry.dispose(); mesh.material.dispose(); }
    renderer.dispose();
  }
}
