// The small launch hook is eager; the DOM renderer and the card/chart libraries are not.
export interface DebugCameraOptions { device: string | null; mode: 'ir' | 'rgb' }
/** `hide`: the keys of the items the widget's card leaves out (such as `history` on Machine), chosen in Debug. */
export type DebugWidget = string | { id: string; topic: string; width?: 'block' | 'fill'; camera?: DebugCameraOptions; hide?: string[] };
export function validCameraOptions(value: unknown): value is DebugCameraOptions {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const camera = value as Record<string, unknown>;
  return Object.keys(camera).every(key => ['device', 'mode'].includes(key)) && (camera.mode === 'ir' || camera.mode === 'rgb') &&
    (camera.device === null || typeof camera.device === 'string' && camera.device.length > 0 && camera.device.length <= 128 && !/[\x00-\x1f\x7f]/.test(camera.device));
}
export function validDebugWidget(value: unknown): value is DebugWidget {
  const topic = (t: unknown) => typeof t === 'string' && t.length <= 64 && /^(core|app|plugin)\.[a-z0-9][a-z0-9_-]*(\.[a-z0-9][a-z0-9_-]*)*$/.test(t);
  if (typeof value === 'string') return topic(value);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const widget = value as Record<string, unknown>;
  const hide = widget.hide;
  return Object.keys(widget).every(key => ['id', 'topic', 'width', 'camera', 'hide'].includes(key)) &&
    typeof widget.id === 'string' && /^[a-z0-9][a-z0-9._-]{0,95}$/.test(widget.id) && topic(widget.topic) &&
    (widget.width === undefined || widget.width === 'block' || widget.width === 'fill') && (widget.camera === undefined || validCameraOptions(widget.camera)) &&
    (hide === undefined || Array.isArray(hide) && hide.length <= 64 && hide.every(key => typeof key === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(key)));
}
/** The most card instances one overlay shows, over all its layouts and with repeated topics counted each time. */
export const MAX_DEBUG_OVERLAY_CARDS = 64;
export interface DebugOverlayConfig {
  /** Managed-run shortcut registration without enabling or showing widgets. Not a package snapshot. */
  available?: boolean;
  shortcut: string;
  module: string;
  charts: string;
  preset: { id?: string; name?: string; cards: DebugWidget[]; camera?: DebugCameraOptions; overlay?: { position: string; align?: string; toolbar?: string; opacity: number; size: string } };
}
/** A window rectangle, CSS pixels. */
export interface OverlayBox { left: number; top: number; width: number; height: number }
export interface OverlayMount {
  rebuild(stereo: boolean): void;
  /** Whether a part the overlay shows (a widget card, the toolbar or its open list) overlaps one of `boxes`. */
  covers?(boxes: readonly OverlayBox[]): boolean;
  /** Shows another preset's cards in place: the old cards leave and the new ones arrive while the toolbar stays. */
  replace?(config: DebugOverlayConfig): Promise<void>;
  /** Draws other overlay options in place: the cards stay, only their placement, size, opacity and the toolbar's edge move. */
  setOptions?(options: DebugOverlayOptions): void;
  /** Takes the overlay off screen, settling once it has; dispose follows. */
  leave?(): Promise<void>;
  dispose(): void;
}
/** `toolbar`: the eye edge the toolbar sits at, 'top' (also when left out) or 'bottom'. */
export type DebugOverlayOptions = { position: string; align?: string; toolbar?: string; opacity: number; size: string };
const OPTION_KEYS = ['position', 'align', 'toolbar', 'opacity', 'size'] as const;
/** What the panel shares with every app it runs: the overlay options and the shortcut that shows the overlay. */
export interface DebugOverlaySharedOptions { overlay: DebugOverlayOptions; shortcut: string }
export interface DebugOverlayLiveControls { list(): Promise<{id:string;name:string}[]>; select(id:string): Promise<void>; dispose(): void }
/** How the mouse reaches the overlay's toolbar in a stereo view. */
export interface DebugOverlayPointer {
  /** The display's mouse spans the whole panel, as on a woven 3D display, which shows each eye half across it. */
  spansPanel: boolean;
  /** Where the mouse spans the panel: each pointer event over the toolbar, then null once it leaves or the toolbar goes. */
  onPointer?(event: PointerEvent | null): void;
}
export type OverlayLoader = (config: DebugOverlayConfig, channelUrl: string, stereo: boolean, onOptions?: (options: DebugOverlayOptions) => void, live?: DebugOverlayLiveControls | null, pointer?: DebugOverlayPointer | null) => Promise<OverlayMount>;

export class DebugOverlay {
  private visible = false;
  private hostVisibility = false;
  toggle(): Promise<void> { return this.config ? this.setVisible(!this.visible) : Promise.resolve(); }
  hostVisible(visible: boolean): Promise<void> { if (visible === this.hostVisibility) return Promise.resolve(); this.hostVisibility = visible; return this.toggle(); }
  handleShortcut(event: KeyboardEvent): Promise<void> | null {
    if (!this.config || this.disposed || event.repeat || event.metaKey) return null;
    const keys=this.config.shortcut.split('+'),code=keys.pop();
    if(code!==event.code||keys.includes('Ctrl')!==event.ctrlKey||keys.includes('Alt')!==event.altKey||keys.includes('Shift')!==event.shiftKey)return null;
    event.preventDefault();event.stopImmediatePropagation();return this.toggle();
  }
  private disposed = false;
  private mount: OverlayMount | null = null;
  private pending: Promise<void> | null = null;
  private stereo: boolean;
  private config: DebugOverlayConfig | null;
  private revision = 0;
  private optionsOverride: DebugOverlayOptions | null = null;
  private liveControls: DebugOverlayLiveControls | null = null;
  setLiveControls(controls: DebugOverlayLiveControls | null): void { this.liveControls = controls; }
  private readonly url: string;
  private readonly load: OverlayLoader;
  private readonly pointer: DebugOverlayPointer | null;
  constructor(config: DebugOverlayConfig | null, channelUrl: string, stereo: boolean,
    load: OverlayLoader = async (c, u, s, onOptions, live, pointer) => (await import('./debug-overlay-dom.ts')).mountOverlay(c, u, s, onOptions, live, pointer),
    pointer: DebugOverlayPointer | null = null) {
    this.config = config?.available === false ? null : config; this.url = channelUrl; this.stereo = stereo; this.load = load; this.pointer = pointer;
  }
  /** Only explicit managed app selection replaces the launch snapshot; offline config remains untouched. */
  setConfig(config: DebugOverlayConfig | null): Promise<void> {
    const previous = this.config, mount = this.mount;
    this.config = config ? structuredClone(config) : null;
    // A shown overlay of the same card library swaps presets in place, so its toolbar and the person's place in it stay.
    if (this.config && previous && this.visible && !this.disposed && mount?.replace && this.config.module === previous.module && this.config.charts === previous.charts) return mount.replace(this.withOptions(this.config));
    this.revision++; this.retire(mount); this.mount = null; this.pending = null;
    if (!config) this.visible = false;
    return this.visible ? this.setVisible(true) : Promise.resolve();
  }
  setVisible(visible: boolean): Promise<void> {
    this.visible = visible;
    if (!visible || this.disposed) { this.revision++; this.retire(this.mount); this.mount = null; this.pending = null; return Promise.resolve(); }
    if (!this.config) return Promise.resolve();
    if (this.mount || this.pending) return this.pending ?? Promise.resolve();
    const revision = this.revision, stereo = this.stereo, drawn = this.withOptions(this.config).preset.overlay;
    const pending = this.load(this.withOptions(this.config), this.url, stereo, options => { if (!this.disposed) this.optionsOverride = { ...options }; }, this.liveControls, this.pointer).then(mount => {
      if (this.disposed || !this.visible || revision !== this.revision) mount.dispose();
      else {
        this.mount = mount;
        // The mount drew itself for `stereo`; drawing it again would restart the cards it is revealing.
        if (this.stereo !== stereo) mount.rebuild(this.stereo);
        // Shared options that changed while the overlay loaded.
        const now = this.config && this.withOptions(this.config).preset.overlay;
        if (now && JSON.stringify(now) !== JSON.stringify(drawn)) mount.setOptions?.(now);
      }
    }).finally(() => { if (this.pending === pending) this.pending = null; });
    this.pending = pending;
    return pending;
  }
  /**
   * The panel's shared overlay options or shortcut changed while the app runs. Each option the panel changed replaces the
   * person's in-app toolbar choice for it; the others keep that choice. The shown cards and preset stay.
   */
  setOptions(next: DebugOverlaySharedOptions): void {
    const config = this.config;
    if (!config || this.disposed) return;
    const before: Partial<DebugOverlayOptions> = config.preset.overlay ?? {};
    const changed = OPTION_KEYS.filter(key => before[key] !== next.overlay[key]);
    this.config = { ...config, shortcut: next.shortcut, preset: { ...config.preset, overlay: { ...next.overlay } } };
    if (!changed.length) return;
    if (this.optionsOverride) {
      const override: Record<string, unknown> = { ...this.optionsOverride };
      for (const key of changed) if (next.overlay[key] === undefined) delete override[key]; else override[key] = next.overlay[key];
      this.optionsOverride = override as DebugOverlayOptions;
    }
    this.mount?.setOptions?.(this.withOptions(this.config).preset.overlay!);
  }
  private withOptions(config: DebugOverlayConfig): DebugOverlayConfig {
    return this.optionsOverride ? { ...config, preset: { ...config.preset, overlay: { ...this.optionsOverride } } } : config;
  }
  private readonly leaving = new Set<OverlayMount>();
  /** Takes a mount off screen, letting it leave first unless the overlay is gone. */
  private retire(mount: OverlayMount | null): void {
    if (!mount) return;
    if (this.disposed || !mount.leave) { mount.dispose(); return; }
    this.leaving.add(mount);
    void mount.leave().finally(() => { if (this.leaving.delete(mount)) mount.dispose(); });
  }
  setStereo(stereo: boolean): void { this.stereo = stereo; this.mount?.rebuild(stereo); }
  /** The overlay is on screen: shown and mounted. */
  get shown(): boolean { return this.visible && !!this.mount; }
  /** Whether the shown overlay draws one of its parts over one of `boxes`; false while hidden. */
  covers(boxes: readonly OverlayBox[]): boolean { return this.visible && !!this.mount?.covers?.(boxes); }
  dispose(): void {
    this.disposed = true; this.liveControls?.dispose(); void this.setVisible(false);
    for (const mount of this.leaving) mount.dispose();
    this.leaving.clear();
  }
}

/**
 * How large the overlay draws: its Size choice times the output's height in window pixels over 1080, so it covers the
 * same share of a 4K output (2x) as of a 1080p one. The host draws pages at device scale 1, so a 4K panel's page is
 * 2160 pixels high. Outputs below 1080 keep the 1080 size: shrinking with a small window would make its text unreadable.
 */
export function overlayScale(size: string, outputHeight: number): number {
  return (size === 'small' ? .75 : size === 'large' ? 1.25 : 1) * Math.max(1, outputHeight / 1080);
}

/** A stable block grid must not stretch a sparse preset to fill the display. */
export function overlayColumns(eyeWidth: number, scale = 1, position = 'top'): number {
  if (position === 'left' || position === 'right') return 1;
  return Math.max(1, Math.min(4, Math.floor(Math.max(0, eyeWidth) / (300 * scale))));
}

/** Full-page eye regions: identical eye-local coordinates produce screen-depth stereo. */
export function overlayEyes(stereo: boolean): { left: string; width: string }[] {
  return stereo ? [{ left: '0%', width: '50%' }, { left: '50%', width: '50%' }] : [{ left: '0%', width: '100%' }];
}
