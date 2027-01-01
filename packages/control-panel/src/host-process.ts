// Process helpers for a host run: free ports, stopping a host window, finding running hosts.
import type { ForeignHost, RunRequest } from './host-status.ts';
import { execFile } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import { withoutRawObserverEnvironment } from './raw-hand-socket.ts';
import { withoutRecordedInputEnvironment } from './recorded-input-socket.ts';
import { DEBUG_SESSION_ID } from './debug-session.ts';
import { handTimelineEnvironment } from './hand-timeline.ts';

export function devProcessEnvironment(env?: Record<string, string>, isolated = false): NodeJS.ProcessEnv {
  return handTimelineEnvironment(withoutRecordedInputEnvironment(withoutRawObserverEnvironment(isolated ? { ...env } : { ...process.env, ...env })));
}

export function rawObservationLaunch(req: Pick<RunRequest, 'projectId' | 'handPolicy' | 'rawSources' | 'panelUrl'>) {
  return req.projectId !== DEBUG_SESSION_ID && req.handPolicy === 'native' && !!req.rawSources?.length && !!req.panelUrl;
}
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

export function httpReady(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: 1000 }, (res) => {
      res.resume();
      resolve((res.statusCode ?? 500) < 500);
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Bounds the Windows PowerShell that posts WM_CLOSE. On one CPU core shared with 24 busy threads, PowerShell's bare start
// took 6-7 s and this script 8-10 s. The taskkill fallback cannot close a hidden window, so a shorter bound turns a
// slow graceful close into the Stop grace period and a forced end.
export const CLOSE_WINDOWS_TIMEOUT_MS = 15_000;

/** Post WM_CLOSE to this PID's top-level windows, including hidden diagnostic presenters. */
export async function closeWindows(pid: number): Promise<boolean> {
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

const CLOSE_RETRY_MS = 500;

/**
 * A clean close sent before the host has its window is refused and never reaches it, so it is sent again every
 * CLOSE_RETRY_MS until the process exits (even while its cleanup still runs) or the grace ends. Each try is raced
 * against both, since the hidden-host close can take up to 15 s. Returns whether the process exited in time.
 */
export async function closeUntilGone(kill: typeof taskkill, pid: number, hidden: boolean, graceMs: number, exited: Promise<unknown>, alive: () => boolean = () => true): Promise<boolean> {
  let gone = false;
  const goneSignal = exited.then(() => { gone = true; return true; });
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  const wait = (ms: number) => new Promise<false>(resolve => { timers.push(setTimeout(() => resolve(false), ms)); });
  const until = Date.now() + graceMs;
  try {
    while (!gone && alive() && Date.now() < until) {
      await Promise.race([kill(pid, false, hidden), goneSignal, wait(until - Date.now())]);
      if (!gone) await Promise.race([goneSignal, wait(Math.min(CLOSE_RETRY_MS, Math.max(0, until - Date.now())))]);
    }
    return gone || !alive();
  } finally {
    timers.forEach(clearTimeout);
  }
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

