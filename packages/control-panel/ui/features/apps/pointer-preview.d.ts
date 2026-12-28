export interface PointerPreviewState {
  models: 'off' | 'simple' | 'realistic';
  beam: boolean;
  look: { rayColor: string; rayDot: boolean; dotStyle: string; dotScale: number; dotColor: string };
}
export function createPointerPreview(canvas: HTMLCanvasElement): { show(state: PointerPreviewState): void; dispose(): void };
