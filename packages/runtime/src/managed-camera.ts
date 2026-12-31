import * as THREE from 'three';
import type { CameraProjection } from './launch-context.ts';
import { cameraProjectionFromBuild } from './preview-projection.ts';

export interface ManagedCameraOptions {
  position?: [number, number, number];
  target?: [number, number, number];
  near?: number;
  far?: number;
  perspectiveFov?: number;
  /** Scene height in mono 2D; omitted means match the physical panel's 3D framing. */
  orthographicHeight?: number;
}

/** One camera object whose projection can change without invalidating app-held references. */
export class ManagedCamera extends THREE.PerspectiveCamera {
  left = -3;
  right = 3;
  top = 3;
  bottom = -3;
  projectionMode: CameraProjection;

  constructor(projection: CameraProjection, options: ManagedCameraOptions = {}) {
    super(options.perspectiveFov ?? 42, 1, options.near ?? 0.05, options.far ?? 100);
    this.projectionMode = projection;
    this.setProjection(projection);
  }

  setProjection(projection: CameraProjection): void {
    this.projectionMode = projection;
    const camera = this as unknown as { isPerspectiveCamera: boolean; isOrthographicCamera?: boolean };
    camera.isPerspectiveCamera = projection === 'perspective';
    camera.isOrthographicCamera = projection === 'orthographic';
    this.updateProjectionMatrix();
  }

  override updateProjectionMatrix(): void {
    if (this.projectionMode !== 'orthographic') {
      THREE.PerspectiveCamera.prototype.updateProjectionMatrix.call(this);
      return;
    }
    const dx = (this.right - this.left) / (2 * this.zoom);
    const dy = (this.top - this.bottom) / (2 * this.zoom);
    const cx = (this.right + this.left) / 2;
    const cy = (this.top + this.bottom) / 2;
    this.projectionMatrix.makeOrthographic(cx - dx, cx + dx, cy + dy, cy - dy, this.near, this.far, this.coordinateSystem);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
}

export function createManagedCamera(projection: CameraProjection = cameraProjectionFromBuild(), options: ManagedCameraOptions = {}): ManagedCamera {
  const camera = new ManagedCamera(projection, options);
  const position = options.position ?? [0, 0, 6];
  camera.position.set(position[0], position[1], position[2]);
  if (options.target) camera.lookAt(options.target[0], options.target[1], options.target[2]);
  camera.updateMatrixWorld();
  return camera;
}
