// Types for header-rates.js. The React dock is header-rate-dock.tsx, so this name resolves to these declarations.
export const IDLE_RATE: string;
export function headerRateText(value: unknown): string;
export function headerRateTone(value: HTMLElement, text: string, good: number, warn: number): void;
export function mountHeaderRates(dock: HTMLElement, options?: {
  hands?: boolean;
  valueIds?: Partial<Record<'page' | 'hands', string>>;
  tooltips?: Partial<Record<'page' | 'hands', string>>;
}): { page: Element | null; hands: Element | null };
