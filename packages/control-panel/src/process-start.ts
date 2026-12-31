// When a process started: with its id, the only way to tell a running clip writer from an unrelated process that was given the
// same id after the writer ended. Null when it cannot be read, which callers treat as "may still be the writer".
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';

/** Microseconds since the epoch of the process's start, exactly as the system keeps it, so two readings of one process agree and a reused id does not match. */
export async function readProcessStart(pid: number): Promise<number | null> {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  if (process.platform === 'win32') {
    return new Promise(resolve => {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${pid} -ErrorAction Stop).StartTime.ToUniversalTime().Ticks`], { windowsHide: true, timeout: 10_000 }, (error, stdout) => {
        // The 100 ns count is past 2^53, so it is converted as a whole number, never through a double.
        resolve(error || !/^\d+$/.test(stdout.trim()) ? null : Number(BigInt(stdout.trim()) / 10n - 62_135_596_800_000_000n));
      });
    });
  }
  try {
    const stat = await fs.readFile(`/proc/${pid}/stat`, 'utf8'), boot = Number(/^btime (\d+)/m.exec(await fs.readFile('/proc/stat', 'utf8'))?.[1]);
    const ticks = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]);
    return Number.isFinite(boot) && Number.isFinite(ticks) ? (boot * 100 + ticks) * 10_000 : null;
  } catch { return null; }
}
