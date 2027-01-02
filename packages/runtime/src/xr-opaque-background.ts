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
  // One texture sample per pixel in each eye: the view direction of the pixel, mapped onto the equirectangular panorama.
  private readonly panoramaMaterial = new THREE.ShaderMaterial({
    uniforms: { map: { value: null as THREE.Texture | null } },
    vertexShader: `varying vec3 vDirection;
void main() {
  vec4 view = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
  vDirection = transpose(mat3(viewMatrix)) * view.xyz;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`,
    fragmentShader: `uniform sampler2D map;
varying vec3 vDirection;
void main() {
  vec3 d = normalize(vDirection);
  vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
  gl_FragColor = vec4(texture2D(map, uv).rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    depthTest: false, depthWrite: false,
  });
  private readonly mesh = new THREE.Mesh(this.geometry, this.material);

  constructor() { this.mesh.frustumCulled = false; this.scene.add(this.mesh); }

  draw(renderer: THREE.WebGLRenderer, camera: THREE.Camera, color: THREE.Color): void {
    this.material.uniforms.color.value.copy(color);
    renderer.render(this.scene, camera);
  }

  drawPanorama(renderer: THREE.WebGLRenderer, camera: THREE.Camera, texture: THREE.Texture): void {
    this.panoramaMaterial.uniforms.map.value = texture;
    this.mesh.material = this.panoramaMaterial;
    try { renderer.render(this.scene, camera); } finally { this.mesh.material = this.material; }
  }

  seal(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    this.mesh.material = this.sealMaterial;
    try { renderer.render(this.scene, camera); } finally { this.mesh.material = this.material; }
  }

  dispose(): void { this.geometry.dispose(); this.material.dispose(); this.sealMaterial.dispose(); this.panoramaMaterial.dispose(); }
}
