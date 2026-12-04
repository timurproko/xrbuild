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

/** Snapshot descendants AND profile-owned processes, including a child whose launcher already exited. */
export async function reapBrowser(child: ChildProcess, profile: string, log: (event: string, detail?: object) => void) {
  if (!child.pid) return;
  let pids: number[];
  if (process.platform === 'win32') {
    try {
      const result = await shell(`$all=@(Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object { $_.ProcessId -ne $PID ${child.exitCode !== null || child.signalCode !== null ? `-and $_.ProcessId -ne ${child.pid}` : ''} }); $ids=@(${child.pid});
        do { $before=$ids.Count; $ids+=@($all | Where-Object { ($ids -contains $_.ParentProcessId) -or ($_.CommandLine -and $_.CommandLine.Contains(${quote(profile)})) } | ForEach-Object { [int]$_.ProcessId }); $ids=@($ids | Select-Object -Unique) } while ($ids.Count -gt $before);
        ConvertTo-Json -Compress -InputObject @($all | Where-Object { $ids -contains $_.ProcessId } | ForEach-Object { [int]$_.ProcessId })`);
      pids = JSON.parse(result.stdout.trim());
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
