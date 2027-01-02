// Contract of hands-postprocessing.js: one layer card (a skeleton layer or the hand mesh) with its load, save and retry.
import type { HandsLayerInfo, HandsBadge } from './hands-types.ts';

export interface HandsLayerListing {
  keys: string[];
  labels: Record<string, string>;
  selected: string | null | undefined;
  visible: boolean;
  cardShown: boolean;
  gripHidden: boolean;
}

export interface HandsCardReadout { id: string; label: string; value: string }

export interface HandsCardChrome {
  collapsed?: boolean;
  gripHidden?: boolean;
  dragging?: boolean;
  drop?: '' | 'before' | 'after';
  readouts?: HandsCardReadout[];
}

export interface HandsCardHost {
  swatch?(button: HTMLElement): void;
  brightness?(value: string, commit?: boolean): void;
  axes?(checked: boolean): void;
  input?(checked: boolean): void;
}

export interface HandsPostprocessingEditor {
  readonly presetReady: boolean;
  readonly dirty: boolean;
  readonly saving: boolean;
  readonly prerequisite: boolean;
  presetValues(): Record<string, unknown>;
  presetDefaults(): Record<string, unknown>;
  matchesPreset(values: Record<string, unknown>): boolean;
  applyPreset(values: Record<string, unknown>): Promise<void> | undefined;
  listing(): HandsLayerListing;
  choose(key: string): void;
  setChrome(patch: HandsCardChrome): void;
  cardRect(): DOMRect | null;
  setHost(host: HandsCardHost): void;
  setAppearance(appearance: { color?: string; brightness?: string }, force?: boolean): void;
  setSwatch(color: string): void;
  setAxes(axes: { checked?: boolean; disabled?: boolean; tooltip?: string }): void;
  setInput(input: { shown?: boolean; checked?: boolean; disabled?: boolean; tooltip?: string }): void;
  refresh(data: unknown, options?: { discard?: boolean }): void;
  reload(): void;
  dispose(): void;
}

export interface HandsPostprocessingOptions {
  load?(presetId?: string): Promise<unknown>;
  save?(body: unknown): Promise<unknown>;
  retry?(body: unknown): Promise<unknown>;
  serialize?(operation: () => Promise<unknown>): Promise<unknown>;
  onLayer?(layer: HandsLayerInfo | null, layers?: unknown): void;
  onActivity?(activity: HandsBadge | null): void;
  onState?(): void;
  onCollapse?(): void;
  swatchId?: string;
  jointAxes?: boolean;
  correction?: boolean;
  pollMs?: number;
  title?: (label: string) => string;
}

export function mountHandsPostprocessing(root: HTMLElement, options?: HandsPostprocessingOptions): HandsPostprocessingEditor;
