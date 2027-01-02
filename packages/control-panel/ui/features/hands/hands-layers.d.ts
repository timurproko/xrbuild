// Contract of hands-layers.js: the Layers tab, which mounts the skeleton cards (Smoothing, Constraints) and the mesh card.
import type { HandsPostprocessingEditor, HandsPostprocessingOptions } from './hands-postprocessing.js';

export interface HandsLayersOptions {
  correction?: HandsPostprocessingOptions;
  mesh?: HandsPostprocessingOptions;
  onNeedsSetup?(needs: boolean): void;
  jointAxes?: boolean;
}

export interface HandsLayers {
  correction: HandsPostprocessingEditor;
  constraints: HandsPostprocessingEditor;
  mesh: HandsPostprocessingEditor;
  correctionRoot: HTMLElement | null;
  constraintsRoot: HTMLElement | null;
  meshRoot: HTMLElement | null;
  needsSetup(): boolean;
  dispose(): void;
}

export function mountHandLayers(container: HTMLElement, options?: HandsLayersOptions): HandsLayers;
