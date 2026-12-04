import { execFile, type ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
const shell = (script: string) => exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 5000 });
const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;
type VersionInfo = { fileVersion?: string; versionProbeError?: string };
const versions = new Map<string, Promise<VersionInfo>>();
export async function inspectBrowserVersion(inspect: () => Promise<string>): Promise<VersionInfo> {
  try { const fileVersion = await inspect(); if (!fileVersion) throw new Error('Empty browser file version'); return { fileVersion }; }
  catch (error) { return { versionProbeError: String(error) }; }
}
export function browserFileVersion(binary: string): Promise<VersionInfo> {
  // Diagnostic metadata cannot veto real startup or poison subsequent tests with a cached rejection.
  // Browser.getVersion still records the actual running version before callback entry.
  if (!versions.has(binary)) versions.set(binary, inspectBrowserVersion(() => process.platform === 'win32'
    ? shell(`(Get-Item -LiteralPath ${quote(binary)} -ErrorAction Stop).VersionInfo.FileVersion`).then(result => result.stdout.trim())
    : Promise.resolve('see Browser.getVersion at connection')));
  return versions.get(binary)!;
}
export function browserProcessAlive(pid: number, probe: (pid: number, signal: 0) => boolean = process.kill) {
  try { probe(pid, 0); return true; }
  catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ESRCH') return false;
    // Windows may deny access while a process is exiting. This is NOT proof of exit:
    // keep it in the kill/wait set until the bounded poll actually observes ESRCH.
    if (code === 'EPERM') return true;
    throw error;
  }
}

type ProcessRecord = { pid: number; parent: number; born: number; profile: boolean };
export type BrowserLifetime = { startedAt: number; exitedAt?: number };

/** Parent PIDs are reusable: an older orphan, or a new generation after exit, is NOT our descendant. */
export function browserTreePids(rows: ProcessRecord[], root: number, lifetime: BrowserLifetime, reaped: (ProcessRecord & { until: number })[] = []): number[] {
  const ancestors = [{ pid: root, born: lifetime.startedAt, until: lifetime.exitedAt ?? Infinity }, ...reaped];
  const owned = new Set<number>();
  const candidates = rows.filter(row => row.born >= lifetime.startedAt && row.pid !== root);
  for (const row of candidates) if (row.profile) { owned.add(row.pid); ancestors.push({ ...row, until: Infinity }); }
  let changed = true;
  while (changed) {
    changed = false;
    for (const row of candidates) {
      if (!owned.has(row.pid) && ancestors.some(parent => parent.pid === row.parent && row.born >= parent.born && row.born <= parent.until)) {
        owned.add(row.pid); ancestors.push({ ...row, until: Infinity }); changed = true;
      }
    }
  }
  return rows.filter(row => row.pid === root ? lifetime.exitedAt === undefined && row.born >= lifetime.startedAt : owned.has(row.pid)).map(row => row.pid);
}

export async function terminateBrowserProcesses(rows: Pick<ProcessRecord, 'pid' | 'born'>[]) {
  // Hold handles so PID reuse cannot redirect termination. Concurrent exit is benign;
  // the caller's following inventory, not PowerShell's last-command status, proves exit.
  await shell(`foreach($row in (ConvertFrom-Json ${quote(JSON.stringify(rows))})) {
    $p=$null; try { $p=[Diagnostics.Process]::GetProcessById($row.pid); $null=$p.Handle;
      if(([DateTimeOffset]$p.StartTime).ToUnixTimeMilliseconds() -eq $row.born) { $p.Kill() }
    } catch {} finally { if($p) { $p.Dispose() } }
  }; exit 0`);
}

/** Snapshot descendants AND profile-owned processes, including a child whose launcher already exited. */
export async function reapBrowser(child: ChildProcess, profile: string, log: (event: string, detail?: object) => void, lifetime: BrowserLifetime) {
  if (!child.pid) return;
  const deadline = performance.now() + 3000;
  const reaped: (ProcessRecord & { until: number })[] = [];
  try {
    for (;;) {
      let remaining: ProcessRecord[], observedRoot: ProcessRecord | undefined;
      if (process.platform === 'win32') {
        const result = await shell(`ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object { $_.ProcessId -ne $PID -and $_.CreationDate } | ForEach-Object {
          @{pid=[int]$_.ProcessId; parent=[int]$_.ParentProcessId; born=([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds(); profile=[bool]($_.CommandLine -and $_.CommandLine.Contains(${quote(profile)}))}
        })`);
        const rows: ProcessRecord[] = JSON.parse(result.stdout.trim());
        observedRoot = rows.find(row => row.pid === child.pid);
        const owned = new Set(browserTreePids(rows, child.pid, lifetime, reaped));
        remaining = rows.filter(row => owned.has(row.pid) && browserProcessAlive(row.pid));
      } else {
        remaining = browserProcessAlive(child.pid) ? [{ pid: child.pid, parent: 0, born: lifetime.startedAt, profile: true }] : [];
      }
      // Windows can remove the process before Node delivers its cached exit notification.
      // ESRCH is actual exit evidence; EPERM deliberately is not.
      const closed = child.exitCode !== null || child.signalCode !== null || !browserProcessAlive(child.pid);
      if (!remaining.length && closed) break;
      if (!remaining.length) log('root-exit-pending', { lifetime, observedRoot, exitCode: child.exitCode, signalCode: child.signalCode });
      if (performance.now() >= deadline) throw new Error(`Browser tree not reaped: ${remaining.map(row => row.pid).join(',')}; root closed=${closed}`);
      if (remaining.length) log('reap-tree', { pids: remaining.map(row => row.pid) });
      if (process.platform === 'win32' && remaining.length) {
        // Never taskkill /T: it follows reused parent PIDs without our generation checks.
        // Hold each process handle, check its birth identity, then kill only that generation.
        await terminateBrowserProcesses(remaining);
        reaped.push(...remaining.map(row => ({ ...row, until: Date.now() })));
      } else if (process.platform !== 'win32' && remaining.length) {
        try { process.kill(-child.pid, 'SIGKILL'); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error; }
      }
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  } catch (error) {
    // The ChildProcess retains the exact root handle; never fall back to a PID-only tree kill.
    child.kill('SIGKILL'); throw error;
  }
  log('reaped', { pids: reaped.map(row => row.pid), exitCode: child.exitCode, signalCode: child.signalCode });
}
