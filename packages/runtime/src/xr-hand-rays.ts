// Far pointing with tracked hands in a headset session (the headset's hand ray or a hand's dot, both off by default): each
// hand's target ray is a ray pointer of source `hand-ray`, and a pinch presses, drags and releases what it points at. Direct
// touch always wins: the ray switches off while the hand is near a control or touches one, and comes back only after
// the hand has stayed farther away for a moment.
import * as THREE from 'three';
import type { Interactor } from './interaction/core/interactor.ts';
import type { TargetKind } from './interaction/core/targets.ts';
import type { SceneHand } from './scene-hands.ts';
import type { ControllerRayInput } from './xr-controller-rays.ts';

/**
 * When a hand's ray gives way to touch, in metres and seconds. `nearM` is twice the touch reach (hover and engage at
 * 0.05 m), so the ray is gone before a hand can hover a control; the gap to `farM` and `resumeS` stop flicker.
 */
export const HAND_RAY = { nearM: 0.10, farM: 0.13, resumeS: 0.15 } as const;
/** What a hand's ray may press: buttons, switches, segments and slider or dial handles. Grab and volume stay touch-only. */
export const HAND_RAY_KINDS: readonly TargetKind[] = ['poke', 'pinch'];

/** A hand's target ray this frame (world coordinates); null without a pose. */
export interface HandRayInput {
  handId: number;
  ray: THREE.Ray | null;
}

interface HandRay {
  pointerId: number;
  /** the ray is on: it hovers, and a new pinch presses */
  on: boolean;
  /** since when (ms) the hand has been far enough for the ray to come back */
  farSince: number | null;
  /** the hand's pinch last frame, for the press edge */
  pinching: boolean;
  /** the ray of the last frame: a press uses it, before the closing fingers shifted the ray */
  previous: THREE.Ray | null;
  /** while the ray holds: since when (ms) the pinch has read open, for the release grace */
  openSince: number | null;
}

export class HandRays {
  private readonly rays = new Map<number, HandRay>();
  private readonly interaction: Interactor;
  private readonly allocate: () => number;
  private readonly now: () => number;

  /** `allocate` gives a new ray pointer id (the controllers' range, so ids never collide). */
  constructor(interaction: Interactor, allocate: () => number, now: () => number = () => performance.now()) {
    this.interaction = interaction;
    this.allocate = allocate;
    this.now = now;
  }

  /** The ray pointer id of a hand's ray, or null while the hand has none. */
  pointerOf(handId: number): number | null {
    return this.rays.get(handId)?.pointerId ?? null;
  }

  /** Whether a hand's ray is on (hovering, or holding a target). */
  isOn(handId: number): boolean {
    return this.rays.get(handId)?.on ?? false;
  }

  /**
   * One frame, before the Interactor's update: `inputs` are the hands' target rays and `hands` the current scene hands.
   * Feeds each pointing hand's ray pointer and returns the rays to draw (null for a ray that is off).
   */
  update(inputs: readonly HandRayInput[], hands: readonly SceneHand[]): ControllerRayInput[] {
    const now = this.now();
    const byId = new Map<number, SceneHand>();
    for (const h of hands) byId.set(h.hand.id, h);
    const drawn: ControllerRayInput[] = [];
    const present = new Set<number>();
    for (const input of inputs) {
      const hand = byId.get(input.handId);
      if (!hand || !input.ray) continue;
      present.add(input.handId);
      const r = this.rayOf(input.handId);
      if (hand.hand.coasting) {
        // No new hand data: hold on as the Interactor does, without moving or pressing.
        drawn.push({ id: r.pointerId, ray: r.on ? input.ray : null });
        continue;
      }
      this.step(r, input.handId, hand, input.ray, now);
      drawn.push({ id: r.pointerId, ray: r.on ? input.ray : null });
    }
    for (const id of [...this.rays.keys()]) if (!present.has(id)) this.leave(id);
    return drawn;
  }

  /** Every hand's ray leaves: holds end as `lost`. */
  reset(): void {
    for (const id of [...this.rays.keys()]) this.leave(id);
  }

  private step(r: HandRay, handId: number, hand: SceneHand, ray: THREE.Ray, now: number): void {
    const i = this.interaction;
    const pinching = hand.hand.pinching;
    const edge = pinching && !r.pinching;
    r.pinching = pinching;
    if (i.captured(r.pointerId)) {
      // The ray holds a target: it stays on until the pinch opens (after the touch pinch's release grace), whatever
      // the hand comes near, and the hand takes nothing by touch meanwhile.
      i.rayMove(r.pointerId, ray, 'hand-ray');
      if (pinching) r.openSince = null;
      else {
        r.openSince ??= now;
        if (now - r.openSince >= i.tuning.pinchReleaseGrace * 1000) { i.rayUp(r.pointerId); r.openSince = null; }
      }
      r.previous = ray.clone();
      i.pauseDirect(handId, !!i.captured(r.pointerId));
      return;
    }
    r.openSince = null;
    i.pauseDirect(handId, false);
    const touching = i.captured(handId) !== null || i.handHovers(handId);
    const near = touching ? 0 : i.directDistance(hand, HAND_RAY.farM + 0.01);
    if (r.on) {
      if (touching || near <= HAND_RAY.nearM) { r.on = false; r.farSince = null; i.rayLeave(r.pointerId); }
    } else if (!touching && near > HAND_RAY.farM) {
      r.farSince ??= now;
      if (now - r.farSince >= HAND_RAY.resumeS * 1000) r.on = true;
    } else r.farSince = null;
    if (r.on) {
      // Only a pinch that starts with the ray on presses through it.
      if (edge) i.rayDown(r.pointerId, r.previous ?? ray, { kinds: HAND_RAY_KINDS }, 'hand-ray');
      i.rayMove(r.pointerId, ray, 'hand-ray');
      if (i.captured(r.pointerId)) i.pauseDirect(handId, true);
    }
    r.previous = ray.clone();
  }

  private rayOf(handId: number): HandRay {
    let r = this.rays.get(handId);
    if (!r) {
      r = { pointerId: this.allocate(), on: false, farSince: null, pinching: false, previous: null, openSince: null };
      this.rays.set(handId, r);
    }
    return r;
  }

  private leave(handId: number): void {
    const r = this.rays.get(handId);
    if (!r) return;
    this.interaction.rayLeave(r.pointerId);
    this.interaction.pauseDirect(handId, false);
    this.rays.delete(handId);
  }
}
