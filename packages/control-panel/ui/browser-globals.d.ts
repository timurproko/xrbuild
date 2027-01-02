interface Window {
  xrbTheme: { get(): 'light' | 'dark' | 'system'; set(theme: string): void };
  xrbRateTone?: (value: HTMLElement, text: string, good: number, warn: number) => void;
}

interface Document {
  prerendering?: boolean;
  xrbConsole?: unknown;
  xrbHandsSwitching?: boolean;
  xrbPanelRestarting?: boolean;
  xrbStopPanelEvents?: () => void;
}
