// What the native host injects before any page script runs (native/host/src/host_info.cpp).
// Absent in a normal browser: the SDK then falls back to emulation.

import type { NativeCursorStyle } from './cursor-style.ts';
import type { NativeRecordedInputBridge } from './recorded-input-native.ts';

export interface DisplayInfo {
  /** active panel area in metres */
  widthM: number;
  heightM: number;
  /** panel tilt (radians, leaning back from vertical) */
  tiltRad: number;
  pixelsW: number;
  pixelsH: number;
  /**
   * The window shows the whole panel (a woven 3D panel): the mouse lives on the panel, so the page draws its own
   * cursor in stereo and maps the mouse across the whole panel. Absent on older hosts and ordinary displays.
   */
  pointerSpansPanel?: boolean;
}

export interface NativeMeshReply { status: number; state: string; statusText: string; body?: ArrayBuffer }

export interface HostInfo {
  version: number;
  /** Current native presentation mode; absent on older hosts. */
  fullscreen?: boolean;
  mouseEnabled?: boolean;
  /** The app's cursor style recorded in a package's host configuration; a launch parameter (`app-cursor`) wins. */
  cursorStyle?: string;
  /** The app's cursor scale recorded in a package's host configuration; a launch parameter (`app-cursor-scale`) wins. */
  cursorScale?: number;
  /**
   * The app's version, for the app to show (a loading screen, an About line): in a package, the package version it was
   * built with; in a run from the panel, the version the app's manifest gives its Build platform. Absent when no
   * version is known, and on older hosts. Checked by `isAppVersion`.
   */
  appVersion?: string;
  /** Managed run binding; latest profile is retained on the authenticated host channel. */
  handProfileRunId?: string;
  /** Portable frozen package profile, encoded to preserve arrays through the native bridge. */
  handProfileJson?: string;
  /** Optional authenticated desktop-run mesh endpoint; absent from portable output. */
  handMeshRuntimeJson?: string;
  /** Document-authenticated native mesh transport; no URL or JS-visible credential. */
  meshRequest?(route: '/connect' | '/frame', body: string, reply: (value: NativeMeshReply) => void): void;
  meshActive?(): boolean;
  /** Document-scoped skeleton controls, independent of exact-URL mesh admission. */
  channelRequest?(route: '/channel', body: string, reply: (value: NativeMeshReply) => void): void;
  channelActive?(): boolean;
  /** Producer-pushed bounded wire batches; the native subscription never exposes a credential. */
  channelListen?(reply: (value: NativeMeshReply) => void): number;
  channelUnlisten?(subscription: number): void;
  /** Native-context-bound recorded-input callbacks; absent from ordinary browser/package admission. */
  recordedInputListen?: NativeRecordedInputBridge['recordedInputListen'];
  recordedInputSend?: NativeRecordedInputBridge['recordedInputSend'];
  /** Frozen debug configuration; absent for None and browser-only launches. */
  debugJson?: string;
  /** Page-scoped native shell bridge; the host rejects non-fullscreen close requests. */
  requestClose?(): void;
  /** The style the page shows; the host hides the system pointer over the window unless it is `system`. */
  setCursorStyle?(style: NativeCursorStyle): void;
  /** true: the page is 2 x eye.width wide, left eye in the left half (the view at start-up; see Runtime.stereo for the live value) */
  stereo: boolean;
  /** the display has a switchable session: the view can switch between 2D and 3D while the app runs (absent in older hosts) */
  switchable?: boolean;
  display: DisplayInfo;
  /** `shownWidth`: one eye's width the window shows, in page pixels (below `width` where the host squeezes each eye); absent on older hosts. */
  eye: { width: number; height: number; shownWidth?: number };
  channel: { url: string };
  /** station runtime at start (absent in older hosts); live parameters: Runtime.platform */
  platform?: { name: string; params: Record<string, unknown> };
  /** host clock in ms: the clock of every timestamp on the channel */
  hostNow(): number;
  /** Optional, bounded transport for the admitted hosted document: timing, and a wrist position in panel metres. */
  handTimelineDeadline?: number;
  handTimeline?(kind: number, id: number, related: number, detail: number, qpcMs: number, endMs: number, x?: number, y?: number, z?: number): void;
}

/** ELF-SR2 as measured on the dev rig (GetDisplaySpec); used when no host is present. */
export const DEFAULT_DISPLAY: DisplayInfo = {
  widthM: 0.596736,
  heightM: 0.335664,
  tiltRad: Math.PI / 4,
  pixelsW: 1920,
  pixelsH: 1080,
};

/** A version the host passes on: 1 to 32 letters, digits, dots, dashes and pluses (0.1.5, 2.0.0-beta.1). */
export function isAppVersion(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9A-Za-z][0-9A-Za-z.+-]{0,31}$/.test(value);
}

export function getHostInfo(): HostInfo | null {
  const g = globalThis as { __APP_HOST__?: HostInfo };
  return g.__APP_HOST__ ?? null;
}

/**
 * The app's version, for the app to show (a loading screen, an About line). Inside the native host: the host info's
 * `appVersion`, exactly as before. On any other page (a published release in a plain browser): the version publication
 * stamped into the page as `<meta name="app-version">`. Undefined when missing or not a valid `isAppVersion`.
 */
export function getAppVersion(): string | undefined {
  const host = getHostInfo();
  if (host) return isAppVersion(host.appVersion) ? host.appVersion : undefined;
  const doc = (globalThis as { document?: { querySelector?(selector: string): { getAttribute(name: string): string | null } | null } }).document;
  const stamped = doc?.querySelector?.('meta[name="app-version"]')?.getAttribute('content');
  return isAppVersion(stamped) ? stamped : undefined;
}
