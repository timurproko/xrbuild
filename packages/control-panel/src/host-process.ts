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
export async function taskkill(pid: number, force: boolean, hidden = false, timeoutMs = 15_000): Promise<number[] | null | void> {
  if (!force && hidden && await closeWindows(pid)) return;
  const args = force ? ['/PID', String(pid), '/T', '/F'] : ['/PID', String(pid)];
  // A tree kill says, for each process it ended or failed to end, its id and then its parent's: the ids of the tree are the first of each pair.
  return new Promise<number[]>((resolve) => execFile('taskkill.exe', args, { windowsHide: true, timeout: timeoutMs, encoding: 'latin1' }, (error, stdout, stderr) => {
    // A kill that failed or timed out says nothing about the tree: null, never an empty tree (exit 128: the process was already gone).
    if (error && (error as unknown as { code?: unknown }).code !== 128) { resolve(null as unknown as number[]); return; }
    const numbers = `${stdout}\n${stderr}`.match(/\d+/g)?.map(Number) ?? [];
    resolve(force ? numbers.filter((_, i) => i % 2 === 0) : []);
  }));
}

export type EndOutcome = 'ended' | 'gone' | 'mismatch' | 'timeout' | 'error';
/**
 * Ends one process through a handle opened on it: the start time is read from that handle and compared with `created`, and the same handle
 * is then terminated and waited on, so the id cannot pass to another program between the check and the kill. An id that no process holds is
 * 'gone', one held by a process that started at another time is 'mismatch' (left alone), and anything that cannot be read or done is 'error'.
 */
export function endProcessByIdentity(pid: number, created: bigint, timeoutMs = 5_000): Promise<EndOutcome> {
  if (process.platform !== 'win32') return Promise.resolve('gone');
  return runEndScript(endProcessScript(pid, created, timeoutMs), timeoutMs);
}
/** The script of endProcessByIdentity; `refuseTermination` replaces the termination call with a fixed failure, only so a test can exercise that branch on a disposable process. */
export function endProcessScript(pid: number, created: bigint, timeoutMs: number, refuseTermination = false): string {
  const terminate = refuseTermination ? '$false' : '[Own.Proc]::TerminateProcess($h, 1)';
  return `$ErrorActionPreference = 'Stop'
Add-Type -Namespace Own -Name Proc -MemberDefinition '
[DllImport("kernel32.dll", SetLastError=true)] public static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
[DllImport("kernel32.dll")] public static extern bool GetProcessTimes(IntPtr h, out long created, out long exited, out long kernel, out long user);
[DllImport("kernel32.dll")] public static extern bool TerminateProcess(IntPtr h, uint code);
[DllImport("kernel32.dll")] public static extern uint WaitForSingleObject(IntPtr h, uint ms);
[DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);'
$h = [Own.Proc]::OpenProcess(0x101001, $false, ${pid})
if ($h -eq [IntPtr]::Zero) { if ([Runtime.InteropServices.Marshal]::GetLastWin32Error() -eq 87) { 'gone' } else { 'error' }; exit }
try {
  $c = 0; $e = 0; $k = 0; $u = 0
  if (-not [Own.Proc]::GetProcessTimes($h, [ref]$c, [ref]$e, [ref]$k, [ref]$u)) { 'error' }
  elseif ($c -ne ${created}) { 'mismatch' }
  elseif (-not ${terminate}) { if ([Own.Proc]::WaitForSingleObject($h, 0) -eq 0) { 'ended' } else { 'error' } }
  elseif ([Own.Proc]::WaitForSingleObject($h, ${Math.max(1, Math.floor(timeoutMs) - 1_000)}) -eq 0) { 'ended' } else { 'timeout' }
} finally { [void][Own.Proc]::CloseHandle($h) }`;
}
function runEndScript(script: string, timeoutMs: number): Promise<EndOutcome> {
  return new Promise((resolve) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: timeoutMs }, (error, stdout) => {
    const answer = String(stdout ?? '').trim();
    resolve(!error && (answer === 'ended' || answer === 'gone' || answer === 'mismatch' || answer === 'timeout') ? answer : 'error');
  }));
}

/** One process as the system lists it: its id, its parent's id and when it started (a FILETIME), which tells two owners of one id apart. */
export interface ProcessRow { pid: number; parent: number; created: bigint }
const FILETIME_EPOCH_MS = 11_644_473_600_000n;
export const fileTimeOf = (ms: number): bigint => (BigInt(Math.trunc(ms)) + FILETIME_EPOCH_MS) * 10_000n;

/** Every process now running, or null when the list could not be read (no answer is never an empty list). */
export function processSnapshot(timeoutMs = 15_000): Promise<ProcessRow[] | null> {
  if (process.platform !== 'win32') return Promise.resolve([]);
  // Each start time is read from the process itself with GetProcessTimes (100 ns, the same clock the handle check in endProcessByIdentity reads);
  // the management listing's own date has only microseconds. A process that cannot be opened reports 0: it cannot be ended either.
  const ps = `Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class Snap {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct PE { public uint size, usage, pid; public IntPtr heap; public uint module, threads, parent; public int priority; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string exe; }
  [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr s, ref PE e);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr s, ref PE e);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr h, out long c, out long e, out long k, out long u);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] struct PBI { public IntPtr r1, peb, r2a, r2b, id, parent; }
  [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int cls, ref PBI info, int size, out int len);
  public static string Run() {
    IntPtr s = CreateToolhelp32Snapshot(2, 0);
    if (s == new IntPtr(-1)) throw new Exception("snapshot failed");
    var o = new StringBuilder(); PE e = new PE(); e.size = (uint)Marshal.SizeOf(typeof(PE));
    for (bool ok = Process32FirstW(s, ref e); ok; ok = Process32NextW(s, ref e)) {
      long c = 0, x, k, u; IntPtr h = OpenProcess(0x1000, false, e.pid);
      uint parent = e.parent;
      if (h != IntPtr.Zero) {
        if (!GetProcessTimes(h, out c, out x, out k, out u)) c = 0;
        // The parent is read from the same handle as the start time, so both describe one lifetime even if the id is reused after the listing.
        PBI b = new PBI(); int n;
        if (c != 0 && NtQueryInformationProcess(h, 0, ref b, Marshal.SizeOf(typeof(PBI)), out n) == 0) parent = (uint)b.parent.ToInt64(); else c = 0;
        CloseHandle(h);
      }
      o.Append(e.pid).Append((char)9).Append(parent).Append((char)9).Append(c).Append((char)10);
    }
    CloseHandle(s); return o.ToString();
  }
}
'@
[Console]::Out.Write([Snap]::Run())`;
  return new Promise((resolve) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: timeoutMs, maxBuffer: 16 << 20 }, (error, stdout) => {
    if (error) { resolve(null); return; }
    const rows: ProcessRow[] = [];
    // One line that cannot be read makes the whole listing unreadable: a valid row does not vouch for the others.
    for (const line of stdout.split(/\r?\n/).filter(l => l.trim())) {
      const [pid, parent, created] = line.trim().split('\t');
      if (!(/^\d+$/.test(pid ?? '') && /^\d+$/.test(parent ?? '') && /^\d+$/.test(created ?? ''))) { resolve(null); return; }
      rows.push({ pid: Number(pid), parent: Number(parent), created: BigInt(created) });
    }
    resolve(rows.length ? rows : null);
  }));
}

/**
 * The processes that descend from `root` in one snapshot. A link counts only while its parent is the process the child was
 * started by: a child is never older than its parent, and a parent id now held by a newer process (a reused id) links nothing.
 * `known` are members seen earlier; they keep linking after they exit, but a child whose parent is gone is only counted in `gaps` (unconfirmed), never adopted.
 */
/** Stands for a root that was never bound to a start time and can no longer be vouched for by a held handle: it seeds nothing. */
export const UNBOUND_ROOT = -1n;
export function findDescendants(rows: ProcessRow[], root: number, rootCreated: bigint | null, known: Map<number, bigint>, since: bigint) {
  const byPid = new Map(rows.map(r => [r.pid, r]));
  const rootRow = byPid.get(root);
  // Until the root's own start time is known, only a process that started after the launch began can be it.
  const rootLive = !!rootRow && (rootCreated === null ? rootRow.created >= since : rootRow.created === rootCreated);
  const rootReused = !!rootRow && !rootLive;
  const owners = new Map<number, bigint>();
  // A parent that is gone cannot vouch for a child it is not seen to have started: such a child is counted in `gaps`, never adopted.
  const absent = new Map<number, bigint>();
  // A verified member whose id now belongs to a newer lifetime: children older than that newer process may be the member's.
  const replaced = new Map<number, bigint>();
  // A row whose start time could not be read (0) is neither verified nor provably unrelated: under an owner it is a gap.
  let unreadable = 0;
  if (rootLive) owners.set(root, rootRow!.created); else if (!rootReused && typeof rootCreated === 'bigint' && rootCreated !== UNBOUND_ROOT) absent.set(root, rootCreated);
  for (const [pid, created] of known) { const row = byPid.get(pid); if (!row) absent.set(pid, created); else if (row.created === created) owners.set(pid, created); else if (row.created === 0n) unreadable++; else replaced.set(pid, row.created); }
  const found = new Map<number, bigint>();
  for (let grew = true; grew;) {
    grew = false;
    for (const row of rows) {
      const parentCreated = owners.get(row.parent);
      if (row.created === 0n) continue;
      if (parentCreated === undefined || owners.has(row.pid) || row.pid === root || row.created < since || row.created < parentCreated) continue;
      owners.set(row.pid, row.created); found.set(row.pid, row.created); grew = true;
    }
  }
  let gaps = unreadable;
  for (const row of rows) {
    if (row.created === 0n) { if (owners.has(row.parent) || absent.has(row.parent) || replaced.has(row.parent)) gaps++; continue; }
    const replacement = replaced.get(row.parent);
    if (replacement !== undefined && !owners.has(row.pid) && row.created >= since && row.created < replacement) { gaps++; continue; }
    const parentCreated = absent.get(row.parent);
    if (parentCreated !== undefined && !owners.has(row.pid) && row.pid !== root && row.created >= since && row.created >= parentCreated) gaps++;
  }
  return { members: found, root: rootLive ? rootRow!.created : null, rootLive, gaps };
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

/** The start of the message of a Stop that could not show a process ended. */
export const STOP_UNCONFIRMED = 'Stop could not confirm the end of ';

/** Throws unless the preview browser is shown ended and its exit (which registers its profile cleanup) reported. */
export async function confirmPreviewGone(pid: number, exited: Promise<unknown>, alive: (pid: number) => boolean, log: (line: string) => void, confirmMs = 5_000): Promise<void> {
  const unconfirmed = (failure: string) => { log(`[panel] ${failure}`); return new Error(`${STOP_UNCONFIRMED}${failure}`); };
  const until = Date.now() + confirmMs;
  while (alive(pid) && Date.now() <= until) await sleep(50);
  if (alive(pid)) throw unconfirmed(`the preview browser (pid ${pid}) was still running ${confirmMs / 1000} s after it was ended`);
  if (!await Promise.race([exited.then(() => true), sleep(1_000).then(() => false)])) throw unconfirmed('the preview browser (its exit was not reported, so its profile cleanup could not be joined)');
}
