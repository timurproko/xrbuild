import * as THREE from 'three';
import { meshDiagnostics, meshVisualDiagnostic } from './hand-mesh-diagnostics.ts';
const noMeshTrace = () => {};
import type { MeshSurface, MeshDrawSurface } from './hand-mesh-protocol.ts';
import { outsideCrop, type PanelFrame } from './stereo.ts';
import type { HandVisualStyle } from './hand-visual.ts';

/**
 * Hands are the top layer of every frame: their parts sort after everything else (transparent pass, highest render
 * order) and a depth clear runs right before the first of them, so no app geometry, UI or effect can cover a hand,
 * while the mesh still hides its own far side. Per eye in stereo and in a headset.
 */
export const HANDS_RENDER_ORDER = 1_000_000;

/** Lazy drawing child: the no-plugin visual retains its exact original children/materials. */
export class HandMeshVisual extends THREE.Group {
  // Opaque skin drawn in the transparent pass so it sorts with the other hand parts after the whole scene (see HANDS_RENDER_ORDER).
  private material = outsideCrop(new THREE.MeshStandardMaterial({ transparent: true, opacity: 1, depthWrite: true, roughness: .5, side: THREE.FrontSide }));
  private records = new Map<number, { surface: MeshSurface; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> }>();
  /** A viewer's own mesh color and brightness (1 = the color as chosen); without it the mesh uses the bone color. Skin is always opaque. */
  private viewStyle: { color: THREE.Color } | null = null;
  setViewStyle(style: { color: string | THREE.Color; brightness: number } | null): void {
    this.viewStyle = style ? { color: new THREE.Color(style.color).multiplyScalar(Math.min(2, Math.max(0, style.brightness))) } : null;
  }
  constructor() { super(); this.name = 'app-hand-mesh'; this.matrixAutoUpdate = false; }
  update(surfaces: MeshDrawSurface[], panel: PanelFrame, style: HandVisualStyle): void {
    this.matrix.copy(panel.toWorld); this.matrixWorldNeedsUpdate = true;
    this.material.color.set(this.viewStyle?.color ?? style.boneColor); // Skin is never translucent.
    const ids = new Set(surfaces.map(s => s.id));
    for (const [id, r] of this.records) if (!ids.has(id)) { r.mesh.geometry.dispose(); this.remove(r.mesh); this.records.delete(id); }
    for (const surface of surfaces) {
      meshVisualDiagnostic(surface, 'visual', 'surface-attached');
      let record = this.records.get(surface.id);
      if (record && (record.surface.topology !== surface.topology || record.surface.positions.length !== surface.positions.length)) {
        record.mesh.geometry.dispose(); this.remove(record.mesh); this.records.delete(surface.id); record = undefined;
      }
      if (!record) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(surface.positions.length), 3).setUsage(THREE.DynamicDrawUsage));
        geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(surface.positions.length), 3).setUsage(THREE.DynamicDrawUsage));
        geometry.setIndex(new THREE.BufferAttribute(surface.indices, 1));
        const mesh = new THREE.Mesh(geometry, this.material); mesh.frustumCulled = false; mesh.renderOrder = HANDS_RENDER_ORDER + 19; mesh.matrixAutoUpdate = false;
        record = { mesh, surface: { ...surface, positions: new Float32Array() } }; this.records.set(surface.id, record); this.add(mesh);
      }
      // Rigid re-anchoring rotates normals through the normal matrix without per-frame buffer uploads.
      if (surface.transform) record.mesh.matrix.fromArray(surface.transform); else record.mesh.matrix.identity();
      record.mesh.matrixWorldNeedsUpdate = true;
      record.mesh.onBeforeRender = meshDiagnostics.enabled ? () => meshVisualDiagnostic(surface, 'draw', 'on-before-render') : noMeshTrace;
      if (record.surface.positions !== surface.positions) {
        const geometry = record.mesh.geometry, positions = geometry.getAttribute('position') as THREE.BufferAttribute;
        positions.copyArray(surface.positions); positions.needsUpdate = true;
        if (surface.normals) { const normal = geometry.getAttribute('normal') as THREE.BufferAttribute; normal.copyArray(surface.normals); normal.needsUpdate = true; }
        else geometry.computeVertexNormals();
        record.surface = surface;
      }
    }
    this.visible = surfaces.length > 0;
  }
  dispose(): void { for (const r of this.records.values()) r.mesh.geometry.dispose(); this.records.clear(); this.clear(); this.material.dispose(); this.removeFromParent(); }
}
