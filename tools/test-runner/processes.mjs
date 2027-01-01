// Whether a recorded process still runs, shared by the scratch sweep and the explicit wipe. Windows refuses to open an
// exited process whose handle another program still holds, so a kill probe reports such an id as not gone; it counts as
// running only when the running processes list it.
import { execFile } from 'node:child_process';

// Every running process id, and the processes whose command line names the parent in either slash form. The query's
// own command line does not name it: the parent comes in through the environment.
const SNAPSHOT = "$ErrorActionPreference = 'Stop'; $forms = @($env:XRB_SWEEP_PARENT, $env:XRB_SWEEP_PARENT.Replace('\\', '/')); " +
  "$all = @(Get-CimInstance Win32_Process -Property ProcessId, Name, CommandLine); " +
  "$naming = @($all | Where-Object { $line = [string]$_.CommandLine; $_.ProcessId -ne $PID -and $line -and @($forms | Where-Object { $line.IndexOf($_, [StringComparison]::OrdinalIgnoreCase) -ge 0 }).Count } | " +
  "ForEach-Object { [pscustomobject]@{ pid = [int]$_.ProcessId; name = [string]$_.Name; commandLine = [string]$_.CommandLine } }); " +
  "ConvertTo-Json -Compress -Depth 3 -InputObject ([pscustomobject]@{ running = @($all | ForEach-Object { [int]$_.ProcessId }); naming = $naming })";

/** The running processes and those naming `parent`, read once. Windows only; elsewhere nothing is known to run. */
export async function processSnapshot(parent, { signal } = {}) {
  if (process.platform !== 'win32') return { running: new Set(), naming: [] };
  const output = await new Promise((resolve, reject) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SNAPSHOT],
    { windowsHide: true, timeout: 60_000, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, XRB_SWEEP_PARENT: parent }, ...(signal ? { signal } : {}) },
    (error, stdout, stderr) => error ? reject(error.name === 'AbortError' ? error : new Error(`Could not list processes: ${stderr.trim() || error.message}`)) : resolve(stdout)));
  const found = JSON.parse(output.trim());
  return { running: new Set(found.running), naming: found.naming };
}

const TABLE = "$ErrorActionPreference = 'Stop'; ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name, CreationDate | " +
  "ForEach-Object { [pscustomobject]@{ pid = [int]$_.ProcessId; ppid = [int]$_.ParentProcessId; name = [string]$_.Name; " +
  "created = $(if ($_.CreationDate) { ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() } else { 0 }) } })";

/** Every running process as { pid, ppid, name, created } (its start, in epoch milliseconds). Windows only; elsewhere none is known. */
export async function processTable() {
  if (process.platform !== 'win32') return [];
  const output = await new Promise((resolve, reject) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', TABLE],
    { windowsHide: true, timeout: 60_000, maxBuffer: 64 * 1024 * 1024 },
    (error, stdout, stderr) => error ? reject(new Error(`Could not list processes: ${stderr.trim() || error.message}`)) : resolve(stdout)));
  return JSON.parse(output.trim());
}

/**
 * A check, per process id, of whether the process may still run. Only a positive "no such process" is gone. An id the
 * system refuses to open on Windows counts as running only when the listing names it; a listing that fails keeps it.
 * The listing is read once, when first needed. `kill` and `snapshot` are injected by tests.
 */
export function liveProcesses({ snapshot, kill = pid => process.kill(pid, 0), platform = process.platform } = {}) {
  let running = null;
  return async pid => {
    if (!Number.isInteger(pid) || pid <= 0) return true;
    try { kill(pid); return true; } catch (error) {
      if (error.code === 'ESRCH') return false;
      if (platform !== 'win32') return true;
    }
    try { running ??= (await snapshot()).running; } catch { return true; }
    return running.has(pid);
  };
}
