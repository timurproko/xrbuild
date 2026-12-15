#!/usr/bin/env node
// Explicit wipe of managed development sandboxes, their backups and obsolete leases. Lists sizes first.
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fallbackScratchParent } from '@xr-build/test-runner';
import { listScratchRuns, wipeScratchRuns } from '@xr-build/test-runner/wipe';
import { migrateLegacyTestTemps } from '@xr-build/test-runner/legacy-temp';
import { assertManagedSandboxRoot, captureDevelopmentIdentityHome, cleanupLedgerFile, IDENTITY_RESET_WARNING, recordCleanupOutcomes, sandboxCleanupOutcomes, wipeDevSandboxes } from '@xr-build/control-panel/dev';

export const USAGE = 'Usage: pnpm panel:dev:clean [--skip-locked] [--include-identity] [--root=<managed-sandbox-root>] [--scratch-root=<test-scratch-parent>]\n' +
  'Removes recognized current and older development generations, legacy snapshots/backups, and obsolete leases under ~/.xrbuild-dev or --root,\n' +
  'with their isolated projects, settings and files. Development signing identities are preserved in <home>/keys/dev first.\n' +
  'By default no sandbox is removed while any sandbox is in use (idle test runs are still cleaned); --skip-locked leaves in-use groups whole and removes the rest.\n' +
  `--include-identity also removes this home's development signing store. ${IDENTITY_RESET_WARNING}\n` +
  'It also removes idle test runs (marked r-<6> folders of this user whose process is gone) below DELIVERY_SCRATCH, the\n' +
  'documented fallback and --scratch-root. Workflow task folders, unmarked or foreign folders and runs in use stay.';

const human = bytes => bytes === null ? 'unknown size' : bytes < 1024 ? `${bytes} B` : (() => {
  const units = ['KiB', 'MiB', 'GiB', 'TiB']; let value = bytes / 1024, unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return `${value.toFixed(1)} ${units[unit]} (${bytes} bytes)`;
})();

/** Returns the exit status: 0 when everything eligible was removed, 1 on refusal or any failure, 2 for bad usage. */
export async function cleanDevelopmentSandboxes(args = process.argv.slice(2), { env = process.env, home = os.homedir(), out = console.log, probe, scratchOptions } = {}) {
  const flags = new Set(), values = new Map();
  for (const arg of args) {
    if (['--help', '--skip-locked', '--include-identity'].includes(arg)) { if (flags.has(arg)) { out(`Duplicate ${arg}. Use --help.`); return 2; } flags.add(arg); continue; }
    const match = /^(--root|--scratch-root)=(.+)$/.exec(arg);
    if (!match || values.has(match[1])) { out(`Invalid or duplicate option: ${arg}. Use --help.`); return 2; }
    values.set(match[1], match[2]);
  }
  if (flags.has('--help')) { out(USAGE); return 0; }
  const identityHome = captureDevelopmentIdentityHome(env);
  const root = path.resolve(values.get('--root') ?? path.join(home, '.xrbuild-dev'));
  try { assertManagedSandboxRoot(root); } catch (error) { out(`${error.message}. Nothing was removed.`); return 2; }
  const scratchRoot = values.get('--scratch-root');
  if (scratchRoot !== undefined && (!path.isAbsolute(scratchRoot) || path.parse(path.resolve(scratchRoot)).root === path.resolve(scratchRoot))) { out(`--scratch-root must be an absolute folder, not a volume root: ${scratchRoot}. Nothing was removed.`); return 2; }
  const sandboxes = await cleanSandboxes({ root, identityHome, flags, probe, out });
  const parents = [scratchRoot, env.DELIVERY_SCRATCH, scratchParentFallback(env)].filter(Boolean);
  const runs = await cleanScratchRuns(parents, { out, ...(scratchOptions ? scratchOptions : {}) });
  const legacy = await cleanLegacyTemps({ env, identityHome, parents, out, scratchOptions });
  return Math.max(sandboxes, runs, legacy);
}

/** The documented fallback, derived only from the given environment (an environment without it scans no fallback). */
const scratchParentFallback = env => process.platform === 'win32'
  ? (env.ProgramData || env.PROGRAMDATA ? fallbackScratchParent({ env }) : null)
  : (env.XDG_CACHE_HOME || env.HOME ? path.posix.join(env.XDG_CACHE_HOME || path.posix.join(env.HOME, '.cache'), 'xrbuild', 's') : null);

/** The user's own system temp folder from the given environment; none inside a test run (its TEMP is the run). */
const systemTemp = env => env.XRB_TEST_RUN ? null : process.platform === 'win32' ? (env.TEMP || env.TMP || null) : (env.TMPDIR || (env.HOME ? '/tmp' : null));

/** One-time removal of test folders older tests left in the system temp folder; returns 1 when a removal failed. */
async function cleanLegacyTemps({ env, identityHome, parents, out, scratchOptions }) {
  const tempRoot = systemTemp(env);
  if (!tempRoot) return 0;
  const testsActive = async () => {
    for (const parent of parents) if ((await listScratchRuns(parent, scratchOptions ?? {})).untouched.some(entry => entry.reason.startsWith('in use'))) return true;
    return false;
  };
  const report = await migrateLegacyTestTemps({ tempRoot: path.resolve(tempRoot), home: identityHome, testsActive });
  if (report.status === 'already-complete') return 0;
  if (report.status === 'refused') { out(`Legacy test folders in ${tempRoot} were not checked: ${report.reason}.`); return 0; }
  if (!report.candidates.length && !report.refused.length) return 0;
  out(`Legacy test folders in ${report.root} (left by older repository tests):`);
  for (const entry of report.removed) out(`  ${path.join(report.root, entry.name)}  ${human(entry.removedBytes)} removed`);
  for (const entry of report.failed) out(`  ${path.join(report.root, entry.name)}  NOT removed (${entry.reason})`);
  for (const entry of report.refused) out(`Left untouched: ${path.join(report.root, entry.name)} (${entry.reason})`);
  out(`Removed legacy test folders: ${human(report.removedBytes)}.${report.status === 'complete' ? ` One-time migration recorded in ${report.receipt}.` : ' The rest is retried at the next clean.'}`);
  return report.failed.length ? 1 : 0;
}

/** Removes idle marked test runs below each scratch parent; returns 1 when a removal failed. */
async function cleanScratchRuns(parents, { out, ...options }) {
  const report = await wipeScratchRuns(parents, options);
  for (const parent of report.parents) {
    if (parent.absent) continue;
    out(`Test runs under ${parent.parent}:`);
    for (const run of parent.runs) out(`  ${run.path}  ${human(run.bytes)}${run.result === 'removed' ? '' : ` NOT removed: ${run.result} (${run.reason})`}`);
    for (const run of parent.runs) for (const error of run.errors) out(`    ${error.path}: ${error.code} ${error.error}`);
    if (!parent.runs.length) out('  (no idle test runs)');
    for (const entry of parent.untouched) out(`Left untouched: ${entry.path} (${entry.reason})`);
  }
  if (report.parents.some(parent => !parent.absent)) out(`Removed test runs: ${human(report.removedBytes)}.`);
  return report.failed.length ? 1 : 0;
}

async function cleanSandboxes({ root, identityHome, flags, probe, out }) {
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
  const damaged = new Map(report.unrecognized.map(entry => [entry.name, entry.reason]));
  for (const name of report.unrelated) out(`Left untouched (not a recognized sandbox${damaged.has(name) ? `: ${damaged.get(name)}; check it and remove it by hand if it is a damaged sandbox` : ''}): ${path.join(root, name)}`);
  if (report.refused) { out('No sandbox was removed: the sandboxes above are in use or uncertain. Stop their panels, or rerun with --skip-locked. Idle test runs below are still cleaned.'); return 1; }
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
