// Removal of old leftovers below the repository's fallback scratch folder, started with each test run. A test command
// that is killed never reaches its own cleanup, and a test run without the runner puts its folders straight into the
// fallback, so nothing else removes them. A folder goes only with positive evidence that no live run uses it:
// - a marked run of this user whose recorded processes are gone and that nobody wrote to for RECENT_RUN_MS;
// - an unmarked test folder (or a run whose marker its own failed removal took) that nobody wrote to for OLD_FOLDER_MS;
// - no running process names the folder on its command line (a browser's --user-data-dir, a server's workspace);
// - it can be renamed: Windows refuses to rename a folder while a file in it is open or a process works in it, and the
//   rename also claims it, so two runs starting together never remove the same folder.
// Workflow task scratch (DELIVERY_SCRATCH) and an explicit XRB_TEST_ROOT are never swept: their owners age them.
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { removeTestTree } from './tree.mjs';
import { RECENT_RUN_MS, RUN_NAME } from './wipe.mjs';
import { readRunMarker } from './scratch.mjs';

/** No test keeps a folder of its own this long without writing to it: the longest test deadline is 15 minutes. */
export const OLD_FOLDER_MS = 24 * 60 * 60 * 1000;
/** How long after its start a run whose work ended sooner still waits for the removal; the rest waits for a later run. */
export const SWEEP_BUDGET_MS = 10_000;
/** A claimed folder is renamed to `<CLAIMED><sweeper pid>-<name>`; a sweep stopped midway leaves it for the next one. */
export const CLAIMED = '.xrb-removing-';
/** A folder `temporaryDirectory` creates: its prefix rule and the six characters mkdtemp adds. */
export const TEST_FOLDER = /^[a-z0-9][a-z0-9-]{0,23}-[A-Za-z0-9]{6}$/i;
const CLAIM = new RegExp(`^${CLAIMED.replace('.', '\\.')}(\\d+)-(.+)$`);

// Every running process id, and the processes whose command line names the parent in either slash form. The query's
// own command line does not name it: the parent comes in through the environment.
const SNAPSHOT = "$ErrorActionPreference = 'Stop'; $forms = @($env:XRB_SWEEP_PARENT, $env:XRB_SWEEP_PARENT.Replace('\\', '/')); " +
  "$all = @(Get-CimInstance Win32_Process -Property ProcessId, Name, CommandLine); " +
  "$naming = @($all | Where-Object { $line = [string]$_.CommandLine; $_.ProcessId -ne $PID -and $line -and @($forms | Where-Object { $line.IndexOf($_, [StringComparison]::OrdinalIgnoreCase) -ge 0 }).Count } | " +
  "ForEach-Object { [pscustomobject]@{ pid = [int]$_.ProcessId; name = [string]$_.Name; commandLine = [string]$_.CommandLine } }); " +
  "ConvertTo-Json -Compress -Depth 3 -InputObject ([pscustomobject]@{ running = @($all | ForEach-Object { [int]$_.ProcessId }); naming = $naming })";

/** The running processes and those naming `parent`, read once. Windows only; elsewhere nothing is known to run. */
async function processSnapshot(parent, { signal } = {}) {
  if (process.platform !== 'win32') return { running: new Set(), naming: [] };
  const output = await new Promise((resolve, reject) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SNAPSHOT],
    { windowsHide: true, timeout: 60_000, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, XRB_SWEEP_PARENT: parent }, ...(signal ? { signal } : {}) },
    (error, stdout, stderr) => error ? reject(error.name === 'AbortError' ? error : new Error(`Could not list processes: ${stderr.trim() || error.message}`)) : resolve(stdout)));
  const found = JSON.parse(output.trim());
  return { running: new Set(found.running), naming: found.naming };
}

/**
 * Whether a recorded process still runs. A process id Windows will not open for this user is looked up in the
 * snapshot: an exited process whose handle another program still holds refuses to open, but no longer runs.
 */
function runs(pid, running) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error.code !== 'ESRCH' && running.has(pid); }
}

/** The first running process whose command line names `<parent>\<name>` (followed by a separator or its end). */
function namedBy(name, parent, naming) {
  const needle = `${parent}\\${name}`.toLowerCase();
  return naming.find(({ commandLine }) => {
    const line = commandLine.replace(/\//g, '\\').toLowerCase();
    for (let at = line.indexOf(needle); at >= 0; at = line.indexOf(needle, at + 1)) if (!/[a-z0-9_.-]/.test(line[at + needle.length] ?? '')) return true;
    return false;
  });
}

const stop = () => Object.assign(new Error('The sweep was stopped'), { name: 'AbortError' });
/** Whether `dir` or anything below it was created or written after `since`, without following links. */
async function changedSince(dir, since, signal) {
  const walk = async target => {
    if (signal?.aborted) throw stop();
    let stat;
    try { stat = await fs.lstat(target); } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
    // A copied or extracted file keeps an old modification time; its creation time is when the test made it.
    if (Math.max(stat.mtimeMs, stat.birthtimeMs) > since) return true;
    if (stat.isDirectory()) for (const name of await fs.readdir(target)) if (await walk(path.join(target, name))) return true;
    return false;
  };
  return walk(dir);
}

/** The leftovers below `parent` by name and marker, claimed ones first; cheap reads only. */
async function listLeftovers(resolved, user) {
  const listed = [], kept = [];
  let entries;
  try { entries = await fs.readdir(resolved, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return { listed, kept }; throw error; }
  for (const entry of entries) {
    const claim = CLAIM.exec(entry.name), run = RUN_NAME.test(entry.name);
    if (!claim && !run && !TEST_FOLDER.test(entry.name)) continue;
    if (entry.isSymbolicLink() || !entry.isDirectory()) continue;
    const dir = path.join(resolved, entry.name);
    if (claim) { listed.push({ name: entry.name, path: dir, kind: 'claimed', pids: [Number(claim[1])], quietMs: 0 }); continue; }
    const marker = run ? await readRunMarker(dir) : null;
    if (!marker) { listed.push({ name: entry.name, path: dir, kind: 'folder', pids: [], quietMs: OLD_FOLDER_MS }); continue; }
    if (marker.user !== user) { kept.push({ name: entry.name, reason: `owned by another user (${marker.user})` }); continue; }
    if (marker.keep === true) { kept.push({ name: entry.name, reason: 'kept on request' }); continue; }
    listed.push({ name: entry.name, path: dir, kind: 'run', pids: [marker.pid, ...(Array.isArray(marker.children) ? marker.children : [])], quietMs: RECENT_RUN_MS });
  }
  const order = { claimed: 0, run: 1, folder: 2 };
  return { listed: listed.sort((a, b) => order[a.kind] - order[b.kind]), kept };
}

/** Why `item` stays, or null when nothing uses it. The quiet time is measured now, against `now`. */
async function inUse(item, parent, { running, naming }, now, signal) {
  const live = item.pids.find(pid => runs(pid, running));
  if (live !== undefined) return `in use by process ${live}`;
  const holder = namedBy(item.name, parent, naming);
  if (holder) return `named by ${holder.name} ${holder.pid}`;
  if (item.quietMs <= 0) return null;
  try { if (await changedSince(item.path, now() - item.quietMs, signal)) return `written to within ${Math.round(item.quietMs / 60_000)} minutes`; }
  catch (error) { if (error.name === 'AbortError') throw error; return `could not be inspected (${error.code ?? error.message})`; }
  return null;
}

/**
 * Checks, claims and removes the old leftovers below `parent` one at a time, until all are done or `signal` aborts, so
 * every run gets further. `now` is the clock the quiet times are measured against. Never throws: a failure to look is
 * reported as `error`. Returns what was removed (with its bytes), kept and not removed.
 */
export async function sweepOldScratch(parent, { user = os.userInfo().username, now = Date.now, signal } = {}) {
  const report = { parent: path.resolve(parent), removed: [], failed: [], kept: [], stopped: false, error: null };
  try {
    const { listed, kept } = await listLeftovers(report.parent, user);
    report.kept.push(...kept);
    if (!listed.length) return report;
    const processes = await processSnapshot(report.parent, { signal });
    for (const item of listed) {
      if (signal?.aborted) { report.stopped = true; break; }
      const reason = await inUse(item, report.parent, processes, now, signal);
      if (reason) { report.kept.push({ name: item.name, reason }); continue; }
      let claimed = item.path;
      if (item.kind !== 'claimed') {
        claimed = path.join(report.parent, `${CLAIMED}${process.pid}-${item.name}`);
        try { await fs.rename(item.path, claimed); }
        catch (error) {
          // ENOENT: another run claimed it first. Anything else: a file in it is open, or it is not this user's to move.
          if (error.code !== 'ENOENT') report.kept.push({ name: item.name, reason: `in use (${error.code})` });
          continue;
        }
      }
      const removal = await removeTestTree(claimed, { signal });
      if (removal.result === 'removed') report.removed.push({ name: item.name, bytes: removal.removedBytes });
      else if (removal.result === 'stopped') { report.stopped = true; break; }
      else report.failed.push({ name: item.name, errors: removal.errors });
    }
  } catch (error) {
    if (error.name === 'AbortError') report.stopped = true; else report.error = error.message;
  }
  return report;
}

const size = bytes => bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KiB` : `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
/** The runner's lines for a sweep: one for what it removed, one for what it could not; nothing when neither happened. */
export function sweepLines(report) {
  const lines = [];
  if (report.removed.length) lines.push(`[test-runner] Removed ${report.removed.length} old test folder(s) (${size(report.removed.reduce((sum, item) => sum + item.bytes, 0))}) from ${report.parent}`);
  if (report.failed.length) lines.push(`[test-runner] Could not remove ${report.failed.length} old test folder(s) from ${report.parent}: ${report.failed.map(({ name, errors }) => `${name} (${errors[0]?.code ?? 'unknown'} ${errors[0]?.path ?? ''})`).join(', ')}`);
  if (report.error) lines.push(`[test-runner] Could not check old test folders in ${report.parent}: ${report.error}`);
  return lines;
}
