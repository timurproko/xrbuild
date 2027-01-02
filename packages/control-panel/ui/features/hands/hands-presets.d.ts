/** Puts the Hands presets menu in the tab strip `tabs`. */
export function mountHandsPresets(tabs: HTMLElement, options?: {
  storage?: Storage;
  api?(method?: string, suffix?: string, body?: unknown): Promise<unknown>;
  onSelected?(): void;
  beforeChange?(): Promise<unknown>;
  onSwitch?(id: string): () => void;
  canImport?(): Promise<boolean>;
  reset?(): Promise<unknown>;
}): { refresh(): void; setRuntime(context: unknown): void; dispose(): void };
