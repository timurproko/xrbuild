import * as THREE from 'three';
import { createApp, rendererOptions } from '../../src/index.ts';

const width = 128, height = 64;

/** One dark flat frame through the runtime's passes: pixel statistics of the canvas for each grain request. */
async function run(rendering: { upscale: string; antialias: string }) {
  const renderer = new THREE.WebGLRenderer(rendererOptions());
  renderer.setSize(width, height, false);
  document.body.append(renderer.domElement);
  const gl = renderer.getContext();
  const errors: string[] = [];
  renderer.debug.onShaderError = (g, p, v, f) => errors.push([g.getProgramInfoLog(p), g.getShaderInfoLog(v), g.getShaderInfoLog(f)].join('\n'));
  const app = createApp(renderer, { projection: 'orthographic', handVisual: false, runtime: { mouse: false, rendering } as never });
  app.scene.background = new THREE.Color('#303030');
  const draw = () => {
    app.runtime.render(app.scene, app.camera);
    const image = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, image);
    let low = 255, high = 0, pairs = 0, changed = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4, red = image[i];
      low = Math.min(low, red); high = Math.max(high, red);
      if (x > 0) { pairs++; if (red !== image[i - 4]) changed++; }
    }
    return { low, high, changedShare: changed / pairs };
  };
  try {
    for (let n = 0; n < 200 && !app.runtime.postProcess.covers('left'); n++) { app.runtime.render(app.scene, app.camera); await new Promise(resolve => setTimeout(resolve, 10)); }
    const post = app.runtime.postProcess;
    const covered = post.covers('left');
    const none = draw();
    post.setGrain(0.017);
    const grain = draw();
    return { covered, appliedWithGrain: post.appliedIn('left'), none, grain, errors, glError: gl.getError() };
  } finally { app.dispose(); renderer.dispose(); }
}

export default async () => ({ upscale: await run({ upscale: '50', antialias: 'off' }), aa: await run({ upscale: 'off', antialias: 'msaa-4' }) });
