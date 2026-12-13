#!/usr/bin/env node
// Shows pending cleanup (kept or failed items) and retries it. Read-only unless --retry is given.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanupLedgerFile, formatPendingCleanup, originalXrbuildHome, pendingCleanupSummary, readCleanupLedger, retryPendingCleanup } from '@xr-build/control-panel/dev';

const checkout = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const USAGE = 'Usage: pnpm cleanup:pending [--json] [--item=<id>] [--retry] [--home=<xr-build-home>]\n' +
  'Lists cleanup items that were kept or failed, with their reason, size and age. --retry re-checks them now with fresh facts.\n' +
  'The ledger is <home>/.xrb/maintenance/cleanup-pending-v1.json; the home is XRB_HOME, else ~/.xrbuild.';

/** Retry executors by owner kind; outcomes register theirs. An owner without one is reported as a named failure. */
export const cleanupExecutors = {};

export async function cleanupPending(args = process.argv.slice(2), { core = checkout, env = process.env, out = console.log, executors = cleanupExecutors } = {}) {
  const flags = new Set(), values = new Map();
  for (const arg of args) {
    if (['--help', '--json', '--retry'].includes(arg)) { if (flags.has(arg)) throw Error(`Duplicate ${arg}`); flags.add(arg); continue; }
    const match = /^(--item|--home)=(.+)$/.exec(arg);
    if (!match || values.has(match[1])) throw Error(`Invalid or duplicate option: ${arg}. Use --help.`);
    values.set(match[1], match[2]);
  }
  if (flags.has('--help')) { out(USAGE); return 0; }
  const file = cleanupLedgerFile(values.has('--home') ? path.resolve(values.get('--home')) : originalXrbuildHome(env));
  const item = values.get('--item');
  // An unknown ID is not the same as an item that is no longer pending (resolved items stay as tombstones).
  if (item && !(await readCleanupLedger(file)).items.some(row => row.id === item)) throw Error(`Unknown cleanup item ${item}`);
  if (flags.has('--retry')) await retryPendingCleanup(file, executors, { item, core });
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
