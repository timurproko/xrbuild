// The small launch hook is eager; the DOM renderer and the card/chart libraries are not.
export interface DebugOverlayConfig {
  shortcut: string;
  module: string;
  charts: string;
  preset: { id?: string; name?: string; cards: string[]; overlay?: { position: string; opacity: number; size: string } };
}
export interface OverlayMount { rebuild(stereo: boolean): void; dispose(): void }
export type OverlayLoader = (config: DebugOverlayConfig, channelUrl: string, stereo: boolean) => Promise<OverlayMount>;

export class DebugOverlay {
  private visible = false;
  private disposed = false;
  private mount: OverlayMount | null = null;
  private pending: Promise<void> | null = null;
  private stereo: boolean;
  private readonly config: DebugOverlayConfig;
  private readonly url: string;
  private readonly load: OverlayLoader;
  constructor(config: DebugOverlayConfig, channelUrl: string, stereo: boolean,
    load: OverlayLoader = async (c, u, s) => (await import('./debug-overlay-dom.ts')).mountOverlay(c, u, s)) {
    this.config = config; this.url = channelUrl; this.stereo = stereo; this.load = load;
  }
  setVisible(visible: boolean): Promise<void> {
    this.visible = visible;
    if (!visible || this.disposed) { this.mount?.dispose(); this.mount = null; return Promise.resolve(); }
    if (this.mount || this.pending) return this.pending ?? Promise.resolve();
    this.pending = this.load(this.config, this.url, this.stereo).then(mount => {
      if (this.disposed || !this.visible) mount.dispose();
      else { this.mount = mount; mount.rebuild(this.stereo); }
    }).finally(() => { this.pending = null; });
    return this.pending;
  }
  setStereo(stereo: boolean): void { this.stereo = stereo; this.mount?.rebuild(stereo); }
  dispose(): void { this.disposed = true; void this.setVisible(false); }
}

/** Full-page eye regions: identical eye-local coordinates produce screen-depth stereo. */
export function overlayEyes(stereo: boolean): { left: string; width: string }[] {
  return stereo ? [{ left: '0%', width: '50%' }, { left: '50%', width: '50%' }] : [{ left: '0%', width: '100%' }];
}
