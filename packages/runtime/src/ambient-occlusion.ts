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
const baseMaterialDraw = THREE.Material.prototype.onBeforeRender;
type EyeUniforms = { visibility: THREE.IUniform<THREE.Texture | null>; depth: THREE.IUniform<THREE.Texture | null> };
const eyeUniforms = new WeakMap<THREE.WebGLRenderer, EyeUniforms>();
const opaque = (m: THREE.Material) => m.visible && m.colorWrite && m.depthWrite && m.depthTest && !m.transparent && !m.alphaToCoverage
  && m.userData.ambientOcclusion !== false && !(m instanceof THREE.MeshPhysicalMaterial && m.transmission > 0);
const canReplay = (m: THREE.Material): m is SourceMaterial | THREE.MeshBasicMaterial => opaque(m)
  && (supported(m) || m instanceof THREE.MeshBasicMaterial) && m.onBeforeCompile === baseShader && m.onBeforeRender === baseMaterialDraw;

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

function bindEyeUniforms(table: Record<string, THREE.IUniform>, eye: EyeUniforms): void {
  table.appAOVisibility = eye.visibility;
  table.appAODepth = eye.depth;
}

// Use one shader variant per original material, not one per eye or pass instance. Three caches
// the uniform references per renderer; point those references at the active eye only during draw.
function withOcclusionShader(renderer: THREE.WebGLRenderer, material: SourceMaterial, uniforms: EyeUniforms, restore: (() => void)[]): void {
  const compile = material.onBeforeCompile, key = material.customProgramCacheKey;
  const ownsCompile = Object.hasOwn(material, 'onBeforeCompile'), ownsKey = Object.hasOwn(material, 'customProgramCacheKey');
  const shader: typeof compile = (program) => {
    bindEyeUniforms(program.uniforms, uniforms);
    program.vertexShader = `${varying}\n` + program.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvAppAOClip = gl_Position;');
    program.fragmentShader = `${aoHeader}\n` + program.fragmentShader.replace('#include <opaque_fragment>', shade);
  };
  const aoKey = () => `${key.call(material)}|app-opaque-ao-2`;
  let invalidated = false;
  restore.push(() => {
    if (material.onBeforeCompile === shader) {
      if (ownsCompile) material.onBeforeCompile = compile; else Reflect.deleteProperty(material, 'onBeforeCompile');
    }
    if (material.customProgramCacheKey === aoKey) {
      if (ownsKey) material.customProgramCacheKey = key; else Reflect.deleteProperty(material, 'customProgramCacheKey');
    }
    if (invalidated) material.needsUpdate = true;
  });
  material.onBeforeCompile = shader;
  material.customProgramCacheKey = aoKey;
  material.needsUpdate = true;
  invalidated = true;
  // r187 stores one uniform table per material, not per cached program. A cold plain
  // draw (or another shader variant) can replace it. Rebind the existing table before
  // switching programs; onBeforeCompile covers tables created during this draw.
  const state = renderer.properties.get(material) as { uniforms?: Record<string, THREE.IUniform>; uniformsList?: unknown };
  const table = state.uniforms;
  if (table && (table.appAOVisibility !== uniforms.visibility || table.appAODepth !== uniforms.depth)) {
    bindEyeUniforms(table, uniforms);
    state.uniformsList = null;
  }
}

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
  private readonly materials = new Map<THREE.Material, THREE.MeshDepthMaterial>();
  private readonly meshes = new Map<DrawMesh, DrawMesh>();
  private readonly instances = new WeakMap<THREE.InstancedMesh, { attribute: THREE.InstancedBufferAttribute; version: number }>();
  private readonly Pass: N8AOConstructor;
  private readonly mode: AoResolution;
  private failed = false;

  constructor(Pass: N8AOConstructor, mode: AoResolution) {
    this.Pass = Pass; this.mode = mode;
    this.visibility.texture.name = 'app-ao-visibility';
  }

  private prepareDepth(scene: THREE.Scene, camera: THREE.Camera): SourceMaterial[] {
    const active = new Set<DrawMesh>(), activeMaterials = new Set<THREE.Material>(), protectedMaterials = new Set<THREE.Material>();
    const candidates: DrawMesh[] = [];
    if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld();
    // A material shared with any protected draw stays unmodified for all draws. No custom
    // renderer sorting, material substitution, or extra calls to authored render hooks.
    const visit = (object: THREE.Object3D, excluded: boolean) => {
      if (!object.visible) return;
      excluded ||= object.userData.ambientOcclusion === false;
      if (object.layers.test(camera.layers)) {
        if (!excluded && object instanceof THREE.Mesh && !(object instanceof THREE.SkinnedMesh) && !(object instanceof THREE.BatchedMesh)
          && object.onBeforeRender === THREE.Object3D.prototype.onBeforeRender) candidates.push(object as DrawMesh);
        else if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points || object instanceof THREE.Sprite) {
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) protectedMaterials.add(material);
        }
      }
      for (const child of object.children) visit(child, excluded);
    };
    visit(scene, false);
    for (const mesh of candidates) {
      const original = mesh.material;
      const depth = (Array.isArray(original) ? original : [original]).map(m => {
        if (protectedMaterials.has(m) || !canReplay(m)) return this.hidden;
        let material = this.materials.get(m);
        if (!material) this.materials.set(m, material = new THREE.MeshDepthMaterial({ colorWrite: false }));
        if (!activeMaterials.has(m)) copyDepth(material, m);
        activeMaterials.add(m);
        return material;
      });
      if (depth.some(m => m !== this.hidden)) {
        active.add(mesh);
        let proxy = this.meshes.get(mesh);
        if (!proxy) {
          proxy = mesh instanceof THREE.InstancedMesh ? new THREE.InstancedMesh(mesh.geometry, this.hidden, 0) : new THREE.Mesh(mesh.geometry, this.hidden);
          proxy.matrixAutoUpdate = false;
          this.meshes.set(mesh, proxy);
          this.depthScene.add(proxy);
        }
        if (mesh instanceof THREE.InstancedMesh && proxy instanceof THREE.InstancedMesh) {
          const attribute = mesh.instanceMatrix, before = this.instances.get(proxy);
          // Own the instance buffer so retiring the depth proxy never retires the app's buffer.
          if (before?.attribute !== attribute || before.version !== attribute.version || proxy.count !== mesh.count) {
            if (proxy.instanceMatrix.count !== attribute.count) proxy.instanceMatrix = new THREE.InstancedBufferAttribute(attribute.array.slice(), attribute.itemSize, attribute.normalized, attribute.meshPerAttribute);
            else proxy.instanceMatrix.array.set(attribute.array);
            proxy.instanceMatrix.needsUpdate = true;
            this.instances.set(proxy, { attribute, version: attribute.version });
          }
          proxy.count = mesh.count; proxy.boundingSphere = mesh.boundingSphere; proxy.morphTexture = mesh.morphTexture;
        }
        proxy.geometry = mesh.geometry; proxy.layers.mask = mesh.layers.mask; proxy.renderOrder = mesh.renderOrder;
        proxy.frustumCulled = mesh.frustumCulled; proxy.visible = true; proxy.matrix.copy(mesh.matrixWorld);
        proxy.morphTargetInfluences = mesh.morphTargetInfluences;
        proxy.material = Array.isArray(original) ? depth : depth[0];
      }
    }
    for (const [mesh, proxy] of this.meshes) if (!active.has(mesh)) this.releaseMesh(mesh, proxy);
    for (const [material, depth] of this.materials) if (!activeMaterials.has(material)) { depth.dispose(); this.materials.delete(material); }
    return [...activeMaterials].filter(supported);
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, width: number, height: number, draw: () => void): void {
    if (this.failed || scene.overrideMaterial || renderer.xr.isPresenting || width < 2 || height < 2) { draw(); return; }
    const restore: (() => void)[] = [];
    const restoreShaders = () => { while (restore.length) restore.pop()!(); };
    try {
      const lit = this.prepareDepth(scene, camera);
      if (lit.length) {
        const orthographic = camera instanceof THREE.OrthographicCamera;
        if (!this.pass || this.orthographic !== orthographic) {
          if (this.pass) disposeN8AO(this.pass);
          this.pass = null;
          this.pass = configureN8AO(this.Pass, scene, camera, this.mode, this.depth);
          this.orthographic = orthographic;
        }
        this.pass.scene = scene; this.pass.camera = camera;
        if (this.source.width !== width || this.source.height !== height) {
          this.source.setSize(width, height); this.visibility.setSize(width, height);
        }
        this.pass.configuration.aoRadius = Math.max(8, height * .028);
        this.pass.setSize(width, height);
        const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
        const autoClear = renderer.autoClear, xrEnabled = renderer.xr.enabled;
        try {
          renderer.xr.enabled = false;
          renderer.setRenderTarget(this.source);
          renderer.clear(true, true, false);
          renderer.autoClear = false;
          renderer.render(this.depthScene, camera);
          this.pass.render(renderer, this.source, this.visibility);
        } finally {
          renderer.autoClear = autoClear;
          renderer.xr.enabled = xrEnabled;
          renderer.setRenderTarget(target, face, mip);
        }
        let uniforms = eyeUniforms.get(renderer);
        if (!uniforms) eyeUniforms.set(renderer, uniforms = { visibility: { value: null }, depth: { value: null } });
        const { visibility, depth } = uniforms;
        const previousVisibility = visibility.value, previousDepth = depth.value;
        visibility.value = this.visibility.texture; depth.value = this.depth;
        restore.push(() => { visibility.value = previousVisibility; depth.value = previousDepth; });
        for (const material of lit) withOcclusionShader(renderer, material, uniforms, restore);
      }
    } catch (error) {
      this.failed = true;
      restoreShaders();
      console.warn('Ambient occlusion unavailable; drawing without it.', error);
    }
    try { draw(); }
    finally { restoreShaders(); }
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
    for (const depth of this.materials.values()) depth.dispose();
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
