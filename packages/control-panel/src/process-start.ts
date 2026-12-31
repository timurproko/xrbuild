// When a process started: with its id, the only way to tell a running clip writer from an unrelated process that was given the
// same id after the writer ended. Null when it cannot be read, which callers treat as "may still be the writer".
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';

/** Milliseconds since the epoch of the process's start, rounded down to a whole second so two readings of one process agree. */
export async function readProcessStart(pid: number): Promise<number | null> {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  if (process.platform === 'win32') {
    return new Promise(resolve => {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${pid} -ErrorAction Stop).StartTime.ToUniversalTime().Ticks`], { windowsHide: true, timeout: 10_000 }, (error, stdout) => {
        const ticks = Number(stdout.trim());
        resolve(error || !Number.isFinite(ticks) ? null : Math.floor((ticks / 10_000 - 62_135_596_800_000) / 1000) * 1000);
      });
    });
  }
  try {
    const stat = await fs.readFile(`/proc/${pid}/stat`, 'utf8'), boot = Number(/^btime (\d+)/m.exec(await fs.readFile('/proc/stat', 'utf8'))?.[1]);
    const ticks = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]);
    return Number.isFinite(boot) && Number.isFinite(ticks) ? (boot + Math.floor(ticks / 100)) * 1000 : null;
  } catch { return null; }
}
