// The panel-owned browser window of a preview: which browser, which screen, and proof that it is there.
import { execFile, spawn, type ChildProcess, type StdioOptions } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { CdpPipe } from './cdp-pipe.ts';
import { PANEL_DIR } from './env.ts';
import type { Monitor } from './monitors.ts';
import { HttpError } from './http.ts';
import { identifiedMonitors, monitorUnavailable, type MonitorPlacement } from './run-local-bindings.ts';
import { openBidiSession } from './webdriver-bidi.ts';

/** The screen the one window of a browser is on (its current Windows name), or why there is no single answer. */
export type PreviewWindowPlace = { device: string } | { device: null; reason: 'missing' | 'ambiguous' };
export interface PreviewLaunch {
  /** Called as soon as the browser is started, so its owner can end it while its screen is still being checked. */
  started(child: ChildProcess): void;
  monitors(): Promise<Monitor[]>;
  /** The chosen screen's label, for a refusal. */
  label?: string;
  window?: (pid: number, device: string) => Promise<PreviewWindowPlace>;
  /** Hears the details of a refused or early-ended launch, for the panel's log (never for the page). */
  log?: (line: string) => void;
  execute?: typeof execFile;
  start?: typeof spawn;
}
const WINDOW_DEADLINE_MS = 15_000;
const END_PROFILE_BROWSERS = 'Get-CimInstance Win32_Process -Filter "Name = \'chrome.exe\'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($env:XRB_PREVIEW_PROFILE) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }';
/** Finding the requesting browser runs PowerShell; a launch holds the panel's one-preview lock, so that step must end. */
const LOCATE_DEADLINE_MS = 15_000;
const misplaced = (label: string, why: string, reason: string, log?: string) => new HttpError(409, `${label}: ${why}, so it was closed. Try again, or choose another monitor.`, { reason, ...(log ? { log } : {}) });

/** What a browser that has just started tells about its own end: its last error lines and how long it lived. */
interface StartedBrowser { startedAt: number; elevated: boolean; errors: string[] }
const startedBrowsers = new WeakMap<ChildProcess, StartedBrowser>();

/** Drive paths, the signed-in user's name and URLs are removed, so the line can be shared as it stands. */
export function scrubbedBrowserLine(line: string, user = os.userInfo().username): string {
  const scrubbed = line.replace(/https?:\/\/\S+/gi, '<url>').replace(/[A-Za-z]:[\\/][^\s'"]*/g, '<path>');
  return user ? scrubbed.split(user).join('<user>') : scrubbed;
}
function exitDetail(child: ChildProcess, code: number | null, signal: NodeJS.Signals | null): string {
  const info = startedBrowsers.get(child);
  const errors = info?.errors.length ? `: ${info.errors.join(' | ')}` : '';
  return `exit code ${code ?? `none (${signal ?? 'unknown'})`} after ${info ? Date.now() - info.startedAt : '?'} ms, elevated ${info ? (info.elevated ? 'yes' : 'no') : 'unknown'}${errors}`;
}

/** How Screenshots reads each started preview's page as a PNG, set as its browser starts. */
const pageCaptures = new WeakMap<ChildProcess, () => Promise<Buffer>>();
export const previewPageCapture = (child: ChildProcess): (() => Promise<Buffer>) | undefined => pageCaptures.get(child);

/** The engines of mainstream browsers on Windows: each is built on Chromium or on Firefox's Gecko. */
export type BrowserEngine = 'chromium' | 'gecko';

/**
 * The engine of the browser at `executable`, read from its program files rather than its name, so a renamed or rebranded
 * browser (LibreWolf, Waterfox, Brave, Opera, Vivaldi) is started the way its engine expects. A Gecko browser keeps its
 * engine library, xul.dll, beside the program; no Chromium browser ships xul.dll.
 */
export async function browserEngine(executable: string): Promise<BrowserEngine> {
  try { await fs.access(path.join(path.dirname(executable), 'xul.dll')); return 'gecko'; } catch { return 'chromium'; }
}

export function previewWindowPlace(pid: number, device?: string, execute: typeof execFile = execFile): Promise<PreviewWindowPlace> {
  return new Promise(resolve => {
    execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(PANEL_DIR, 'src/preview-window.ps1'), String(pid), String(WINDOW_DEADLINE_MS), ...(device ? [device] : [])],
      { windowsHide: true, timeout: WINDOW_DEADLINE_MS + 10_000, encoding: 'utf8' }, (error, stdout) => {
        try {
          const found = JSON.parse(String(stdout).trim()) as { device?: unknown; reason?: unknown };
          if (!error && typeof found.device === 'string' && found.device.length <= 64) return resolve({ device: found.device });
          resolve({ device: null, reason: found.reason === 'ambiguous' ? 'ambiguous' : 'missing' });
        } catch { resolve({ device: null, reason: 'missing' }); }
      });
  });
}

/**
 * Starts one panel-owned window of the requesting browser. On the primary screen that is all. A chosen screen is looked up
 * again just before the start, and the result is returned only after the browser's own window was found on it. Any other
 * outcome is the screen's refusal, never another screen; ending the started browser is up to whoever `started` told.
 */
export async function launchPreviewBrowser(url: string, clientPort: number, placement: MonitorPlacement, fullscreen: boolean, launch: PreviewLaunch): Promise<ChildProcess> {
  if (!Number.isInteger(clientPort) || clientPort < 1 || clientPort > 65535) throw new Error('cannot identify the requesting browser');
  const { execute = execFile, start = spawn, window = previewWindowPlace } = launch;
  if (placement.kind === 'primary') {
    const child = await openPreviewWindow(url, clientPort, null, fullscreen, execute, start); launch.started(child);
    // Nothing on this path waits for a window, so an early end is only visible here; a forced end by Stop gives code 1.
    child.once('close', (code, signal) => { if (code !== 1 && Date.now() - (startedBrowsers.get(child)?.startedAt ?? 0) < WINDOW_DEADLINE_MS) launch.log?.(`Browser ended before its window could be confirmed: ${exitDetail(child, code, signal)}`); });
    return child;
  }
  const label = launch.label ?? 'Selected monitor';
  const screen = async () => identifiedMonitors(await launch.monitors()).find(monitor => monitor.targetKey === placement.targetKey)?.device ?? null;
  const wanted = await screen();
  if (!wanted) throw monitorUnavailable(label);
  const child = await openPreviewWindow(url, clientPort, wanted, fullscreen, execute, start, () => monitorUnavailable(label));
  let exited = !child.pid; child.once('exit', () => { exited = true; });
  // The browser's last words can arrive just after its exit; 'close' follows once its pipes are drained.
  const closed = new Promise<string>(resolve => child.once('close', (code, signal) => resolve(exitDetail(child, code, signal))));
  launch.started(child);
  const place = exited ? null : await window(child.pid!, wanted);
  if (exited) throw misplaced(label, 'the browser exited before its window appeared', 'preview-window-closed', await Promise.race([closed, new Promise<string>(resolve => setTimeout(() => resolve(exitDetail(child, child.exitCode, child.signalCode)), 500).unref())]));
  if (!place?.device) throw place && 'reason' in place && place.reason === 'ambiguous'
    ? misplaced(label, 'the browser showed more than one window', 'preview-window-ambiguous')
    : misplaced(label, `the browser window did not appear within ${WINDOW_DEADLINE_MS / 1000} seconds`, 'preview-window-missing');
  // The window's screen is compared with what that name means now: Windows can give it to another screen meanwhile.
  const now = await screen();
  if (!now) throw monitorUnavailable(label);
  if (now.toUpperCase() !== place.device.toUpperCase()) throw misplaced(label, 'the browser window opened on a different monitor', 'preview-window-misplaced');
  return child;
}

/** One screen as Windows Forms reports it. */
export interface ScreenBounds { device: string; primary: boolean; x: number; y: number; width: number; height: number }
/**
 * Where the chosen screen (or the primary one) lies in the coordinates Chromium's window position uses, with the main
 * screen at 0,0. Screen.Bounds can mix physical origins with effective sizes on mixed-DPI desktops, so an origin is
 * rebuilt from the effective widths and heights of the screens between it and the main screen. Null unless exactly one
 * screen is chosen.
 */
export function previewScreenBox(screens: readonly ScreenBounds[] | undefined, device: string | null): { left: number; top: number; width: number; height: number } | null {
  const all = (screens ?? []).filter(item => item && [item.x, item.y, item.width, item.height].every(Number.isFinite));
  const chosen = all.filter(item => device ? item.device === device : item.primary), main = all.find(item => item.primary);
  if (chosen.length !== 1 || !main) return null;
  const at = chosen[0], sum = (list: readonly ScreenBounds[], size: 'width' | 'height') => list.reduce((total, item) => total + item[size], 0);
  const sameRows = all.filter(item => item.y < at.y + at.height && item.y + item.height > at.y), sameColumns = all.filter(item => item.x < at.x + at.width && item.x + item.width > at.x);
  const left = at.x > main.x ? sum(sameRows.filter(item => item.x >= main.x && item.x < at.x), 'width') : at.x < main.x ? -sum(sameRows.filter(item => item.x >= at.x && item.x < main.x), 'width') : 0;
  const top = at.y > main.y ? sum(sameColumns.filter(item => item.y >= main.y && item.y < at.y), 'height') : at.y < main.y ? -sum(sameColumns.filter(item => item.y >= at.y && item.y < main.y), 'height') : 0;
  return { left: Math.trunc(left), top: Math.trunc(top), width: Math.trunc(at.width), height: Math.trunc(at.height) };
}

function openPreviewWindow(url: string, clientPort: number, device: string | null, fullscreen: boolean, execute: typeof execFile, start: typeof spawn, missing?: () => Error): Promise<ChildProcess> {
  const script = [
    `$p = Get-NetTCPConnection -State Established -LocalPort ${clientPort} -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess;`,
    'if ($p) {',
    '  $exe = (Get-CimInstance Win32_Process -Filter "ProcessId = $p").ExecutablePath;',
    '  Add-Type -AssemblyName System.Windows.Forms;',
    '  $screens = @([System.Windows.Forms.Screen]::AllScreens | ForEach-Object { [PSCustomObject]@{ device = $_.DeviceName; primary = $_.Primary; x = $_.Bounds.X; y = $_.Bounds.Y; width = $_.Bounds.Width; height = $_.Bounds.Height } });',
    '  $elevated = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator);',
    '  [PSCustomObject]@{ executable = $exe; screens = $screens; elevated = $elevated } | ConvertTo-Json -Compress -Depth 3;',
    '}',
  ].join(' ');
  return new Promise((resolve, reject) => {
    execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: LOCATE_DEADLINE_MS, env: { ...process.env, XRB_PREVIEW_SCREEN: device ?? '' } }, async (error, stdout) => {
      let resolved: { executable?: string; screens?: ScreenBounds[]; elevated?: boolean } | null = null;
      try { resolved = JSON.parse(String(stdout ?? '').trim()); } catch { /* handled below */ }
      const executable = resolved?.executable?.trim(), box = previewScreenBox(resolved?.screens, device);
      if (error?.killed) return reject(new HttpError(409, `Finding the requesting browser took longer than ${LOCATE_DEADLINE_MS / 1000} seconds. Try again.`, { reason: 'preview-browser-timeout' }));
      if (error || !executable || !box) return reject(missing && !error ? missing() : new Error('cannot identify the requesting browser executable or display'));
      try {
        const profile = path.join(os.tmpdir(), `xr-build-preview-${randomUUID()}`);
        const screenLeft = box.left, screenTop = box.top, screenWidth = Math.max(320, box.width || 1520), screenHeight = Math.max(240, box.height || 856);
        // Windowed browser previews match the native host's 1520 x 856 outer target, while retaining
        // a safety margin when the selected display is smaller.
        const width = fullscreen ? screenWidth : Math.max(320, Math.min(1520, screenWidth - 80));
        const height = fullscreen ? screenHeight : Math.max(240, Math.min(856, screenHeight - 80));
        const left = fullscreen ? screenLeft : screenLeft + Math.floor((screenWidth - width) / 2);
        const top = fullscreen ? screenTop : screenTop + Math.floor((screenHeight - height) / 2);
        const engine = ENGINES[await browserEngine(executable)];
        // Hiding a GUI subprocess leaves Chromium's DWM surface blank even though its WebGL page is running.
        const child = start(executable, engine.args(profile, url, { left, top, width, height }, fullscreen), { detached: true, stdio: engine.stdio, windowsHide: false });
        const info: StartedBrowser = { startedAt: Date.now(), elevated: resolved?.elevated === true, errors: [] };
        startedBrowsers.set(child, info);
        // Read continuously so the browser never blocks on a full pipe; only the last lines are kept.
        let partial = '';
        const keep = (line: string) => { if (line.trim()) info.errors = [...info.errors, scrubbedBrowserLine(line.trim()).slice(0, 300)].slice(-4); };
        (child.stderr as Readable | null)?.on('data', (chunk: Buffer) => {
          const lines = (partial + chunk.toString('utf8')).split(/\r?\n/); partial = lines.pop() ?? '';
          lines.forEach(keep);
        }).on('error', () => {});
        child.once('exit', () => {
          keep(partial);
          // A browser that handed its window to another process leaves that process behind with the same profile.
          execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', END_PROFILE_BROWSERS],
            { windowsHide: true, timeout: LOCATE_DEADLINE_MS, env: { ...process.env, XRB_PREVIEW_PROFILE: profile } }, () => {});
          setTimeout(() => void fs.rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }).catch(() => {}), 1_000);
        });
        pageCaptures.set(child, engine.capture(child, profile));
        resolve(child);
      } catch (launchError) { reject(launchError); }
    });
  });
}

type WindowBox = { left: number; top: number; width: number; height: number };
interface PreviewEngine {
  args(profile: string, url: string, box: WindowBox, fullscreen: boolean): string[];
  stdio: StdioOptions;
  /** Opens the way Screenshots reads the page of `child`, which has just started with `profile`. */
  capture(child: ChildProcess, profile: string): () => Promise<Buffer>;
}

const ENGINES: Record<BrowserEngine, PreviewEngine> = {
  chromium: {
    args: (profile, url, { left, top, width, height }, fullscreen) =>
      [`--user-data-dir=${profile}`, '--no-first-run', '--remote-debugging-pipe',
        // Started by an administrator, Chrome relaunches itself without those rights; the copy lacks the pipe handles and exits at once.
        '--do-not-de-elevate', '--enable-logging=stderr', '--log-level=2', '--new-window', `--window-position=${left},${top}`, `--window-size=${width},${height}`, ...(fullscreen ? ['--kiosk'] : []), url],
    // The two pipe handles Screenshots reads the page through (stdio 3 and 4); closing them ends the browser. Stderr carries its errors.
    stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'],
    capture(child) {
      let pipe: CdpPipe | undefined;
      return () => {
        const [, , , toBrowser, fromBrowser] = child.stdio;
        if (!toBrowser || !fromBrowser) return Promise.reject(new Error('This browser was not started with a screenshot connection'));
        return (pipe ??= new CdpPipe(toBrowser as Writable, fromBrowser as Readable)).capturePage();
      };
    },
  },
  gecko: {
    // The launcher process hands the window to a child and exits at once unless told to wait for the browser; the panel
    // would then count the preview as ended while its window stays open out of Stop's reach.
    args: (profile, url, { left, top, width, height }, fullscreen) =>
      ['--new-instance', '--wait-for-browser', '--profile', profile, '--remote-debugging-port', '0', '--left', String(left), '--top', String(top), '--width', String(width), '--height', String(height), fullscreen ? '--kiosk' : '--new-window', url],
    stdio: 'ignore',
    capture(child, profile) {
      const session = openBidiSession(profile, { ended: () => child.exitCode !== null || child.signalCode !== null });
      // A failed session is reported by the capture that needs it, not when nobody asked for a picture.
      session.catch(() => {});
      child.once('exit', () => void session.then(open => open.close(), () => {}));
      return async () => (await session).capturePage();
    },
  },
};
