export const DEBUG_IDLE_TEXT: string;
export interface ConsoleDebug {
  loaded: boolean;
  load(): Promise<void>;
  ensure(): Promise<void>;
  render(): void;
  setRun(run: unknown): void;
  settingsChanged(projectId?: string | null): void;
  pluginsChanged(): void;
  [member: string]: unknown;
}
export function composeLayouts(layouts: unknown): unknown;
export function createConsoleDebug(options: { origin: string; elements: Record<string, Element | null> }): ConsoleDebug;
