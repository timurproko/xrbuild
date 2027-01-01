// Explicit removal of idle test runs this repository's runner left below a scratch parent (a crash or a kill skips the
// runner's own finally). Only marked `r-<6>` runs of the current user whose recorded process is gone are removed; the
// parent, workflow task folders and markers, unmarked or foreign folders and links are never touched.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { measureTestTree, newestTestTreeChange, removeTestTree } from './tree.mjs';
import { readRunMarker } from './scratch.mjs';
import { liveProcesses, processSnapshot } from './processes.mjs';

export const RUN_NAME = /^r-[a-z0-9]{6}$/;
/**
 * A run written to within this time counts as in use even when its recorded processes are gone: a killed runner can
 * leave a test worker (a grandchild it never recorded) still writing into the run.
 */
export const RECENT_RUN_MS = 15 * 60 * 1000;

/** The runner and the test command it started; any of them still running keeps the run. */
const runProcesses = marker => [marker.pid, ...(Array.isArray(marker.children) ? marker.children : [])];

/** The first of `pids` that may still run, or undefined. */
async function firstLive(pids, mayRun) {
  for (const pid of pids) if (await mayRun(pid)) return pid;
  return undefined;
}

/**
 * Classifies the `r-<6>` children of one scratch parent. `idle` runs are removable; everything else is reported with
 * its reason and left alone. Other names (workflow task content) are not runs and are not listed.
 */
export async function listScratchRuns(parent, options = {}) {
  const { user = os.userInfo().username, current = process.env.XRB_TEST_RUN, recentMs = RECENT_RUN_MS, now = Date.now, newestChange = newestTestTreeChange } = options;
  const resolved = path.resolve(parent);
  if (!path.isAbsolute(parent) || path.parse(resolved).root === resolved) throw new Error(`A scratch parent must be an absolute folder, not a volume root: ${parent}`);
  const mayRun = options.mayRun ?? liveProcesses({ snapshot: () => processSnapshot(resolved) });
  let entries;
  try { entries = await fs.readdir(resolved, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return { parent: resolved, absent: true, runs: [], untouched: [] }; throw error; }
  const runs = [], untouched = [];
  for (const entry of entries) {
    if (!RUN_NAME.test(entry.name)) continue;
    const run = path.join(resolved, entry.name);
    if (entry.isSymbolicLink() || !entry.isDirectory()) { untouched.push({ name: entry.name, path: run, reason: 'a link or file, not a run folder' }); continue; }
    const marker = await readRunMarker(run);
    if (!marker) { untouched.push({ name: entry.name, path: run, reason: 'no valid run marker' }); continue; }
    if (marker.user !== user) { untouched.push({ name: entry.name, path: run, reason: `owned by another user (${marker.user})` }); continue; }
    if (current && marker.token === current) { untouched.push({ name: entry.name, path: run, reason: 'the current run' }); continue; }
    const live = await firstLive(runProcesses(marker), mayRun);
    if (live !== undefined) { untouched.push({ name: entry.name, path: run, reason: `in use by process ${live}` }); continue; }
    if (recentMs > 0) {
      // One run that cannot be inspected is kept with its reason; it never stops the listing of the other runs.
      let changed;
      try { changed = await newestChange(run); }
      catch (error) { untouched.push({ name: entry.name, path: run, reason: `in use: could not be inspected (${error.code ?? error.message})` }); continue; }
      if (now() - changed < recentMs) { untouched.push({ name: entry.name, path: run, reason: `in use: written to within the last ${Math.round(recentMs / 60000)} minutes` }); continue; }
    }
    runs.push({ name: entry.name, path: run, marker });
  }
  return { parent: resolved, absent: false, runs, untouched };
}

/**
 * Measures and removes the idle runs of each parent. Each run is re-checked (same marker token, process still gone,
 * same measured tree) immediately before removal; a run that changed is left and reported. Bytes are only those removed.
 */
export async function wipeScratchRuns(parents, options = {}) {
  const reports = [];
  for (const parent of [...new Set(parents.map(p => path.resolve(p)))]) {
    const mayRun = options.mayRun ?? liveProcesses({ snapshot: () => processSnapshot(parent) });
    const listed = await listScratchRuns(parent, { ...options, mayRun }), runs = [];
    for (const run of listed.runs) {
      const measured = await measureTestTree(run.path);
      const again = await readRunMarker(run.path);
      if (again?.token !== run.marker.token || await firstLive(runProcesses(again), mayRun) !== undefined) { runs.push({ ...run, bytes: measured.bytes, result: 'skipped', reason: 'the run changed or started again', removedBytes: 0, errors: [] }); continue; }
      const removal = await removeTestTree(run.path);
      runs.push({ ...run, bytes: measured.bytes, result: removal.result, reason: removal.result === 'removed' ? 'run-removed' : 'removal-failed', removedBytes: removal.removedBytes, errors: removal.errors });
    }
    reports.push({ parent: listed.parent, absent: listed.absent, runs, untouched: listed.untouched });
  }
  return { parents: reports, removedBytes: reports.flatMap(r => r.runs).reduce((sum, run) => sum + run.removedBytes, 0), failed: reports.flatMap(r => r.runs).filter(run => run.result === 'failed') };
}
