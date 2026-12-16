// An eye-local opaque-depth replay and visibility texture. The beauty render still runs once, with
// AO applied inside supported opaque shaders before any display transform or protected draw.
import * as THREE from 'three';
import type { AmbientOcclusionMode } from './rendering-settings.ts';

type Disposable = { dispose(): void };
type Quad = Disposable & { material: THREE.Material };
// The pinned package does not publish typings. Keep the upstream-private ownership fields at this adapter boundary.
interface N8AOPass extends Disposable {
  scene: THREE.Scene;
  camera: THREE.Camera;
  depthTexture?: THREE.DepthTexture | null;
  autoDetectTransparency: boolean;
  configuration: { transparencyAware: boolean; halfRes: boolean; accumulate: boolean; gammaCorrection: boolean; screenSpaceRadius: boolean; aoRadius: number; intensity: number };
  depthMipAtlas: Disposable;
  copyQuad: Quad;
  accumulationQuad: Quad;
  effectShaderQuad: Quad;
  poissonBlurQuad: Quad;
  effectCompositerQuad: Quad;
  depthDownsampleQuad?: Quad;
  setSize(width: number, height: number): void;
  setQualityMode(mode: 'Medium'): void;
  setDisplayMode(mode: 'AO'): void;
  setDepthTexture(depth: THREE.DepthTexture): void;
  render(renderer: THREE.WebGLRenderer, source: THREE.WebGLRenderTarget, output: THREE.WebGLRenderTarget): void;
}
type N8AOConstructor = new (scene: THREE.Scene, camera: THREE.Camera, width: number, height: number) => N8AOPass;
export type AoResolution = Exclude<AmbientOcclusionMode, 'off'>;

export function configureN8AO(Pass: N8AOConstructor, scene: THREE.Scene, camera: THREE.Camera, mode: AoResolution, depth: THREE.DepthTexture): N8AOPass {
  // Start with an empty scene: the constructor can auto-enable (and allocate) transparency even for hidden meshes.
  const pass = new Pass(new THREE.Scene(), camera, 2, 2);
  pass.autoDetectTransparency = false;
  pass.configuration.transparencyAware = false;
  pass.scene = scene;
  pass.setQualityMode('Medium');
  pass.setDisplayMode('AO');
  pass.configuration.halfRes = mode === 'half';
  pass.configuration.accumulate = false;
  pass.configuration.gammaCorrection = false;
  pass.configuration.screenSpaceRadius = true;
  pass.configuration.intensity = 1.3;
  pass.setDepthTexture(depth);
  return pass;
}

export function disposeN8AO(pass: N8AOPass): void {
  // The upstream Pass disposer disposes all direct texture/material attachments. The depth is borrowed;
  // the atlas and fullscreen material wrappers are owned but are not recognized by that disposer.
  pass.depthTexture = null;
  const directlyOwned = new Set(Object.values(pass));
  const nestedMaterials = new Set([pass.accumulationQuad, pass.effectShaderQuad, pass.poissonBlurQuad, pass.effectCompositerQuad, pass.depthDownsampleQuad]
    .flatMap(quad => quad && !directlyOwned.has(quad.material) ? [quad.material] : []));
  pass.depthMipAtlas.dispose();
  pass.copyQuad.dispose();
  for (const material of nestedMaterials) material.dispose();
  pass.dispose();
}

export function supportsAmbientOcclusion(renderer: THREE.WebGLRenderer): boolean {
  const caps = renderer.capabilities;
  // Leave depth conventions that don't match the projected-depth comparison on the original render path.
  return !caps?.logarithmicDepthBuffer && !caps?.reversedDepthBuffer && renderer.extensions?.has('EXT_color_buffer_float') === true;
}

type SourceMaterial = THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | THREE.MeshPhongMaterial;
type DrawMaterial = THREE.Material | THREE.Material[];
type DrawMesh = THREE.Mesh<THREE.BufferGeometry, DrawMaterial>;
const supported = (m: THREE.Material): m is SourceMaterial => m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshLambertMaterial || m instanceof THREE.MeshPhongMaterial;
const baseShader = THREE.Material.prototype.onBeforeCompile;
const opaque = (m: THREE.Material) => m.visible && m.colorWrite && m.depthWrite && m.depthTest && !m.transparent && !m.alphaToCoverage
  && m.userData.ambientOcclusion !== false && !(m instanceof THREE.MeshPhysicalMaterial && m.transmission > 0);
const canReplay = (m: THREE.Material): m is SourceMaterial | THREE.MeshBasicMaterial => opaque(m)
  && (supported(m) || m instanceof THREE.MeshBasicMaterial) && m.onBeforeCompile === baseShader;

const varying = 'varying vec4 vAppAOClip;';
const aoHeader = `${varying}\nuniform sampler2D appAOVisibility;\nuniform sampler2D appAODepth;`;
const shade = `
vec3 appAOPosition = vAppAOClip.xyz / vAppAOClip.w * 0.5 + 0.5;
float appAOFar = texture2D(appAODepth, appAOPosition.xy).r;
// Reject samples across silhouette/depth discontinuities, including MSAA edges.
if (abs(appAOFar - appAOPosition.z) < 0.0007) {
  outgoingLight *= texture2D(appAOVisibility, appAOPosition.xy).r;
}
#include <opaque_fragment>`;

function copyDepth(depth: THREE.MeshDepthMaterial, m: SourceMaterial | THREE.MeshBasicMaterial): void {
  // Preserve cutouts, displacement, culling and local clipping without running beauty callbacks a second time.
  const physical = m as THREE.MeshStandardMaterial;
  const changed = depth.map !== m.map || depth.alphaMap !== m.alphaMap || depth.alphaTest !== m.alphaTest
    || depth.alphaHash !== m.alphaHash || depth.displacementMap !== (physical.displacementMap ?? null) || depth.side !== m.side;
  depth.map = m.map; depth.alphaMap = m.alphaMap; depth.alphaTest = m.alphaTest;
  depth.alphaHash = m.alphaHash; depth.opacity = m.opacity; depth.side = m.side;
  depth.displacementMap = physical.displacementMap ?? null;
  depth.displacementScale = physical.displacementScale ?? 1; depth.displacementBias = physical.displacementBias ?? 0;
  depth.clippingPlanes = m.clippingPlanes; depth.clipIntersection = m.clipIntersection;
  depth.polygonOffset = m.polygonOffset; depth.polygonOffsetFactor = m.polygonOffsetFactor; depth.polygonOffsetUnits = m.polygonOffsetUnits;
  depth.depthFunc = m.depthFunc;
  if (changed) depth.needsUpdate = true;
}

/** AO scratch is reused after each eye is consumed; never sample a packed SBS buffer or carry temporal history. */
export class OpaqueEyeOcclusion {
  private pass: N8AOPass | null = null;
  private orthographic = false;
  private readonly depthScene = new THREE.Scene();
  private readonly depth = new THREE.DepthTexture(2, 2, THREE.UnsignedIntType);
  private readonly source = new THREE.WebGLRenderTarget(2, 2, { depthTexture: this.depth });
  private readonly visibility = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false });
  private readonly hidden = new THREE.MeshDepthMaterial({ visible: false });
  private readonly materials = new Map<THREE.Material, { depth: THREE.MeshDepthMaterial; beauty?: SourceMaterial; revision: number }>();
  private readonly meshes = new Map<DrawMesh, DrawMesh>();
  private readonly instances = new WeakMap<THREE.InstancedMesh, { attribute: THREE.InstancedBufferAttribute; version: number }>();
  private readonly Pass: N8AOConstructor;
  private readonly mode: AoResolution;
  private failed = false;

  constructor(Pass: N8AOConstructor, mode: AoResolution) {
    this.Pass = Pass; this.mode = mode;
    this.visibility.texture.name = 'app-ao-visibility';
  }

  private variant(m: SourceMaterial | THREE.MeshBasicMaterial) {
    let pair = this.materials.get(m);
    if (!pair) {
      const depth = new THREE.MeshDepthMaterial({ colorWrite: false });
      const beauty = supported(m) ? m.clone() : undefined;
      if (beauty) {
        beauty.customProgramCacheKey = () => `${m.customProgramCacheKey()}|app-opaque-ao-1`;
        beauty.onBeforeCompile = (shader) => {
          shader.uniforms.appAOVisibility = { value: this.visibility.texture };
          shader.uniforms.appAODepth = { value: this.depth };
          shader.vertexShader = `${varying}\n` + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvAppAOClip = gl_Position;');
          shader.fragmentShader = `${aoHeader}\n` + shader.fragmentShader.replace('#include <opaque_fragment>', shade);
        };
      }
      pair = { depth, beauty, revision: m.version };
      this.materials.set(m, pair);
    }
    copyDepth(pair.depth, m);
    if (pair.beauty && supported(m)) {
      pair.beauty.copy(m);
      if (pair.revision !== m.version) { pair.revision = m.version; pair.beauty.needsUpdate = true; }
    }
    return pair;
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, width: number, height: number, draw: () => void): void {
    if (this.failed || scene.overrideMaterial || renderer.xr.isPresenting || width < 2 || height < 2) { draw(); return; }
    const replacements: { mesh: DrawMesh; original: DrawMaterial; beauty: DrawMaterial }[] = [];
    const active = new Set<DrawMesh>(), activeMaterials = new Set<THREE.Material>();
    if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld();
    const visit = (object: THREE.Object3D) => {
      if (!object.visible || object.userData.ambientOcclusion === false) return;
      if (object instanceof THREE.Mesh && !(object instanceof THREE.SkinnedMesh) && !(object instanceof THREE.BatchedMesh)
        && object.layers.test(camera.layers) && object.onBeforeRender === THREE.Object3D.prototype.onBeforeRender) {
        const mesh = object as DrawMesh;
        const original = mesh.material;
        const list = Array.isArray(original) ? original : [original];
        const pairs = list.map(m => {
          if (!canReplay(m)) return null;
          if (activeMaterials.has(m)) return this.materials.get(m)!;
          activeMaterials.add(m);
          return this.variant(m);
        });
        if (pairs.some(Boolean)) {
          active.add(mesh);
          let proxy = this.meshes.get(mesh);
          if (!proxy) {
            proxy = object instanceof THREE.InstancedMesh ? new THREE.InstancedMesh(mesh.geometry, this.hidden, 0) : new THREE.Mesh(mesh.geometry, this.hidden);
            proxy.matrixAutoUpdate = false;
            this.meshes.set(mesh, proxy);
            this.depthScene.add(proxy);
          }
          if (object instanceof THREE.InstancedMesh && proxy instanceof THREE.InstancedMesh) {
            const attribute = object.instanceMatrix, before = this.instances.get(proxy);
            // Own the instance buffer so retiring the depth proxy never retires the app's buffer.
            if (before?.attribute !== attribute || before.version !== attribute.version || proxy.count !== object.count) {
              if (proxy.instanceMatrix.count !== attribute.count) proxy.instanceMatrix = new THREE.InstancedBufferAttribute(attribute.array.slice(), attribute.itemSize, attribute.normalized, attribute.meshPerAttribute);
              else proxy.instanceMatrix.array.set(attribute.array);
              proxy.instanceMatrix.needsUpdate = true;
              this.instances.set(proxy, { attribute, version: attribute.version });
            }
            proxy.count = object.count; proxy.boundingSphere = object.boundingSphere; proxy.morphTexture = object.morphTexture;
          }
          proxy.geometry = mesh.geometry; proxy.layers.mask = mesh.layers.mask; proxy.renderOrder = mesh.renderOrder;
          proxy.frustumCulled = mesh.frustumCulled; proxy.visible = true; proxy.matrix.copy(mesh.matrixWorld);
          proxy.morphTargetInfluences = mesh.morphTargetInfluences;
          const depth = pairs.map(pair => pair?.depth ?? this.hidden);
          proxy.material = Array.isArray(original) ? depth : depth[0];
          const lit = list.map((m, i) => pairs[i]?.beauty ?? m);
          if (pairs.some(pair => pair?.beauty)) replacements.push({ mesh, original, beauty: Array.isArray(original) ? lit : lit[0] });
        }
      }
      for (const child of object.children) visit(child);
    };
    visit(scene);
    for (const [mesh, proxy] of this.meshes) if (!active.has(mesh)) this.releaseMesh(mesh, proxy);
    for (const [material, pair] of this.materials) if (!activeMaterials.has(material)) {
      pair.depth.dispose(); pair.beauty?.dispose(); this.materials.delete(material);
    }
    if (!replacements.length) { draw(); return; }
    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    const autoClear = renderer.autoClear, xrEnabled = renderer.xr.enabled;
    try {
      const orthographic = camera instanceof THREE.OrthographicCamera;
      if (!this.pass || this.orthographic !== orthographic) {
        if (this.pass) disposeN8AO(this.pass);
        this.pass = configureN8AO(this.Pass, scene, camera, this.mode, this.depth);
        this.orthographic = orthographic;
      }
      this.pass.scene = scene; this.pass.camera = camera;
      if (this.source.width !== width || this.source.height !== height) {
        this.source.setSize(width, height); this.visibility.setSize(width, height);
      }
      this.pass.configuration.aoRadius = Math.max(8, height * .028);
      this.pass.setSize(width, height);
      renderer.xr.enabled = false;
      renderer.setRenderTarget(this.source);
      renderer.clear(true, true, false);
      renderer.autoClear = false;
      renderer.render(this.depthScene, camera);
      this.pass.render(renderer, this.source, this.visibility);
    } catch (error) {
      this.failed = true;
      console.warn('Ambient occlusion unavailable; drawing without it.', error);
    } finally {
      renderer.autoClear = autoClear;
      renderer.xr.enabled = xrEnabled;
      renderer.setRenderTarget(target, face, mip);
    }
    if (this.failed) { draw(); return; }
    for (const { mesh, beauty } of replacements) mesh.material = beauty;
    try { draw(); }
    finally { for (const { mesh, original } of replacements) mesh.material = original; }
  }

  private releaseMesh(mesh: DrawMesh, proxy: DrawMesh): void {
    this.depthScene.remove(proxy);
    if (proxy instanceof THREE.InstancedMesh) {
      // InstancedMesh.dispose owns its morph texture, which this proxy borrowed from the app.
      proxy.morphTexture = null; proxy.dispose();
    }
    this.meshes.delete(mesh);
  }

  dispose(): void {
    if (this.pass) { disposeN8AO(this.pass); this.pass = null; }
    for (const [mesh, proxy] of this.meshes) this.releaseMesh(mesh, proxy);
    for (const { depth, beauty } of this.materials.values()) { depth.dispose(); beauty?.dispose(); }
    this.materials.clear();
    this.source.depthTexture = null;
    this.source.dispose(); this.depth.dispose();
    this.visibility.dispose(); this.hidden.dispose();
  }
}

export async function createEyeOcclusion(mode: AoResolution): Promise<OpaqueEyeOcclusion> {
  // @ts-expect-error n8ao does not publish declarations; its exact supported shape is defined above.
  const { N8AOPostPass } = await import('n8ao') as { N8AOPostPass: N8AOConstructor };
  return new OpaqueEyeOcclusion(N8AOPostPass, mode);
}
