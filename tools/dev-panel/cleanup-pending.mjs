#!/usr/bin/env node
// Shows pending cleanup (kept or failed items) and retries it. Read-only unless --retry is given.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cleanupDevSandboxes, cleanupLedgerFile, DEV_SANDBOX_OWNER, DEV_SNAPSHOT_OWNER_SUFFIX, formatPendingCleanup, originalXrbuildHome, pendingCleanupSummary, readCleanupLedger, retryPendingCleanup, sandboxCleanupOutcomes,
  WORKSPACE_OUTPUT_OWNER, workspaceOutputRetry, JOB_STAGING_OWNER, jobStagingRetry, LOCAL_RELEASE_OWNER, localReleaseRetry,
} from '@xr-build/control-panel/dev';

const checkout = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const USAGE = 'Usage: pnpm cleanup:pending [--json] [--item=<id>] [--retry] [--home=<xr-build-home>]\n' +
  'Lists cleanup items that were kept or failed, with their reason, size and age. --retry re-checks them now with fresh facts.\n' +
  'The ledger is <home>/.xrb/maintenance/cleanup-pending-v1.json; the home is XRB_HOME, else ~/.xrbuild.';

/**
 * Retry executors by owner kind; outcomes register theirs. An owner without one is reported as a named failure.
 * Workspace output items re-run a fresh retention pass over their root that may remove at most the item's generation
 * (with the same leases, locks, receipts and quarantine journal as the automatic pass).
 */
export const cleanupExecutors = { [WORKSPACE_OUTPUT_OWNER]: workspaceOutputRetry(), [JOB_STAGING_OWNER]: jobStagingRetry(), [LOCAL_RELEASE_OWNER]: localReleaseRetry() };

/**
 * Development sandbox items are re-decided from fresh facts: a group goes through the same lease, owner recheck and
 * identity preservation as automatic collection. A backup expires only at a successful panel start, so a retry here
 * only confirms whether it is gone.
 */
export function devSandboxRetry(identityHome) {
  return async record => {
    if (record.identity.startsWith('backup:')) {
      const exists = file => fs.lstat(file).then(() => true, error => { if (error.code === 'ENOENT') return false; throw error; });
      const present = await exists(record.path) || await exists(record.path + DEV_SNAPSHOT_OWNER_SUFFIX);
      return present ? { result: 'kept', reason: 'awaiting-successful-start', bytes: record.bytes } : { result: 'removed', reason: 'verified-absent', bytes: 0 };
    }
    const [result] = await cleanupDevSandboxes({ root: record.boundary, identityHome, only: path.basename(record.path) });
    if (!result) return { result: 'removed', reason: 'verified-absent', bytes: 0 };
    const [{ result: state, reason, bytes, error, partial, unique }] = sandboxCleanupOutcomes(record.boundary, [result]);
    return { result: state, reason, bytes, ...(error ? { error } : {}), ...(partial ? { partial } : {}), ...(unique ? { unique } : {}) };
  };
}

export async function cleanupPending(args = process.argv.slice(2), { core = checkout, env = process.env, out = console.log, executors = cleanupExecutors } = {}) {
  const flags = new Set(), values = new Map();
  for (const arg of args) {
    if (['--help', '--json', '--retry'].includes(arg)) { if (flags.has(arg)) throw Error(`Duplicate ${arg}`); flags.add(arg); continue; }
    const match = /^(--item|--home)=(.+)$/.exec(arg);
    if (!match || values.has(match[1])) throw Error(`Invalid or duplicate option: ${arg}. Use --help.`);
    values.set(match[1], match[2]);
  }
  if (flags.has('--help')) { out(USAGE); return 0; }
  const home = values.has('--home') ? path.resolve(values.get('--home')) : originalXrbuildHome(env), file = cleanupLedgerFile(home);
  const item = values.get('--item');
  // An unknown ID is not the same as an item that is no longer pending (resolved items stay as tombstones).
  if (item && !(await readCleanupLedger(file)).items.some(row => row.id === item)) throw Error(`Unknown cleanup item ${item}`);
  if (flags.has('--retry')) await retryPendingCleanup(file, { [DEV_SANDBOX_OWNER]: devSandboxRetry(home), ...executors }, { item, core });
  const ledger = await readCleanupLedger(file);
  const selected = item ? { ...ledger, items: ledger.items.filter(row => row.id === item) } : ledger;
  // Totals and warnings describe exactly the selected rows.
  const summary = pendingCleanupSummary(selected);
  const resolved = item && selected.items[0]?.state === 'removed' ? selected.items[0] : null;
  if (flags.has('--json')) out(JSON.stringify(resolved ? { ...summary, resolved: { id: resolved.id, state: resolved.state, reason: resolved.reason, path: resolved.path } } : summary, null, 2));
  else out(resolved ? `Cleanup item ${resolved.id} is resolved: removed (${resolved.reason}). ${resolved.path}` : formatPendingCleanup(summary).join('\n'));
  return summary.items.some(row => row.state === 'failed') ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  cleanupPending().then(code => { process.exitCode = code; }, error => { console.error(`[cleanup] ${error.message}`); process.exitCode = 2; });
}
