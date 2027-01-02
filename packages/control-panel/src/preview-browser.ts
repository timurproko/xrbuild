// The panel-owned browser window of a preview: which browser, which screen, and proof that it is there.
import { execFile, spawn, type ChildProcess, type StdioOptions } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { bindPreview, type OwnedPreview } from './browser-video.ts';
import { PANEL_DIR } from './env.ts';
import { removeHeldFolder } from './held-folder.ts';
import type { Monitor } from './monitors.ts';
import { HttpError } from './http.ts';
import { identifiedMonitors, monitorUnavailable, type MonitorPlacement } from './run-local-bindings.ts';
import { openBidiSession } from './webdriver-bidi.ts';

/** The screen the one window of a browser is on (its current Windows name), or why there is no single answer. */
export type PreviewWindowPlace = { device: string } | { device: null; reason: 'missing' | 'ambiguous' };
export interface PreviewLaunch {
  /** Called as soon as the browser is started, so its owner can end it while its screen is still being checked. It throws for a launch that was stopped. */
  started(child: ChildProcess): void;
  /** False once the launch was stopped: no browser is started for it. */
  current?: () => boolean;
  monitors(): Promise<Monitor[]>;
  /** The chosen screen's label, for a refusal. */
  label?: string;
  /** Ends at once when `signal` aborts. An empty `device` accepts the one window wherever it is. */
  window?: (pid: number, device: string, signal?: AbortSignal) => Promise<PreviewWindowPlace>;
  /** Hears the details of a refused or early-ended launch, for the panel's log (never for the page). */
  log?: (line: string) => void;
  /** The caller's own failure summary carries the early exit's full detail, so the diagnostic line names only the exit. */
  summarized?: boolean;
  execute?: typeof execFile;
  start?: typeof spawn;
  /** The folder the browser's profile is made in and old profiles are removed from; the system temp folder by default. */
  profileRoot?: string;
}
const WINDOW_DEADLINE_MS = 15_000;
// Any program name: the requesting browser may be Edge, Brave, Vivaldi or a Firefox build, and a relaunched copy keeps the profile.
// Their open files keep the profile until they have exited, so the script waits for that (at most 10 seconds).
// It ends with a second read: a process still naming the profile after the wait exits 3, and a read that failed exits 4.
const END_PROFILE_BROWSERS = "$ErrorActionPreference = 'Stop'; try { $named = { @(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -and $_.CommandLine.Contains($env:XRB_PREVIEW_PROFILE) } | ForEach-Object { $_.ProcessId }) }; " +
  '$ids = & $named; if ($ids.Count) { Stop-Process -Id $ids -Force -ErrorAction SilentlyContinue; Wait-Process -Id $ids -Timeout 10 -ErrorAction SilentlyContinue }; ' +
  'if ((& $named).Count) { exit 3 } } catch { exit 4 }';
const END_PROFILE_DEADLINE_MS = 30_000;
/** A preview's browser profile: `xr-build-preview-<uuid>` below the profile root. */
const PROFILE_NAME = /^xr-build-preview-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The command lines of running processes that name a preview profile, as a JSON array of strings.
const PROFILES_NAMED = "ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -and " +
  "$_.CommandLine.IndexOf('xr-build-preview-', [StringComparison]::OrdinalIgnoreCase) -ge 0 } | ForEach-Object { [string]$_.CommandLine })";
/** This panel's profiles, from their browser's start until their removal was tried: a later launch leaves them alone. */
const ownProfiles = new Set<string>();
/** Finding the requesting browser runs PowerShell; a launch holds the panel's one-preview lock, so that step must end. */
const LOCATE_DEADLINE_MS = 15_000;
const misplaced = (label: string, why: string, reason: string, log?: string, advice = 'Try again, or choose another monitor.') => new HttpError(409, `${label}: ${why}, so it was closed. ${advice}`, { reason, ...(log ? { log } : {}) });

/** What a browser that has just started tells about its own end: its last error lines and how long it lived. */
interface StartedBrowser { startedAt: number; elevated: boolean; errors: string[] }
const startedBrowsers = new WeakMap<ChildProcess, StartedBrowser>();

/** Drive paths, the signed-in user's name and URLs are removed, so the line can be shared as it stands. */
export function scrubbedBrowserLine(line: string, user = os.userInfo().username): string {
  const scrubbed = line.replace(/https?:\/\/\S+/gi, '<url>').replace(/[A-Za-z]:[\\/][^\s'"]*/g, '<path>');
  return user ? scrubbed.split(user).join('<user>') : scrubbed;
}
/** The part of the exit detail a person can act on: the code, how long the browser lived and whether it ran as administrator. */
function shortExit(child: ChildProcess, code: number | null, signal: NodeJS.Signals | null): string {
  const info = startedBrowsers.get(child);
  return `exit code ${code ?? `none (${signal ?? 'unknown'})`}${info ? ` after ${((Date.now() - info.startedAt) / 1000).toFixed(1)} s` : ''}${info?.elevated ? ', run as administrator' : ''}`;
}
function exitDetail(child: ChildProcess, code: number | null, signal: NodeJS.Signals | null): string {
  const info = startedBrowsers.get(child);
  const errors = info?.errors.length ? `: ${info.errors.join(' | ')}` : '';
  return `exit code ${code ?? `none (${signal ?? 'unknown'})`} after ${info ? Date.now() - info.startedAt : '?'} ms, elevated ${info ? (info.elevated ? 'yes' : 'no') : 'unknown'}${errors}`;
}

/** How Screenshots reads each started preview's page as a PNG, set as its browser starts. */
const ownedPreviews = new WeakMap<ChildProcess, Promise<OwnedPreview>>();
export const ownedPreview = (child: ChildProcess): Promise<OwnedPreview> | undefined => ownedPreviews.get(child);
const pageCaptures = new WeakMap<ChildProcess, () => Promise<Buffer>>();
export const previewPageCapture = (child: ChildProcess): (() => Promise<Buffer>) | undefined => pageCaptures.get(child);

/** The engines of mainstream browsers on Windows: each is built on Chromium or on Firefox's Gecko. */
export type BrowserEngine = 'chromium' | 'gecko';

/**
 * The engine of the browser at `executable`, read from its program files rather than its name, so a renamed or rebranded
 * browser (LibreWolf, Waterfox, Brave, Opera, Vivaldi) is started the way its engine expects; null for a program that is
 * not a browser, such as Node.js. A Gecko browser keeps its engine library, xul.dll, beside the program. A Chromium browser
 * keeps resources.pak beside it (Chromium, Chrome for Testing) or in the folder named for its version (installed Chrome,
 * Edge, Brave, Vivaldi).
 */
export async function browserEngine(executable: string): Promise<BrowserEngine | null> {
  const folder = path.dirname(executable), has = (file: string) => fs.access(file).then(() => true, () => false);
  if (await has(path.join(folder, 'xul.dll'))) return 'gecko';
  if (await has(path.join(folder, 'resources.pak'))) return 'chromium';
  const versions = (await fs.readdir(folder, { withFileTypes: true }).catch(() => [])).filter(entry => entry.isDirectory() && /^\d+(\.\d+)+$/.test(entry.name));
  for (const version of versions) if (await has(path.join(folder, version.name, 'resources.pak'))) return 'chromium';
  return null;
}

/**
 * Who asked for a preview, and so which browser opens it: the client port of the connection a page's Play request came in
 * on, or the program read earlier from such a connection, for a launch XR Build asks for itself on a page's behalf (a Debug
 * test's check runs inside the panel). A program that could not be read is null.
 */
export type PreviewRequester = number | { program: string | null };

/** The program holding the connection from `clientPort` to the panel, or null when it cannot be read. */
const OWNER_OF_CONNECTION = (clientPort: number) => `$p = Get-NetTCPConnection -State Established -LocalPort ${clientPort} -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess; ` +
  '$exe = if ($p) { (Get-CimInstance Win32_Process -Filter "ProcessId = $p").ExecutablePath };';

/**
 * The program holding the connection from `clientPort`: a Debug test reads the browser it was started from while that
 * request is still open, because its check later asks for launches from the panel's own process.
 */
export function requestingProgram(clientPort: number, execute: typeof execFile = execFile): Promise<string | null> {
  if (!Number.isInteger(clientPort) || clientPort < 1 || clientPort > 65535) return Promise.resolve(null);
  return new Promise(resolve => execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `${OWNER_OF_CONNECTION(clientPort)} if ($exe) { [Console]::Out.Write($exe) }`],
    { windowsHide: true, timeout: LOCATE_DEADLINE_MS, encoding: 'utf8' }, (error, stdout) => resolve(!error && String(stdout).trim() || null)));
}

export function previewWindowPlace(pid: number, device?: string, execute: typeof execFile = execFile, signal?: AbortSignal): Promise<PreviewWindowPlace> {
  return new Promise(resolve => {
    execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(PANEL_DIR, 'src/preview-window.ps1'), String(pid), String(WINDOW_DEADLINE_MS), ...(device ? [device] : [])],
      { windowsHide: true, timeout: WINDOW_DEADLINE_MS + 10_000, encoding: 'utf8', ...(signal ? { signal } : {}) }, (error, stdout) => {
        try {
          const found = JSON.parse(String(stdout).trim()) as { device?: unknown; reason?: unknown };
          if (!error && typeof found.device === 'string' && found.device.length <= 64) return resolve({ device: found.device });
          resolve({ device: null, reason: found.reason === 'ambiguous' ? 'ambiguous' : 'missing' });
        } catch { resolve({ device: null, reason: 'missing' }); }
      });
  });
}

/** How a launch's wait ended: the window was found, the started browser exited, or the launch was stopped. */
type WindowWait = { kind: 'window'; place: PreviewWindowPlace } | { kind: 'exit' } | { kind: 'stopped' };
const hasExited = (child: ChildProcess) => !child.pid || child.exitCode != null || child.signalCode != null;

/** Ends the window search the moment the browser exits or the launch is stopped, instead of after the search's own limit. */
async function waitForWindow(child: ChildProcess, device: string, launch: PreviewLaunch, window: NonNullable<PreviewLaunch['window']>): Promise<WindowWait> {
  const search = new AbortController();
  let poll: NodeJS.Timeout | undefined, onExit: (() => void) | undefined;
  const exited = new Promise<WindowWait>(resolve => { if (hasExited(child)) resolve({ kind: 'exit' }); else { onExit = () => resolve({ kind: 'exit' }); child.once('exit', onExit); } });
  const stopped = new Promise<WindowWait>(resolve => { if (launch.current) poll = setInterval(() => { if (!launch.current!()) resolve({ kind: 'stopped' }); }, 100); });
  try {
    const first = await Promise.race([window(child.pid!, device, search.signal).then((place): WindowWait => ({ kind: 'window', place })), exited, stopped]);
    // A window seen on a browser that is already gone proves nothing.
    return first.kind === 'window' && hasExited(child) ? { kind: 'exit' } : first;
  } finally {
    search.abort(); if (poll) clearInterval(poll); if (onExit) child.off('exit', onExit);
  }
}

/** Ends the browser's whole tree by its process id; the exit handler of openPreviewWindow then ends what is left of its profile. */
function endBrowser(child: ChildProcess, execute: typeof execFile): void {
  if (child.pid && child.exitCode === null) execute('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: LOCATE_DEADLINE_MS }, () => {});
}

/**
 * Starts one panel-owned window of the requesting browser and returns it once its window was found; a chosen screen is
 * looked up again just before the start and the window must be on it. The wait ends with whichever comes first: the
 * window, the browser's exit, or the launch being stopped. Any other outcome is a refusal, never another screen; ending
 * a browser that was started is up to whoever `started` told, except when `started` itself refuses it. A requester that
 * is not a browser is refused before anything starts.
 */
export async function launchPreviewBrowser(url: string, requester: PreviewRequester, placement: MonitorPlacement, fullscreen: boolean, launch: PreviewLaunch): Promise<ChildProcess> {
  if (typeof requester === 'number' ? !Number.isInteger(requester) || requester < 1 || requester > 65535 : !requester.program) throw new Error('cannot identify the requesting browser');
  const { execute = execFile, start = spawn } = launch;
  const window = launch.window ?? ((pid: number, device: string, signal?: AbortSignal) => previewWindowPlace(pid, device, execute, signal));
  const primary = placement.kind === 'primary';
  const label = launch.label ?? (primary ? 'The browser preview' : 'Selected monitor');
  const screen = async () => identifiedMonitors(await launch.monitors()).find(monitor => placement.kind !== 'primary' && monitor.targetKey === placement.targetKey)?.device ?? null;
  const wanted = primary ? null : await screen();
  if (!primary && !wanted) throw monitorUnavailable(label);
  const child = await openPreviewWindow(url, requester, wanted, fullscreen, execute, start, () => monitorUnavailable(label), launch);
  // The browser's last words can arrive just after its exit; 'close' follows once its pipes are drained.
  const closed = new Promise<string>(resolve => child.once('close', (code, signal) => resolve(exitDetail(child, code, signal))));
  // A launch stopped between the browser's start and its registration would otherwise leave a browser nobody owns.
  try {
    launch.started(child);
    await ownedPreviews.get(child);
  } catch (error) { endBrowser(child, execute); throw error; }
  const waited = await waitForWindow(child, wanted ?? '', launch, window);
  if (waited.kind === 'stopped' || (waited.kind === 'exit' && launch.current?.() === false)) { endBrowser(child, execute); throw new Error('The launch was stopped'); }
  if (waited.kind === 'exit') {
    const detail = await Promise.race([closed, new Promise<string>(resolve => setTimeout(() => resolve(exitDetail(child, child.exitCode, child.signalCode)), 500).unref())]);
    launch.log?.(`Browser ended before its window appeared: ${launch.summarized ? shortExit(child, child.exitCode, child.signalCode) : detail}`);
    throw misplaced(label, `the browser exited before its window appeared (${shortExit(child, child.exitCode, child.signalCode)})`, 'preview-window-closed', detail, primary ? 'Try again.' : undefined);
  }
  const place = waited.place;
  if (primary) {
    // A browser that still runs is kept: a slow start or several windows are no proof that it failed.
    if (!place.device) launch.log?.(`Browser window not confirmed within ${WINDOW_DEADLINE_MS / 1000} seconds; the browser still runs`);
    return child;
  }
  if (!place.device) throw 'reason' in place && place.reason === 'ambiguous'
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

function openPreviewWindow(url: string, requester: PreviewRequester, device: string | null, fullscreen: boolean, execute: typeof execFile, start: typeof spawn, missing: (() => Error) | undefined, launch: PreviewLaunch): Promise<ChildProcess> {
  // A program read earlier comes in the environment, never in the command line.
  const script = [
    typeof requester === 'number' ? OWNER_OF_CONNECTION(requester) : '$exe = $env:XRB_PREVIEW_PROGRAM;',
    'if ($exe) {',
    '  Add-Type -AssemblyName System.Windows.Forms;',
    '  $screens = @([System.Windows.Forms.Screen]::AllScreens | ForEach-Object { [PSCustomObject]@{ device = $_.DeviceName; primary = $_.Primary; x = $_.Bounds.X; y = $_.Bounds.Y; width = $_.Bounds.Width; height = $_.Bounds.Height } });',
    '  $elevated = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator);',
    '  [PSCustomObject]@{ executable = $exe; screens = $screens; elevated = $elevated } | ConvertTo-Json -Compress -Depth 3;',
    '}',
  ].join(' ');
  return new Promise((resolve, reject) => {
    execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: LOCATE_DEADLINE_MS, env: { ...process.env, XRB_PREVIEW_SCREEN: device ?? '', XRB_PREVIEW_PROGRAM: typeof requester === 'number' ? '' : requester.program ?? '' } }, async (error, stdout) => {
      let resolved: { executable?: string; screens?: ScreenBounds[]; elevated?: boolean } | null = null;
      try { resolved = JSON.parse(String(stdout ?? '').trim()); } catch { /* handled below */ }
      const executable = resolved?.executable?.trim(), box = previewScreenBox(resolved?.screens, device);
      if (error?.killed) return reject(new HttpError(409, `Finding the requesting browser took longer than ${LOCATE_DEADLINE_MS / 1000} seconds. Try again.`, { reason: 'preview-browser-timeout' }));
      if (error || !executable || !box) return reject(missing && !error ? missing() : new Error('cannot identify the requesting browser executable or display'));
      if (launch.current?.() === false) return reject(new Error('The launch was stopped'));
      const kind = await browserEngine(executable);
      if (!kind) return reject(new HttpError(409, `${path.basename(executable)} asked for the Browser preview, but it is not a browser, so nothing was started.`, { reason: 'preview-not-browser' }));
      // Said once per launch: the apps XR Build starts inherit its rights, and the browser keeps them too.
      if (resolved?.elevated === true) launch.log?.('XR Build runs as administrator, so the app\'s browser runs as administrator too.');
      try {
        const profileRoot = launch.profileRoot ?? os.tmpdir(), profile = path.join(profileRoot, `xr-build-preview-${randomUUID()}`);
        const screenLeft = box.left, screenTop = box.top, screenWidth = Math.max(320, box.width || 1520), screenHeight = Math.max(240, box.height || 856);
        // Windowed browser previews match the native host's 1520 x 856 outer target, while retaining
        // a safety margin when the selected display is smaller.
        const width = fullscreen ? screenWidth : Math.max(320, Math.min(1520, screenWidth - 80));
        const height = fullscreen ? screenHeight : Math.max(240, Math.min(856, screenHeight - 80));
        const left = fullscreen ? screenLeft : screenLeft + Math.floor((screenWidth - width) / 2);
        const top = fullscreen ? screenTop : screenTop + Math.floor((screenHeight - height) / 2);
        const engine = ENGINES[kind];
        // Counted as this panel's own before its folder exists, so no launch's clean-up removes it before the browser names it.
        ownProfiles.add(profile);
        try { await engine.prepare?.(profile); } catch (error) { ownProfiles.delete(profile); throw error; }
        // Stop can come while the profile is prepared: no browser is started for a launch that is over.
        if (launch.current?.() === false) { void trackProfileCleanup(removePreviewProfile(profile, execute, launch.log)); return reject(new Error('The launch was stopped')); }
        // Hiding a GUI subprocess leaves Chromium's DWM surface blank even though its WebGL page is running.
        const child = start(executable, engine.args(profile, kind === 'chromium' ? 'about:blank' : url, { left, top, width, height }, fullscreen), { detached: true, stdio: engine.stdio, windowsHide: false });
        // A program that cannot be started reports it as an 'error' event, which nobody hears unless it is awaited here.
        child.on('error', () => {});
        if (!child.pid) {
          // A prepared folder is left to the next launch's clean-up.
          ownProfiles.delete(profile);
          return child.once('error', cause => reject(new HttpError(409, `The browser could not be started: ${scrubbedBrowserLine(cause.message)}`, { reason: 'preview-browser-start' })));
        }
        void removeOldPreviewProfiles(profileRoot, { execute, log: launch.log });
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
          void trackProfileCleanup(removePreviewProfile(profile, execute, launch.log));
        });
        if (kind === 'chromium' && child.stdio?.[3] && child.stdio?.[4]) {
          const bound = bindPreview(child.stdio[3] as Writable, child.stdio[4] as Readable, url);
          bound.catch(() => {});
          ownedPreviews.set(child, bound);
          pageCaptures.set(child, async () => {
            const { pipe, sessionId } = await bound;
            const { data } = await pipe.send<{ data: string }>('Page.captureScreenshot', { format: 'png', fromSurface: true }, sessionId);
            return Buffer.from(data, 'base64');
          });
        } else pageCaptures.set(child, engine.capture(child, profile));
        resolve(child);
      } catch (launchError) { reject(launchError); }
    });
  });
}

/**
 * Removes a preview's profile once its browser has exited. A browser that handed its window to another process leaves
 * that process behind with the same profile: it is ended and waited for first. A profile that still cannot be removed is
 * reported in one log line and left for a later launch.
 */
const profileCleanups = new Set<Promise<void>>();
function trackProfileCleanup(work: Promise<void>): void {
  const tracked = work.catch(() => {}).finally(() => { profileCleanups.delete(tracked); });
  profileCleanups.add(tracked);
}
/** Ends when every preview browser's process cleanup and profile removal started so far has ended; Stop joins it. */
export async function previewProfileCleanupsSettled(): Promise<string[]> {
  while (profileCleanups.size) await Promise.all([...profileCleanups]);
  const failures = profileCleanupFailures.splice(0);
  return failures;
}
/** Profiles whose browser processes a finished cleanup could not confirm ended; the next Stop reports them once. */
const profileCleanupFailures: string[] = [];

async function removePreviewProfile(profile: string, execute: typeof execFile, log?: (line: string) => void): Promise<void> {
  // A query that failed or timed out says nothing about the browser's processes: it is reported, never read as "none left".
  const queryFailed = await new Promise<boolean>(resolve => execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', END_PROFILE_BROWSERS],
    { windowsHide: true, timeout: END_PROFILE_DEADLINE_MS, env: { ...process.env, XRB_PREVIEW_PROFILE: profile } }, (error) => resolve(!!error)));
  if (queryFailed) {
    const failure = `the browser processes of profile ${path.basename(profile)} (the process query failed or a process still named the profile, so none could be confirmed ended)`;
    profileCleanupFailures.push(failure); log?.(`[panel] ${failure}`);
  }
  try {
    const left = await removeHeldFolder(profile);
    if (left) log?.(`Browser profile ${path.basename(profile)} not removed (${left.reason}); the next Browser launch removes it`);
  } finally { ownProfiles.delete(profile); }
}

/** The preview profile names (lowercase) that running processes name on their command line, or null when that could not be read. */
function previewProfilesInUse(execute: typeof execFile): Promise<Set<string> | null> {
  return new Promise(resolve => execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PROFILES_NAMED],
    { windowsHide: true, timeout: LOCATE_DEADLINE_MS, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' }, (error, stdout) => {
      let lines: unknown;
      try { lines = JSON.parse(String(stdout ?? '').trim()); } catch { lines = null; }
      if (error || !Array.isArray(lines) || !lines.every(line => typeof line === 'string')) return resolve(null);
      resolve(new Set(lines.flatMap((line: string) => [...line.matchAll(/xr-build-preview-[0-9a-f-]{36}/gi)].map(([name]) => name.toLowerCase()))));
    }));
}

/**
 * Removes the preview profiles below `root` that earlier browsers left: not this panel's own and named by no running
 * process. The folders are listed before the processes are read, so a browser started meanwhile is seen with its
 * profile. When the processes cannot be read, nothing is removed. Never throws: what it could not do is logged.
 */
export async function removeOldPreviewProfiles(root: string, { execute = execFile, log }: { execute?: typeof execFile; log?: (line: string) => void } = {}): Promise<{ removed: string[]; failed: string[] }> {
  const removed: string[] = [], failed: string[] = [];
  let entries;
  try { entries = await fs.readdir(root, { withFileTypes: true }); }
  catch (error) { log?.(`Old browser profiles not checked (${(error as NodeJS.ErrnoException).code ?? 'unknown'})`); return { removed, failed }; }
  const left = entries.filter(entry => entry.isDirectory() && PROFILE_NAME.test(entry.name) && !ownProfiles.has(path.join(root, entry.name))).map(entry => entry.name);
  if (!left.length) return { removed, failed };
  const inUse = await previewProfilesInUse(execute);
  if (!inUse) { log?.('Old browser profiles not removed: the running programs could not be read'); return { removed, failed }; }
  let reason = '';
  for (const name of left.filter(name => !inUse.has(name.toLowerCase()))) {
    const kept = await removeHeldFolder(path.join(root, name));
    if (!kept) removed.push(name);
    else { failed.push(name); reason ||= kept.reason; }
  }
  if (failed.length) log?.(`${failed.length} old browser profile(s) not removed (${reason}); the next Browser launch tries again`);
  return { removed, failed };
}

type WindowBox = { left: number; top: number; width: number; height: number };
interface PreviewEngine {
  /** Makes the fresh profile folder hold what the browser must read as it starts. */
  prepare?(profile: string): Promise<void>;
  args(profile: string, url: string, box: WindowBox, fullscreen: boolean): string[];
  stdio: StdioOptions;
  /** Opens the way Screenshots reads the page of `child`, which has just started with `profile`. */
  capture(child: ChildProcess, profile: string): () => Promise<Buffer>;
}

/**
 * Firefox's launch on login, off in a preview's profile. On a first run of an install (one with no profile of its own
 * yet, such as a copy unpacked for a test) Firefox can add itself to HKCU\Software\Microsoft\Windows\CurrentVersion\Run
 * as Mozilla-Firefox-<hash> with -os-autostart, so every Windows sign-in starts it. Values in user.js are user prefs, so
 * they win over the default a Mozilla rollout sets:
 * - defaultEnabled is what that first-run step reads;
 * - alreadyApplied makes newer builds (Firefox bug 2049494) skip that step before reading anything;
 * - enabled hides the Settings checkbox that turns it on, as Firefox's own DisableLaunchOnLogin policy does.
 */
const GECKO_NO_LAUNCH_ON_LOGIN = [
  'user_pref("browser.startup.windowsLaunchOnLogin.defaultEnabled", false);',
  'user_pref("browser.startup.windowsLaunchOnLogin.alreadyApplied", true);',
  'user_pref("browser.startup.windowsLaunchOnLogin.enabled", false);',
  '',
].join('\n');

const ENGINES: Record<BrowserEngine, PreviewEngine> = {
  chromium: {
    args: (profile, url, { left, top, width, height }, fullscreen) =>
      [`--user-data-dir=${profile}`, '--no-first-run', '--remote-debugging-pipe',
        // Started by an administrator, Chrome relaunches itself without those rights; the copy lacks the pipe handles and exits at once.
        '--do-not-de-elevate', '--enable-logging=stderr', '--log-level=2', '--new-window', `--window-position=${left},${top}`, `--window-size=${width},${height}`, ...(fullscreen ? ['--kiosk'] : []), url],
    // The two pipe handles Screenshots reads the page through (stdio 3 and 4); closing them ends the browser. Stderr carries its errors.
    stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'],
    capture() { return () => Promise.reject(new Error('This browser was not started with a screenshot connection')); },
  },
  gecko: {
    async prepare(profile) {
      await fs.mkdir(profile, { recursive: true });
      await fs.writeFile(path.join(profile, 'user.js'), GECKO_NO_LAUNCH_ON_LOGIN);
    },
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
