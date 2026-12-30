// Ending the browsers tests start. A test browser runs with a profile of its own (`--user-data-dir`), and every helper
// process Chrome starts names that profile on its command line, so the profile path proves which processes a test owns.
import { execFile } from 'node:child_process';
import path from 'node:path';

/**
 * How long a browser gets to exit by itself after the test sent Browser.close. Chrome waits for a helper launch in
 * progress before it exits (its launcher work blocks shutdown), so a browser that exits by itself leaves no helper.
 */
export const BROWSER_EXIT_GRACE_MS = 10_000;
const ENDED_EXIT_LIMIT_MS = 30_000;
const FLAG = '--user-data-dir=';

/** The `--user-data-dir` values a command line names, in the forms Node and Chrome quote them. */
export function userDataDirs(commandLine) {
  const dirs = [];
  for (let at = commandLine.indexOf(FLAG); at >= 0; at = commandLine.indexOf(FLAG, at + FLAG.length)) {
    const before = commandLine[at - 1];
    if (at > 0 && before !== '"' && !/\s/.test(before)) continue;
    const rest = commandLine.slice(at + FLAG.length);
    // Node quotes the whole argument ("--user-data-dir=C:\a b"); Chrome quotes only the value (--user-data-dir="C:\a b").
    const quoted = before === '"' ? rest : rest.startsWith('"') ? rest.slice(1) : undefined;
    const value = quoted === undefined ? rest.split(/\s/, 1)[0] : quoted.slice(0, quoted.includes('"') ? quoted.indexOf('"') : undefined);
    if (value) dirs.push(value);
  }
  return dirs;
}

const key = dir => path.win32.resolve(dir).replace(/[\\/]+$/, '').toLowerCase();
const inside = (root, dir) => {
  const relative = path.win32.relative(root, dir);
  return !!relative && relative !== '..' && !relative.startsWith('..\\') && !path.win32.isAbsolute(relative);
};

/** Whether a command line runs with one of `profiles`, or with any profile below `within`. */
export function usesProfile(commandLine, { profiles = [], within } = {}) {
  const wanted = new Set(profiles.map(key)), root = within && key(within);
  return userDataDirs(commandLine).some(dir => wanted.has(key(dir)) || !!root && inside(root, key(dir)));
}

// One query for every process that names a profile; the query's own command line names the flag too, so it skips itself.
const QUERY = "$ErrorActionPreference = 'Stop'; $found = @(Get-CimInstance Win32_Process -Filter \"CommandLine LIKE '%user-data-dir=%'\" -Property ProcessId, Name, CommandLine | Where-Object { $_.ProcessId -ne $PID } | ForEach-Object { [pscustomobject]@{ pid = [int]$_.ProcessId; name = [string]$_.Name; commandLine = [string]$_.CommandLine } }); ConvertTo-Json -Compress -Depth 2 -InputObject $found";

async function namingProcesses() {
  const output = await new Promise((resolve, reject) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', QUERY],
    { windowsHide: true, timeout: 60_000, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => error ? reject(new Error(`Could not list browser processes: ${stderr.trim() || error.message}`)) : resolve(stdout)));
  return JSON.parse(output.trim() || '[]');
}

const running = pid => { try { process.kill(pid, 0); return true; } catch (error) { if (error.code === 'ESRCH') return false; throw error; } };

/**
 * Ends every process still running with one of `profiles`, or with a profile below `within`, and returns them.
 * Windows only: there a browser ended while it creates a helper leaves that helper suspended outside the browser's
 * job, where it never runs and so never notices its browser is gone.
 */
export async function endProfileProcesses(selection, { platform = process.platform } = {}) {
  if (platform !== 'win32') return [];
  const owned = (await namingProcesses()).filter(found => usesProfile(found.commandLine, selection)).map(({ pid, name }) => ({ pid, name }));
  for (const { pid } of owned) { try { process.kill(pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; } }
  const deadline = performance.now() + ENDED_EXIT_LIMIT_MS;
  for (let left = owned.filter(({ pid }) => running(pid)); left.length; left = left.filter(({ pid }) => running(pid))) {
    if (performance.now() > deadline) throw new Error(`Processes still using a browser profile did not exit: ${left.map(({ pid, name }) => `${name} ${pid}`).join(', ')}`);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  return owned;
}

const hasExited = child => child.exitCode !== null || child.signalCode !== null;
const within = (promise, ms) => new Promise(resolve => {
  const timer = setTimeout(() => resolve(false), ms);
  promise.then(() => { clearTimeout(timer); resolve(true); });
});

/** Ends the browser's whole process tree while its root still lives, so a helper it is creating goes with it. */
async function endTree(child, platform) {
  if (platform === 'win32') {
    const taskkill = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
    const ended = await new Promise(resolve => execFile(taskkill, ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 10_000 }, error => resolve(!error)));
    if (ended) return;
  }
  child.kill('SIGKILL');
}

/**
 * Ends a browser a test started with its own `profile`: it waits `graceMs` for the browser to exit by itself (after the
 * test's Browser.close), then ends its process tree. A browser that did not exit cleanly by itself may have left a
 * helper behind, so then every process still using the profile is ended too. Resolves once the browser has exited.
 */
export async function endTestBrowser(child, { profile, graceMs = BROWSER_EXIT_GRACE_MS, platform = process.platform } = {}) {
  if (!child.pid) return { forced: false, ended: [] };
  const exited = hasExited(child) ? Promise.resolve() : new Promise(resolve => child.once('exit', () => resolve()));
  let forced = false;
  if (!await within(exited, graceMs)) {
    forced = true;
    await endTree(child, platform);
    if (!await within(exited, ENDED_EXIT_LIMIT_MS)) throw new Error(`Browser ${child.pid} did not exit after it was ended`);
  }
  // A crash ends the browser as abruptly as a forced end does.
  const abrupt = forced || child.exitCode !== 0;
  return { forced, ended: abrupt && profile ? await endProfileProcesses({ profiles: [profile] }, { platform }) : [] };
}
