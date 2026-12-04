import { execFile, type ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
const shell = (script: string) => exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 5000 });
const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;
const versions = new Map<string, Promise<string>>();

export function browserFileVersion(binary: string): Promise<string> {
  if (!versions.has(binary)) versions.set(binary, process.platform === 'win32'
    ? shell(`(Get-Item -LiteralPath ${quote(binary)}).VersionInfo.FileVersion`).then(result => result.stdout.trim())
    : Promise.resolve('see Browser.getVersion at connection'));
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
export function browserTreePids(rows: ProcessRecord[], root: number, lifetime: BrowserLifetime): number[] {
  const owned = new Map<number, { born: number; until: number }>([[root, { born: lifetime.startedAt, until: lifetime.exitedAt ?? Infinity }]]);
  const candidates = rows.filter(row => row.born >= lifetime.startedAt && row.pid !== root);
  for (const row of candidates) if (row.profile) owned.set(row.pid, { born: row.born, until: Infinity });
  let changed = true;
  while (changed) {
    changed = false;
    for (const row of candidates) {
      const parent = owned.get(row.parent);
      if (!owned.has(row.pid) && parent && row.born >= parent.born && row.born <= parent.until) {
        owned.set(row.pid, { born: row.born, until: Infinity }); changed = true;
      }
    }
  }
  return rows.filter(row => row.pid === root ? lifetime.exitedAt === undefined && row.born >= lifetime.startedAt : owned.has(row.pid)).map(row => row.pid);
}

/** Snapshot descendants AND profile-owned processes, including a child whose launcher already exited. */
export async function reapBrowser(child: ChildProcess, profile: string, log: (event: string, detail?: object) => void, lifetime: BrowserLifetime) {
  if (!child.pid) return;
  let pids: number[];
  if (process.platform === 'win32') {
    try {
      const result = await shell(`ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object { $_.ProcessId -ne $PID } | ForEach-Object {
          @{pid=[int]$_.ProcessId; parent=[int]$_.ParentProcessId; born=([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds(); profile=[bool]($_.CommandLine -and $_.CommandLine.Contains(${quote(profile)}))}
        })`);
      pids = browserTreePids(JSON.parse(result.stdout.trim()), child.pid, lifetime);
    } catch (error) {
      // Best effort on inspection failure, but never claim containment or admit a retry.
      await exec('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 5000 }).catch(() => {});
      throw error;
    }
    log('reap-tree', { pids });
    for (const pid of pids) if (browserProcessAlive(pid)) {
      await exec('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: 5000 }).catch(() => {});
    }
  } else {
    pids = [child.pid];
    try { process.kill(-child.pid, 'SIGKILL'); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error; }
  }
  const deadline = performance.now() + 3000;
  for (;;) {
    const remaining = pids.filter(pid => browserProcessAlive(pid));
    const closed = child.exitCode !== null || child.signalCode !== null;
    if (!remaining.length && closed) break;
    if (performance.now() >= deadline) throw new Error(`Browser tree not reaped: ${remaining.join(',')}; root closed=${closed}`);
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  log('reaped', { pids, exitCode: child.exitCode, signalCode: child.signalCode });
}
