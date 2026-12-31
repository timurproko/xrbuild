import * as THREE from 'three';

// Three clears alpha-blend XR layers to transparent even for a Color background, so VR needs a real draw.
export class XrOpaqueBackground {
  private readonly scene = new THREE.Scene();
  private readonly geometry = new THREE.PlaneGeometry(2, 2);
  private readonly material = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color() } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: `uniform vec3 color;
void main() {
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    depthTest: false, depthWrite: false,
  });
  private readonly sealMaterial = new THREE.ShaderMaterial({
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: 'void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }',
    depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor,
  });
  private readonly mesh = new THREE.Mesh(this.geometry, this.material);

  constructor() { this.mesh.frustumCulled = false; this.scene.add(this.mesh); }

  draw(renderer: THREE.WebGLRenderer, camera: THREE.Camera, color: THREE.Color): void {
    this.material.uniforms.color.value.copy(color);
    renderer.render(this.scene, camera);
  }

  seal(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    this.mesh.material = this.sealMaterial;
    try { renderer.render(this.scene, camera); } finally { this.mesh.material = this.material; }
  }

  dispose(): void { this.geometry.dispose(); this.material.dispose(); this.sealMaterial.dispose(); }
}
