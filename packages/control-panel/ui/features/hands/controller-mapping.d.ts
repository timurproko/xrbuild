export type Hand = 'left' | 'right';
export type ControllerBindings = Record<string, unknown>;
type Api = (method: string, route: string, body?: unknown) => Promise<unknown>;

/** Reads the controller schemas once; later calls share the read unless `force` asks again. */
export function loadControllerMappings(api: Api, force?: boolean): Promise<unknown>;

/** Draws an app's controller map into `island`, one block per hand in `hands`; returns its unmount. */
export function mountControllerIsland(island: HTMLElement, app: { id: string; manifest: Record<string, unknown> }, options: {
  hands: Hand[];
  api: Api;
  edit(change: (current: ControllerBindings | null) => ControllerBindings): unknown;
  saved?(): ControllerBindings | null;
  report?(error: unknown): void;
  running?: boolean;
  heading?: boolean;
}): () => void;
