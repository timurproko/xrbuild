export function installFullscreenScreenMenu(button: HTMLElement, options: {
  enter(screen?: unknown): unknown;
  signal: AbortSignal;
  /** The menu's item that keeps the side panel in fullscreen; empty draws none. */
  keepPanel?: string;
  autoFullscreen?: unknown;
}): { target: unknown; readonly keepPanel: boolean };
