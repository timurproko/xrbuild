import * as THREE from 'three';

/** A snapshot of one finished eye, in linear light like Three's transmission buffer. Mips must
 * be filtered *after* decoding sRGB or a bright object behind the glass turns into a dark smudge. */
export class GuideBackdrop {
  readonly size = new THREE.Vector2();
  readonly sample = { value: null as THREE.Texture | null };
  private readonly view = new THREE.Vector4();
  private readonly targetView = new THREE.Vector4();
  private canvasEye?: THREE.ArrayCamera;
  private readonly origin = new THREE.Vector2();
  private readonly camera = new THREE.Camera();
  private readonly scene = new THREE.Scene();
  private readonly decode = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: { image: { value: null } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D image;
      void main() { gl_FragColor = sRGBTransferEOTF(texelFetch(image, ivec2(gl_FragCoord.xy), 0)); }`,
  }));
  // Share one luminance decision across both eyes. Independent thresholds can produce white
  // letters in one eye and dark letters in the other when an object moves through the blur.
  readonly luminance = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private readonly measure = new THREE.Mesh(this.decode.geometry, new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: { image: this.sample, centre: { value: new THREE.Vector3() } },
    vertexShader: this.decode.material.vertexShader,
    fragmentShader: `uniform sampler2D image;
      uniform vec3 centre;
      void main() {
        float lod = log2(float(textureSize(image, 0).x)) - 2.5;
        vec3 field = textureLod(image, centre.xy, lod).rgb;
        gl_FragColor = vec4(vec3(dot(field, vec3(0.2126, 0.7152, 0.0722))), 1.0);
      }`,
  }));
  private encoded?: THREE.FramebufferTexture;
  private target?: THREE.WebGLRenderTarget;

  constructor() {
    this.measure.frustumCulled = this.decode.frustumCulled = false;
    this.scene.add(this.decode);
  }

  capture(renderer: THREE.WebGLRenderer, centre?: THREE.Vector3): void {
    const source = renderer.getRenderTarget();
    const { x, y, z: width, w: height } = renderer.getCurrentViewport(this.view);
    const type = source?.texture.type ?? THREE.UnsignedByteType;
    if (!this.target || this.target.texture.type !== type) {
      this.target?.dispose();
      this.target = new THREE.WebGLRenderTarget(width, height, {
        type, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
      });
      this.sample.value = this.target.texture;
    }
    this.target.setSize(width, height);
    this.size.set(width, height);
    const gl = renderer.getContext() as WebGL2RenderingContext;
    this.decode.visible = !source && renderer.outputColorSpace === THREE.SRGBColorSpace;
    if (this.decode.visible) {
      if (this.encoded?.image.width !== width || this.encoded.image.height !== height) {
        this.encoded?.dispose();
        this.encoded = new THREE.FramebufferTexture(width, height);
        this.decode.material.uniforms.image.value = this.encoded;
      }
      renderer.copyFramebufferToTexture(this.encoded, this.origin.set(x, y));
    }
    // The runtime's offscreen eyes are already linear. A blit also resolves a multisampled
    // eye, where copyTexSubImage2D is invalid. No CPU readback or cross-eye filtering.
    const read = this.decode.visible ? null : gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    const face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel();
    const clear = renderer.autoClear, xr = renderer.xr.enabled, reset = renderer.info.autoReset;
    try {
      renderer.autoClear = renderer.xr.enabled = renderer.info.autoReset = false;
      renderer.setRenderTarget(this.target);
      if (!this.decode.visible) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read);
        gl.blitFramebuffer(x, y, x + width, y + height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      }
      // Three finishes the target's mip chain even when the blit needs no conversion draw.
      renderer.render(this.scene, this.camera);
      if (centre) {
        this.measure.material.uniforms.centre.value.copy(centre);
        renderer.setRenderTarget(this.luminance);
        renderer.render(this.measure, this.camera);
      }
    } finally {
      try {
        if (source) {
          // Rebinding restores the target's scissor and test, but ArrayCamera narrows only
          // the active viewport. Rebind with that eye so Three and GL agree for later guides.
          this.targetView.copy(source.viewport);
          source.viewport.copy(this.view);
          try { renderer.setRenderTarget(source, face, level); }
          finally { source.viewport.copy(this.targetView); }
        } else {
          renderer.setRenderTarget(null, face, level);
          if (!renderer.getCurrentViewport(this.targetView).equals(this.view)) {
            // Canvas ArrayCamera: setViewport would overwrite the app's logical viewport.
            // An empty eye pass sets just Three's current physical viewport, without clearing.
            if (!this.canvasEye) {
              const eye = new THREE.PerspectiveCamera();
              eye.viewport = this.view;
              this.canvasEye = new THREE.ArrayCamera([eye]);
            }
            this.decode.visible = false;
            renderer.render(this.scene, this.canvasEye);
          }
        }
      } finally {
        renderer.autoClear = clear; renderer.xr.enabled = xr; renderer.info.autoReset = reset;
      }
    }
  }

  dispose(): void {
    this.encoded?.dispose(); this.target?.dispose();
    this.decode.geometry.dispose(); this.decode.material.dispose();
    this.measure.material.dispose(); this.luminance.dispose();
  }
}
