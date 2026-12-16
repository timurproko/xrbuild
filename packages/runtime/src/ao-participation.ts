import type { Object3D } from 'three';

/** Exclude an object and its descendants from the runtime's opaque ambient occlusion, without changing draw order or layers. */
export function excludeFromAmbientOcclusion<T extends Object3D>(object: T): T {
  object.userData.ambientOcclusion = false;
  return object;
}
