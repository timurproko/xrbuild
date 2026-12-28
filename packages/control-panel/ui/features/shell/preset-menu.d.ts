export interface PresetView {
  presets: { id: string; name: string; [key: string]: unknown }[];
  selected?: string | null;
  [key: string]: unknown;
}

export interface PresetMenuOptions {
  load(): Promise<PresetView>;
  /** Reorder sends id, destination index and the complete ordered ids, bound to the list shown. */
  mutate(operation: string, args?: Record<string, unknown>, state?: PresetView): Promise<PresetView>;
  reset(): Promise<unknown>;
  onSelected?(view: PresetView): unknown;
  onChoose?(id: string): () => void;
  onError?(error: unknown): void;
  protectedId?: string | null;
  readOnlyIds?: Set<string>;
  customValues?: boolean;
  confirmText?(preset: unknown): string;
  confirmDelete?: boolean;
  maxName?: number;
  classPrefix?: string;
  /** Names the button and its menu; a function is read again on each redraw. */
  label?: string | (() => string);
  bound?: boolean;
  nameProblem?(name: string): string | null;
  disabledReason?(): string | null;
  waitForInitialLoad?: boolean;
  readOnRefresh?(): boolean;
  /** Changing list identity closes it and rejects previous-scope reads and actions. */
  scope?(): string | null;
}

export function mountPresetMenu(slot: HTMLElement, options: PresetMenuOptions): {
  close(): void;
  refresh(next?: PresetView | null): void;
  dispose(): void;
};
