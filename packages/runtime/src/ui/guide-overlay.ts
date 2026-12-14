import * as THREE from 'three';
import { GuideBackdrop } from './guide-backdrop.ts';

// Three normally draws transmitting materials *before* transparent scene objects. Keep the Board
// shader but supply its transmission uniforms from the finished eye in the late transparent pass.
// This also lets the guide's own controls depth-test against one another, not against the app.
export class GuideOverlay {
  private readonly pane: THREE.Mesh;
  private readonly centre = new THREE.Vector3();
  private readonly transmitting = { value: false };
  private backdrop?: GuideBackdrop;
  private firstEye = true;

  beginFrame(): void { this.firstEye = true; }

  constructor(pane: THREE.Mesh) {
    this.pane = pane;
    pane.renderOrder = -10;
    pane.frustumCulled = false;
    pane.onBeforeRender = (renderer, _scene, camera) => {
      if (this.transmitting.value) {
        if (this.firstEye) pane.getWorldPosition(this.centre).project(camera).multiplyScalar(0.5).addScalar(0.5);
        this.backdrop!.capture(renderer, this.firstEye ? this.centre : undefined);
        this.firstEye = false;
      }
      // Like the runtime hands, enable writes first: the previous transparent draw can mask clears.
      renderer.state.buffers.depth.setMask(true);
      renderer.clearDepth();
    };
  }

  /** Read the broad average under the whole sheet, not individual glyphs or passing highlights.
   * Use light ink over dark scenes rather than painting an opaque wash underneath dark text. */
  contrast(root: THREE.Object3D, lightInk: THREE.ColorRepresentation): void {
    if (!this.transmitting.value) return;
    root.traverse(object => {
      const m = (object as THREE.Mesh).material as THREE.MeshBasicMaterial;
      if (!m?.isMeshBasicMaterial || m.customProgramCacheKey().endsWith(':guide-ink')) return;
      const key = m.customProgramCacheKey(), compile = m.onBeforeCompile;
      m.customProgramCacheKey = () => `${key}:guide-ink`;
      m.onBeforeCompile = (shader, renderer) => {
        compile.call(m, shader, renderer);
        Object.assign(shader.uniforms, {
          guideLuminance: { value: this.backdrop!.luminance.texture }, guideActive: this.transmitting,
          guideInk: { value: new THREE.Color(lightInk) },
        });
        shader.fragmentShader = `uniform sampler2D guideLuminance;
          uniform bool guideActive;
          uniform vec3 guideInk;
          ${shader.fragmentShader}`.replace('#include <opaque_fragment>', `
            if (guideActive && texelFetch(guideLuminance, ivec2(0), 0).r < 0.22) outgoingLight = guideInk;
            #include <opaque_fragment>`);
      };
      m.needsUpdate = true;
    });
  }

  /** Run after styling, including on newly mounted content. Each nested Group resets Three's group order. */
  prepare(root: THREE.Object3D): void {
    root.traverse(object => {
      if ((object as THREE.Group).isGroup) object.renderOrder = Number.MAX_SAFE_INTEGER;
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const m = mesh.material as THREE.MeshPhysicalMaterial;
      if (!m.transparent) { m.transparent = true; m.needsUpdate = true; }
      if (m.customProgramCacheKey().endsWith(':guide-overlay')) return;
      if (mesh === this.pane) this.transmitting.value = m.transmission > 0;
      if (m.transmission > 0) this.defer(m);
    });
  }

  private defer(m: THREE.MeshPhysicalMaterial): void {
    const backdrop = this.backdrop ??= new GuideBackdrop();
    const transmission = m.transmission, key = m.customProgramCacheKey(), compile = m.onBeforeCompile;
    m.transmission = 0; // opt out of Three's opaque-only snapshot and early transmission queue
    m.customProgramCacheKey = () => `${key}:guide-overlay`;
    m.onBeforeCompile = (shader, renderer) => {
      compile.call(m, shader, renderer);
      shader.vertexShader = '#define USE_TRANSMISSION\n' + shader.vertexShader;
      shader.fragmentShader = '#define USE_TRANSMISSION\n' + shader.fragmentShader;
      Object.assign(shader.uniforms, {
        transmission: { value: transmission }, thickness: { value: m.thickness },
        attenuationDistance: { value: m.attenuationDistance }, attenuationColor: { value: m.attenuationColor },
        transmissionSamplerMap: backdrop.sample, transmissionSamplerSize: { value: backdrop.size },
      });
    };
    m.needsUpdate = true;
  }

  dispose(): void { this.backdrop?.dispose(); }
}
