// Runs app-host for a project (design D4): built mode (--app-dir=<entry>) or dev mode (the
// project's dev server with live reload, --url=http://127.0.0.1:<port>/). Reads the host's
// stdout: "@channel <url>" once, "@status {json}" every second, everything else is the log.
// Stop is always the host's clean exit (taskkill without /F = WM_CLOSE: the display plugin ends its
// session); a forced end is the last resort after 20 s, because it can leave a 3D display in 3D or
// its device in a bad state.
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { compatibleLaunchUrl } from './launch-aliases.ts';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { previewPageCapture } from './preview-browser.ts';
import type { ScreenshotPlatform } from './screenshots.ts';
import type { InputCaptureTargetState } from './capture-targets.ts';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { devCoreLinks } from './core-copies.ts';
import { LineSplitter, stripAnsi } from './jobs.ts';
import { dataDir } from './env.ts';
import { handStatusText } from './plugin-manager.ts';
import { mirrorRuntime, type RuntimeMirror } from './runtime-mirror.ts';
import { HttpError } from './http.ts';
import { monitorUnavailable } from './run-local-bindings.ts';
import { checkHandAcquisitionHost, reserveHandAcquisition, type HandAcquisitionReservation } from './hand-acquisition.ts';
import type { RawHandPublicationBroker, RawProducer, RawSource } from './raw-hand-publications.ts';
import { withoutRawObserverEnvironment } from './raw-hand-socket.ts';
import type { AppliedPauseCommand, AppliedPauseResult, DeliveredAppInputBroker, DeliveredProducer, DeliveredRoute } from './delivered-app-input.ts';
import { DELIVERED_CONTROL_DEADLINE_MS } from './delivered-app-input.ts';
import { ManagedNativeInputRun, type ManagedNativeInputOptions } from './recorded-input-native.ts';
import { withoutRecordedInputEnvironment } from './recorded-input-socket.ts';
import type { RecordedInputBroker } from './recorded-input.ts';
import { DEBUG_SESSION_ID } from './debug-session.ts';
import { validShortcut } from '../ui/shared/models/shortcut.ts';
import { GOVERNOR_TUNING, type GovernorTuning } from '../ui/shared/models/frame-governor-tuning.ts';
import { HandTimelineStore, handTimelineEnvironment, type TimelineStatus } from './hand-timeline.ts';
import { appSettingsLaunchParameters, closeButtonLaunchParameters, renderingLaunchParameters, type AppSettingValues, type CursorStyle } from '@app/runtime';

export type RunMode = 'built' | 'dev';

export interface HostStatusLine {
  uptimeS: number;
  /** the display has a switchable session: the view can switch between 2D and 3D while the app runs (older hosts: absent) */
  session?: boolean;
  /** the page is side by side and shown in 3D */
  stereo?: boolean;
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
const PLACEMENT_TIMEOUT_MS = 10_000;
const PLACEMENT_MARK = '@monitor-placement ', PLACEMENT_CODES = new Set(['unavailable', 'ambiguous', 'mismatch']);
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
class PlacementWait {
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

export function devProcessEnvironment(env?: Record<string, string>, isolated = false): NodeJS.ProcessEnv {
  return handTimelineEnvironment(withoutRecordedInputEnvironment(withoutRawObserverEnvironment(isolated ? { ...env } : { ...process.env, ...env })));
}

export function rawObservationLaunch(req: Pick<RunRequest, 'projectId' | 'handPolicy' | 'rawSources' | 'panelUrl'>) {
  return req.projectId !== DEBUG_SESSION_ID && req.handPolicy === 'native' && !!req.rawSources?.length && !!req.panelUrl;
}
const STOP_GRACE_MS = 20_000;
const LOG_KEEP = 500;

/** Channel message kSetView (native/host/src/host_channel.h): 16-byte header, then u8 stereo. */
export function encodeSetView(stereo: boolean): Uint8Array {
  const b = new Uint8Array(17);
  b[0] = 101;  // kSetView
  b[1] = 1;    // protocol version
  b[16] = stereo ? 1 : 0;
  return b;
}

export function encodeSetCameras(enabled: boolean): Uint8Array {
  const b = encodeSetView(enabled);
  b[0] = 102;  // kSetCameras
  return b;
}

export function encodeSetProjection(orthographic: boolean): Uint8Array {
  const b = encodeSetView(orthographic);
  b[0] = 103;  // kSetProjection
  return b;
}

/** Sends one kSetView to the host's channel: a short-lived client like a page would be. */
export function sendSetView(channelUrl: string, stereo: boolean, Socket: typeof WebSocket = WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new Socket(channelUrl);
    const timer = setTimeout(() => { ws.close(); reject(new Error('the host channel did not answer within 3 s')); }, 3000);
    ws.onopen = () => {
      ws.send(encodeSetView(stereo));
      // Let the frame leave before closing (the server reads and drops the socket otherwise).
      setTimeout(() => { clearTimeout(timer); ws.close(); resolve(); }, 50);
    };
    ws.onerror = () => { clearTimeout(timer); reject(new Error('cannot reach the host channel')); };
  });
}

/** Exit code of a second host (the single-instance mutex is taken). */
export const EXIT_ALREADY_RUNNING = 3;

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

export function sendSetCameras(channelUrl: string, enabled: boolean, Socket: typeof WebSocket = WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new Socket(channelUrl);
    const timer = setTimeout(() => { ws.close(); reject(new Error('the host channel did not answer within 3 s')); }, 3000);
    ws.onopen = () => {
      ws.send(encodeSetCameras(enabled));
      setTimeout(() => { clearTimeout(timer); ws.close(); resolve(); }, 50);
    };
    ws.onerror = () => { clearTimeout(timer); reject(new Error('cannot reach the host channel')); };
  });
}

export function sendSetProjection(channelUrl: string, orthographic: boolean, Socket: typeof WebSocket = WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new Socket(channelUrl);
    const timer = setTimeout(() => { ws.close(); reject(new Error('the host channel did not answer within 3 s')); }, 3000);
    ws.onopen = () => {
      ws.send(encodeSetProjection(orthographic));
      setTimeout(() => { clearTimeout(timer); ws.close(); resolve(); }, 50);
    };
    ws.onerror = () => { clearTimeout(timer); reject(new Error('cannot reach the host channel')); };
  });
}

export function encodeSetPause(paused: boolean): Uint8Array {
  const b = encodeSetView(paused);
  b[0] = 107;  // kSetPause
  return b;
}

/** Holds or resumes the running page's frame loop: a short-lived channel client like the projection switch. */
export function sendSetPause(channelUrl: string, paused: boolean, Socket: typeof WebSocket = WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    const ws = new Socket(channelUrl);
    const timer = setTimeout(() => { ws.close(); reject(new Error('the host channel did not answer within 3 s')); }, 3000);
    ws.binaryType='arraybuffer';
    ws.onopen = () => { ws.send(encodeSetPause(paused)); };
    ws.onmessage = event => {
      if(!(event.data instanceof ArrayBuffer))return;const bytes=new Uint8Array(event.data);
      if(bytes.length!==17||bytes[0]!==19||bytes[1]!==2||bytes[2]||bytes[3]||bytes[16]!==Number(paused))return;
      clearTimeout(timer);ws.close();resolve();
    };
    ws.onerror = () => { clearTimeout(timer);ws.close();reject(new Error('cannot reach the host channel')); };
  });
}

export const SET_APPLIED_PAUSE = 108, APPLIED_PAUSE_STATUS = 109, PAUSE_APPLIED = 20;
/** The panel's applied-Pause authority: derived from the observation bootstrap token, which the app page never sees.
 * The host drops commands and status queries without it, unanswered, and answers only the sending connection. */
export function appliedPauseAuthority(token: string): string { return createHash('sha256').update('app.applied-pause.v1:' + token).digest('hex'); }
export function encodeAppliedPause(type: typeof SET_APPLIED_PAUSE | typeof APPLIED_PAUSE_STATUS, value: object): Uint8Array {
  const text = Buffer.from(JSON.stringify(value)); if (text.length > 4096) throw new Error('Pause command too large');
  const b = new Uint8Array(16 + text.length); b[0] = type; b[1] = 2; b.set(text, 16); return b;
}
/** One applied-Pause exchange on a short-lived host channel client: resolves with the first kPauseApplied result that
 * `match` accepts (older retained or other commands' results are ignored), rejects when none arrives in time. */
export type AppliedPauseExchange = (channelUrl: string, type: typeof SET_APPLIED_PAUSE | typeof APPLIED_PAUSE_STATUS, value: object, match: (result: AppliedPauseResult) => boolean) => Promise<AppliedPauseResult>;
export function exchangeAppliedPause(channelUrl: string, type: typeof SET_APPLIED_PAUSE | typeof APPLIED_PAUSE_STATUS, value: object, match: (result: AppliedPauseResult) => boolean, Socket: typeof WebSocket = WebSocket, ms = 3000): Promise<AppliedPauseResult> {
  return new Promise((resolve, reject) => {
    const ws = new Socket(channelUrl);
    const timer = setTimeout(() => { ws.close(); reject(new Error('the host did not report the Pause result within 3 s')); }, ms);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => { ws.send(encodeAppliedPause(type, value)); };
    ws.onmessage = event => {
      if (!(event.data instanceof ArrayBuffer)) return; const bytes = new Uint8Array(event.data);
      if (bytes.length < 17 || bytes.length > 16 + 32768 || bytes[0] !== PAUSE_APPLIED || bytes[1] !== 2) return;
      let result: AppliedPauseResult; try { result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(16))); } catch { return; }
      if (!result || typeof result !== 'object' || result.kind !== 'control' || !match(result)) return;
      clearTimeout(timer); ws.close(); resolve(result);
    };
    ws.onerror = () => { clearTimeout(timer); ws.close(); reject(new Error('cannot reach the host channel')); };
  });
}
/** Host-applied Pause for a run whose delivered-input observer hook owns Pause. State changes only from receipts. */
interface AppliedPauseRun { producer: DeliveredProducer; authority: string; runEpoch: string; documentEpoch: string | null; sourceEpoch: string | null; revision: number; commandId: string | null; paused: boolean; pending: AppliedPauseCommand | null }

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(port));
    });
  });
}

function httpReady(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: 1000 }, (res) => {
      res.resume();
      resolve((res.statusCode ?? 500) < 500);
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Bounds the Windows PowerShell that posts WM_CLOSE. On one CPU core shared with 24 busy threads, PowerShell's bare start
// took 6-7 s and this script 8-10 s. The taskkill fallback cannot close a hidden window, so a shorter bound turns a
// slow graceful close into the Stop grace period and a forced end.
const CLOSE_WINDOWS_TIMEOUT_MS = 15_000;

/** Post WM_CLOSE to this PID's top-level windows, including hidden diagnostic presenters. */
async function closeWindows(pid: number): Promise<boolean> {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  const script = `Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class OwnedWindows {
  private delegate bool Callback(IntPtr window, IntPtr parameter);
  [DllImport("user32.dll")] private static extern bool EnumWindows(Callback callback, IntPtr parameter);
  [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
  [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
  public static int Close(int pid) {
    int count = 0;
    EnumWindows((window, parameter) => {
      uint owner; GetWindowThreadProcessId(window, out owner);
      if (owner == (uint)pid && PostMessage(window, 0x0010, IntPtr.Zero, IntPtr.Zero)) count++;
      return true;
    }, IntPtr.Zero);
    return count;
  }
}
'@
[OwnedWindows]::Close(${pid})`;
  return new Promise(resolve => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, timeout: CLOSE_WINDOWS_TIMEOUT_MS }, (error, stdout) => resolve(!error && Number(stdout.trim()) > 0)));
}

/** Graceful closure includes hidden windows; the established taskkill path remains the fallback. */
export async function taskkill(pid: number, force: boolean, hidden = false): Promise<void> {
  if (!force && hidden && await closeWindows(pid)) return;
  const args = force ? ['/PID', String(pid), '/T', '/F'] : ['/PID', String(pid)];
  await new Promise<void>((resolve) => execFile('taskkill.exe', args, { windowsHide: true, timeout: 15_000 }, () => resolve()));
}

/**
 * Hosts running outside the panel: processes whose exe folder holds libcef.dll and a plugins
 * folder or app.json (repo builds and installed packages). CEF helpers (same exe, child of a
 * host) are left out.
 */
export function findHosts(): Promise<ForeignHost[]> {
  const ps = [
    "$all = Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath } | Where-Object {",
    "  $d = Split-Path $_.ExecutablePath;",
    "  (Test-Path (Join-Path $d 'libcef.dll')) -and ((Test-Path (Join-Path $d 'plugins')) -or (Test-Path (Join-Path $d 'app.json'))) };",
    '$ids = @($all | ForEach-Object { $_.ProcessId });',
    "$all | Where-Object { $ids -notcontains $_.ParentProcessId } | ForEach-Object { \"$($_.ProcessId)`t$($_.ExecutablePath)\" }",
  ].join(' ');
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true }, (err, stdout) => {
      if (err) return resolve([]);
      resolve(
        stdout
          .split(/\r?\n/)
          .filter(Boolean)
          .map((l) => {
            const [pid, exe] = l.split('\t');
            return { pid: Number(pid), exe };
          })
          .filter((h) => h.pid > 0),
      );
    });
  });
}

export class HostRunner extends EventEmitter {
  private host: ChildProcess | null = null;
  private hostClosed: Promise<void> | null = null;
  private governorPending: ChildProcess | null = null;
  private handReservation: HandAcquisitionReservation | null = null;
  private startEpoch = 0;
  private pauseWork: Promise<void> = Promise.resolve();
  private appliedPauseCalls = 0;
  rawPublications: RawHandPublicationBroker | null = null;
  deliveredInputs: DeliveredAppInputBroker | null = null;
  private deliveredObserver: DeliveredProducer | null = null;
  private appliedPause: AppliedPauseRun | null = null;
  recordedInputs: RecordedInputBroker | null = null;
  private nativeInput: ManagedNativeInputRun | null = null;
  private rawObserver: RawProducer | null = null;
  reserveAcquisition = reserveHandAcquisition;
  placementTimeoutMs = PLACEMENT_TIMEOUT_MS;
  private placement: PlacementWait | null = null;
  checkAcquisitionHost = checkHandAcquisitionHost;
  private preview: ChildProcess | null = null;
  private previewStopping = false;
  private dev: ChildProcess | null = null;
  private devHeadFile: string | null = null;
  private runtimeMirror: RuntimeMirror | null = null;
  private linkedFolders: string[] = [];
  private log: string[] = [];
  readonly handTimelines = new HandTimelineStore(dataDir, status => this.set({ handTimeline: status }));
  private s: RunState = { projectId: null, mode: null, flat: false, switchable: false, switchView: false, cameraAvailable: false, cameraView: false, phase: 'idle', pid: null, startedMs: null, channelUrl: null, devUrl: null, status: null, last: null, warning: null, foreign: [] };

  private readonly findForeign: typeof findHosts;
  private readonly kill: typeof taskkill;
  private readonly send: typeof sendSetView;
  private readonly sendCameras: typeof sendSetCameras;
  private readonly sendProjection: typeof sendSetProjection;

  /** The process and channel helpers can be replaced in tests. */
  constructor(findForeign = findHosts, kill = taskkill, send = sendSetView, sendCameras = sendSetCameras, sendProjection = sendSetProjection) {
    super();
    this.findForeign = findForeign;
    this.kill = kill;
    this.send = send;
    this.sendCameras = sendCameras;
    this.sendProjection = sendProjection;
  }

  get projectId(): string | null {
    return this.s.phase === 'idle' ? null : this.s.projectId;
  }

  get busy(): boolean {
    return this.s.phase !== 'idle';
  }

  state(): RunState {
    return { ...this.s };
  }
  captureState(): InputCaptureTargetState | null {
    const s=this.s,c=s.capture;if(!c||!s.projectId||s.projectId===DEBUG_SESSION_ID)return null;
    return {targetId:s.projectId,targetEpoch:c.epoch,sessionId:c.epoch,headerId:JSON.stringify([s.projectId,s.startedMs]),kind:'app',...(s.platform?{platform:s.platform}:{}),running:s.phase==='running'&&(!s.headset||s.headset.frameReady),paused:!!s.paused,pauseKnown:c.pauseKnown!==false,changedAtMs:c.changedAtMs,enabledKinds:[...c.enabledKinds]};
  }

  /** A line from the panel in the run's log, for a run the runner does not itself watch (a headset). */
  note(text: string): void { this.addLog(`[panel] ${text}`); }

  logLines(): string[] {
    return [...this.log];
  }

  /** Empties the kept log (the UI's Clear); new host lines keep arriving. */
  clearLog(): void {
    this.log = [];
  }

  private set(patch: Partial<RunState>): void {
    // A new or ended run is never paused.
    if (patch.phase === 'idle' || patch.phase === 'starting') patch = { ...patch, paused: false };
    if (patch.phase === 'starting' && patch.startedMs != null) patch = { ...patch, headsetLaunchError: undefined };
    if (patch.phase === 'idle') patch = { ...patch, handPresetId: undefined, headset: undefined };
    if(patch.capture&&patch.capture.epoch!==this.s.capture?.epoch)this.pauseWork=Promise.resolve();
    const capture=patch.capture??this.s.capture;
    if(capture&&((patch.phase!==undefined&&patch.phase!==this.s.phase)||(patch.paused!==undefined&&patch.paused!==this.s.paused)||
      (patch.headset!==undefined&&patch.headset.frameReady!==this.s.headset?.frameReady)))patch={...patch,capture:{...capture,changedAtMs:performance.now()}};
    this.s = { ...this.s, ...patch };
    if (typeof patch.paused === 'boolean') this.nativeInput?.setPaused(patch.paused);
    this.emit('state', this.state());
  }

  private addLog(text: string): void {
    text = stripAnsi(text);
    this.log.push(text);
    if (this.log.length > LOG_KEEP) this.log.splice(0, this.log.length - LOG_KEEP);
    this.emit('log', text);
  }

  liveCoreFolders(projectId: string): readonly string[] {
    return this.projectId === projectId && this.s.devUrl && this.dev?.exitCode === null ? this.linkedFolders : [];
  }

  private async startDev(req: PreviewRequest, current = () => true): Promise<string> {
    const check = () => { if (!current()) throw new Error('The preview was stopped'); };
    const warmed = req.headsetDev;
    // Falls back to the ordinary dev script only while no app code has run; after that a failure is shown, not retried.
    if (warmed && req.devHead && await warmed.use(req, req.devHead, current).catch(error => { if (error?.name === 'HeadsetDevActivationError') throw error; return false; })) {
      if (!current()) { warmed.close(); check(); }
      this.dev = warmed.child;
      this.linkedFolders = warmed.linkedFolders;
      this.watchDevOutput(warmed.child);
      req.headsetTiming?.mark('prepared Dev worker activated');
      return this.devReady(req, warmed.child, warmed.url);
    }
    warmed?.close();
    check();
    if (!req.devScript) throw new Error('this project has no dev script');
    const port = await freePort();
    const devUrl = `http://127.0.0.1:${port}/`;
    const env = devProcessEnvironment(req.devEnv, req.devEnvIsolated);
    const core = !req.devEnvIsolated && req.devEnv?.XRB_CORE;
    const links = core ? await devCoreLinks(core, req.projectDir, req.devScript) : [];
    check();
    this.linkedFolders = links.map(link => link.folder);
    if (links.length) {
      for (const link of links) this.addLog(`[panel] live core: using ${link.source} instead of ${link.folder}/ for this run`);
    }
    if (req.controllerAssets) env.XRB_CONTROLLER_ASSETS = req.controllerAssets;
    else delete env.XRB_CONTROLLER_ASSETS;
    if (req.devHead) {
      const head = path.join(dataDir(), `dev-head-${randomUUID()}.html`);
      await fs.writeFile(head, req.devHead);
      if (!current()) { void fs.rm(head, { force: true }); check(); }
      env.XRB_DEV_HEAD = this.devHeadFile = head;
      if (req.headsetCleanup) env.XRB_HEADSET_DEV_BUNDLE = '1';
    }
    if (links.length || req.devHead) {
      env.XRB_DEV_LINKS = JSON.stringify(links);
      env.XRB_DEV_CONFIG = fileURLToPath(new URL('./dev-core.vite.mjs', import.meta.url));
    }
    const config = links.length || req.devHead ? ' --config "%XRB_DEV_CONFIG%"' : '';
    this.addLog(`[panel] starting the dev server: corepack pnpm run ${req.devScript} on ${devUrl}`);
    // cmd /s removes the outer quotes. Preserve the inner quotes around the config path, including spaces.
    this.dev = spawn('cmd.exe', ['/d', '/s', '/c', `"corepack pnpm run ${req.devScript} --host 127.0.0.1 --port ${port} --strictPort${config}"`], {
      cwd: req.projectDir, env, windowsVerbatimArguments: true, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    const child = this.dev;
    this.watchDevOutput(child);
    const until = Date.now() + 30_000;
    while (!(await httpReady(devUrl))) {
      check();
      if (child.exitCode !== null || child.signalCode !== null) throw new Error(`the dev server exited (code ${child.exitCode})`);
      if (Date.now() > until) throw new Error('the dev server did not answer within 30 s');
      await sleep(300);
    }
    check();
    return this.devReady(req, child, devUrl);
  }

  private watchDevOutput(child: ChildProcess): void {
    child.on('error', () => { if (this.dev === child) this.addLog('[panel] the dev server could not start'); });
    const devOut = new LineSplitter(l => { if (this.dev === child) this.addLog(`[dev] ${l}`); });
    child.stdout!.setEncoding('utf8').on('data', (d: string) => devOut.push(d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => devOut.push(d));
  }

  private devReady(req: PreviewRequest, child: ChildProcess, devUrl: string): string {
    this.set({ devUrl });
    if (req.liveRuntime) {
      // Core runtime edits (UI kit, SDK) reach this dev server live; the mirror ends with the dev server.
      this.addLog(`[panel] live core runtime: ${req.liveRuntime.source} -> ${req.liveRuntime.target}`);
      const mirror = this.runtimeMirror = mirrorRuntime({ ...req.liveRuntime, log: (line) => this.addLog(line) });
      child.once('close', () => { mirror.stop(); if (this.runtimeMirror === mirror) this.runtimeMirror = null; });
    }
    return devUrl;
  }

  /** Starts and owns one standalone browser preview, including its optional dev server. */
  async startPreview(req: PreviewRequest, mode: RunMode, launch: (devUrl: string | null, started: (child: ChildProcess) => void, current: () => boolean) => Promise<ChildProcess>): Promise<void> {
    if (this.busy) throw new Error(`${this.s.projectId} is already running; stop it first`);
    // Preview replacement also retires any native startup still awaiting handoff.
    const epoch = ++this.startEpoch, current = () => this.startEpoch === epoch;
    let browser: ChildProcess | null = null;
    // Owned from the moment it exists: Stop ends it even while its screen is still being checked.
    const started = (child: ChildProcess) => {
      if (browser) return;
      if (!child.pid) throw new Error('the preview browser did not start');
      browser = child;
      if (!current()) throw new Error('The preview was stopped');
      this.preview = child;
      this.previewStopping = false;
      child.on('error', (error) => this.addLog(`[panel] preview browser error: ${error.message}`));
      child.on('close', (code) => {
        req.headsetTiming?.finish?.(!current() || this.previewStopping || this.s.phase === 'stopping' ? 'stopped' : 'failed');
        void this.onPreviewExit(child, code, req.headsetCleanup);
      });
    };
    this.log = [];
    req.headsetTiming?.attach(line => { if (current()) this.note(line); });
    req.headsetTiming?.mark('runner reserved');
    this.set({ platform: req.screenshotPlatform, capture:{epoch:randomUUID(),enabledKinds:[...(req.captureInputKinds??[])],changedAtMs:performance.now()}, projectId: req.projectId, projectName: req.projectName ?? req.projectId, debugLayoutIds: undefined, mode, flat: !!req.flat, switchable: false, switchView: false, cameraAvailable: false, cameraView: false, headset: req.headsetCleanup ? { stage: 'opening', pageLoaded: false, frameReady: false } : undefined, phase: 'starting', pid: null, startedMs: Date.now(), ...(this.handText = null, {}), channelUrl: null, devUrl: null, status: null, warning: null, foreign: [] });
    // After the new run's state: the page empties its log when a run starts, so a notice sent before it would vanish.
    for (const notice of req.notices ?? []) this.addLog(`[panel] ${notice}`);
    try {
      req.headsetPrepare?.(current);
      if (req.headsetAssetsPrepare) req.controllerAssets = await req.headsetAssetsPrepare(current);
      if (!current()) throw new Error('The preview was stopped');
      const dev = () => this.startDev(req, current);
      const devUrl = mode === 'dev' ? await (req.headsetTiming ? req.headsetTiming.step('Dev server ready', dev) : dev()) : null;
      if (!current()) throw new Error('The preview was stopped');
      const child = await launch(devUrl, started, current);
      started(child);
      if (!current() || this.preview !== child) throw new Error('The preview was stopped');
      if (mode === 'dev') {
        const dev = this.dev!;
        dev.on('close', (code) => {
          if (this.dev !== dev || this.preview !== child) return;
          this.dev = null;
          this.addLog(`[panel] dev server exited with code ${code}`);
          if (child.pid && child.exitCode === null) void this.kill(child.pid, true);
        });
      }
      this.set({ pid: child.pid, ...(req.headsetCleanup ? {} : { phase: 'running' }) });
    } catch (e) {
      req.headsetTiming?.finish?.(current() ? 'failed' : 'stopped');
      // Stop owns the already registered child. Clearing it here would prevent its close from finishing Stop.
      if (!current()) throw e;
      const owned = browser as ChildProcess | null;
      if (owned && this.preview === owned && !req.headsetCleanup) { this.preview = null; this.previewStopping = false; }
      if (owned?.pid && owned.exitCode === null) await this.kill(owned.pid, true);
      if (req.headsetCleanup && owned && this.preview === owned) await this.onPreviewExit(owned, owned.exitCode, req.headsetCleanup);
      // Stopped meanwhile: what runs now belongs to whoever stopped or replaced this preview.
      if (!current()) throw e;
      this.stopDev();
      this.addLog(`[panel] ${(e as Error).message}`);
      this.set({ phase: 'idle', pid: null, devUrl: null, last: { projectId: req.projectId, exitCode: null, endedMs: Date.now(), lines: this.log.slice(-30), forced: false }, warning: (e as Error).message });
      throw e;
    }
  }

  headsetReadiness(child: ChildProcess, headset: NonNullable<RunState['headset']>): void {
    if (this.preview !== child || this.previewStopping || this.s.phase === 'stopping') return;
    const before = this.s.headset;
    if (before?.stage === headset.stage && before.diagnostic === headset.diagnostic && before.pageLoaded === headset.pageLoaded && before.frameReady === headset.frameReady && before.automatic === headset.automatic && before.frameDocument === headset.frameDocument && before.mrFallback === headset.mrFallback && before.vrRecovery === headset.vrRecovery && before.modeAvailable === headset.modeAvailable && before.modeUnavailableReason === headset.modeUnavailableReason && before.mode?.requestId === headset.mode?.requestId && before.mode?.mode === headset.mode?.mode && before.inputs?.hands === headset.inputs?.hands && before.inputs?.controllers === headset.inputs?.controllers && before.inputs?.tracked === headset.inputs?.tracked) return;
    this.set({ headset, phase: headset.pageLoaded ? 'running' : 'starting' });
  }

  previewFailure(child: ChildProcess, message: string, terminalHeadsetLaunch = false): void {
    if (this.preview === child && this.s.phase !== 'stopping') {
      this.set({ warning: message, ...(terminalHeadsetLaunch ? { headsetLaunchError: message } : {}) });
    }
  }

  private async onPreviewExit(browser: ChildProcess, code: number | null, cleanup?: () => Promise<void>): Promise<void> {
    if (this.preview !== browser) return;
    if (cleanup) {
      if (this.s.phase !== 'stopping') this.set({ phase: 'stopping' });
      await cleanup();
      if (this.preview !== browser) return;
    }
    this.preview = null;
    this.stopDev();
    const projectId = this.s.projectId!;
    const forced = this.previewStopping;
    this.previewStopping = false;
    this.addLog(forced ? '[panel] preview browser stopped' : `[panel] preview browser exited with code ${code}`);
    this.set({ phase: 'idle', pid: null, devUrl: null, last: { projectId, exitCode: code, endedMs: Date.now(), lines: this.log.slice(-30), forced } });
  }

  async start(req: RunRequest): Promise<void> {
    if (this.busy) throw new Error(`${this.s.projectId} is already running; stop it first`);
    const epoch = ++this.startEpoch;
    const current = () => { if (epoch !== this.startEpoch) throw new Error('Native launch was cancelled'); };
    let reservation: HandAcquisitionReservation | null = null;
    let reservationClosed: Promise<void> | null = null;
    const closeReservation = () => reservationClosed ??= reservation?.close() ?? Promise.resolve();
    let host: ChildProcess | null = null;
    let closed: Promise<void> | null = null;
    let timelineTicket: string | undefined;
    const placement = this.placement = req.placement ? new PlacementWait(req.placement.label) : null;
    this.log = [];
    this.set({ platform: req.screenshotPlatform, capture:{epoch:req.handProfileRunId??randomUUID(),enabledKinds:[...(req.captureInputKinds??[])],changedAtMs:performance.now()}, projectId: req.projectId, projectName: req.projectName ?? req.projectId, debugLayoutIds: req.debugLayoutIds, handPresetId: req.handPolicy === 'native' ? req.handPresetId : undefined, mode: req.mode, flat: !!req.flat, switchable: false, switchView: !!req.switchView, cameraAvailable: req.cameraAvailable ?? !!req.cameraView, cameraView: !!req.cameraView, phase: 'starting', pid: null, startedMs: Date.now(), ...(this.handText = null, {}), channelUrl: null, devUrl: null, status: null, warning: null, foreign: [] });
    // After the new run's state: the page empties its log when a run starts, so a notice sent before it would vanish.
    for (const notice of req.notices ?? []) this.addLog(`[panel] ${notice}`);
    try {
      if (req.acquisitionHelper && req.handPolicy === 'native') {
        await this.checkAcquisitionHost(req.hostExe); current();
        reservation = await this.reserveAcquisition(req.acquisitionHelper, `App ${req.projectId}`);
        current(); this.handReservation = reservation;
      }
      const args = [...req.hostArgs, ...hostLaunchArgs(req.hostLaunch), '--status=stdout', '--governor-control=stdin', ...(this.s.cameraAvailable ? ['--camera-view=on', `--camera-stream=${req.cameraView ? 'on' : 'off'}`] : [])];
      if (req.mode === 'dev') {
        const devUrl = new URL(await this.startDev(req, () => this.startEpoch === epoch));
        if (req.panelUrl) {
          devUrl.searchParams.set('app-panel', req.panelUrl);
          devUrl.searchParams.set('app-project', req.projectId);
        }
        if (req.mouseEnabled !== undefined) devUrl.searchParams.set('app-mouse', req.mouseEnabled ? '1' : '0');
        if (req.cursor) devUrl.searchParams.set('app-cursor', req.cursor);
        if (req.cursorScale !== undefined) devUrl.searchParams.set('app-cursor-scale', String(req.cursorScale));
        for (const [key, value] of renderingLaunchParameters(req.rendering)) devUrl.searchParams.set(key, value);
        for (const [key, value] of appSettingsLaunchParameters(req.appSettings)) devUrl.searchParams.set(key, value);
        for (const [key, value] of closeButtonLaunchParameters(req.closeButton)) devUrl.searchParams.set(key, value);
        if (req.handPolicy) devUrl.searchParams.set('app-hand', req.handPolicy);
        if (req.handProfileRunId) devUrl.searchParams.set('app-hand-profile-run', req.handProfileRunId);
        args.push(`--url=${compatibleLaunchUrl(devUrl).href}`);
      } else {
        await fs.access(path.join(req.entryDir, 'index.html')).catch(() => {
          throw new Error(`${req.entryDir} has no index.html: run Build first`);
        });
        args.push(`--app-dir=${req.entryDir}`);
        if (req.builtUrl) args.push(`--url=${compatibleLaunchUrl(req.builtUrl).href}`);
      }
      current();
      this.addLog(`[panel] ${path.basename(req.hostExe)} ${args.join(' ')}`);
      const { APP_HAND_LEASE_TICKET: _ambientTicket, APP_MONITOR_PLACEMENT: _ambientPlacement, ...hostEnvironment } = withoutRecordedInputEnvironment(withoutRawObserverEnvironment(process.env));
      if (this.rawPublications && rawObservationLaunch(req)) {
        try { this.rawObserver = this.rawPublications.createProducer({ targetId: req.projectId, sessionId: this.s.capture!.epoch, kind: 'app', origin: new URL(req.panelUrl!).origin, sources: req.rawSources! }); }
        catch { /* Optional observation cannot prevent ordinary acquisition. */ }
      }
      if (this.deliveredInputs && req.panelUrl && req.projectId !== DEBUG_SESSION_ID && req.hostArgs.includes('--display=desktop') && req.captureInputKinds?.some(k => k === 'mouse' || k === 'keyboard')) {
        const url = args.filter(a => a.startsWith('--url=')).at(-1)?.slice(6) ?? 'https://app.local/index.html';
        try { this.deliveredObserver = this.deliveredInputs.createProducer({ targetId: req.projectId, runEpoch: this.s.capture!.epoch, surfaceId: req.projectId, url, enabledKinds: req.captureInputKinds, origin: new URL(req.panelUrl).origin, routes: req.deliveredInputRoutes }); }
        catch { this.addLog('[panel] Optional delivered-input observation unavailable'); }
      }
      if (this.recordedInputs && req.recordedInput && req.panelUrl && req.projectId !== DEBUG_SESSION_ID) {
        const url = args.filter(a => a.startsWith('--url=')).at(-1)?.slice(6) ?? 'https://app.local/index.html';
        const label = (req.projectName ?? req.projectId).replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 160).trim() || 'App';
        this.nativeInput = new ManagedNativeInputRun(this.recordedInputs, { origin: new URL(req.panelUrl).origin,
          root: { url, appId: req.projectId, surfaceId: 'native-main', label, enabledKinds: req.recordedInput.enabledKinds }, approveDocument: req.recordedInput.approveDocument });
      }
      // The host keeps its logs and cache in the panel's folder; a packaged app uses its own.
      if (req.handTimeline === true && req.projectId !== DEBUG_SESSION_ID) timelineTicket = this.handTimelines.start(req.projectId);
      host = spawn(req.hostExe, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...handTimelineEnvironment(hostEnvironment, timelineTicket), APP_HOST_DATA_DIR: dataDir(), ...(req.logDir ? { APP_HOST_LOG_DIR: req.logDir } : {}), ...(reservation ? { APP_HAND_LEASE_TICKET: reservation.ticket } : {}), ...(placement ? { APP_MONITOR_PLACEMENT: placement.launch } : {}), ...(this.rawObserver ? { APP_RAW_HAND_OBSERVER: JSON.stringify(this.rawObserver.bootstrap) } : {}), ...(this.nativeInput ? { APP_RECORDED_INPUT: JSON.stringify(this.nativeInput.bootstrap) } : {}), ...(this.deliveredObserver ? { APP_DELIVERED_INPUT: JSON.stringify(this.deliveredObserver.bootstrap) } : {}) } });
      this.host = host;
      host.stdin!.on('error', error => this.addLog(`[panel] host control pipe: ${error.message}`));
      const child = host;
      const observation = this.rawObserver, input = this.nativeInput, delivered = this.deliveredObserver;
      placement?.begin(this.placementTimeoutMs);
      const onLine = (line: string) => {
        if (this.host !== child) return;
        const marker = line.indexOf('@delivered ');
        if (marker >= 0) {
          if (marker > 0) this.onHostLine(line.slice(0, marker));
          try { if (line.length - marker > 4096) throw new Error(); delivered?.attach(JSON.parse(line.slice(marker + 11))); if (delivered && this.deliveredObserver === delivered) this.adoptAppliedPause(delivered); }
          catch { delivered?.close('runtime-unsupported'); }
          return;
        }
        const shotAt = line.indexOf('@screenshot ');
        if (shotAt >= 0) {
          if (shotAt > 0) this.onHostLine(line.slice(0, shotAt));
          try { if (line.length - shotAt > 4096) throw new Error(); this.shotAnswered(JSON.parse(line.slice(shotAt + 12))); } catch { /* an unreadable answer ends in the capture's own timeout */ }
          return;
        }
        const inputAt = line.indexOf('@recorded-input ');
        if (inputAt >= 0) {
          if (inputAt > 0) this.onHostLine(line.slice(0, inputAt));
          try { if (line.length - inputAt > 4096) throw new Error(); input?.attach(JSON.parse(line.slice(inputAt + 16))); } catch { input?.close(); }
          return;
        }
        const at = line.indexOf('@rawhands ');
        if (at < 0) { this.onHostLine(line); return; }
        if (at > 0) this.onHostLine(line.slice(0, at));
        try { if (line.length - at > 4096) throw new Error(); observation?.attach(JSON.parse(line.slice(at + 10))); }
        catch { observation?.close('runtime-unsupported'); }
      };
      // Where the window opened is taken from this child's own standard output only, never from a log or error text.
      const out = new LineSplitter(line => {
        const at = placement ? line.indexOf(PLACEMENT_MARK) : -1;
        if (at < 0) { onLine(line); return; }
        if (at > 0) onLine(line.slice(0, at));
        if (this.host === child && epoch === this.startEpoch) placement!.record(line.slice(at + PLACEMENT_MARK.length));
      }), err = new LineSplitter(onLine);
      host.stdout!.setEncoding('utf8').on('data', (d: string) => out.push(d));
      host.stderr!.setEncoding('utf8').on('data', (d: string) => err.push(d));
      host.on('error', (e) => { this.addLog(`[panel] cannot start the host: ${e.message}`); placement?.settle(new Error(`cannot start the host: ${e.message}`)); });
      closed = this.hostClosed = new Promise<void>((resolve, reject) => {
        child.once('close', (code) => {
          this.handTimelines.stopped(timelineTicket);
          err.flush();
          this.onHostExit(child, code, out).then(() => {
            // Another running host is the better reason than a missing answer.
            if (code === EXIT_ALREADY_RUNNING && epoch === this.startEpoch) placement?.settle(new Error(this.s.warning ?? 'another host is already running'));
            placement?.unconfirmed();
          }).then(resolve, reject);
        });
      });
      this.set({ pid: host.pid ?? null });
      if (reservation) { if (!host.pid) throw new Error('Native host did not start'); await reservation.handoff(host.pid); current(); }
      // Reservation teardown is part of startup too: a failure must not orphan this child.
      await closeReservation();
      current();
      if (placement) { await placement.done; current(); }
      if (this.host === host && host.exitCode === null) { this.set({ phase: 'running' }); this.rawObserver?.running(); }
    } catch (error) {
      // What the host said about its screen explains the end better than what its closing broke.
      const e = placement?.failure ?? error;
      placement?.settle(e as Error);
      this.deliveredObserver?.close('source-retired'); this.deliveredObserver = null; this.appliedPause = null;
      this.nativeInput?.close(); this.nativeInput = null;
      this.rawObserver?.close('source-retired'); this.rawObserver = null;
      // Join this launch's child, not whatever a later launch may have installed. A kill
      // request is not proof of exit, including failed spawn and concurrent Stop paths.
      if (host && closed) await this.stopHost(host, closed, STOP_GRACE_MS);
      else this.handTimelines.stopped(timelineTicket);
      if (epoch === this.startEpoch) {
        this.stopDev();
        this.addLog(`[panel] ${(e as Error).message}`);
        this.set({ phase: 'idle', pid: null, channelUrl: null, devUrl: null, last: { projectId: req.projectId, exitCode: host?.exitCode ?? null, endedMs: Date.now(), lines: this.log.slice(-30), forced: host ? this.s.last?.forced ?? false : false }, warning: (e as Error).message });
      }
      throw e;
    } finally {
      if (this.placement === placement) this.placement = null;
      if (this.handReservation === reservation) this.handReservation = null;
      await closeReservation();
    }
  }

  private onHostLine(line: string): void {
    // A display runtime writes to the same stdout without line locking: a host line can arrive
    // glued to the end of one of its partial lines ("[clien@status {...}"). Split it off.
    const glued = line.search(/@(status|channel) /);
    if (glued > 0) {
      this.onHostLine(line.slice(0, glued));
      this.onHostLine(line.slice(glued));
      return;
    }
    const m = parseHostLine(line);
    if (m.kind === 'channel') this.set({ channelUrl: m.url });
    else if (m.kind === 'status') {
      const status = this.handText ? { ...m.status, handText: this.handText } : m.status;
      this.s = { ...this.s, status };
      this.emit('status', status);
      // A session makes the view switchable. The run's 2D / Perspective camera value stays what the run started with or
      // was switched to: the display's own stereo state (a 3D display may start mono) never changes that choice.
      const switchable = m.status.session === true;
      if (switchable !== this.s.switchable) this.set({ switchable });
    } else {
      const text = handStatusText(m.text);
      if (text) {
        this.handText = text;
        // Status lines arrive about once a second, but a preparing step can be quiet for longer.
        if (this.s.status) { this.s = { ...this.s, status: { ...this.s.status, handText: text } }; this.emit('status', this.s.status); }
      }
      this.addLog(m.text);
    }
  }

  private handText: string | null = null;

  private forced = false;

  private async onHostExit(host: ChildProcess, code: number | null, out: LineSplitter): Promise<void> {
    out.flush();
    if (this.host !== host) return;
    this.host = null;
    this.deliveredObserver?.close('source-retired'); this.deliveredObserver = null; this.appliedPause = null;
    this.nativeInput?.close(); this.nativeInput = null;
    this.rawObserver?.close('source-retired'); this.rawObserver = null;
    this.stopDev();
    const projectId = this.s.projectId!;
    const quick = this.s.startedMs !== null && Date.now() - this.s.startedMs < 5000;
    let warning = this.forced ? 'the host did not exit within 20 s and was ended by force: if the display stays in 3D or does not start next time, replug its USB and power' : null;
    let foreign: ForeignHost[] = [];
    if (code === EXIT_ALREADY_RUNNING && quick) {
      foreign = await this.findForeign();
      warning = `another host is already running${foreign.length ? `: ${foreign.map((f) => `${path.basename(f.exe)} (pid ${f.pid})`).join(', ')}` : ''}`;
    }
    this.addLog(`[panel] host exited with code ${code}`);
    this.set({ phase: 'idle', pid: null, channelUrl: null, devUrl: null, last: { projectId, exitCode: code, endedMs: Date.now(), lines: this.log.slice(-30), forced: this.forced }, warning, foreign });
    this.forced = false;
    this.emit('exit', code);
  }

  private stopDev(): void {
    this.runtimeMirror?.stop(); this.runtimeMirror = null;
    if (this.devHeadFile) { void fs.rm(this.devHeadFile, { force: true }); this.devHeadFile = null; }
    if (this.dev?.pid && this.dev.exitCode === null) void this.kill(this.dev.pid, true);
    this.dev = null;
  }

  /** Clean stop; forced only if the host is still there after the grace period. */
  async stop(graceMs = STOP_GRACE_MS): Promise<void> {
    const epoch = ++this.startEpoch;
    // A late answer from the host can no longer start this run.
    this.placement?.settle(new Error('Native launch was cancelled')); this.placement = null;
    // Snapshot the complete owned shutdown transaction before its first await. An old host
    // may exit and a replacement may start while applied lane cleanup is still pending.
    const input = this.nativeInput, observation = this.rawObserver, reservation = this.handReservation;
    const preview = this.preview, host = this.host, closed = this.hostClosed, dev = this.dev, projectId = this.s.projectId!;
    this.nativeInput = null; this.rawObserver = null; this.handReservation = null;
    // Announced before the input cleanup below, which can take seconds: every page shows the run state the panel
    // publishes, and the page that pressed Stop already shows Stopping.
    if (this.s.phase === 'starting' || this.s.phase === 'running') this.set({ phase: 'stopping' });
    this.deliveredObserver?.close('source-retired'); this.deliveredObserver = null; this.appliedPause = null;
    await input?.stop(); // actual cleanup while the old document and live producer still exist
    observation?.close('source-retired');
    await reservation?.close();
    const current = () => this.startEpoch === epoch;
    if (!current()) { if (host && closed) await closed; return; }
    if (preview?.pid) {
      this.previewStopping = true;
      this.set({ phase: 'stopping' });
      const exited = new Promise<void>((resolve) => preview.once('close', () => resolve()));
      await this.kill(preview.pid, true);
      const done = await Promise.race([exited.then(() => true), sleep(Math.min(graceMs, 5_000)).then(() => false)]);
      if (!done && current() && this.preview === preview) {
        this.preview = null;
        this.previewStopping = false;
        this.stopDev();
        this.addLog('[panel] preview browser stopped');
        this.set({ phase: 'idle', pid: null, devUrl: null, last: { projectId, exitCode: null, endedMs: Date.now(), lines: this.log.slice(-30), forced: true } });
      }
      while (current() && this.preview === preview && this.s.phase !== 'idle') await sleep(20);
      return;
    }
    if (!host?.pid) {
      if (dev?.pid && dev.exitCode === null) {
        this.set({ phase: 'stopping' });
        this.dev = null;
        await this.kill(dev.pid, true);
        if (!current()) return;
        this.addLog('[panel] dev preview stopped');
        this.set({ phase: 'idle', pid: null, devUrl: null, last: { projectId, exitCode: null, endedMs: Date.now(), lines: this.log.slice(-30), forced: false } });
      } else {
        this.stopDev();
        if (this.s.phase !== 'idle') this.set({ phase: 'idle' });
      }
      return;
    }
    await this.stopHost(host, closed!, graceMs);
  }

  /** Keep ownership until the designated child's close handler has finished. */
  private async stopHost(host: ChildProcess, closed: Promise<void>, graceMs: number): Promise<void> {
    if (this.host !== host) { await closed; return; }
    this.set({ phase: 'stopping' });
    if (!host.pid || host.exitCode !== null || host.signalCode !== null) { await closed; return; }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const hidden = host.spawnargs.includes('--background=on') || host.spawnargs.includes('--background=1');
      await this.kill(host.pid, false, hidden);
      const done = await Promise.race([closed.then(() => true), new Promise<false>(resolve => { timer = setTimeout(() => resolve(false), graceMs); })]);
      if (!done && this.host === host) {
        this.forced = true;
        this.addLog(`[panel] the host did not exit within ${graceMs / 1000} s: ending it by force`);
        await this.kill(host.pid, true);
      }
      await closed;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Bounded app-shell closure cannot stop a native host or a stale/stopping preview. */
  async closePreview(): Promise<void> {
    if (!this.preview || this.s.phase !== 'running') throw new Error('no browser preview is running');
    await this.stop();
  }

  private shots = new Map<string, { resolve(stereo: boolean): void; reject(error: Error): void }>();
  private shotAnswered(answer: { id?: unknown; ok?: unknown; stereo?: unknown }): void {
    const waiting = typeof answer.id === 'string' ? this.shots.get(answer.id) : undefined;
    if (!waiting) return;
    if (answer.ok === true) waiting.resolve(answer.stereo === true);
    else waiting.reject(new Error('The display host could not save its page'));
  }

  /**
   * Has the running display host save its page, as drawn, to `file` as a PNG. Resolves with whether the view was in 3D
   * when it was saved, so a stereo capture keeps both eyes side by side. A host built before this command never answers.
   */
  captureHostPage(file: string, timeoutMs = SCREENSHOT_TIMEOUT_MS): Promise<{ stereo: boolean }> {
    const child = this.host, pipe = child?.stdin;
    if (!child || this.s.phase !== 'running' || !pipe?.writable || typeof this.s.status?.frameGovernor !== 'boolean') return Promise.reject(new Error('The display host is not running'));
    // One line, `c<id>,<path>`: the id comes back in the host's answer, and the path may hold commas.
    if (/[\r\n\0]/.test(file)) return Promise.reject(new Error('The screenshot path is not valid'));
    const id = randomUUID().replaceAll('-', '').slice(0, 12);
    return new Promise((resolve, reject) => {
      const finish = (error?: Error, stereo = false) => {
        clearTimeout(timer); this.shots.delete(id); this.off('state', ended);
        if (error) reject(error); else resolve({ stereo });
      };
      const ended = () => { if (this.host !== child || this.s.phase !== 'running') finish(new Error('The run ended before the screenshot was saved')); };
      const timer = setTimeout(() => finish(new Error('The display host did not answer the screenshot request')), timeoutMs);
      this.shots.set(id, { resolve: stereo => finish(undefined, stereo), reject: error => finish(error) });
      this.on('state', ended);
      pipe.write(`c${id},${file}\n`, error => { if (error) finish(error); });
    });
  }

  /** The running browser preview's page as a PNG, read through the connection its browser was started with. */
  async capturePreviewPage(): Promise<Buffer> {
    const child = this.preview;
    if (!child || this.s.phase !== 'running' || this.s.platform !== 'browser') throw new Error('No browser preview is running');
    const capture = previewPageCapture(child);
    if (!capture) throw new Error('This browser was not started with a screenshot connection. Stop the preview and start it again.');
    return capture();
  }

  /** Publishes the accepted browser projection so the panel follows the live preview, not its launch preference. */
  setPreviewView(flat: boolean): void {
    if (!this.preview || this.s.phase !== 'running') throw new Error('no browser preview is running');
    if (this.s.flat !== flat) this.set({ flat });
  }

  /** Changes the managed mono camera projection and, for a display session, its physical 2D/3D view. */
  async setView(flat: boolean): Promise<void> {
    if (this.s.phase !== 'running' || !this.s.channelUrl) throw new Error('no app is running');
    if (this.s.switchView && !this.s.switchable) throw new Error('this host cannot switch between 2D and 3D: its display has no switchable session');
    await this.sendProjection(this.s.channelUrl, flat);
    if (this.s.switchView) await this.send(this.s.channelUrl, !flat);
    this.addLog(`[panel] asked the host for ${flat ? '2D / Orthographic' : '3D / Perspective'}`);
    this.set({ flat });  // projection applies at once; a switchable host's next status line confirms the view
  }

  /**
   * Has the running host listen for another Debug overlay shortcut. Only a host that reports the shortcut it listens for
   * reads the command: an older one would take the shortcut's digits as frame-governor switches.
   */
  setDebugShortcut(shortcut: string): void {
    const pipe = this.host?.stdin;
    if (this.s.phase !== 'running' || !pipe?.writable || typeof this.s.status?.debugShortcut !== 'string' || !validShortcut(shortcut)) return;
    pipe.write(`k${shortcut}\n`);
    this.addLog(`[panel] asked the host to show the Debug overlay with ${shortcut}`);
  }

  /** A write reaching the pipe does not establish that the browser applied the new limit. */
  setFrameGovernor(projectId: string, runEpoch: string, enabled: boolean): Promise<HostStatusLine> {
    return this.governorCommand(projectId, runEpoch, enabled ? '1' : '0', status => status.frameGovernor === enabled);
  }

  /** Sync render with tracking's steppers for this run only. The host starts again from the full rate, as switching it on does. */
  setFrameGovernorTuning(projectId: string, runEpoch: string, tuning: GovernorTuning): Promise<HostStatusLine> {
    return this.governorCommand(projectId, runEpoch, `t${tuning.frameGovernorMinFps},${tuning.frameGovernorTargetHz},${tuning.frameGovernorStepFps}\n`,
      status => GOVERNOR_TUNING.every(setting => status[setting.key] === tuning[setting.key]), true);
  }

  private async governorCommand(projectId: string, runEpoch: string, command: string, applied: (status: HostStatusLine) => boolean, tuning = false): Promise<HostStatusLine> {
    const child = this.host, pipe = child?.stdin;
    const current = () => child === this.host && this.s.phase === 'running' && this.s.projectId === projectId && this.s.capture?.epoch === runEpoch;
    if (!child || !pipe?.writable || projectId === DEBUG_SESSION_ID || !current() || typeof this.s.status?.frameGovernor !== 'boolean'
      || (tuning && GOVERNOR_TUNING.some(setting => typeof this.s.status![setting.key] !== 'number')))
      throw new Error('Sync render with tracking is unavailable for this run');
    if (this.governorPending === child) throw new Error('A Sync render with tracking change is already pending');
    if (applied(this.s.status)) return this.s.status;
    this.governorPending = child;
    try {
      return await new Promise<HostStatusLine>((resolve, reject) => {
        const finish = (error?: Error, status?: HostStatusLine) => {
          clearTimeout(timer);
          this.off('status', reported);
          this.off('state', changed);
          pipe.off('error', finish);
          if (error) reject(error);
          else resolve(status!);
        };
        const changed = () => { if (!current()) finish(new Error('The desktop run ended')); };
        const reported = (status: HostStatusLine) => {
          if (!current()) return changed();
          if (applied(status) && status.pageFpsCap === 60) finish(undefined, status);
        };
        const timer = setTimeout(() => finish(new Error('The host did not confirm Sync render with tracking')), 3000);
        this.on('status', reported);
        this.on('state', changed);
        pipe.once('error', finish);
        pipe.write(command);
      });
    } finally {
      if (this.governorPending === child) this.governorPending = null;
    }
  }

  /** Show or hide input debug images during a run without restarting the host. */
  async setCameras(enabled: boolean): Promise<void> {
    if (this.s.phase !== 'running' || !this.s.channelUrl) throw new Error('no app is running');
    if (!this.s.cameraAvailable) throw new Error('this app has no input camera views');
    await this.sendCameras(this.s.channelUrl, enabled);
    this.set({ cameraView: enabled });
  }

  /** The host printed its observer receipt: from now on its document hook owns Pause (the host never sends kPause=1). */
  adoptAppliedPause(producer: DeliveredProducer): void {
    const run: AppliedPauseRun = { producer, authority: appliedPauseAuthority(producer.bootstrap.token), runEpoch: producer.info.runEpoch, documentEpoch: null, sourceEpoch: null, revision: 0, commandId: null, paused: false, pending: null };
    this.appliedPause = run;
    // The document's own in-band record confirms an edge even when the host result is lost or held.
    producer.onControl = event => { if (this.appliedPause === run && event.phase === 'applied') this.settleAppliedPause(run, { kind: 'control', runEpoch: run.runEpoch, phase: 'applied', commandId: event.commandId, revision: event.revision, paused: event.paused, documentEpoch: event.documentEpoch, sequence: event.sequence }); };
  }
  private settleAppliedPause(run: AppliedPauseRun, result: AppliedPauseResult): void {
    const pending = run.pending; if (!pending || this.appliedPause !== run || result.runEpoch !== run.runEpoch) return;
    const own = result.commandId === pending.commandId && result.revision === pending.revision;
    if (result.phase === 'applied' && own && result.paused === pending.paused) { run.revision = pending.revision; run.commandId = pending.commandId; run.paused = pending.paused; }
    else if ((result.phase === 'refused' && own) || (result.phase === 'status' && result.status === 'unknown' && result.commandId === pending.commandId)) {
      // Not applied: the host's own applied state stays authoritative (a refusal consumes no state).
      const applied = result.applied; if (!applied || typeof applied.paused !== 'boolean' || !Number.isSafeInteger(applied.revision)) return;
      run.revision = applied.revision; run.commandId = applied.commandId; run.paused = applied.paused;
    } else return;
    run.pending = null; if (result.phase !== 'status') run.producer.receipt(result);
    this.addLog(`[panel] ${run.paused ? 'paused' : 'resumed'} the app (applied revision ${run.revision})`);
    this.set({ paused: run.paused, ...(this.s.capture ? { capture: { ...this.s.capture, pauseKnown: true, changedAtMs: performance.now() } } : {}) });
  }
  private async reconcileAppliedPause(run: AppliedPauseRun, url: string, exchange: AppliedPauseExchange): Promise<void> {
    const pending = run.pending; if (!pending) return;
    // One status query keyed by the command: never a resend.
    try { this.settleAppliedPause(run, await exchange(url, APPLIED_PAUSE_STATUS, { commandId: pending.commandId, authority: run.authority }, r => r.runEpoch === run.runEpoch && r.commandId === pending.commandId)); } catch { /* still unknown */ }
  }
  private async setAppliedPaused(run: AppliedPauseRun, paused: boolean, exchange: AppliedPauseExchange, epoch: number, url: string): Promise<void> {
    const current = () => this.startEpoch === epoch && this.s.phase === 'running' && this.s.channelUrl === url && this.appliedPause === run;
    if (!current()) throw new Error('Pause target retired');
    if (run.pending) { await this.reconcileAppliedPause(run, url, exchange); if (!current()) throw new Error('Pause target retired'); if (run.pending) throw new Error('Previous Pause application is unverified'); }
    let command: AppliedPauseCommand;
    try { command = run.producer.command(paused); }
    catch (error) {
      if ((error as Error).message === 'control-uncertain') throw new Error('Previous Pause application is unverified');
      // Observation retired (or never registered): the hook still owns Pause, possibly in a newer document. Ask the
      // host which document its hook serves now and the run's applied state; that document's receipts decide.
      let now: AppliedPauseResult | null = null;
      try { now = await exchange(url, APPLIED_PAUSE_STATUS, { authority: run.authority }, r => r.runEpoch === run.runEpoch && r.phase === 'status' && r.status === 'current'); } catch { /* unreachable host */ }
      if (!current()) throw new Error('Pause target retired');
      const applied = now?.applied;
      if (!now || !applied || typeof applied.paused !== 'boolean' || !Number.isSafeInteger(applied.revision)) throw new Error('the host did not report the current Pause state');
      if (!now.documentEpoch || !now.sourceEpoch) throw new Error('the app has no registered document yet');
      run.revision = applied.revision; run.commandId = applied.commandId; run.paused = applied.paused;
      command = { version: 1, runEpoch: run.runEpoch, documentEpoch: now.documentEpoch, sourceEpoch: now.sourceEpoch, commandId: randomUUID(), revision: applied.revision + 1, baseRevision: applied.revision, paused };
    }
    run.documentEpoch = command.documentEpoch; run.sourceEpoch = command.sourceEpoch; run.revision = command.baseRevision; run.pending = command;
    // Uncertainty is published at intent, before anything is sent.
    if (this.s.capture) this.set({ capture: { ...this.s.capture, pauseKnown: false, changedAtMs: performance.now() } });
    let result: AppliedPauseResult | null = null;
    try { result = await exchange(url, SET_APPLIED_PAUSE, { ...command, authority: run.authority }, r => r.runEpoch === run.runEpoch && r.commandId === command.commandId && r.revision === command.revision && (r.phase === 'applied' || r.phase === 'refused')); }
    catch { if (current()) await this.reconcileAppliedPause(run, url, exchange); }
    if (!current()) throw new Error('Pause target retired');
    if (result) this.settleAppliedPause(run, result);
    if (run.pending === command) throw new Error('Pause application was not confirmed');
    // The host result can overtake the document's own in-band record, which the live producer still waits for. Wait for
    // it (bounded by the producer's deadline, which retires the source), so an immediate opposite edge is not refused.
    if (result?.phase === 'applied' && result.sequence !== null && result.sequence !== undefined) {
      const until = performance.now() + DELIVERED_CONTROL_DEADLINE_MS + 100;
      while (run.producer.uncertain && current() && performance.now() < until) await new Promise(r => setTimeout(r, 5));
    }
    if (result?.phase === 'refused') throw new Error(`Pause refused: ${result.reason ?? 'refused'}`);
  }

  /** Pause holds the running app's frame loop; the last frame stays on screen until Resume. */
  async setPaused(paused: boolean, send = sendSetPause, exchange: AppliedPauseExchange = exchangeAppliedPause): Promise<void> {
    if (this.s.phase !== 'running' || !this.s.channelUrl || (this.s.headset && !this.s.headset.frameReady)) throw new Error('no native app is running');
    const epoch=this.startEpoch,url=this.s.channelUrl;
    // One Pause application at a time, as on the legacy path: a second call never interleaves its status query or command
    // with an edge still in flight, so the panel's paused state follows the host's applied order.
    if (this.appliedPause) {
      // Idle: start now, so uncertainty is still published at intent, synchronously with the call. Busy: queue behind.
      const run=this.appliedPause,start=()=>this.setAppliedPaused(run,paused,exchange,epoch,url);
      const work=this.appliedPauseCalls>0?this.pauseWork.catch(()=>{}).then(start):start();
      this.appliedPauseCalls++;const tracked=work.finally(()=>{this.appliedPauseCalls--;});this.pauseWork=tracked;return tracked;
    }
    const current=()=>this.startEpoch===epoch&&this.s.phase==='running'&&this.s.channelUrl===url;
    const work=this.pauseWork.catch(()=>{}).then(async()=>{
      if(!current())throw new Error('Pause target retired');const sentAt=performance.now();
      try{await send(url,paused);}catch(error){if(current()&&this.s.capture)this.set({capture:{...this.s.capture,pauseKnown:false,changedAtMs:sentAt}});throw error;}
      if(!current())throw new Error('Pause target retired');
      this.addLog(`[panel] ${paused ? 'paused' : 'resumed'} the app's frame loop`);
      this.set({paused,...(this.s.capture?{capture:{...this.s.capture,pauseKnown:true,changedAtMs:performance.now()}}:{})});
    });this.pauseWork=work;await work;
  }

  /** Stops a host the panel did not start, the clean way. */
  async stopForeign(pid: number): Promise<void> {
    await this.kill(pid, false);
    this.set({ foreign: this.s.foreign.filter((f) => f.pid !== pid) });
  }
}
