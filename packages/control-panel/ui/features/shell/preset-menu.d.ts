export interface PresetView {
  presets: { id: string; name: string; [key: string]: unknown }[];
  selected?: string | null;
  [key: string]: unknown;
}

export interface PresetMenuOptions {
  load(): Promise<PresetView>;
  /** The change asked for, such as save, rename, delete, reorder or select; `args` names the preset (id, name, index). */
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
}

export function mountPresetMenu(slot: HTMLElement, options: PresetMenuOptions): {
  close(): void;
  refresh(next?: PresetView): void;
  dispose(): void;
};
