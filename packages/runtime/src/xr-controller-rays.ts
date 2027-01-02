// The visible part of a tracked controller in a headset session: a thin beam along its target ray and a small
// cursor where the ray meets a control. Controller models are drawn separately by xr-controller-models.ts.
import * as THREE from 'three';
import type { Interactor } from './interaction/core/interactor.ts';
import { RING_DOT_RATIO, RING_HOVER_SCALE, RING_INNER_RATIO } from './interaction/core/cursor-drawing.ts';
import { controllerDotOn, DEFAULT_POINTER_LOOK, resolvePointerLook, type PointerDotStyle, type PointerLook } from './pointer-look.ts';
import { clearOverlayDepth, outsideCrop } from './stereo.ts';

/** Sizes in metres; the colours are the defaults of `PointerLook`. */
export const CONTROLLER_RAY_LOOK = { beamRadius: 0.0012, length: 0.6, cursorRadius: 0.005, color: DEFAULT_POINTER_LOOK.rayColor, hitColor: DEFAULT_POINTER_LOOK.dotColor } as const;
const BEAM_OPACITY = 0.55, BEAM_OPACITY_OVER_TARGET = 1, DOT_OPACITY = 0.95, DOT_PRESSED_SCALE = 0.6;

/** A controller's ray this frame (world coordinates); null without a pose. */
export interface ControllerRayInput {
  id: number;
  ray: THREE.Ray | null;
  /** false: no beam, only the cursor where the ray meets a control */
  beam?: boolean;
  /** the cursor where the ray meets a control; unset follows the look's controller dot (`controllerDotOn`) */
  dot?: boolean;
}

interface Drawn {
  hit: boolean;
  unitDotScale: number;
  beam: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  cursor: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** metres from the beam's tip to the dot's centre as three last drew them; null before the dot is drawn */
  tipGap: number | null;
}

const UP = new THREE.Vector3(0, 1, 0);
const eye = new THREE.Vector3(), tip = new THREE.Vector3(), centre = new THREE.Vector3();

const circle = (radius: number) => { const s = new THREE.Shape(); s.absarc(0, 0, radius, 0, Math.PI * 2, false); return s; };
/** A circle with a hole: one flat shape, so a ring turns toward the eye like the dot does. */
const ringShape = () => { const s = circle(1); s.holes.push(circle(RING_INNER_RATIO)); return s; };

export class ControllerRays extends THREE.Group {
  private readonly drawn = new Map<number, Drawn>();
  private readonly beamGeometry = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
  private readonly dotGeometries: Record<PointerDotStyle, THREE.BufferGeometry> = {
    dot: new THREE.CircleGeometry(1, 48),
    ring: new THREE.ShapeGeometry(ringShape(), 48),
    'ring-dot': new THREE.ShapeGeometry([ringShape(), circle(RING_DOT_RATIO)], 48),
  };
  private look: PointerLook = { ...DEFAULT_POINTER_LOOK };

  constructor() {
    super();
    this.name = 'controller-rays';
  }

  /** The ray and dot look of every pointer, from the next update on. */
  setLook(look: Partial<PointerLook>): void { this.look = resolvePointerLook(look); }

  /** True while at least one beam or cursor is shown. */
  get showing(): boolean {
    for (const d of this.drawn.values()) if (d.beam.visible || d.cursor.visible) return true;
    return false;
  }

  /**
   * Places each controller's beam and cursor: the beam ends where the ray meets the target it hovers or holds, else a
   * control's surface, else after a fixed length; the cursor shows only on a hit, and with the input's dot on, with or
   * without its beam. Over a control the beam brightens in its colour and the cursor tightens;
   * while pressed the cursor dips. Controllers not listed are removed.
   */
  update(controllers: readonly ControllerRayInput[], interaction: Interactor, unitsPerMetre: number): void {
    const present = new Set<number>(), look = this.look;
    for (const c of controllers) {
      present.add(c.id);
      const d = this.drawnOf(c.id);
      if (!c.ray) { d.hit = false; d.beam.visible = d.cursor.visible = false; continue; }
      const pointer = interaction.rayPointer(c.id), onTarget = !!pointer?.target, beam = c.beam !== false;
      const hit = pointer?.hit ?? interaction.surfaceUnder(c.ray);
      d.hit = !!hit;
      const length = hit ? hit.distanceTo(c.ray.origin) : CONTROLLER_RAY_LOOK.length * unitsPerMetre;
      const r = CONTROLLER_RAY_LOOK.beamRadius * unitsPerMetre;
      d.beam.visible = beam;
      d.beam.position.copy(c.ray.origin).addScaledVector(c.ray.direction, length / 2);
      d.beam.quaternion.setFromUnitVectors(UP, c.ray.direction);
      d.beam.scale.set(r, length, r);
      d.beam.material.color.set(look.rayColor);
      d.beam.material.opacity = onTarget ? BEAM_OPACITY_OVER_TARGET : BEAM_OPACITY;
      d.cursor.visible = !!hit && (c.dot ?? controllerDotOn(look));
      if (d.cursor.visible && hit) {
        d.cursor.geometry = this.dotGeometries[look.dotStyle];
        d.cursor.material.color.set(look.dotColor);
        d.cursor.position.copy(hit).addScaledVector(c.ray.direction, -0.001 * unitsPerMetre);
        const tighten = (onTarget ? RING_HOVER_SCALE : 1) * (pointer?.down ? DOT_PRESSED_SCALE : 1);
        d.unitDotScale = CONTROLLER_RAY_LOOK.cursorRadius * tighten * unitsPerMetre;
        d.cursor.scale.setScalar(d.unitDotScale * look.dotScale);
      }
    }
    for (const [id, d] of [...this.drawn]) if (!present.has(id)) this.drop(id, d);
  }

  /** offsetMm: the dot's scene position from its ray; tipGapMm: the dot from its beam's tip as drawn in the headset. */
  diagnostic(input: ControllerRayInput, unitsPerMetre: number) {
    const drawn = this.drawn.get(input.id);
    return { hit: !!drawn?.hit, offsetMm: drawn?.cursor.visible && input.ray && unitsPerMetre > 0
      ? Math.round(input.ray.distanceToPoint(drawn.cursor.position) / unitsPerMetre * 1000) : null,
      tipGapMm: drawn?.cursor.visible && drawn.beam.visible && drawn.tipGap !== null ? Math.round(drawn.tipGap * 1000) : null };
  }

  /** The visible meshes for one input, not the settings that asked for them. */
  appearance(input: ControllerRayInput) {
    const d = this.drawn.get(input.id);
    if (!d || !input.ray) return null;
    return { beam: d.beam.visible, dot: d.cursor.visible, hit: d.hit,
      rayColor: d.beam.visible ? d.beam.material.color.getHexString() : '-',
      dotColor: d.cursor.visible ? d.cursor.material.color.getHexString() : '-',
      dotScale: d.cursor.visible && d.unitDotScale > 0 ? Math.round(d.cursor.scale.x / d.unitDotScale * 100) : 0,
      dotStyle: !d.cursor.visible ? '-' : d.cursor.geometry === this.dotGeometries.dot && !d.cursor.material.depthTest ? 'dot' : d.cursor.geometry === this.dotGeometries.ring ? 'ring' : 'other' };
  }

  /** The input whose ray meets a control, else the first with a ray: either hand may be the one pointing. */
  pointing<T extends ControllerRayInput>(inputs: readonly T[]): T | undefined {
    const rays = inputs.filter(i => !!i.ray);
    return rays.find(i => !!this.drawn.get(i.id)?.hit) ?? rays[0];
  }

  /** Removes every ray. */
  clearRays(): void {
    for (const [id, d] of [...this.drawn]) this.drop(id, d);
  }

  dispose(): void {
    this.clearRays();
    this.beamGeometry.dispose();
    for (const g of Object.values(this.dotGeometries)) g.dispose();
  }

  private drawnOf(id: number): Drawn {
    let d = this.drawn.get(id);
    if (!d) {
      const look = (color: string, opacity: number) => outsideCrop(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }));
      d = { hit: false, unitDotScale: 0, tipGap: null, beam: new THREE.Mesh(this.beamGeometry, look(this.look.rayColor, BEAM_OPACITY)), cursor: new THREE.Mesh(this.dotGeometries[this.look.dotStyle], look(this.look.dotColor, DOT_OPACITY)) };
      for (const m of [d.beam, d.cursor]) { m.raycast = () => {}; m.renderOrder = 1001; m.visible = false; m.name = `controller-${id}`; }
      d.cursor.material.depthTest = false;
      d.cursor.renderOrder = 1002;
      d.cursor.onBeforeRender = (renderer, _scene, camera) => {
        // Not camera.getWorldPosition: a headset eye camera has no parent, and three's WebXRManager writes the XR rig
        // into its matrixWorld; getWorldPosition rebuilds that matrix from the eye pose alone and drops the rig, so
        // the dot would be drawn through a view without it, away from the ray's tip.
        d!.cursor.lookAt(eye.setFromMatrixPosition(camera.matrixWorld));
        d!.cursor.updateMatrixWorld(true);
        clearOverlayDepth(renderer);
      };
      // Read from the matrices three drew with, so a wrong view in the draw shows here although the scene positions
      // are right. The beam (renderOrder 1001) was drawn just before with the same eye camera, so both are in that
      // eye's view space, which is in metres in a headset.
      d.cursor.onAfterRender = () => {
        d!.tipGap = d!.beam.visible ? tip.set(0, 0.5, 0).applyMatrix4(d!.beam.modelViewMatrix).distanceTo(centre.setFromMatrixPosition(d!.cursor.modelViewMatrix)) : null;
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
