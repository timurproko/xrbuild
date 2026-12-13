#!/usr/bin/env node
// Explicit wipe of managed development sandboxes, their backups and obsolete leases. Lists sizes first.
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertManagedSandboxRoot, captureDevelopmentIdentityHome, cleanupLedgerFile, IDENTITY_RESET_WARNING, recordCleanupOutcomes, sandboxCleanupOutcomes, wipeDevSandboxes } from '@xr-build/control-panel/dev';

export const USAGE = 'Usage: pnpm panel:dev:clean [--skip-locked] [--include-identity] [--root=<managed-sandbox-root>]\n' +
  'Removes every recognized development sandbox, backup and obsolete lease under the managed root (default ~/.xrbuild-dev),\n' +
  'with their isolated projects, settings and files. Development signing identities are preserved in <home>/keys/dev first.\n' +
  'By default nothing is removed while any sandbox is in use; --skip-locked leaves in-use groups whole and removes the rest.\n' +
  `--include-identity also removes this home's development signing store. ${IDENTITY_RESET_WARNING}`;

const human = bytes => bytes === null ? 'unknown size' : bytes < 1024 ? `${bytes} B` : (() => {
  const units = ['KiB', 'MiB', 'GiB', 'TiB']; let value = bytes / 1024, unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return `${value.toFixed(1)} ${units[unit]} (${bytes} bytes)`;
})();

/** Returns the exit status: 0 when everything eligible was removed, 1 on refusal or any failure, 2 for bad usage. */
export async function cleanDevelopmentSandboxes(args = process.argv.slice(2), { env = process.env, home = os.homedir(), out = console.log, probe } = {}) {
  const flags = new Set(), values = new Map();
  for (const arg of args) {
    if (['--help', '--skip-locked', '--include-identity'].includes(arg)) { if (flags.has(arg)) { out(`Duplicate ${arg}. Use --help.`); return 2; } flags.add(arg); continue; }
    const match = /^(--root)=(.+)$/.exec(arg);
    if (!match || values.has(match[1])) { out(`Invalid or duplicate option: ${arg}. Use --help.`); return 2; }
    values.set(match[1], match[2]);
  }
  if (flags.has('--help')) { out(USAGE); return 0; }
  const identityHome = captureDevelopmentIdentityHome(env);
  const root = path.resolve(values.get('--root') ?? path.join(home, '.xrbuild-dev'));
  try { assertManagedSandboxRoot(root); } catch (error) { out(`${error.message}. Nothing was removed.`); return 2; }
  const report = await wipeDevSandboxes({ root, identityHome, skipLocked: flags.has('--skip-locked'), includeIdentity: flags.has('--include-identity'), probe, log: out });
  if (report.absent) { out(`Nothing to remove: ${root} does not exist (0 bytes freed).`); return 0; }
  let planned = 0, unknown = false;
  out(`Development sandboxes under ${root}:`);
  for (const group of report.inventory) for (const member of group.members) {
    out(`  ${path.join(root, member.name)}  ${human(member.bytes)}${member.size === 'complete' ? '' : ` (${member.size})`}`);
    if (member.bytes === null) unknown = true; else planned += member.bytes;
  }
  if (!report.inventory.length) out('  (no recognized sandboxes)');
  out(`Total: ${human(planned)}${unknown ? ' plus entries of unknown size' : ''}. Isolated development projects, settings and files in these sandboxes are lost.`);
  for (const entry of report.untouched) out(`Left untouched: ${entry.root} (${entry.reason})`);
  for (const name of report.unrelated) out(`Left untouched (not a recognized sandbox): ${path.join(root, name)}`);
  if (report.refused) { out('Nothing was removed: the sandboxes above are in use or uncertain. Stop their panels, or rerun with --skip-locked.'); return 1; }
  const failures = report.groups.filter(group => group.result !== 'removed');
  for (const group of failures) {
    out(`Not removed: ${group.root}: ${group.result} (${group.reason})`);
    for (const error of group.members.flatMap(member => member.errors)) out(`  ${error.path}: ${error.code} ${error.error}`);
  }
  const ledger = cleanupLedgerFile(identityHome), outcomes = sandboxCleanupOutcomes(root, report.groups);
  if (outcomes.length) await recordCleanupOutcomes(ledger, outcomes).catch(error => { out(`WARNING: could not record cleanup results in ${ledger}: ${error.message}`); });
  out(`Removed: ${human(report.removedBytes)} of logical file data (an estimate of the disk space freed; allocation, hard links and compression differ).`);
  if (report.identity.requested) out(report.identity.removed ? 'Development signing identity removed.' : `Development signing identity was NOT removed (${report.identity.reason}).`);
  else out(`Development signing identities kept in ${path.join(identityHome, 'keys', 'dev')} (${human(report.identity.protectedBytes)}, not counted above).`);
  return failures.length || report.identity.requested && !report.identity.removed && report.identity.reason !== 'no-identity-store' ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  cleanDevelopmentSandboxes().then(code => { process.exitCode = code; }, error => { console.error(`[dev-panel] ${error.message}`); process.exitCode = 1; });
}
