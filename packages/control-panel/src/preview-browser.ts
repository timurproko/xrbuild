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
  window?: (pid: number) => Promise<PreviewWindowPlace>;
  execute?: typeof execFile;
  start?: typeof spawn;
}
const WINDOW_DEADLINE_MS = 15_000;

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

export function previewWindowPlace(pid: number, execute: typeof execFile = execFile): Promise<PreviewWindowPlace> {
  return new Promise(resolve => {
    execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(PANEL_DIR, 'src/preview-window.ps1'), String(pid), String(WINDOW_DEADLINE_MS)],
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
  if (placement.kind === 'primary') { const child = await openPreviewWindow(url, clientPort, null, fullscreen, execute, start); launch.started(child); return child; }
  const label = launch.label ?? 'Selected monitor';
  const screen = async () => identifiedMonitors(await launch.monitors()).find(monitor => monitor.targetKey === placement.targetKey)?.device ?? null;
  const wanted = await screen();
  if (!wanted) throw monitorUnavailable(label);
  const child = await openPreviewWindow(url, clientPort, wanted, fullscreen, execute, start, () => monitorUnavailable(label));
  let exited = !child.pid; child.once('exit', () => { exited = true; });
  launch.started(child);
  const place = exited ? null : await window(child.pid!);
  // The window's screen is compared with what that name means now: Windows can give it to another screen meanwhile.
  const now = place?.device ? await screen() : null;
  if (exited || !now || now.toUpperCase() !== place!.device!.toUpperCase()) throw monitorUnavailable(label);
  return child;
}

function openPreviewWindow(url: string, clientPort: number, device: string | null, fullscreen: boolean, execute: typeof execFile, start: typeof spawn, missing?: () => Error): Promise<ChildProcess> {
  const script = [
    `$p = Get-NetTCPConnection -State Established -LocalPort ${clientPort} -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess;`,
    'if ($p) {',
    '  $exe = (Get-CimInstance Win32_Process -Filter "ProcessId = $p").ExecutablePath;',
    '  Add-Type -AssemblyName System.Windows.Forms;',
    '  $all = @([System.Windows.Forms.Screen]::AllScreens);',
    // The chosen screen's current name comes as data; without exactly that screen there is no result and nothing starts.
    '  $chosen = @(if ($env:XRB_PREVIEW_SCREEN) { $all | Where-Object { $_.DeviceName -eq $env:XRB_PREVIEW_SCREEN } } else { $all | Where-Object Primary });',
    '  if ($chosen.Count -ne 1) { exit 0 }',
    '  $bounds = $chosen[0].Bounds; $primary = @($all | Where-Object Primary)[0].Bounds;',
    // Screen.Bounds can mix physical origins with effective sizes on mixed-DPI desktops. Chromium expects effective coordinates.
    '  $horizontal = @($all | Where-Object { $_.Bounds.Y -lt ($bounds.Y + $bounds.Height) -and ($_.Bounds.Y + $_.Bounds.Height) -gt $bounds.Y });',
    '  $vertical = @($all | Where-Object { $_.Bounds.X -lt ($bounds.X + $bounds.Width) -and ($_.Bounds.X + $_.Bounds.Width) -gt $bounds.X });',
    '  $left = if ($bounds.X -gt $primary.X) { ($horizontal | Where-Object { $_.Bounds.X -ge $primary.X -and $_.Bounds.X -lt $bounds.X } | ForEach-Object { $_.Bounds.Width } | Measure-Object -Sum).Sum } elseif ($bounds.X -lt $primary.X) { -($horizontal | Where-Object { $_.Bounds.X -ge $bounds.X -and $_.Bounds.X -lt $primary.X } | ForEach-Object { $_.Bounds.Width } | Measure-Object -Sum).Sum } else { 0 };',
    '  $top = if ($bounds.Y -gt $primary.Y) { ($vertical | Where-Object { $_.Bounds.Y -ge $primary.Y -and $_.Bounds.Y -lt $bounds.Y } | ForEach-Object { $_.Bounds.Height } | Measure-Object -Sum).Sum } elseif ($bounds.Y -lt $primary.Y) { -($vertical | Where-Object { $_.Bounds.Y -ge $bounds.Y -and $_.Bounds.Y -lt $primary.Y } | ForEach-Object { $_.Bounds.Height } | Measure-Object -Sum).Sum } else { 0 };',
    '  [PSCustomObject]@{ executable = $exe; left = $left; top = $top; width = $bounds.Width; height = $bounds.Height } | ConvertTo-Json -Compress;',
    '}',
  ].join(' ');
  return new Promise((resolve, reject) => {
    execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, env: { ...process.env, XRB_PREVIEW_SCREEN: device ?? '' } }, async (error, stdout) => {
      let resolved: { executable?: string; left?: number; top?: number; width?: number; height?: number } | null = null;
      try { resolved = JSON.parse(String(stdout ?? '').trim()); } catch { /* handled below */ }
      const executable = resolved?.executable?.trim();
      if (error || !executable) return reject(missing && !error ? missing() : new Error('cannot identify the requesting browser executable or display'));
      try {
        const profile = path.join(os.tmpdir(), `xr-build-preview-${randomUUID()}`);
        const screenLeft = Math.trunc(Number(resolved?.left) || 0), screenTop = Math.trunc(Number(resolved?.top) || 0);
        const screenWidth = Math.max(320, Math.trunc(Number(resolved?.width) || 1520)), screenHeight = Math.max(240, Math.trunc(Number(resolved?.height) || 856));
        // Windowed browser previews match the native host's 1520 x 856 outer target, while retaining
        // a safety margin when the selected display is smaller.
        const width = fullscreen ? screenWidth : Math.max(320, Math.min(1520, screenWidth - 80));
        const height = fullscreen ? screenHeight : Math.max(240, Math.min(856, screenHeight - 80));
        const left = fullscreen ? screenLeft : screenLeft + Math.floor((screenWidth - width) / 2);
        const top = fullscreen ? screenTop : screenTop + Math.floor((screenHeight - height) / 2);
        const engine = ENGINES[await browserEngine(executable)];
        // Hiding a GUI subprocess leaves Chromium's DWM surface blank even though its WebGL page is running.
        const child = start(executable, engine.args(profile, url, { left, top, width, height }, fullscreen), { detached: true, stdio: engine.stdio, windowsHide: false });
        child.once('exit', () => setTimeout(() => void fs.rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }).catch(() => {}), 1_000));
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
      [`--user-data-dir=${profile}`, '--no-first-run', '--remote-debugging-pipe', '--new-window', `--window-position=${left},${top}`, `--window-size=${width},${height}`, ...(fullscreen ? ['--kiosk'] : []), url],
    // The two pipe handles Screenshots reads the page through (stdio 3 and 4); closing them ends the browser.
    stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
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
