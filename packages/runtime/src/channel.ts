// Client side of the host channel: one loopback WebSocket carrying eye poses,
// hand frames, input status, the view and the station's parameters. Freshness over completeness: only the newest
// message of each type is kept, older ones are simply replaced.
// Debug topics: the page publishes declarations and data and learns which topics some client watches.
import {
  DEBUG_MAX_PAYLOAD_BYTES,
  DEBUG_MAX_TOPICS,
  decodeDebug,
  decodeMessage,
  encodeDebugControl,
  encodePageFrame,
  encodeSetView,
  HEADER_BYTES,
  MSG_DEBUG,
  MSG_DEBUG_OVERLAY,
  MSG_PAUSE,
  MSG_DISPLAY,
  type DebugOverlayMessage,
  type DisplayMessage,
  MSG_EYES,
  MSG_HANDS,
  MSG_PLATFORM,
  MSG_PROJECTION,
  MSG_STATUS,
  MSG_VIEW,
  validDebugData,
  validDeclaration,
  validTopic,
  type DebugData,
  type DebugDeclaration,
  type DebugMessage,
  type EyesMessage,
  type HandsMessage,
  type PagePerformance,
  type PlatformMessage,
  type ProjectionMessage,
  type StatusMessage,
  type ViewMessage,
} from './protocol.ts';
import { MSG_HAND_PROFILE, MSG_ACK_HAND_PROFILE, decodeProfileControl, encodeProfileControl, type HandProfileAck } from './hand-profile-control.ts';
import type { HostInfo } from './host.ts';
import { NativeChannel } from './native-channel.ts';

/** The subset of WebSocket the channel uses (lets tests pass a fake). */
export interface SocketLike {
  binaryType: string;
  readyState: number;
  onopen: ((ev?: unknown) => void) | null;
  onclose: ((ev?: unknown) => void) | null;
  onerror: ((ev?: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  send(data: ArrayBuffer): void;
  close(): void;
}

export interface ChannelOptions {
  createSocket?: (url: string) => SocketLike;
  /** page clock, default performance.now */
  pageNow?: () => number;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
}

type Listener<T> = (msg: T) => void;

const OPEN = 1;
const RECONNECT_MIN_MS = 250;
const RECONNECT_MAX_MS = 4000;

export class HostChannel {
  eyes: EyesMessage | null = null;
  hands: HandsMessage | null = null;
  status: StatusMessage | null = null;
  /** the host's current view (2D or 3D); null until the host said */
  view: ViewMessage | null = null;
  /** the station's parameters; null until the host sent them */
  platform: PlatformMessage | null = null;
  /** managed mono camera projection; null until the host sent it */
  projection: ProjectionMessage | null = null;
  /** the host's newest display timing; null from a host that does not measure it */
  display: DisplayMessage | null = null;
  connected = false;
  /** messages received per type since start, for diagnostics */
  readonly counts = { eyes: 0, hands: 0, status: 0, view: 0, platform: 0, projection: 0, display: 0, debug: 0 };
  /** debug topics some client watches (the host's `watched` state); empty while disconnected */
  debugWatched: ReadonlySet<string> = new Set<string>();

  private overlayListeners = new Set<Listener<DebugOverlayMessage>>();
  onDebugOverlay(fn: Listener<DebugOverlayMessage>): () => void { this.overlayListeners.add(fn); return () => this.overlayListeners.delete(fn); }

  private profileListeners = new Set<Listener<unknown>>();
  onHandProfile(fn: Listener<unknown>): () => void { this.profileListeners.add(fn); return () => this.profileListeners.delete(fn); }
  ackHandProfile(ack: HandProfileAck): void { if (this.socket?.readyState === OPEN) this.socket.send(encodeProfileControl(MSG_ACK_HAND_PROFILE, ack)); }

  private socket: SocketLike | null = null;
  private closed = false;
  private retryMs = RECONNECT_MIN_MS;
  private retryHandle: unknown = null;
  private readonly listeners = {
    eyes: new Set<Listener<EyesMessage>>(), hands: new Set<Listener<HandsMessage>>(), status: new Set<Listener<StatusMessage>>(), view: new Set<Listener<ViewMessage>>(),
    platform: new Set<Listener<PlatformMessage>>(), projection: new Set<Listener<ProjectionMessage>>(), display: new Set<Listener<DisplayMessage>>(),
  };
  private readonly debugListeners = new Set<Listener<DebugMessage>>();
  private readonly debugWatchedListeners = new Set<Listener<ReadonlySet<string>>>();
  /** this page's declarations, re-sent on every (re)connect: a restarted host has lost them */
  private readonly debugDeclarations = new Map<string, DebugDeclaration>();
  private debugWatchList: string[] = [];
  private readonly createSocket: (url: string) => SocketLike;
  private readonly pageNow: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (h: unknown) => void;

  private readonly host: HostInfo;

  constructor(host: HostInfo, options: ChannelOptions = {}) {
    this.host = host;
    this.createSocket = options.createSocket ?? (host.channelRequest && (host.channelActive || host.meshActive)
      ? () => new NativeChannel(host)
      : (url) => new WebSocket(url) as unknown as SocketLike);
    this.pageNow = options.pageNow ?? (() => performance.now());
    this.setTimer = options.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = options.clearTimeout ?? ((h) => clearTimeout(h as number));
    this.connect();
  }

  onEyes(fn: Listener<EyesMessage>): () => void { this.listeners.eyes.add(fn); return () => this.listeners.eyes.delete(fn); }
  onHands(fn: Listener<HandsMessage>): () => void { this.listeners.hands.add(fn); return () => this.listeners.hands.delete(fn); }
  onPlatform(fn: Listener<PlatformMessage>): () => void { this.listeners.platform.add(fn); return () => this.listeners.platform.delete(fn); }
  onStatus(fn: Listener<StatusMessage>): () => void { this.listeners.status.add(fn); return () => this.listeners.status.delete(fn); }
  onView(fn: Listener<ViewMessage>): () => void { this.listeners.view.add(fn); return () => this.listeners.view.delete(fn); }
  /** The panel's pause: true while the page should hold its frame loop. */
  paused = false;
  private readonly pauseListeners = new Set<(paused: boolean) => void>();
  onPause(fn: (paused: boolean) => void): () => void { this.pauseListeners.add(fn); return () => this.pauseListeners.delete(fn); }
  onProjection(fn: Listener<ProjectionMessage>): () => void { this.listeners.projection.add(fn); return () => this.listeners.projection.delete(fn); }
  onDisplay(fn: Listener<DisplayMessage>): () => void { this.listeners.display.add(fn); return () => this.listeners.display.delete(fn); }

  /** Every debug message from the host: declarations, data of watched topics and the watched state. */
  onDebug(fn: Listener<DebugMessage>): () => void { this.debugListeners.add(fn); return () => this.debugListeners.delete(fn); }
  /** Called with the watched topics whenever they change (also with an empty set on disconnect). */
  onDebugWatched(fn: Listener<ReadonlySet<string>>): () => void { this.debugWatchedListeners.add(fn); return () => this.debugWatchedListeners.delete(fn); }

  /**
   * Publishes a debug declaration or data. A declaration is kept and re-sent on every (re)connect, so declaring while
   * disconnected is fine. Returns false (nothing sent) when not connected, the op is invalid or its payload exceeds
   * the cap.
   */
  sendDebug(op: DebugDeclaration | DebugData): boolean {
    if (op.topic.startsWith('plugin.') || new TextEncoder().encode(JSON.stringify(op)).length > DEBUG_MAX_PAYLOAD_BYTES) return false;
    if (op.op === 'declare') {
      if (!validDeclaration(op)) return false;
      this.debugDeclarations.set(op.topic, op);
    } else if (!validDebugData(op)) return false;
    return this.sendDebugControl(op);
  }

  /** Replaces this client's watch list (invalid names are dropped, at most 64); kept and re-sent on reconnect. */
  watchDebug(topics: Iterable<string>): boolean {
    this.debugWatchList = [...new Set([...topics].filter(validTopic))].slice(0, DEBUG_MAX_TOPICS);
    return this.sendDebugControl({ op: 'watch', topics: this.debugWatchList });
  }

  private sendDebugControl(op: Parameters<typeof encodeDebugControl>[1]): boolean {
    if (!this.socket || this.socket.readyState !== OPEN) return false;
    const b = encodeDebugControl(this.host.hostNow(), op);
    if (b.byteLength - HEADER_BYTES > DEBUG_MAX_PAYLOAD_BYTES) return false;
    this.socket.send(b);
    return true;
  }

  private setDebugWatched(topics: string[]): void {
    const next = new Set(topics);
    const prev = this.debugWatched;
    if (next.size === prev.size && [...next].every((t) => prev.has(t))) return;
    this.debugWatched = next;
    for (const fn of this.debugWatchedListeners) fn(next);
  }

  /** Converts a host timestamp (channel clock) to the page clock (performance.now). */
  hostToPage(hostTimeMs: number): number {
    return hostTimeMs - (this.host.hostNow() - this.pageNow());
  }

  /** Page heartbeat: reports the page's performance to the host and lets it notice a hung page. */
  sendHeartbeat(perf: PagePerformance): void {
    if (!this.socket || this.socket.readyState !== OPEN) return;
    this.socket.send(encodePageFrame(this.host.hostNow(), this.pageNow(), perf));
  }

  /** Asks the host for 3D (side by side) or 2D (mono); the host answers with a view message. */
  sendSetView(stereo: boolean): boolean {
    if (!this.socket || this.socket.readyState !== OPEN) return false;
    this.socket.send(encodeSetView(this.host.hostNow(), stereo));
    return true;
  }

  close(): void {
    this.closed = true;
    if (this.retryHandle) this.clearTimer(this.retryHandle);
    this.socket?.close();
    this.socket = null;
    this.connected = false;
    this.setDebugWatched([]);
  }

  private connect(): void {
    if (this.closed) return;
    const s = this.createSocket(this.host.channel.url);
    this.socket = s;
    s.binaryType = 'arraybuffer';
    s.onopen = () => {
      this.connected = true;
      this.retryMs = RECONNECT_MIN_MS;
      for (const d of this.debugDeclarations.values()) this.sendDebugControl(d);
      if (this.debugWatchList.length) this.sendDebugControl({ op: 'watch', topics: this.debugWatchList });
    };
    s.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) this.handle(ev.data);
    };
    s.onerror = () => {};
    s.onclose = () => {
      this.connected = false;
      if (this.socket !== s || this.closed) return;
      this.setDebugWatched([]);
      this.socket = null;
      this.retryHandle = this.setTimer(() => this.connect(), this.retryMs);
      this.retryMs = Math.min(this.retryMs * 2, RECONNECT_MAX_MS);
    };
  }

  private handle(data: ArrayBuffer): void {
    const profile = decodeProfileControl(data, MSG_HAND_PROFILE);
    if (profile) { for (const fn of this.profileListeners) fn(profile); return; }
    if (data.byteLength >= HEADER_BYTES && new DataView(data).getUint8(0) === MSG_DEBUG) {
      const debug = decodeDebug(data);
      if (!debug) return;
      this.counts.debug++;
      if (debug.op === 'watched') this.setDebugWatched(debug.topics);
      for (const fn of this.debugListeners) fn(debug);
      return;
    }
    const msg = decodeMessage(data);
    if (!msg) return;
    if (msg.type === MSG_DEBUG_OVERLAY) {
      for (const fn of this.overlayListeners) fn(msg as DebugOverlayMessage);
    } else if (msg.type === MSG_PAUSE) {
      this.paused = (msg as { paused: boolean }).paused;
      for (const fn of this.pauseListeners) fn(this.paused);
    } else if (msg.type === MSG_EYES) {
      this.eyes = msg as EyesMessage;
      this.counts.eyes++;
      for (const fn of this.listeners.eyes) fn(this.eyes);
    } else if (msg.type === MSG_HANDS) {
      this.hands = msg as HandsMessage;
      this.counts.hands++;
      for (const fn of this.listeners.hands) fn(this.hands);
    } else if (msg.type === MSG_STATUS) {
      this.status = msg as StatusMessage;
      this.counts.status++;
      for (const fn of this.listeners.status) fn(this.status);
    } else if (msg.type === MSG_VIEW) {
      this.view = msg as ViewMessage;
      this.counts.view++;
      for (const fn of this.listeners.view) fn(this.view);
    } else if (msg.type === MSG_PLATFORM) {
      this.platform = msg as PlatformMessage;
      this.counts.platform++;
      for (const fn of this.listeners.platform) fn(this.platform);
    } else if (msg.type === MSG_PROJECTION) {
      this.projection = msg as ProjectionMessage;
      this.counts.projection++;
      for (const fn of this.listeners.projection) fn(this.projection);
    } else if (msg.type === MSG_DISPLAY) {
      this.display = msg as DisplayMessage;
      this.counts.display++;
      for (const fn of this.listeners.display) fn(this.display);
    }
  }
}
