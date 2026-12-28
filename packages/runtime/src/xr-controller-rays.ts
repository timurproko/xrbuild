// The visible part of a tracked controller in a headset session: a thin beam along its target ray and a small
// cursor where the ray meets a control. Controller models are drawn separately by xr-controller-models.ts.
import * as THREE from 'three';
import type { Interactor } from './interaction/core/interactor.ts';
import { clearOverlayDepth } from './stereo.ts';

/** Sizes in metres. */
export const CONTROLLER_RAY_LOOK = { beamRadius: 0.0012, length: 0.6, cursorRadius: 0.005, color: '#ffffff', hitColor: '#7cc4ff' } as const;

/** A controller's ray this frame (world coordinates); null without a pose. */
export interface ControllerRayInput {
  id: number;
  ray: THREE.Ray | null;
  /** false: only the cursor where the ray meets a control, no beam (controller models `off`) */
  beam?: boolean;
}

interface Drawn {
  beam: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  cursor: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
}

const UP = new THREE.Vector3(0, 1, 0);
const eye = new THREE.Vector3();

export class ControllerRays extends THREE.Group {
  private readonly drawn = new Map<number, Drawn>();
  private readonly beamGeometry = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
  private readonly cursorGeometry = new THREE.CircleGeometry(1, 24);

  constructor() {
    super();
    this.name = 'controller-rays';
  }

  /** True while at least one beam or cursor is shown. */
  get showing(): boolean {
    for (const d of this.drawn.values()) if (d.beam.visible || d.cursor.visible) return true;
    return false;
  }

  /**
   * Places each controller's beam and cursor: the beam ends where the ray meets the target it hovers or holds, else a
   * control's surface, else after a fixed length; the cursor shows only on a hit. Controllers not listed are removed.
   */
  update(controllers: readonly ControllerRayInput[], interaction: Interactor, unitsPerMetre: number): void {
    const present = new Set<number>();
    for (const c of controllers) {
      present.add(c.id);
      const d = this.drawnOf(c.id);
      if (!c.ray) { d.beam.visible = d.cursor.visible = false; continue; }
      const hit = interaction.rayPointer(c.id)?.hit ?? interaction.surfaceUnder(c.ray);
      const length = hit ? hit.distanceTo(c.ray.origin) : CONTROLLER_RAY_LOOK.length * unitsPerMetre;
      const r = CONTROLLER_RAY_LOOK.beamRadius * unitsPerMetre;
      d.beam.visible = c.beam !== false;
      d.beam.position.copy(c.ray.origin).addScaledVector(c.ray.direction, length / 2);
      d.beam.quaternion.setFromUnitVectors(UP, c.ray.direction);
      d.beam.scale.set(r, length, r);
      d.beam.material.color.set(hit ? CONTROLLER_RAY_LOOK.hitColor : CONTROLLER_RAY_LOOK.color);
      d.cursor.visible = !!hit;
      if (hit) {
        d.cursor.position.copy(hit).addScaledVector(c.ray.direction, -0.001 * unitsPerMetre);
        d.cursor.scale.setScalar(CONTROLLER_RAY_LOOK.cursorRadius * unitsPerMetre);
      }
    }
    for (const [id, d] of [...this.drawn]) if (!present.has(id)) this.drop(id, d);
  }

  /** Removes every ray. */
  clearRays(): void {
    for (const [id, d] of [...this.drawn]) this.drop(id, d);
  }

  dispose(): void {
    this.clearRays();
    this.beamGeometry.dispose();
    this.cursorGeometry.dispose();
  }

  private drawnOf(id: number): Drawn {
    let d = this.drawn.get(id);
    if (!d) {
      const look = (color: string, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
      d = { beam: new THREE.Mesh(this.beamGeometry, look(CONTROLLER_RAY_LOOK.color, 0.55)), cursor: new THREE.Mesh(this.cursorGeometry, look(CONTROLLER_RAY_LOOK.hitColor, 0.95)) };
      for (const m of [d.beam, d.cursor]) { m.raycast = () => {}; m.renderOrder = 1001; m.visible = false; m.name = `controller-${id}`; }
      d.cursor.material.depthTest = false;
      d.cursor.renderOrder = 1002;
      d.cursor.onBeforeRender = (renderer, _scene, camera) => {
        d!.cursor.lookAt(camera.getWorldPosition(eye));
        d!.cursor.updateMatrixWorld(true);
        clearOverlayDepth(renderer);
      };
      this.add(d.beam, d.cursor);
      this.drawn.set(id, d);
    }
    return d;
  }

  private drop(id: number, d: Drawn): void {
    this.remove(d.beam, d.cursor);
    d.beam.material.dispose();
    d.cursor.material.dispose();
    this.drawn.delete(id);
  }
}
