// Anti-aliasing passes for an app's rendering settings (rendering-settings.ts): each eye is drawn into an offscreen
// target (WebGL2-multisampled for MSAA), tone mapped and converted to the output colour space, filtered (FXAA or SMAA)
// and drawn into that eye's viewport. three.js's post-processing modules load only when an app chooses such a mode.
import * as THREE from 'three';
import type { RenderingSettings } from './rendering-settings.ts';

/** Draws one view of `scene` from `camera` into the renderer's current viewport (and scissor). */
export interface EyePasses {
  render(scene: THREE.Scene, camera: THREE.Camera, width: number, height: number): void;
  dispose(): void;
}

/**
 * Whether a run's settings need the runtime's own passes (anything but auto, off and the browser's multisampling).
 * `contextMultisamples`: the WebGL context was created with the browser's multisampling (Auto in a 2D view), which
 * cannot be turned off once made; Off then draws each eye through an unsampled target, so it really has no anti-aliasing.
 */
export const needsPasses = (settings: RenderingSettings, contextMultisamples = false): boolean =>
  settings.samples > 0 || settings.filter !== 'none' || contextMultisamples && settings.antialias === 'off';

/**
 * Builds the passes for `settings`, or null when none are needed. Resolves after three.js's post-processing modules
 * load; until then the runtime draws the scene directly.
 */
export async function createEyePasses(renderer: THREE.WebGLRenderer, settings: RenderingSettings, contextMultisamples = false): Promise<EyePasses | null> {
  if (!needsPasses(settings, contextMultisamples)) return null;
  const [{ EffectComposer }, { RenderPass }, { OutputPass }, { ShaderPass }, { FXAAShader }, { SMAAPass }] = await Promise.all([
    import('three/examples/jsm/postprocessing/EffectComposer.js'),
    import('three/examples/jsm/postprocessing/RenderPass.js'),
    import('three/examples/jsm/postprocessing/OutputPass.js'),
    import('three/examples/jsm/postprocessing/ShaderPass.js'),
    import('three/examples/jsm/shaders/FXAAShader.js'),
    import('three/examples/jsm/postprocessing/SMAAPass.js'),
  ]);
  // WebGL2 multisampled render targets: `samples` is clamped by the GPU's MAX_SAMPLES.
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: settings.samples });
  const composer = new EffectComposer(renderer, target);
  composer.renderToScreen = true;
  const scenePass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
  composer.addPass(scenePass);
  // Tone mapping and the output colour space before the filter: FXAA and SMAA work on display values.
  const output = new OutputPass();
  composer.addPass(output);
  const fxaa = settings.filter === 'fxaa' ? new ShaderPass(FXAAShader) : null;
  const smaa = settings.filter === 'smaa' ? new SMAAPass(1, 1) : null;
  if (fxaa) composer.addPass(fxaa);
  if (smaa) composer.addPass(smaa);
  let width = 0, height = 0, ratio = 0;
  return {
    render(scene, camera, w, h) {
      const r = renderer.getPixelRatio();
      if (w !== width || h !== height || r !== ratio) {
        width = w; height = h; ratio = r;
        composer.setPixelRatio(r);
        composer.setSize(w, h);
        if (fxaa) (fxaa.material.uniforms.resolution.value as THREE.Vector2).set(1 / Math.max(1, w * r), 1 / Math.max(1, h * r));
      }
      scenePass.scene = scene;
      scenePass.camera = camera;
      composer.render(0);
    },
    dispose() { composer.dispose(); output.dispose(); smaa?.dispose(); fxaa?.dispose(); },
  };
}
