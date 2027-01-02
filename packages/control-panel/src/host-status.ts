// The status reader: the shapes the host reports and the parsers for them.
import { randomBytes } from 'node:crypto';
import type { ScreenshotPlatform } from './screenshots.ts';
import { HttpError } from './http.ts';
import { monitorUnavailable } from './run-local-bindings.ts';
import type { RawSource } from './raw-hand-publications.ts';
import type { DeliveredRoute } from './delivered-app-input.ts';
import { type ManagedNativeInputOptions } from './recorded-input-native.ts';
import { type TimelineStatus } from './hand-timeline.ts';
import { type AppSettingValues, type CursorStyle } from '@app/runtime';

export type RunMode = 'built' | 'dev';

export interface HostStatusLine {
  uptimeS: number;
  /** the display has a switchable session: the view can switch between 2D and 3D while the app runs (older hosts: absent) */
  session?: boolean;
  /** the page is side by side and shown in 3D */
  stereo?: boolean;
  /** A managed host that takes the video start and stop commands reports true (older hosts: absent). */
  videoCapture?: boolean;
  /** Why a host that takes video commands cannot record: the libraries it needs are missing. */
  videoOff?: string;
  /** A managed host reports this pair only when it can accept a live override. */
  frameGovernor?: boolean;
  pageFpsCap?: number;
  /** Reported with frameGovernor by a host that takes live stepper values (older hosts: absent). */
  frameGovernorMinFps?: number;
  frameGovernorTargetHz?: number;
  frameGovernorStepFps?: number;
  /** The Debug overlay shortcut a managed host listens for, reported when it can take a new one while it runs (older hosts: absent). */
  debugShortcut?: string;
  pageFps: number | null;
  frameMs: number | null;
  latencyMs: number | null;
  eyeW: number | null;
  eyeH: number | null;
  pageAgeMs: number | null;
  handsHz: number;
  handState: string;
  /** The latest "[hands] <provider>: <text>" log line; the host's status line carries no text of its own. */
  handText?: string;
  hands: number;
  clients: number;
}

export interface ForeignHost {
  pid: number;
  exe: string;
}

export interface RunState {
  /** The platform the run's screenshots belong to; set when the run starts. */
  platform?: ScreenshotPlatform;
  headset?: import('./headset-startup.ts').HeadsetReadiness;
  headsetLaunchError?: string;
  handTimeline?: TimelineStatus;
  capture?: { epoch: string; enabledKinds: string[]; changedAtMs: number; pauseKnown?: boolean };
  projectId: string | null;
  /** Display name captured at launch, used to group the app's debug topics. */
  projectName?: string;
  /** The Debug layouts this run was started with, in their order; empty without an overlay. */
  debugLayoutIds?: string[];
  /** Launch preset for a native hand provider; absent for previews and runs without native Hands. */
  handPresetId?: string;
  mode: RunMode | null;
  /** 2D intent: Orthographic managed camera and, when switchView is true, a mono physical display view. */
  flat: boolean;
  /** the host's display has a switchable session: 2D/3D can be switched while the app runs (known from the first status line) */
  switchable: boolean;
  /** this run uses a display whose physical 2D/3D view follows the 2D checkbox */
  switchView: boolean;
  /** input provider can produce debug images during this run */
  cameraAvailable: boolean;
  /** debug images are currently streamed to the Running card */
  cameraView: boolean;
  phase: 'idle' | 'starting' | 'running' | 'stopping';
  /** the app's frame loop is held by Pause */
  paused?: boolean;
  pid: number | null;
  startedMs: number | null;
  channelUrl: string | null;
  devUrl: string | null;
  status: HostStatusLine | null;
  /** The page the host presents, as its log last named it; null until a native host names one. */
  page?: HostPage | null;
  last: { projectId: string; exitCode: number | null; endedMs: number; lines: string[]; forced: boolean } | null;
  warning: string | null;
  foreign: ForeignHost[];
}

export interface PreviewRequest {
  /** Browser, or Headset when the preview runs on a headset. */
  screenshotPlatform?: ScreenshotPlatform;
  /** Keep the preview in Stopping until the owned page and transport have had bounded cleanup. */
  headsetCleanup?: () => Promise<void>;
  headsetTiming?: import('./headset-run-timing.ts').HeadsetRunTiming;
  /** Start optional read-only device checks while waiting for Vite. Fenced to this runner epoch. */
  headsetPrepare?: (current: () => boolean) => void;
  controllerAssets?: string;
  environmentAssets?: string;
  headsetAssetsPrepare?: (current: () => boolean) => Promise<string>;
  headsetDev?: import('./headset-dev-prewarm.ts').PreparedHeadsetDev;
  captureInputKinds?: string[];
  projectId: string;
  /** Panel notices shown first in this run's log (for example Hand input skipped on this platform). */
  notices?: string[];
  projectName?: string;
  projectDir: string;
  devScript?: string;
  devEnv?: Record<string, string>;
  devEnvIsolated?: boolean;
  flat?: boolean;
  /** dev mode: mirror the core runtime package (source) into the project's vendored runtime copy (target) while the dev server runs */
  liveRuntime?: { source: string; target: string };
  /** dev mode: HTML put at the start of the dev page's head, so the dev server's pages carry what a served preview page is stamped with */
  devHead?: string;
}

/**
 * `presentNextRefresh` false passes --present-next-refresh=off (the blocking Present) and true --present-next-refresh=on; absent
 * keeps the host's default, the next-refresh present. `syncRender` false passes --frame-governor=off and true --frame-governor=on;
 * absent keeps the saved setting.
 */
export interface HostLaunchOptions { presentNextRefresh?: boolean; syncRender?: boolean }

export function hostLaunchArgs(launch: HostLaunchOptions | undefined): string[] {
  return [...launch?.syncRender === undefined ? [] : [`--frame-governor=${launch.syncRender ? 'on' : 'off'}`],
    ...launch?.presentNextRefresh === undefined ? [] : [`--present-next-refresh=${launch.presentNextRefresh ? 'on' : 'off'}`]];
}

export interface RunRequest {
  /** Where the host writes host.log and cef.log (APP_HOST_LOG_DIR); its caches stay in the panel's data folder. */
  logDir?: string;
  /** Panel notices shown first in this run's log (for example Hand input left out on this platform). */
  notices?: string[];
  handTimeline?: boolean;
  /** Launch options for this run only (pc-checks `present`). */
  hostLaunch?: HostLaunchOptions;
  captureInputKinds?: string[];
  projectId: string;
  projectName?: string;
  debugLayoutIds?: string[];
  mode: RunMode;
  hostExe: string;
  projectDir: string;
  /** built mode: the folder served at https://app.local/ */
  entryDir: string;
  /** built mode: optional initial page while entryDir remains served at https://app.local/ */
  builtUrl?: string;
  /** Mouse input selection forwarded to the SDK in dev previews. */
  mouseEnabled?: boolean;
  handPolicy?: 'off' | 'native' | 'webxr';
  handProfileRunId?: string;
  handPresetId?: string;
  /** Core-resolved provider identities, never inferred from a page/channel or run caption. */
  rawSources?: RawSource[];
  /** Optional core-approved document routes; never supplied by a page or extension. */
  deliveredInputRoutes?: DeliveredRoute[];
  /** Trusted Panel policy only; never inferred from host info or page launch flags. */
  recordedInput?: Pick<ManagedNativeInputOptions, 'approveDocument'> & { enabledKinds: string[] };
  /** Required by managed native Hand launches; never passed to browser previews or Hand-off runs. */
  acquisitionHelper?: string;
  cursor?: CursorStyle;
  /** the app's cursor scale; unset: the runtime default */
  cursorScale?: number;
  /** the app's rendering settings (Runtime > Rendering); unset fields: the runtime defaults */
  rendering?: import('@app/runtime').RenderingChoice;
  appSettings?: AppSettingValues;
  /** The app's close X choice (Debug > Close button), passed as `app-close-button`; absent: the app's own option. */
  closeButton?: boolean;
  /** dev mode: panel address exposed to apps that need the active workspace catalog */
  panelUrl?: string;
  /** dev mode: the dev script name in the project's package.json */
  devScript?: string;
  /** dev mode: extra environment for the dev server (XRB_CORE: where the app's SDK comes from) */
  devEnv?: Record<string, string>;
  /** Treat devEnv as the complete environment instead of inheriting ambient configuration. */
  devEnvIsolated?: boolean;
  flat?: boolean;
  /** dev mode: mirror the core runtime package (source) into the project's vendored runtime copy (target) while the dev server runs */
  liveRuntime?: { source: string; target: string };
  /** true when 2D also controls the display session; false for the desktop mono display */
  switchView?: boolean;
  cameraView?: boolean;
  cameraAvailable?: boolean;
  hostArgs: string[];
  /** Desktop, or Station when the run's platform is one. */
  screenshotPlatform?: 'desktop' | 'station';
  /** A run on a chosen screen (named by its label): it counts as started only once the host has proven its window is there. */
  placement?: { label?: string };
}

/** How long the display host may take to save one screenshot of its page. */
export const SCREENSHOT_TIMEOUT_MS = 8_000;

/** How long a host may take to show its window on the chosen screen. Preparing and a dev server are over by then. */
export const PLACEMENT_TIMEOUT_MS = 10_000;
export const PLACEMENT_MARK = '@monitor-placement ', PLACEMENT_CODES = new Set(['unavailable', 'ambiguous', 'mismatch']);
/** The host's one answer about its window: for this start, for another one (null), or unusable (throws). */
export function parsePlacement(text: string, launch: string): { ok: boolean } | null {
  if (text.length > 512) throw new Error('placement record is too long');
  const record = JSON.parse(text) as Record<string, unknown>;
  if (!record || typeof record !== 'object' || Array.isArray(record)) throw new Error('placement record');
  if (record.launch !== launch) return null;
  const known = Object.keys(record).every(key => ['v', 'launch', 'ok', 'code'].includes(key));
  if (record.v !== 1 || !known || typeof record.ok !== 'boolean' || (record.ok ? 'code' in record : !PLACEMENT_CODES.has(record.code as string))) throw new Error('placement record');
  return { ok: record.ok };
}
/** The first outcome counts: a later record, exit or timeout changes nothing. */
export class PlacementWait {
  readonly launch = randomBytes(16).toString('hex');
  readonly done: Promise<void>;
  failure: Error | null = null;
  private settled = false;
  private resolve!: () => void;
  private reject!: (error: Error) => void;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly label: string;
  constructor(label = 'Selected monitor') {
    this.label = label;
    this.done = new Promise<void>((resolve, reject) => { this.resolve = resolve; this.reject = reject; });
    this.done.catch(() => {}); // awaited later, after the handoff
  }
  begin(limitMs: number): void { this.timer = setTimeout(() => this.unconfirmed(), limitMs); }
  record(text: string): void {
    let answer; try { answer = parsePlacement(text, this.launch); } catch { this.unconfirmed(); return; }
    if (answer?.ok) this.settle(null); else if (answer) this.settle(monitorUnavailable(this.label));
  }
  unconfirmed(): void {
    this.settle(new HttpError(409, `${this.label}: the app could not confirm that it opened on this monitor, so it was closed. If the host is older than this panel, rebuild the host and try again.`, { reason: 'monitor-unconfirmed' }));
  }
  settle(failure: Error | null): void {
    if (this.settled) return;
    this.settled = true; this.failure = failure; clearTimeout(this.timer);
    if (failure) this.reject(failure); else this.resolve();
  }
}
/** Exit code of a second host (the single-instance mutex is taken). */
export const EXIT_ALREADY_RUNNING = 3;
/** Exit code of a host whose package storage identity is unusable. */
export const EXIT_APP_STORAGE = 4;

/**
 * How long a host may take to print its first @status line. The line comes from the host's main loop, which keeps running
 * through its install prompts, so only a host that is stuck before the loop (or has no loop) stays quiet this long.
 */
export const FIRST_STATUS_TIMEOUT_MS = 60_000;
/** A main-page load error this soon after the first status line still ends the launch: the page is requested after the loop starts. */
export const PAGE_LOAD_GRACE_MS = 15_000;

/** What the host said about its own failure before it ended. */
export interface HostFailureNotes { error?: string; storage?: string; spawn?: string }

const HOST_ERROR = /\[host\] ERROR (.+)$/, APP_STORAGE = /^app storage: (.+)$/, PAGE_LOAD = /\[host\] page load (error .+)$/;
export function hostFailureNote(line: string, notes: HostFailureNotes): void {
  const error = HOST_ERROR.exec(line)?.[1], storage = APP_STORAGE.exec(line)?.[1];
  if (error) notes.error = error.trim();
  if (storage) notes.storage = storage.trim();
}
/** The host's text for a main page that could not load, or null for any other line. */
export function pageLoadError(line: string): string | null { return PAGE_LOAD.exec(line)?.[1].trim() ?? null; }

/** The page a native host presents, in page pixels: both eyes side by side in 3D. A video records all of it in 2D and its left half in 3D. */
export interface HostPage { width: number; height: number; stereo: boolean }
const PAGE_STARTED = /\[host\] page \S.*, view (\d+)x(\d+) \((side by side|mono)\)\s*$/;
const PAGE_CHANGED = /\[host\] (?:view -> (3D \(side by side\)|2D \(mono\))|window resized): page (\d+)x(\d+)\s*$/;
/** The page a host log line names: at start, after a 2D/3D switch, or after a window resize (which only a mono page follows). */
export function hostPage(line: string): HostPage | null {
  const started = PAGE_STARTED.exec(line);
  if (started) return { width: Number(started[1]), height: Number(started[2]), stereo: started[3] === 'side by side' };
  const changed = PAGE_CHANGED.exec(line);
  return changed ? { width: Number(changed[2]), height: Number(changed[3]), stereo: changed[1]?.startsWith('3D') ?? false } : null;
}

/** Why a host that ended before its first status line failed the launch, in words a person can act on. */
export function hostLaunchFailure(code: number | null, notes: HostFailureNotes, others = ''): string {
  if (notes.spawn) return `the host program could not start: ${notes.spawn}`;
  if (code === EXIT_ALREADY_RUNNING) return `another host is already running${others ? `: ${others}` : ''}`;
  if (code === EXIT_APP_STORAGE) return `the app's storage cannot be used${notes.storage ? `: ${notes.storage}` : ''}`;
  if (notes.error) return `the host reported an error: ${notes.error}`;
  if (code === null) return 'the host ended before the app started';
  if (code === 0) return 'the host exited at once without starting the app';
  const crash = code < 0 || code >= 0x80000000;
  return crash ? `the host crashed with code 0x${(code >>> 0).toString(16).toUpperCase()} before the app started`
    : `the host exited with code ${code} before the app started`;
}

/** The launch's one outcome: the host's first status line, or the first thing that ends it. */
export class LaunchWait {
  readonly done: Promise<void>;
  failure: Error | null = null;
  private settled = false;
  private resolve!: () => void;
  private reject!: (error: Error) => void;
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor() {
    this.done = new Promise<void>((resolve, reject) => { this.resolve = resolve; this.reject = reject; });
    this.done.catch(() => {}); // awaited later, after the handoff
  }
  get pending(): boolean { return !this.settled; }
  begin(limitMs: number): void {
    this.timer = setTimeout(() => this.settle(new Error(`the host reported no status within ${limitMs / 1000} s, so it was closed`)), limitMs);
  }
  ready(): void { this.settle(null); }
  settle(failure: Error | null): void {
    if (this.settled) return;
    this.settled = true; this.failure = failure; clearTimeout(this.timer);
    if (failure) this.reject(failure); else this.resolve();
  }
}

export function parseHostLine(line: string): { kind: 'channel'; url: string } | { kind: 'status'; status: HostStatusLine } | { kind: 'log'; text: string } {
  if (line.startsWith('@channel ')) return { kind: 'channel', url: line.slice(9).trim() };
  if (line.startsWith('@status ')) {
    try {
      return { kind: 'status', status: JSON.parse(line.slice(8)) as HostStatusLine };
    } catch {
      /* fall through: show it as a log line */
    }
  }
  return { kind: 'log', text: line };
}
