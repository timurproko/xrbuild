// Anti-aliasing passes for an app's rendering settings (rendering-settings.ts): each eye is drawn into an offscreen
// target (WebGL2-multisampled for MSAA), tone mapped and converted to the output colour space, filtered (FXAA or SMAA)
// and drawn into that eye's viewport. three.js's post-processing modules load only when an app chooses such a mode.
import * as THREE from 'three';
import type { RenderingSettings } from './rendering-settings.ts';
import type { OpaqueEyeOcclusion } from './ambient-occlusion.ts';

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
const needsAA = (settings: RenderingSettings, contextMultisamples: boolean): boolean =>
  settings.samples > 0 || settings.filter !== 'none' || contextMultisamples && settings.antialias === 'off';
export const needsPasses = (settings: RenderingSettings, contextMultisamples = false): boolean =>
  needsAA(settings, contextMultisamples) || settings.ambientOcclusion === 'half' || settings.ambientOcclusion === 'full';

/**
 * Builds the passes for `settings`, or null when none are needed. Resolves after three.js's post-processing modules
 * load; until then the runtime draws the scene directly.
 */
export async function createEyePasses(renderer: THREE.WebGLRenderer, settings: RenderingSettings, contextMultisamples = false): Promise<EyePasses | null> {
  const aa = needsAA(settings, contextMultisamples) ? await createEyeAA(renderer, settings) : null;
  let ao: OpaqueEyeOcclusion | null = null;
  try {
    if (settings.ambientOcclusion === 'half' || settings.ambientOcclusion === 'full') {
      const { supportsAmbientOcclusion, createEyeOcclusion } = await import('./ambient-occlusion.ts');
      if (supportsAmbientOcclusion(renderer)) ao = await createEyeOcclusion(settings.ambientOcclusion);
    }
  } catch (error) { console.warn('Ambient occlusion unavailable; drawing without it.', error); }
  if (!ao) return aa;
  const occlusion = ao;
  return {
    render(scene, camera, width, height) {
      const ratio = renderer.getPixelRatio();
      occlusion.render(renderer, scene, camera, Math.floor(width * ratio), Math.floor(height * ratio), () => {
        if (aa) aa.render(scene, camera, width, height); else renderer.render(scene, camera);
      });
    },
    dispose() { occlusion.dispose(); aa?.dispose(); },
  };
}

async function createEyeAA(renderer: THREE.WebGLRenderer, settings: RenderingSettings): Promise<EyePasses> {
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
  const smaa = settings.filter === 'smaa' ? new SMAAPass() : null;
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

/**
 * One eye's 3D scene at a reduced size (Upscale): it is drawn through the chosen anti-aliasing and ambient occlusion into
 * `width` x `height` device pixels, then enlarged into the renderer's current viewport with linear filtering. The enlarged
 * pixels carry the reduced depth, so whatever is drawn next in that viewport is occluded by the scene as at full size.
 */
export interface EyeScenePass {
  render(scene: THREE.Scene, camera: THREE.Camera, width: number, height: number): void;
  dispose(): void;
}

/** Reversed and logarithmic depth do not map the depth texture straight to the window's depth, so those draw at full size. */
export const supportsScenePass = (renderer: THREE.WebGLRenderer): boolean =>
  !renderer.capabilities?.logarithmicDepthBuffer && !renderer.capabilities?.reversedDepthBuffer;

export async function createEyeScenePass(renderer: THREE.WebGLRenderer, settings: RenderingSettings): Promise<EyeScenePass | null> {
  if (!supportsScenePass(renderer)) return null;
  const [{ EffectComposer }, { TexturePass }, { OutputPass }, { ShaderPass }, { FXAAShader }, { SMAAPass }] = await Promise.all([
    import('three/examples/jsm/postprocessing/EffectComposer.js'),
    import('three/examples/jsm/postprocessing/TexturePass.js'),
    import('three/examples/jsm/postprocessing/OutputPass.js'),
    settings.filter === 'fxaa' ? import('three/examples/jsm/postprocessing/ShaderPass.js') : Promise.resolve({ ShaderPass: null }),
    settings.filter === 'fxaa' ? import('three/examples/jsm/shaders/FXAAShader.js') : Promise.resolve({ FXAAShader: null }),
    settings.filter === 'smaa' ? import('three/examples/jsm/postprocessing/SMAAPass.js') : Promise.resolve({ SMAAPass: null }),
  ]);
  let ao: OpaqueEyeOcclusion | null = null;
  try {
    if (settings.ambientOcclusion === 'half' || settings.ambientOcclusion === 'full') {
      const { supportsAmbientOcclusion, createEyeOcclusion } = await import('./ambient-occlusion.ts');
      if (supportsAmbientOcclusion(renderer)) ao = await createEyeOcclusion(settings.ambientOcclusion);
    }
  } catch (error) { console.warn('Ambient occlusion unavailable; drawing without it.', error); }

  // The scene keeps its own depth texture: the filters below only ever see colour, and SMAA clears what it writes.
  const scene = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: settings.samples,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
  composer.setPixelRatio(1);
  composer.renderToScreen = false;
  composer.addPass(new TexturePass(scene.texture));
  // Tone mapping and the output colour space before the filter, as in the full-size passes.
  const output = new OutputPass();
  composer.addPass(output);
  const fxaa = ShaderPass && FXAAShader ? new ShaderPass(FXAAShader) : null;
  const smaa = SMAAPass ? new SMAAPass() : null;
  if (fxaa) composer.addPass(fxaa);
  if (smaa) composer.addPass(smaa);

  const enlarged = { colour: { value: null as THREE.Texture | null }, depth: { value: scene.depthTexture } };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: enlarged, blending: THREE.NoBlending, toneMapped: false, depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform sampler2D colour; uniform sampler2D depth; varying vec2 vUv;
      void main() { gl_FragColor = texture2D(colour, vUv); gl_FragDepth = texture2D(depth, vUv).r; }`,
  }));
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene(), quadCamera = new THREE.Camera();
  quadScene.add(quad);

  let width = 0, height = 0;
  return {
    render(source, camera, w, h) {
      if (w !== width || h !== height) {
        width = w; height = h;
        scene.setSize(w, h);
        composer.setSize(w, h);
        if (fxaa) (fxaa.material.uniforms.resolution.value as THREE.Vector2).set(1 / Math.max(1, w), 1 / Math.max(1, h));
      }
      const drawScene = () => {
        const target = renderer.getRenderTarget();
        renderer.setRenderTarget(scene);
        try { renderer.render(source, camera); } finally { renderer.setRenderTarget(target); }
      };
      if (ao) ao.render(renderer, source, camera, w, h, drawScene); else drawScene();
      composer.render(0);
      // Back on the canvas: three restores the eye's viewport and scissor with the default target.
      renderer.setRenderTarget(null);
      enlarged.colour.value = composer.readBuffer.texture;
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      try { renderer.render(quadScene, quadCamera); } finally { renderer.autoClear = autoClear; }
    },
    dispose() {
      ao?.dispose();
      composer.dispose(); output.dispose(); smaa?.dispose(); fxaa?.dispose();
      scene.dispose(); scene.depthTexture?.dispose();
      quad.geometry.dispose(); (quad.material as THREE.Material).dispose();
    },
  };
}
