// Contract of hands-adjustments.js, the Transform and Display editor of a Hands preset.
import type { HandsSnapshot, HandsBadge } from './hands-types.ts';

export interface HandsDisplayChoice { key: string; label: string; checked?: boolean; disabled?: boolean }

export interface HandsAdjustments {
  readonly presetReady: boolean;
  readonly dirty: boolean;
  readonly revision: string | undefined;
  readonly deliveryEpoch: number;
  readonly prefix: string;
  presetValues(): Record<string, unknown>;
  presetDefaults(): Record<string, unknown>;
  matchesPreset(values: Record<string, unknown>): boolean;
  applyPreset(values: Record<string, unknown>): Promise<void> | undefined;
  closeMenus(): void;
  refresh(next: HandsSnapshot, options?: { discard?: boolean }): void;
  markStale(): void;
  updateDelivery(text: string | null | undefined, deliveryState: string | null | undefined, revision: string | undefined, epoch: number | undefined): void;
  setSkeletonOptionsEnabled(enabled: boolean): void;
  setMeshAppearance(appearance: { color: string; brightness: number }, commitNow?: boolean): void;
  addTab(tab: { key: string; label: string; panel: HTMLElement; after?: string }): { tabId: string; setDot(dot: string | null, text?: string): void };
  setDisplay(choices: HandsDisplayChoice[], toggle: (key: string, checked: boolean) => void): void;
  dispose(): void;
}

export interface HandsAdjustmentsOptions {
  load(presetId?: string): Promise<HandsSnapshot>;
  apply(body: { presetId: string; profile: Record<string, unknown>; revision: string; registryRevision?: string }): Promise<HandsSnapshot>;
  serialize?(operation: () => Promise<HandsSnapshot>): Promise<HandsSnapshot>;
  setup?: boolean | null;
}

export function mountHandAdjustments(root: HTMLElement, options: HandsAdjustmentsOptions): HandsAdjustments;

export type { HandsBadge };
