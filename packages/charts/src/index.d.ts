export type Tone = 'good' | 'warn' | 'bad';
export interface ThemeColors { accent: string; ok: string; warn: string; err: string; muted: string; line: string; fg: string; surface: string; fontMono: string }
export const FALLBACK: Readonly<ThemeColors>;
export function themeColors(element: Element | { ownerDocument: Document | null }): ThemeColors;
export function tone(value: unknown, good?: number, warn?: number): Tone | null;

export interface GraphOptions { series?: Array<{ key: string; label?: string; color?: string }>; capacity?: number; height?: number; min?: number; max?: number; good?: number; warn?: number }
export interface Graph { element: Element; canvas: HTMLCanvasElement; update(values: number | null | Record<string, number | null | undefined>): void; history(): Record<string, Array<number | null>>; clear(): void; dispose(): void }
export function graph(element: Element, options?: GraphOptions): Graph;

export interface BarsOptions { capacity?: number; height?: number; max?: number; good?: number; warn?: number }
export interface Bars { element: Element; canvas: HTMLCanvasElement; update(value: number | null | Array<number | null>): void; history(): Array<number | null>; clear(): void; dispose(): void }
export function bars(element: Element, options?: BarsOptions): Bars;

export interface MeterOptions { label?: string; unit?: string; total?: number; good?: number; warn?: number; format?(value: number): string; /** false: the bar uses the total, the text shows the value alone (percentages) */ showTotal?: boolean }
export interface Meter { element: Element; root: HTMLElement; update(value: number | null | { value: number | null; total?: number }): void; state(): { value: number | null; total: number | null; fraction: number | null; tone: Tone | null }; dispose(): void }
export function meter(element: Element, options?: MeterOptions): Meter;
