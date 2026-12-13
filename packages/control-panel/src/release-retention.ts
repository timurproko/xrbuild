// Local publication release retention reports its removed, kept and failed releases in its mutation result; the panel
// records the ones a person may need to act on in the durable cleanup ledger, so they stay visible until resolved.
import fs from 'node:fs/promises';
import path from 'node:path';
import { recordCleanupOutcomes, sanitizeCleanupError, type CleanupOutcome, type CleanupRetryExecutor } from './cleanup-pending.ts';

export const LOCAL_RELEASE_OWNER = 'local-release';
/** Kept by policy (the bounded retained set itself): visible in the release list, not pending cleanup. */
const POLICY_KEPT = new Set(['live', 'requested', 'newest-three']);
/** Kept because the bytes may be unique and are never removed by age. */
const UNIQUE_KEPT = new Set(['uncatalogued-preserved']);

export interface ReleaseRetentionRow { item?: unknown; boundary?: unknown; path?: unknown; result?: unknown; reason?: unknown; error?: unknown }

/** The ledger outcomes of one retention report; malformed rows are dropped (a provider without retention reports none). */
export function releaseRetentionOutcomes(value: unknown): CleanupOutcome[] {
  const rows = (value as { retention?: { outcomes?: unknown } } | null)?.retention?.outcomes;
  if (!Array.isArray(rows)) return [];
  const outcomes: CleanupOutcome[] = [];
  for (const row of rows as ReleaseRetentionRow[]) {
    if (typeof row?.item !== 'string' || typeof row.boundary !== 'string' || typeof row.path !== 'string' || typeof row.reason !== 'string') continue;
    if (!['removed', 'kept', 'failed'].includes(row.result as string) || !path.isAbsolute(row.boundary) || !path.isAbsolute(row.path)) continue;
    if (row.result === 'kept' && POLICY_KEPT.has(row.reason)) continue;
    const result = row.result as CleanupOutcome['result'];
    outcomes.push({
      owner: LOCAL_RELEASE_OWNER, boundary: row.boundary, path: row.path, identity: row.item, result, reason: row.reason, bytes: null,
      ...(result === 'failed' ? { error: sanitizeCleanupError(typeof row.error === 'string' ? row.error : row.reason) } : {}),
      ...(UNIQUE_KEPT.has(row.reason) || row.reason === 'digest-mismatch' ? { unique: true } : {}),
    });
  }
  return outcomes;
}

/** Records a mutation's retention report; a ledger failure is logged in the job and never fails the committed change. */
export async function recordReleaseRetention(ledger: string | null, value: unknown, line: (text: string) => void): Promise<void> {
  const outcomes = releaseRetentionOutcomes(value);
  for (const o of outcomes) if (o.result !== 'removed') line(`Release ${o.result}: ${o.identity} (${o.reason}${o.error ? `: ${o.error}` : ''}); it stays in pnpm cleanup:pending until resolved.`);
  if (!outcomes.length || !ledger) return;
  try { await recordCleanupOutcomes(ledger, outcomes); }
  catch (error) { line(`WARNING: could not record release retention results in ${ledger}: ${sanitizeCleanupError(error)}`); }
}

/**
 * Retry for a pending local release. Only the local publisher may remove release bytes (under its own lock, digest and
 * catalog checks, which it re-runs after the next start and each release change), so a retry here confirms absence or
 * keeps the item with its reason; it never deletes.
 */
export function localReleaseRetry(): CleanupRetryExecutor {
  return async record => {
    try { await fs.lstat(record.path); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { result: 'removed', reason: 'verified-absent', bytes: 0 };
      return { result: 'failed', reason: 'inspection-failed', error: sanitizeCleanupError(error), bytes: record.bytes };
    }
    return { result: 'kept', reason: record.unique ? record.reason : 'awaiting-local-publisher-retention', bytes: record.bytes, ...(record.unique ? { unique: true } : {}) };
  };
}
