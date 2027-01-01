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
const seconds = ms => `${(ms / 1000).toFixed(1)} s`;

/**
 * Whether the child exits within `ms`. At the limit Windows is asked rather than the 'exit' event: a test process kept
 * busy past the limit runs the limit's timer before the exit it queued meanwhile, so a browser that exited long before
 * reads as still running. Elsewhere an exited child stays listed until Node reaps it, so there only the event counts.
 */
function exitedWithin(child, exited, ms, platform) {
  // A process Windows refuses to answer for is read as running, so its ending goes on and its error names it.
  const gone = () => { try { return !running(child.pid); } catch { return false; } };
  return new Promise(resolve => {
    const timer = setTimeout(() => platform === 'win32' && gone() ? exited.then(() => resolve(true)) : resolve(false), ms);
    exited.then(() => { clearTimeout(timer); resolve(true); });
  });
}

/**
 * Ends the browser's whole process tree while its root still lives, so a helper it is creating goes with it. Returns how
 * that went, for the error of a browser that then does not exit.
 */
async function endTree(child, platform) {
  if (platform === 'win32') {
    const taskkill = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'), started = performance.now();
    const error = await new Promise(resolve => execFile(taskkill, ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 10_000 }, resolve));
    const took = seconds(performance.now() - started);
    if (!error) return `taskkill ended its tree in ${took}`;
    child.kill('SIGKILL');
    return `taskkill failed in ${took} (${error.killed ? 'stopped at its 10 s limit' : (error.message.split(/\r?\n/).find(line => /ERROR/i.test(line)) ?? error.message).trim()}), so only the browser was ended`;
  }
  child.kill('SIGKILL');
  return 'the browser was sent SIGKILL';
}

// What Windows holds of a process that did not exit after it was ended: a process whose threads wait in the kernel
// (pending disk I/O, a driver) cannot finish terminating, while one no longer listed has exited.
const PROCESS_VIEW = target => `$ErrorActionPreference = 'Stop'; $p = Get-Process -Id ${target} -ErrorAction SilentlyContinue
if (-not $p) { 'Windows no longer lists it'; return }
$threads = @($p.Threads | Group-Object { if ([string]$_.ThreadState -eq 'Wait') { "waiting ($($_.WaitReason))" } else { [string]$_.ThreadState } } | ForEach-Object { "$($_.Count) $($_.Name)" })
$started = try { $p.StartTime.ToString('HH:mm:ss.fff') } catch { 'unknown' }
$cpu = try { '{0:N1} s' -f $p.TotalProcessorTime.TotalSeconds } catch { 'unknown' }
"Windows still lists $($p.ProcessName).exe ${target}: started $started, CPU $cpu, $($p.HandleCount) handles, threads: $(if ($threads.Count) { $threads -join ', ' } else { 'none' })"`;

function processView(pid, platform) {
  if (platform !== 'win32') return Promise.resolve(running(pid) ? 'it still runs' : 'it no longer runs');
  return new Promise(resolve => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PROCESS_VIEW(pid)], { windowsHide: true, timeout: 30_000 },
    (error, stdout, stderr) => resolve(error ? `Windows could not be asked about it: ${stderr.trim() || error.message}` : stdout.trim())));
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
  if (!await exitedWithin(child, exited, graceMs, platform)) {
    forced = true;
    const ending = await endTree(child, platform);
    if (!await exitedWithin(child, exited, ENDED_EXIT_LIMIT_MS, platform)) {
      throw new Error(`Browser ${child.pid} did not exit within ${seconds(ENDED_EXIT_LIMIT_MS)} after it was ended (${ending}). ${await processView(child.pid, platform)}`);
    }
  }
  // A crash ends the browser as abruptly as a forced end does.
  const abrupt = forced || child.exitCode !== 0;
  return { forced, ended: abrupt && profile ? await endProfileProcesses({ profiles: [profile] }, { platform }) : [] };
}
