import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {addAbortListener} from 'node:events';
import path from 'node:path';
import {PANEL_DIR} from './env.ts';
import {endOwnedProcess} from './jobs.ts';

export interface Monitor {
  index: number;
  device: string;
  name: string;
  primary: boolean;
  width: number;
  height: number;
  internal?: boolean;
  mirrored?: boolean;
  /** Versioned hash of the one active target this screen shows on; null when that cannot be proven. Server only. */
  targetKey?: string | null;
}

/**
 * A physical target's identity: its active monitor device path, in ASCII upper case, hashed. The native host and the browser
 * launcher compute the same value (builtin_placement.cpp, list-monitors.ps1), so a screen is never matched by number or name.
 */
export function monitorTargetKey(devicePath: unknown): string | null {
  if (typeof devicePath !== 'string' || !/^[\x21-\x7e]{8,127}$/.test(devicePath)) return null;
  return createHash('sha256').update(`app-monitor-target/v1\n${devicePath.replace(/[a-z]/g, letter => letter.toUpperCase())}`).digest('hex');
}
/** Friendly presentation never changes the device identity, order or saved numeric selection. */
export function monitorNames(value: unknown): Monitor[] {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  return values.filter((entry): entry is Monitor => !!entry && typeof entry === 'object'
    && Number.isSafeInteger(entry.index) && entry.index >= 0
    && typeof entry.device === 'string' && entry.device.length <= 256
    && typeof entry.primary === 'boolean' && Number.isFinite(entry.width) && Number.isFinite(entry.height)).map(entry => {
      const reported = typeof entry.name === 'string' ? entry.name.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 160) : '';
      const generic = !reported || reported.toLowerCase() === entry.device.toLowerCase()
        || /^\\\\\.\\DISPLAY\d+$/i.test(reported)
        || /^(?:generic(?: pnp| non-pnp)? monitor|default monitor|monitor)$/i.test(reported);
      const name = entry.mirrored === true ? 'Mirrored displays' : entry.internal === true ? 'Built-in display'
        : !generic ? reported : entry.primary ? 'Primary display' : `Display ${entry.index + 1}`;
      const {devicePath, ...shown} = entry as Monitor & {devicePath?: unknown};
      return {...shown, name, targetKey: entry.mirrored === true ? null : monitorTargetKey(devicePath)};
    });
}

export async function listMonitors(): Promise<Monitor[]> {
  if (process.platform !== 'win32') return [];
  return readMonitorScript(path.join(PANEL_DIR, 'src/list-monitors.ps1'), AbortSignal.timeout(10_000));
}

/** Runs a screen-listing PowerShell script and names its screens; a failed read, or one still running when `limit` aborts, lists none. */
export function readMonitorScript(script: string, limit: AbortSignal): Promise<Monitor[]> {
  return new Promise(resolve => {
    let ending: Promise<void> | undefined;
    const startedMs = Date.now();
    const child = execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script],
      {windowsHide:true, maxBuffer:256 * 1024, encoding:'utf8'}, async (error, stdout) => {
        stopListening[Symbol.dispose]();
        await ending;
        if (error || ending) return resolve([]);
        try { resolve(monitorNames(JSON.parse(stdout.trim() || '[]'))); } catch { resolve([]); }
      });
    // Add-Type compiles list-monitors.ps1's C# with csc.exe, a child of PowerShell that keeps its .out/.err files in TEMP
    // open while it runs. Ending PowerShell alone (execFile's own timeout) would leave the compiler running and holding
    // them, and a test run's TEMP folder could not be removed (EBUSY). So the whole tree ends before the read answers.
    const stopListening = addAbortListener(limit, () => { ending = endOwnedProcess(child, startedMs); });
  });
}
