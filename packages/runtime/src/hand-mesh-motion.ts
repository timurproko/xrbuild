import { Matrix4, Vector3 } from 'three';
import type { MeshPose } from './hand-mesh-protocol.ts';

import { MESH_RETENTION_POLICY } from './hand-mesh-retention.ts';
/** Hard articulation ceiling after removing wrist motion, not a fit-quality score. */
export const MESH_MAX_RESIDUAL_M = MESH_RETENTION_POLICY.maxResidualM;
function wristFrame(pose: MeshPose): Matrix4 | null {
  if (pose.keypoints.length !== 21 || pose.keypoints.some(p => p.length !== 3 || p.some(n => !Number.isFinite(n)))) return null;
  // Unknown evidence remains unknown; explicitly unsupported anchor joints cannot orient skin safely.
  if ([0, 5, 9, 17].some(i => pose.observations?.supported[i] === false)) return null;
  const wrist = new Vector3(...pose.keypoints[0]);
  const x = new Vector3(...pose.keypoints[5]).sub(new Vector3(...pose.keypoints[17]));
  const y = new Vector3(...pose.keypoints[9]).sub(wrist);
  if (x.lengthSq() < 1e-8 || y.lengthSq() < 1e-8) return null;
  x.normalize(); y.normalize();
  const z = new Vector3().crossVectors(x, y);
  if (z.lengthSq() < .01) return null; // near-collinear palm, no stable orientation
  z.normalize(); y.crossVectors(z, x).normalize();
  return new Matrix4().makeBasis(x, y, z).setPosition(wrist);
}
/**
 * Drawing lifetime is the sampled skeleton lifetime, not fit freshness. If its palm temporarily
 * lacks reliable orientation, hold the last valid rotation but still translate to the current wrist.
 * Always derive placement from immutable source coordinates, never from accumulated vertex edits.
 */
export function retainedMeshMotion(source: MeshPose, current: MeshPose, previous?: number[]): { transform: number[]; residualM?: number; anchorHeld: boolean } | null {
  const motion = meshMotion(source, current);
  if (motion) return { ...motion, anchorHeld: false };
  if (source.id !== current.id || source.handedness !== current.handedness || current.handedness === 'unknown'
    || !wristFrame(source) || current.keypoints.length !== 21 || current.keypoints.some(p => p.length !== 3 || p.some(n => !Number.isFinite(n)))) return null;
  const delta = previous ? new Matrix4().fromArray(previous) : new Matrix4();
  delta.setPosition(0, 0, 0);
  const offset = new Vector3(...source.keypoints[0]).applyMatrix4(delta);
  delta.setPosition(new Vector3(...current.keypoints[0]).sub(offset));
  return { transform: delta.elements, anchorHeld: true };
}

/** Preserve the current world palm orientation when a newer fit changes the geometry's source frame. */
export function rebaseRetainedMeshTransform(previousSource: MeshPose, nextSource: MeshPose, previousTransform?: number[]): number[] | undefined {
  if (!previousTransform) return undefined; // No rendered orientation has been established yet.
  const nextToPrevious = meshMotion(nextSource, previousSource);
  if (!nextToPrevious) return undefined;
  return new Matrix4().fromArray(previousTransform).multiply(new Matrix4().fromArray(nextToPrevious.transform)).elements;
}

/** Pure source-to-current transform. Always operate on original geometry, never the previous render. */
export function meshMotion(source: MeshPose, current: MeshPose): { transform: number[]; residualM: number } | null {
  if (source.id !== current.id || source.handedness !== current.handedness || current.handedness === 'unknown') return null;
  const before = wristFrame(source), after = wristFrame(current);
  if (!before || !after) return null;
  const delta = after.multiply(before.invert()), point = new Vector3();
  let residualM = 0;
  for (let i = 0; i < 21; i++) {
    point.set(...source.keypoints[i]).applyMatrix4(delta);
    residualM = Math.max(residualM, Math.hypot(point.x - current.keypoints[i][0], point.y - current.keypoints[i][1], point.z - current.keypoints[i][2]));
  }
  return { transform: delta.elements, residualM };
}
