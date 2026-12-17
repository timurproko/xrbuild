import * as THREE from 'three';

/** Feed the stock Kit glass shader the finished colour of the current eye, including transparent scene content. */
export class EyeFrost {
  private encoded?: THREE.FramebufferTexture;
  private linear?: THREE.WebGLRenderTarget;
  private readonly viewport = new THREE.Vector4();
  private readonly origin = new THREE.Vector2();
  private readonly uniforms = { source: { value: null as THREE.Texture | null }, decode: { value: true } };
  private readonly sampler = { value: null as THREE.Texture | null };
  private readonly size = { value: new THREE.Vector2() };
  private readonly copyScene = new THREE.Scene();
  private readonly copyCamera = new THREE.Camera();
  private readonly copy = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: this.uniforms,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform sampler2D source; uniform bool decode; varying vec2 vUv;
      void main() { vec4 c = texture2D(source, vUv); if (decode) c = sRGBTransferEOTF(c); gl_FragColor = vec4(c.rgb, 1.); }`,
  }));

  constructor() { this.copy.frustumCulled = false; this.copyScene.add(this.copy); }

  use(material: THREE.MeshPhysicalMaterial, coverage?: number): void {
    const transmission = material.transmission;
    if (!transmission) return;
    material.userData.eyeFrostTransmission = transmission;
    const compile = material.onBeforeCompile, key = material.customProgramCacheKey();
    // Leave the physical shader and its roughness, thickness, tint and rim recipe intact; only change its eye sampler
    // and draw it late, not in Three's early opaque-only transmission pass.
    material.transmission = 0;
    material.transparent = true;
    material.customProgramCacheKey = () => `${key}/eye-frost/${coverage ?? 1}`;
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      Object.assign(shader.uniforms, {
        transmission: { value: transmission }, thickness: { value: material.thickness },
        attenuationDistance: { value: material.attenuationDistance }, attenuationColor: { value: material.attenuationColor },
        transmissionSamplerMap: this.sampler, transmissionSamplerSize: this.size,
      });
      shader.vertexShader = '#define USE_TRANSMISSION\n' + shader.vertexShader;
      shader.fragmentShader = '#define USE_TRANSMISSION\n' + shader.fragmentShader;
      if (coverage !== undefined) shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        outgoingLight = mix(transmitted.rgb / max(material.diffuseColor, vec3(1e-3)), outgoingLight, ${coverage.toFixed(3)});
        #include <opaque_fragment>`);
    };
    material.needsUpdate = true;
  }

  capture(renderer: THREE.WebGLRenderer): void {
    const { x, y, z: w, w: h } = renderer.getCurrentViewport(this.viewport);
    if (w < 1 || h < 1) return;
    if (this.encoded?.image.width !== w || this.encoded?.image.height !== h) {
      this.disposeTextures();
      this.encoded = new THREE.FramebufferTexture(w, h);
      this.linear = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true,
        type: renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType,
        minFilter: THREE.LinearMipmapLinearFilter });
      this.uniforms.source.value = this.encoded;
      this.sampler.value = this.linear.texture; this.size.value.set(w, h);
    }
    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel();
    const gl = renderer.getContext() as WebGL2RenderingContext;
    // After post-processing, the browser's default framebuffer is the source. Keep READ bound to the actual
    // current DRAW framebuffer as WebGL's MSAA resolve may have left these bindings split.
    const read = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    const draw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    try {
      renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, draw);
      renderer.copyFramebufferToTexture(this.encoded!, this.origin.set(x, y));
    } finally { renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, read); }
    this.uniforms.decode.value = !target && renderer.outputColorSpace === THREE.SRGBColorSpace;
    const clear = renderer.autoClear, xr = renderer.xr.enabled;
    try {
      renderer.xr.enabled = false; renderer.autoClear = false;
      renderer.setRenderTarget(this.linear!);
      renderer.render(this.copyScene, this.copyCamera); // The target builds the mip chain in linear light.
    } finally {
      renderer.setRenderTarget(target, face, level);
      renderer.xr.enabled = xr; renderer.autoClear = clear;
    }
  }

  private disposeTextures(): void { this.encoded?.dispose(); this.linear?.dispose(); }
  dispose(): void { this.disposeTextures(); this.copy.geometry.dispose(); this.copy.material.dispose(); }
}
