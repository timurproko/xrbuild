// A free index fingertip that passes through the glass (the panel's plane, z = 0 of the hand's panel metres) toward it
// presses there, whether or not it takes a target: on a 3D display the finger meets the screen, in a headset the virtual
// panel in front of the board (Interactor.onPress).
import * as THREE from 'three';
import { KP } from '../../hands.ts';
import type { SceneHand } from '../../scene-hands.ts';

/** A fingertip's press ray starts this far behind the tip, along the finger (metres). */
const TOUCH_RAY_BACK = 0.06;

export class GlassTouches {
  /** Each hand's index fingertip last frame: how far in front of the glass (panel metres) and where (world). */
  private readonly lastTip = new Map<number, { depth: number; world: THREE.Vector3 }>();

  clear(): void { this.lastTip.clear(); }

  /**
   * Follows each hand's fingertip and returns the hands whose tip passed through the glass this frame, with a ray along
   * the finger from a little behind the tip, so what the finger passed through on its way in lies ahead of the ray.
   * A coasting hand, or one `free` refuses (it holds or just took a target), presses nothing.
   */
  update(hands: SceneHand[], unitsPerMetre: number, free: (id: number) => boolean): { handId: number; ray: THREE.Ray }[] {
    const present = new Set<number>(), touches: { handId: number; ray: THREE.Ray }[] = [];
    for (const h of hands) {
      const id = h.hand.id, depth = h.hand.keypoints[KP.INDEX_TIP]?.[2];
      present.add(id);
      if (h.hand.coasting || depth === undefined) continue;
      const last = this.lastTip.get(id);
      this.lastTip.set(id, { depth, world: h.tip.clone() });
      if (!last || last.depth <= 0 || depth > 0 || !free(id)) continue;
      // Along the finger (its last joint to the tip), else the way the tip moved.
      const joint = h.points[KP.INDEX_TIP - 1];
      const along = joint ? h.tip.clone().sub(joint) : new THREE.Vector3();
      if (along.lengthSq() < 1e-10) along.copy(h.tip).sub(last.world);
      if (along.lengthSq() < 1e-12) continue;
      along.normalize();
      touches.push({ handId: id, ray: new THREE.Ray(h.tip.clone().addScaledVector(along, -TOUCH_RAY_BACK * unitsPerMetre), along) });
    }
    for (const id of [...this.lastTip.keys()]) if (!present.has(id)) this.lastTip.delete(id);
    return touches;
  }
}
