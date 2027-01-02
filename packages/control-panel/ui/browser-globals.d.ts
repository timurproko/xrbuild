interface Window {
  xrbTheme: { get(): 'light' | 'dark' | 'system'; set(theme: string): void };
  xrbRateTone?: (value: HTMLElement, text: string, good: number, warn: number) => void;
}

interface Document {
  prerendering?: boolean;
  xrbConsole?: {
    configure(options: { sourcePreset?: string[] }): void;
    useEvents(events: EventSource): void;
    jobs?: Map<number, import('./shared/models/plugin-rebuild.ts').RebuildJob>;
  };
  xrbHandsSwitching?: boolean;
  xrbPanelRestarting?: boolean;
  xrbStopPanelEvents?: () => void;
}
