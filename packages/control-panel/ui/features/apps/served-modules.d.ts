// Modules the panel serves by URL rather than from this folder: the runtime's controller rays and models.
declare module '/sdk/xr-controller-rays*' {
  import type { Group } from 'three';
  export class ControllerRays extends Group {
    setLook(look: object): void;
    update(rays: unknown[], interaction: unknown, frame: number): void;
    dispose(): void;
  }
}
declare module '/sdk/xr-controller-models*' {
  import type { Group, Matrix4 } from 'three';
  export class ControllerModels extends Group {
    constructor(options: object);
    setEnabled(on: boolean): void;
    update(controllers: unknown[], origin: Matrix4, hands: boolean): void;
    dispose(): void;
  }
}
