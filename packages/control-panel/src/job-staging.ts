// Per-job staging folders: `build/publication-inputs/p-*`, `build/source-inputs/s-*` and `build/package-inputs/p-*`.
// Each holds one running job's staged inputs and is removed when that job ends (done, failed or cancelled), after the
// publisher or target has finished reading it. Final builds, ZIPs and packages live in `builds/` and are never here.
// Every removal ends as removed, kept (named reason) or failed (named error); kept and failed folders are recorded in
// the cleanup ledger and retried. Only a folder whose marker proves a dead owner is ever recovered; live, uncertain and
// unmarked (legacy) folders are reported, never removed.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { measureOwnedTree, removeOwnedTree } from '@xr-build/panel-bootstrap/owned-storage';
import { recordCleanupOutcome, recordCleanupOutcomes, sanitizeCleanupError, type CleanupFacts, type CleanupOutcome, type CleanupRetryExecutor, type LedgerOptions } from './cleanup-pending.ts';

export const JOB_STAGING_OWNER = 'publication-staging';
export const STAGE_MARKER = '.xrb-stage.json';
/** An explicit debug request to keep one stage: a `KEEP` file in its folder. */
export const STAGE_KEEP = 'KEEP';
const PURPOSE = 'xr-build-job-stage';
export const STAGING_FOLDERS = { publication: { folder: 'publication-inputs', prefix: 'p-' }, source: { folder: 'source-inputs', prefix: 's-' }, package: { folder: 'package-inputs', prefix: 'p-' } } as const;
export type StageKind = keyof typeof STAGING_FOLDERS;
const STAGE_NAME = /^[ps]-[A-Za-z0-9]{6}$/;
interface StageMarker { version: 1; purpose: typeof PURPOSE; kind: StageKind; pid: number; token: string; started: string }

export type StageRemover = typeof removeOwnedTree;
export type OwnerProbe = (pid: number) => 'live' | 'dead' | 'uncertain';
export const probeOwner: OwnerProbe = pid => {
  try { process.kill(pid, 0); return 'live'; }
  catch (e) { const code = (e as NodeJS.ErrnoException).code; return code === 'ESRCH' ? 'dead' : code === 'EPERM' ? 'live' : 'uncertain'; }
};
export interface StagingCleanup {
  /** Cleanup ledger file; null records nothing (the result is still returned and logged). */
  ledger: string | null;
  ledgerOptions?: LedgerOptions;
  /** Keep every stage for debugging (recorded as kept `debug-keep`). */
  keep?: boolean;
  remove?: StageRemover;
  probe?: OwnerProbe;
}
export type StageOutcome = CleanupOutcome & { ledgerError?: string };

const canonical = (file: string) => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);
/** Stages open in this process: never recovered while their job runs. */
const open = new Set<string>();
export const stagingRoot = (workspace: string, kind: StageKind) => path.join(workspace, 'build', STAGING_FOLDERS[kind].folder);
const exists = (file: string) => fs.lstat(file).then(() => true, (e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return false; throw e; });

/** One terminal attempt on one stage folder, recorded unless removed. Never throws. */
const UNIQUE = new Set(['debug-keep', 'unmarked-legacy-stage', 'unknown-stage-entry', 'unknown-stage-marker']);
async function settle(boundary: string, name: string, identity: string, o: StagingCleanup & { keepReason?: string; record?: boolean }, log: (line: string) => void): Promise<StageOutcome> {
  const file = path.join(boundary, name);
  const candidate = { owner: JOB_STAGING_OWNER, boundary, path: file, identity };
  let facts: CleanupFacts;
  try {
    if (o.keepReason || o.keep || await exists(path.join(file, STAGE_KEEP))) {
      const reason = o.keepReason ?? 'debug-keep';
      facts = { result: 'kept', reason, bytes: (await measureOwnedTree(boundary, name)).bytes, unique: UNIQUE.has(reason) };
    } else {
      const r = await (o.remove ?? removeOwnedTree)(boundary, name);
      facts = r.result === 'removed' ? { result: 'removed', reason: r.reason, bytes: r.inventory.bytes ?? r.removedBytes }
        : { result: 'failed', reason: r.reason, error: r.errors.map(e => `${e.code}: ${e.error}`).join('; ') || 'removal did not complete', bytes: r.inventory.bytes, partial: r.removedBytes > 0 };
    }
  } catch (error) { facts = { result: 'failed', reason: 'stage-removal-error', error: sanitizeCleanupError(error), bytes: null }; }
  const outcome: StageOutcome = { ...candidate, ...facts };
  if (facts.result === 'removed') return outcome;
  log(facts.result === 'kept' ? `Staging folder kept (${facts.reason}): ${file}` : `WARNING: staging folder was not removed (${facts.reason}: ${facts.error}): ${file}`);
  if (o.record === false) return outcome;
  if (!o.ledger) { outcome.ledgerError = 'no cleanup ledger'; log(`WARNING: no cleanup ledger records this staging folder: ${file}`); return outcome; }
  try { await recordCleanupOutcome(o.ledger, outcome, o.ledgerOptions); }
  catch (error) { outcome.ledgerError = sanitizeCleanupError(error); log(`WARNING: could not record the staging folder in the cleanup ledger (${outcome.ledgerError}): ${file}`); }
  return outcome;
}

export interface JobStage {
  kind: StageKind;
  /** The job's own staging folder. */
  root: string;
  identity: string;
  /** Removes the folder (once); kept or failed results are recorded in the ledger. Never throws. */
  dispose(): Promise<StageOutcome>;
}

/** A fresh marked staging folder for one job. Its creation failing removes what it created before rethrowing. */
export async function openJobStage(workspace: string, kind: StageKind, o: StagingCleanup, log: (line: string) => void = () => {}): Promise<JobStage> {
  const boundary = stagingRoot(workspace, kind);
  await fs.mkdir(boundary, { recursive: true });
  const root = await fs.mkdtemp(path.join(boundary, STAGING_FOLDERS[kind].prefix));
  const token = randomUUID(), identity = `${path.basename(root)}:${token}`;
  open.add(canonical(root));
  let disposed: Promise<StageOutcome> | undefined;
  const stage: JobStage = { kind, root, identity, dispose: () => disposed ??= settle(boundary, path.basename(root), identity, o, log).finally(() => open.delete(canonical(root))) };
  const marker: StageMarker = { version: 1, purpose: PURPOSE, kind, pid: process.pid, token, started: new Date().toISOString() };
  try { await fs.writeFile(path.join(root, STAGE_MARKER), JSON.stringify(marker), { flag: 'wx' }); }
  catch (error) { await stage.dispose(); throw error; }
  return stage;
}

/** No-follow, bounded marker read. Null when there is no marker; 'invalid' when it is not this tool's. */
async function readMarker(dir: string): Promise<StageMarker | null | 'invalid'> {
  const file = path.join(dir, STAGE_MARKER);
  const stat = await fs.lstat(file).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
  if (!stat) return null;
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 4096) return 'invalid';
  try {
    const value = JSON.parse(await fs.readFile(file, 'utf8'));
    return value?.version === 1 && value.purpose === PURPOSE && Object.hasOwn(STAGING_FOLDERS, value.kind) && Number.isSafeInteger(value.pid) && value.pid > 0
      && typeof value.token === 'string' && /^[0-9a-f-]{36}$/.test(value.token) ? value as StageMarker : 'invalid';
  } catch { return 'invalid'; }
}

/** What one existing stage folder is: removable (dead marked owner) or kept with the reason it is not. */
async function classify(boundary: string, name: string, kind: StageKind, probe: OwnerProbe): Promise<{ identity: string; keep?: string }> {
  const dir = path.join(boundary, name);
  const stat = await fs.lstat(dir);
  const fallback = `${name}:${stat.ino}`;
  if (!stat.isDirectory() || stat.isSymbolicLink()) return { identity: fallback, keep: 'unknown-stage-entry' };
  const marker = await readMarker(dir);
  if (marker === null) return { identity: fallback, keep: 'unmarked-legacy-stage' };
  if (marker === 'invalid' || marker.kind !== kind) return { identity: fallback, keep: 'unknown-stage-marker' };
  const identity = `${name}:${marker.token}`;
  if (open.has(canonical(dir))) return { identity, keep: 'running-job' };
  // This process's own stage that is no longer open belongs to a finished job.
  const owner = marker.pid === process.pid ? 'dead' : probe(marker.pid);
  return owner === 'dead' ? { identity } : { identity, keep: owner === 'live' ? 'owner-live' : 'owner-uncertain' };
}

/**
 * Recovery at an idle start or a new job: removes stages whose marker proves a dead owner, reports live, uncertain,
 * unknown and unmarked legacy stages as kept (recorded, never removed). This process's running stages are skipped.
 */
export async function recoverJobStages(workspace: string, o: StagingCleanup, log: (line: string) => void = () => {}): Promise<StageOutcome[]> {
  const outcomes: StageOutcome[] = [], probe = o.probe ?? probeOwner;
  for (const kind of Object.keys(STAGING_FOLDERS) as StageKind[]) {
    const boundary = stagingRoot(workspace, kind);
    let names: string[];
    try { names = (await fs.readdir(boundary)).filter(name => STAGE_NAME.test(name) && name.startsWith(STAGING_FOLDERS[kind].prefix)).sort(); }
    catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') continue; throw e; }
    for (const name of names) {
      if (open.has(canonical(path.join(boundary, name)))) continue;
      let facts: { identity: string; keep?: string };
      try { facts = await classify(boundary, name, kind, probe); }
      catch (error) {
        const outcome: StageOutcome = { owner: JOB_STAGING_OWNER, boundary, path: path.join(boundary, name), identity: `${name}:unreadable`, result: 'failed', reason: 'stage-inspection-failed', error: sanitizeCleanupError(error), bytes: null };
        log(`WARNING: staging folder could not be inspected (${outcome.error}): ${outcome.path}`);
        outcomes.push(outcome); continue;
      }
      // Recovery records every result, so a removed retry resolves the earlier pending item.
      const outcome = await settle(boundary, name, facts.identity, { ...o, record: false, keepReason: facts.keep }, log);
      outcomes.push(outcome);
    }
  }
  const recorded = outcomes.filter(outcome => outcome.result !== 'removed' || outcome.reason !== 'verified-absent');
  if (o.ledger && recorded.length) {
    try { await recordCleanupOutcomes(o.ledger, recorded.map(({ ledgerError: _, ...outcome }) => outcome), o.ledgerOptions); for (const outcome of recorded) delete outcome.ledgerError; }
    catch (error) { const message = sanitizeCleanupError(error); for (const outcome of recorded) outcome.ledgerError = message; log(`WARNING: could not record staging recovery in the cleanup ledger (${message})`); }
  }
  return outcomes;
}

/** Ledger retry for `publication-staging` items: the same fresh proof as recovery; live or unknown folders stay kept. */
export function jobStagingRetry(o: Omit<StagingCleanup, 'ledger' | 'ledgerOptions'> = {}): CleanupRetryExecutor {
  return async record => {
    const boundary = record.boundary, name = path.basename(record.path), kind = (Object.keys(STAGING_FOLDERS) as StageKind[]).find(k => canonical(stagingRoot(path.dirname(path.dirname(boundary)), k)) === canonical(boundary));
    if (!kind || canonical(path.dirname(record.path)) !== canonical(boundary) || !STAGE_NAME.test(name)) return { result: 'kept', reason: 'not-a-staging-folder', bytes: record.bytes, unique: true };
    if (!await exists(record.path)) return { result: 'removed', reason: 'verified-absent', bytes: 0 };
    const facts = await classify(boundary, name, kind, o.probe ?? probeOwner);
    // A same-name replacement is a new item with its own identity, never authorized by this record.
    if (facts.identity !== record.identity) return { result: 'kept', reason: 'stage-replaced', bytes: record.bytes, identity: facts.identity, unique: true };
    const outcome = await settle(boundary, name, facts.identity, { ...o, ledger: null, record: false, keepReason: facts.keep }, () => {});
    const { owner: _o, boundary: _b, path: _p, ledgerError: _l, ...result } = outcome;
    return result;
  };
}
