// Consumer of workflow-owned task scratch. Selects one parent, creates one owned run child, removes only that child.
// Not a task manager: it never creates or changes DELIVERY_SCRATCH, its task marker or another run.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { removeTestTree } from './tree.mjs';
import { SWEEP_BUDGET_MS, sweepLines, sweepOldScratch } from './sweep.mjs';

export const RUN_MARKER = '.xrb-run.json';
export const RUN_PURPOSE = 'xr-build-test-run';
/** Canonical DELIVERY_SCRATCH contract and the measured limiting fixture tail (see the dev-sandbox-cleanup design). */
export const MAX_SCRATCH_PARENT = 48;
export const FIXTURE_TAIL = 196;
export const VISIBLE_PATH_LIMIT = 254;
const RUN_SUFFIX = '/r-000000'.length;
export const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** The one documented fallback: %ProgramData%/XRBuild/s on Windows, the user cache base elsewhere. */
export function fallbackScratchParent({ env = process.env, platform = process.platform } = {}) {
  if (platform === 'win32') return path.win32.join(env.ProgramData || env.PROGRAMDATA || 'C:\\ProgramData', 'XRBuild', 's');
  return path.posix.join(env.XDG_CACHE_HOME || path.posix.join(os.homedir(), '.cache'), 'xrbuild', 's');
}
/** Explicit XRB_TEST_ROOT parent, else workflow DELIVERY_SCRATCH, else the one fallback. Never another invented root. */
export function scratchParent({ env = process.env, platform = process.platform } = {}) {
  if (env.XRB_TEST_ROOT) return { parent: env.XRB_TEST_ROOT, source: 'explicit' };
  if (env.DELIVERY_SCRATCH) return { parent: env.DELIVERY_SCRATCH, source: 'workflow' };
  return { parent: fallbackScratchParent({ env, platform }), source: 'fallback' };
}
/** Fails when a run below `parent` cannot hold the selected fixture tail inside the visible legacy path limit. */
export function assertScratchPathBudget(parent, { tail = FIXTURE_TAIL, limit = VISIBLE_PATH_LIMIT } = {}) {
  const total = parent.length + RUN_SUFFIX + 1 + tail;
  if (total > limit) throw new Error(`Test scratch parent ${parent} is ${parent.length} characters: a run there needs ${total} > ${limit} for its ${tail}-character fixture paths. Use a parent of at most ${limit - RUN_SUFFIX - 1 - tail} characters (DELIVERY_SCRATCH, or XRB_TEST_ROOT for an explicit choice), or declare a shorter fixture tail with --path-tail; no other location is chosen for you.`);
  return total;
}
const same = (a, b) => process.platform === 'win32' ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);
const inside = (root, file) => { const r = path.relative(path.resolve(root), path.resolve(file)); return !r || r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r); };

/** Validates the real, unaliased parent. Only the fallback and an explicit parent are created; workflow scratch must exist. */
export async function validateScratchParent({ parent, source }, { core = repository, tail, platform = process.platform } = {}) {
  if (!path.isAbsolute(parent)) throw new Error(`Test scratch parent must be absolute: ${parent}`);
  const resolved = path.resolve(parent);
  if (path.parse(resolved).root === resolved) throw new Error(`Test scratch parent cannot be a volume root: ${resolved}`);
  if (inside(resolved, core) || inside(core, resolved) && !inside(path.join(core, '.artifacts'), resolved)) throw new Error(`Test scratch parent must not overlap this checkout's sources: ${resolved}`);
  if (source !== 'workflow') await fs.mkdir(resolved, { recursive: true });
  const stat = await fs.lstat(resolved).catch(error => { throw new Error(`${source === 'workflow' ? 'DELIVERY_SCRATCH' : 'Test scratch parent'} is not accessible (${error.code}): ${resolved}`); });
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`Test scratch parent must be a plain folder, not a link: ${resolved}`);
  const real = await fs.realpath(resolved);
  // An alias (junction, 8.3 short name, substituted drive) would disguise the real length native tools see.
  if (!same(real, resolved)) throw new Error(`Test scratch parent ${resolved} is an alias of ${real}; use the canonical path`);
  await fs.access(resolved, fs.constants.W_OK).catch(() => { throw new Error(`Test scratch parent is not writable: ${resolved}`); });
  assertScratchPathBudget(resolved, { tail });
  void platform;
  return resolved;
}

async function readMarker(run) {
  try {
    const stat = await fs.lstat(path.join(run, RUN_MARKER));
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 4096) return null;
    const value = JSON.parse(await fs.readFile(path.join(run, RUN_MARKER), 'utf8'));
    return value?.purpose === RUN_PURPOSE && value.version === 1 ? value : null;
  } catch { return null; }
}
export { readMarker as readRunMarker };

/**
 * Adds a started test command's process to its run's marker (replaced atomically), so explicit cleanup keeps the run
 * while that child survives its runner. Only the run's own token may update it.
 */
export async function recordRunProcess(run, token, pid) {
  const marker = await readMarker(run);
  if (!marker || marker.token !== token) throw new Error(`Not this run's marker: ${run}`);
  if (!Number.isInteger(pid) || pid <= 0) return;
  const next = { ...marker, children: [...new Set([...(Array.isArray(marker.children) ? marker.children : []), pid])] };
  const staged = path.join(run, `${RUN_MARKER}.${randomUUID()}.tmp`);
  await fs.writeFile(staged, JSON.stringify(next), { flag: 'wx' });
  try { await replaceFile(staged, path.join(run, RUN_MARKER)); } catch (error) { await fs.rm(staged, { force: true }); throw error; }
}

/** Renames `from` over `to`. Windows refuses while another process has `to` open, as another run's sweep reading markers. */
async function replaceFile(from, to, { within = 2000 } = {}) {
  for (const end = Date.now() + within; ;) {
    try { return await fs.rename(from, to); } catch (error) { if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || Date.now() >= end) throw error; }
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}

/** Environment for disposable test/native children only; the parent process and global temp settings stay unchanged. */
export function scratchEnvironment(run, token, env = process.env) {
  return { ...env, XRB_TEST_ROOT: run, APP_TEST_ROOT: run, XRB_TEST_RUN: token, TEMP: run, TMP: run, TMPDIR: run };
}
export const keepRequested = (env = process.env, keep = false) => keep || env.XRB_TEST_KEEP_OUTPUT === '1';

/**
 * Runs `work(context)` inside one owned run below the selected parent and removes exactly that run afterwards, on
 * success, failure and graceful cancellation, unless keep was requested. A nested invocation inside a checked run
 * reuses it instead of creating another level. Returns work's result; cleanup failures are reported, never hidden.
 * Below the Windows fallback, old leftovers of earlier runs are removed while work runs; a run whose work ends within
 * SWEEP_BUDGET_MS of its start waits for that removal until then. `sweep` passes options to the removal.
 */
export async function withScratchRun(work, { env = process.env, keep = false, core = repository, tail, log = line => console.error(line), sweep = {} } = {}) {
  if (env.XRB_TEST_RUN && env.XRB_TEST_ROOT) {
    const marker = await readMarker(env.XRB_TEST_ROOT);
    if (marker?.token === env.XRB_TEST_RUN) return work({ run: path.resolve(env.XRB_TEST_ROOT), token: marker.token, env: scratchEnvironment(path.resolve(env.XRB_TEST_ROOT), marker.token, env), nested: true, keep: keepRequested(env, keep) });
  }
  const selected = scratchParent({ env });
  const parent = await validateScratchParent(selected, { core, tail });
  let run, name;
  for (let attempt = 0; ; attempt++) {
    name = `r-${randomBytes(4).toString('base64url').replace(/[^a-zA-Z0-9]/g, '0').slice(0, 6).toLowerCase()}`;
    run = path.join(parent, name);
    try { await fs.mkdir(run); break; } catch (error) { if (error.code !== 'EEXIST' || attempt > 20) throw error; }
  }
  const token = randomUUID(), kept = keepRequested(env, keep);
  await fs.writeFile(path.join(run, RUN_MARKER), JSON.stringify({ purpose: RUN_PURPOSE, version: 1, repo: path.resolve(core), user: os.userInfo().username, pid: process.pid, token, started: new Date().toISOString(), keep: kept }), { flag: 'wx' });
  const context = { run, token, parent, source: selected.source, env: scratchEnvironment(run, token, env), nested: false, keep: kept };
  // Only the fallback has no other owner to age what a killed run left; the rename that proves a folder idle is Windows'.
  const sweeping = selected.source === 'fallback' && process.platform === 'win32' ? startSweep(parent, sweep) : null;
  try { return await work(context); }
  finally {
    if (kept) log(`[test-runner] Kept test output at ${run}`);
    else {
      const removal = await removeTestTree(run, { last: RUN_MARKER });
      if (removal.result !== 'removed') {
        log(`[test-runner] Could not remove test run ${run}: ${removal.errors.map(e => `${e.path}: ${e.code} ${e.error}`).join('; ')}`);
        context.cleanupFailed = removal;
      }
    }
    if (sweeping) for (const line of sweepLines(await sweeping.finish())) log(line);
  }
}

/** Starts the removal of old leftovers below `parent`; `finish` lets it go on until the budget is spent, then stops it. */
function startSweep(parent, options) {
  const began = Date.now(), stopper = new AbortController();
  const report = sweepOldScratch(parent, { ...options, signal: stopper.signal });
  return {
    async finish() {
      let timer;
      await Promise.race([report, new Promise(resolve => { timer = setTimeout(resolve, Math.max(0, began + SWEEP_BUDGET_MS - Date.now())); })]);
      clearTimeout(timer);
      stopper.abort();
      return report;
    },
  };
}
