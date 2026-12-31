interface Window {
  xrbTheme: { get(): 'light' | 'dark' | 'system'; set(theme: string): void };
  xrbRateTone?: string;
}

interface Document {
  prerendering?: boolean;
  xrbConsole?: unknown;
  xrbHandsSwitching?: boolean;
  xrbPanelRestarting?: boolean;
  xrbStopPanelEvents?: () => void;
}
