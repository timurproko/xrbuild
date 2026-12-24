import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { spawnSync } from 'node:child_process';
import {
  acknowledgeCleanupEscalation, cleanupActionCommand, cleanupLedgerFile, CleanupLedgerError, formatPendingCleanup, pendingCleanupSummary,
  readCleanupLedger, recordCleanupOutcome, recordCleanupOutcomes, retryPendingCleanup, shellQuote, TOMBSTONE_LIMIT, type CleanupOutcome,
} from '../src/cleanup-pending.ts';
import { NotPrivateError, privateRestriction, takeExclusiveLock } from '../src/private-storage.ts';

const DAY = 86_400_000, GIB = 1024 ** 3;
// The ledger lives in an injected sibling state root, never inside the candidate boundary and never the real home.
async function fixture(t: TestContext) {
  const base = await temporaryDirectory(t, { prefix: 'pending' });
  const boundary = path.join(base, 'owned'), ledger = cleanupLedgerFile(path.join(base, 'home'));
  await fs.mkdir(boundary);
  let clock = Date.parse('2026-12-01T00:00:00Z');
  const now = () => clock;
  const outcome = (name: string, facts: Partial<CleanupOutcome> = {}): CleanupOutcome =>
    ({ owner: 'test-run', boundary, path: path.join(boundary, name), identity: `id-${name}`, result: 'kept', reason: 'live-owner', bytes: 10, ...facts });
  return { base, boundary, ledger, now, advance: (ms: number) => { clock += ms; }, outcome };
}

test('every attempt ends removed, kept with a reason or failed with an error', async t => {
  const f = await fixture(t);
  await recordCleanupOutcomes(f.ledger, [
    f.outcome('a', { result: 'removed', reason: 'removed' }),
    f.outcome('b'),
    f.outcome('c', { result: 'failed', reason: 'held-file', error: 'EBUSY: resource busy', bytes: null }),
  ], { now: f.now });
  const summary = pendingCleanupSummary(await readCleanupLedger(f.ledger), f.now());
  assert.deepEqual(summary.items.map(item => [path.basename(item.path), item.state, item.reason]), [['b', 'kept', 'live-owner'], ['c', 'failed', 'held-file']]);
  assert.equal(summary.items[1].error, 'EBUSY: resource busy');
  // Unknown size is unknown, not 0.
  assert.equal(summary.unknownSizes, 1);
  assert.equal(summary.actionableBytes, 10);
  await assert.rejects(recordCleanupOutcome(f.ledger, f.outcome('d', { result: 'failed', reason: 'x' })), /needs its named error/);
  await assert.rejects(recordCleanupOutcome(f.ledger, f.outcome('d', { result: 'skipped' as never })), /removed, kept or failed/);
  await assert.rejects(recordCleanupOutcome(f.ledger, f.outcome('d', { reason: '' })), /named reason/);
  await assert.rejects(recordCleanupOutcome(f.ledger, { ...f.outcome('d'), path: f.boundary }), /strictly inside/);
  await assert.rejects(recordCleanupOutcome(f.ledger, { ...f.outcome('d'), path: path.join(f.boundary, '..', 'escape') }), /strictly inside/);
  assert.match(formatPendingCleanup(summary).join('\n'), /failed  held-file \(EBUSY: resource busy\)  size unknown/);
});

test('pending state survives restarts and concurrent writers never lose items', async t => {
  const f = await fixture(t);
  await Promise.all(Array.from({ length: 24 }, (_, index) => recordCleanupOutcome(f.ledger, f.outcome(`item-${index}`), { now: f.now })));
  const ledger = await readCleanupLedger(f.ledger);
  assert.equal(ledger.items.length, 24);
  assert.equal(new Set(ledger.items.map(item => item.id)).size, 24);
  // No lock or uncommitted temporary is left behind.
  assert.deepEqual((await fs.readdir(path.dirname(f.ledger))).sort(), ['cleanup-pending-v1.json']);
  // Repeated attempts on the same identity update one item and count attempts.
  await recordCleanupOutcome(f.ledger, f.outcome('item-0', { result: 'failed', reason: 'held-file', error: 'EPERM' }), { now: f.now });
  const again = (await readCleanupLedger(f.ledger)).items.find(item => item.path.endsWith('item-0'))!;
  assert.equal(again.attempts, 2);
  assert.equal(again.state, 'failed');
});

test('a same-name replacement starts a new item without the old age or authorization', async t => {
  const f = await fixture(t);
  const old = await recordCleanupOutcome(f.ledger, f.outcome('sandbox'), { now: f.now });
  f.advance(8 * DAY);
  const fresh = await recordCleanupOutcome(f.ledger, { ...f.outcome('sandbox'), identity: 'id-new' }, { now: f.now });
  assert.notEqual(fresh.id, old.id);
  assert.equal(fresh.attempts, 1);
  assert.equal(fresh.firstSeen, new Date(f.now()).toISOString());
  const ledger = await readCleanupLedger(f.ledger);
  assert.equal(ledger.items.find(item => item.id === old.id)?.reason, 'replaced-by-new-identity');
  assert.equal(pendingCleanupSummary(ledger, f.now()).pending, 1);
});

test('warnings start at 1 GiB actionable or 24 hours and keep required-current storage apart', async t => {
  const f = await fixture(t);
  await recordCleanupOutcome(f.ledger, f.outcome('current', { reason: 'current-runtime', bytes: 5 * GIB, protectedCurrent: true }), { now: f.now });
  let summary = pendingCleanupSummary(await readCleanupLedger(f.ledger), f.now());
  assert.deepEqual(summary.warnings, [], 'a large current runtime is not a leak');
  assert.equal(summary.protectedBytes, 5 * GIB);
  await recordCleanupOutcome(f.ledger, f.outcome('old', { result: 'failed', reason: 'held-file', error: 'EBUSY', bytes: GIB }), { now: f.now });
  summary = pendingCleanupSummary(await readCleanupLedger(f.ledger), f.now());
  assert.match(summary.warnings.join('\n'), /1\.0 GiB of cleanup is pending \(5\.0 GiB more is required current storage\)/);
  await recordCleanupOutcome(f.ledger, f.outcome('old', { result: 'failed', reason: 'held-file', error: 'EBUSY', bytes: 1 }), { now: f.now });
  assert.deepEqual(pendingCleanupSummary(await readCleanupLedger(f.ledger), f.now()).warnings, []);
  summary = pendingCleanupSummary(await readCleanupLedger(f.ledger), f.now() + DAY);
  assert.match(summary.warnings.join('\n'), /pending for 24 hours/);
});

test('retries use fresh facts and turn missing executors and thrown errors into named failures', async t => {
  const f = await fixture(t);
  await recordCleanupOutcomes(f.ledger, [f.outcome('gone'), f.outcome('throws'), { ...f.outcome('orphan'), owner: 'unknown-kind' }], { now: f.now });
  const seen: string[] = [];
  const report = await retryPendingCleanup(f.ledger, {
    'test-run': async record => {
      seen.push(path.basename(record.path));
      if (record.path.endsWith('throws')) throw Object.assign(new Error('rmdir refused\nsecond line'), { code: 'EPERM' });
      return { result: 'removed', reason: 'verified-absent', bytes: 0 };
    },
  }, { now: f.now });
  assert.deepEqual(seen.sort(), ['gone', 'throws']);
  const byName = Object.fromEntries(report.records.map(record => [path.basename(record.path), record]));
  assert.equal(byName.gone.state, 'removed');
  assert.equal(byName.throws.state, 'failed');
  assert.equal(byName.throws.error, 'EPERM: rmdir refused');
  assert.equal(byName.orphan.state, 'failed');
  assert.equal(byName.orphan.reason, 'no-retry-executor');
  await assert.rejects(retryPendingCleanup(f.ledger, {}, { item: 'ffffffffffff' }), /No cleanup item/);
});

test('three attempts or seven days ask for fresh proof, then escalate once with one quoted command', async t => {
  const f = await fixture(t);
  const core = path.join(f.base, "core with 'quote");
  await fs.mkdir(core);
  await fs.writeFile(path.join(core, 'package.json'), JSON.stringify({ scripts: { 'cleanup:pending': 'node x' } }));
  const item = await recordCleanupOutcome(f.ledger, f.outcome('unique', { reason: 'unmerged-work', unique: true, bytes: 100 }), { now: f.now });
  const thresholds: boolean[] = [];
  const keep = async (_record: unknown, context: { thresholdReached: boolean }) => { thresholds.push(context.thresholdReached); return { result: 'kept' as const, reason: 'unmerged-work', bytes: 100, unique: true }; };
  let report = await retryPendingCleanup(f.ledger, { 'test-run': keep }, { now: f.now, core });
  assert.deepEqual(report.escalations, []);
  report = await retryPendingCleanup(f.ledger, { 'test-run': keep }, { now: f.now, core });
  assert.equal(report.escalations.length, 1, 'third completed attempt reaches the threshold');
  const command = report.escalations[0].escalation!.command!;
  assert.equal(command, `cd ${shellQuote(core.replaceAll('\\', '/'))} && pnpm cleanup:pending --item=${item.id} --retry`);
  assert.match(command, /'\\''quote/);
  // Unchanged: no new escalation, but it stays visible until shown.
  report = await retryPendingCleanup(f.ledger, { 'test-run': keep }, { now: f.now, core });
  assert.deepEqual(report.escalations, []);
  let summary = pendingCleanupSummary(await readCleanupLedger(f.ledger), f.now());
  assert.match(summary.warnings.join('\n'), /Needs attention: .*unique \(unmerged-work\)\. Next: cd /);
  const { fingerprint } = summary.items[0].escalation!;
  assert.equal(await acknowledgeCleanupEscalation(f.ledger, item.id, fingerprint), true);
  summary = pendingCleanupSummary(await readCleanupLedger(f.ledger), f.now());
  assert.doesNotMatch(summary.warnings.join('\n'), /Needs attention/);
  // Changed state rearms the escalation.
  report = await retryPendingCleanup(f.ledger, { 'test-run': async () => ({ result: 'failed', reason: 'held-file', error: 'EBUSY', bytes: 100, unique: true }) }, { now: f.now, core });
  assert.equal(report.escalations.length, 1);
  assert.deepEqual(thresholds, [false, false, true]);
  // Age alone reaches the threshold for a fresh item; a proven-expendable executor removes it in that pass.
  const aged = await recordCleanupOutcome(f.ledger, f.outcome('stale-lease', { reason: 'lease-uncertain' }), { now: f.now });
  f.advance(7 * DAY);
  report = await retryPendingCleanup(f.ledger, { 'test-run': async (_r, context) => context.thresholdReached ? { result: 'removed', reason: 'fresh-proof-expendable', bytes: 0 } : { result: 'kept', reason: 'lease-uncertain', bytes: 10 } }, { now: f.now, item: aged.id });
  assert.equal(report.records[0].state, 'removed');
  // Without a trusted tool checkout there is no command, and the warning says so instead of naming the candidate.
  assert.equal(await cleanupActionCommand(path.join(f.base, 'missing'), item.id), null);
  assert.equal(await cleanupActionCommand(core, 'not an id; rm -rf /'), null);
});

test('an unreadable or uncommittable ledger is a named failure and is never replaced by an empty one', async t => {
  const f = await fixture(t);
  // The ledger's private folder is made by the ledger itself (an inherited-ACL folder would be refused as not private
  // before the torn content is ever read); then the file is torn.
  await recordCleanupOutcome(f.ledger, f.outcome('seed'), { now: f.now });
  await fs.writeFile(f.ledger, '{ torn');
  await assert.rejects(recordCleanupOutcome(f.ledger, f.outcome('a'), { now: f.now }), (e: unknown) => e instanceof CleanupLedgerError && /unreadable/.test(e.message));
  assert.equal(await fs.readFile(f.ledger, 'utf8'), '{ torn');
  await fs.rm(f.ledger);
  await fs.mkdir(f.ledger); // a folder where the ledger file belongs: reads and commits fail visibly
  await assert.rejects(recordCleanupOutcome(f.ledger, f.outcome('a'), { now: f.now }), CleanupLedgerError);
});

test('a lock left by a dead writer is replaced; uncommitted temporaries never replace the ledger', async t => {
  const f = await fixture(t);
  await recordCleanupOutcome(f.ledger, f.outcome('a'), { now: f.now });
  const dead = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' });
  const pid = Number(dead.stdout);
  await fs.writeFile(`${f.ledger}.lock`, JSON.stringify({ pid, started: new Date().toISOString() }));
  await fs.writeFile(`${f.ledger}.${pid}.abcdef12.tmp`, '{"version":1,"items":[]}');
  await recordCleanupOutcome(f.ledger, f.outcome('b'), { now: f.now });
  assert.equal((await readCleanupLedger(f.ledger)).items.length, 2);
  assert.deepEqual(await fs.readdir(path.dirname(f.ledger)), ['cleanup-pending-v1.json']);
});

test('removed rows are bounded tombstones', async t => {
  const f = await fixture(t);
  await recordCleanupOutcomes(f.ledger, Array.from({ length: TOMBSTONE_LIMIT + 5 }, (_, index) => f.outcome(`r${index}`, { result: 'removed', reason: 'removed', bytes: 1 })), { now: f.now });
  assert.equal((await readCleanupLedger(f.ledger)).items.length, TOMBSTONE_LIMIT);
  f.advance(31 * DAY);
  await recordCleanupOutcome(f.ledger, f.outcome('pending'), { now: f.now });
  assert.deepEqual((await readCleanupLedger(f.ledger)).items.map(item => path.basename(item.path)), ['pending']);
});

test('the ledger is private local state that Git never tracks', async t => {
  const f = await fixture(t), repo = path.join(f.base, 'repo'), home = path.join(repo, 'home'), ledger = cleanupLedgerFile(home);
  const git = (...args: string[]) => spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
  await fs.mkdir(home, { recursive: true }); git('init', '-q');
  await recordCleanupOutcome(ledger, f.outcome('a'), { now: f.now });
  assert.equal(git('status', '--porcelain', '--untracked-files=all').stdout, '');
  assert.match(await fs.readFile(path.join(repo, '.git', 'info', 'exclude'), 'utf8'), /^\/home\/\.xrb\/maintenance\/$/m);
  const tracked = path.join(repo, 'other'), trackedLedger = cleanupLedgerFile(tracked);
  await fs.mkdir(path.dirname(trackedLedger), { recursive: true });
  await fs.writeFile(path.join(path.dirname(trackedLedger), 'notes.txt'), 'tracked');
  git('add', '--force', '.');
  await assert.rejects(recordCleanupOutcome(trackedLedger, f.outcome('a'), { now: f.now }), (e: unknown) => e instanceof CleanupLedgerError && /tracked by Git/.test(e.message));
  assert.equal(await fs.lstat(trackedLedger).catch(() => null), null);
});

test('writers that both find one abandoned lock recover it once and both updates persist', async t => {
  const f = await fixture(t);
  await recordCleanupOutcome(f.ledger, f.outcome('seed'), { now: f.now });
  const dead = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' });
  const lock = `${f.ledger}.lock`;
  await fs.writeFile(lock, JSON.stringify({ pid: Number(dead.stdout), token: 'dead-writer', started: new Date().toISOString() }));
  // Hold both writers after their first read of the abandoned lock, so both decide to recover it.
  let readers = 0, release!: () => void;
  const both = new Promise<void>(resolve => { release = resolve; });
  const original = fs.readFile.bind(fs) as (...args: any[]) => Promise<any>;
  t.mock.method(fs, 'readFile', async (...args: any[]) => {
    const value = await original(...args);
    if (path.resolve(String(args[0])) === path.resolve(lock) && String(value).includes('dead-writer') && readers < 2) {
      if (++readers === 2) release();
      await both;
    }
    return value;
  });
  await Promise.all([recordCleanupOutcome(f.ledger, f.outcome('a'), { now: f.now }), recordCleanupOutcome(f.ledger, f.outcome('b'), { now: f.now })]);
  t.mock.restoreAll();
  assert.equal(readers, 2);
  assert.deepEqual((await readCleanupLedger(f.ledger)).items.map(item => path.basename(item.path)).sort(), ['a', 'b', 'seed']);
  assert.deepEqual(await fs.readdir(path.dirname(f.ledger)), ['cleanup-pending-v1.json'], 'no lock, takeover or temporary file is left');
});

test('a live takeover past the acquisition deadline returns a bounded named failure', async t => {
  const f = await fixture(t), file = path.join(f.base, 'state.lock');
  const dead = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' });
  await fs.writeFile(file, JSON.stringify({ pid: Number(dead.stdout), token: 'dead' }));
  let published!: () => void, resume!: () => void;
  const takeover = new Promise<void>(resolve => { published = resolve; });
  const paused = new Promise<void>(resolve => { resume = resolve; });
  const link = fs.link.bind(fs);
  let held = false;
  t.mock.method(fs, 'link', async (...args: Parameters<typeof fs.link>) => {
    await link(...args);
    if (!held && String(args[1]).includes('.takeover-')) { held = true; published(); await paused; }
  });
  const first = takeExclusiveLock(file, { waitMs: 2000 });
  // Attach settlement immediately even if an assertion fails while the first writer is paused.
  const settled = first.then(lock => ({ lock }), error => ({ error }));
  try {
    await takeover;
    await assert.rejects(Promise.race([
      takeExclusiveLock(file, { waitMs: 50, describe: 'Timeout regression' }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('acquisition hung')), 750)),
    ]), /Timeout regression.*in use/);
    assert.match(await fs.readFile(file, 'utf8'), /dead/);
  } finally {
    resume();
    const result = await settled;
    if ('lock' in result) await result.lock.release();
    t.mock.restoreAll();
  }
});

test('lock ownership is published complete; an interrupted empty lock is recovered only once abandoned', async t => {
  const f = await fixture(t), dir = path.join(f.base, 'locks'), file = path.join(dir, 'state.lock');
  await fs.mkdir(dir);
  const held = await takeExclusiveLock(file);
  const owner = JSON.parse(await fs.readFile(file, 'utf8'));
  assert.equal(owner.pid, process.pid);
  assert.ok(owner.token);
  await held.release();
  // A fresh empty lock may still be a live writer completing an older-style creation: wait, never remove it.
  await fs.writeFile(file, '');
  await assert.rejects(takeExclusiveLock(file, { waitMs: 200 }), /being locked by another writer/);
  assert.equal(await fs.readFile(file, 'utf8'), '');
  // The same lock left by an interrupted creation long ago is recovered.
  const old = new Date(Date.now() - 120_000);
  await fs.utimes(file, old, old);
  const recovered = await takeExclusiveLock(file, { waitMs: 200 });
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).pid, process.pid);
  // Release removes only this writer's own lock, never a replacement.
  await fs.unlink(file);
  await fs.writeFile(file, JSON.stringify({ pid: process.pid, token: 'someone-else' }));
  await recovered.release();
  assert.match(await fs.readFile(file, 'utf8'), /someone-else/);
  // A live owner is never removed.
  await assert.rejects(takeExclusiveLock(file, { waitMs: 100 }), new RegExp(`in use by process ${process.pid}`));
  assert.deepEqual((await fs.readdir(dir)).sort(), ['state.lock']);
});

test('the ledger refuses a tracked file and an unverifiable private folder without writing', async t => {
  const f = await fixture(t), home = path.join(f.base, 'git-home'), ledger = cleanupLedgerFile(home);
  const git = (...args: string[]) => spawnSync('git', ['-C', home, ...args], { encoding: 'utf8' });
  await fs.mkdir(path.dirname(ledger), { recursive: true }); git('init', '-q');
  const tracked = '{"version":1,"items":[]}';
  await fs.writeFile(ledger, tracked);
  git('add', '--', '.xrb/maintenance/cleanup-pending-v1.json');
  await assert.rejects(recordCleanupOutcome(ledger, f.outcome('a'), { now: f.now }), (e: unknown) => e instanceof CleanupLedgerError && /tracked by Git/.test(e.message));
  assert.equal(await fs.readFile(ledger, 'utf8'), tracked);
  assert.equal(git('diff', '--', '.xrb/maintenance/cleanup-pending-v1.json').stdout, '');
  // An existing folder whose ownership or permissions cannot be verified refuses too.
  const other = cleanupLedgerFile(path.join(f.base, 'acl-home'));
  await fs.mkdir(path.dirname(other), { recursive: true });
  await assert.rejects(recordCleanupOutcome(other, f.outcome('a'), { now: f.now, restrict: async () => { throw new Error('Private storage must be owned by and accessible only to the current user'); } }), /not private local state.*current user/);
  assert.equal(await fs.lstat(other).catch(() => null), null);
});

test('tracking and ownership are revalidated before every write, also after Git is initialized later', async t => {
  const f = await fixture(t), home = path.join(f.base, 'late-git-home'), ledger = cleanupLedgerFile(home);
  const checked: string[] = [];
  const restrict = async (file: string) => { checked.push(file); };
  await recordCleanupOutcome(ledger, f.outcome('a'), { now: f.now, restrict });
  await recordCleanupOutcome(ledger, f.outcome('b'), { now: f.now, restrict });
  assert.equal(checked.length, 2, 'ownership is checked before each mutation, not cached');
  // The home becomes a repository and the ledger is staged after the first writes: the next write refuses.
  const git = (...args: string[]) => spawnSync('git', ['-C', home, ...args], { encoding: 'utf8' });
  git('init', '-q'); git('add', '--force', '--', '.xrb/maintenance/cleanup-pending-v1.json');
  const before = await fs.readFile(ledger, 'utf8');
  await assert.rejects(recordCleanupOutcome(ledger, f.outcome('c'), { now: f.now, restrict }), (e: unknown) => e instanceof CleanupLedgerError && /tracked by Git/.test(e.message));
  assert.equal(await fs.readFile(ledger, 'utf8'), before);
  // An ownership check that starts failing later also refuses.
  git('rm', '-q', '--cached', '--', '.xrb/maintenance/cleanup-pending-v1.json');
  await assert.rejects(recordCleanupOutcome(ledger, f.outcome('c'), { now: f.now, restrict: async () => { throw new Error('Private storage must be owned by and accessible only to the current user'); } }), /current user/);
  assert.equal(await fs.readFile(ledger, 'utf8'), before);
});

// A reported Export ZIP warning: below a second NTFS drive's root the ledger folder was never created, because
// restricting it rewrote its unchanged owner, which needs a take-ownership right a standard user does not have there.
test('the ledger folder is created private to the current user below a drive root that lets users only modify', { skip: process.platform !== 'win32' && 'Windows ACLs' }, async t => {
  const f = await fixture(t), home = path.join(f.base, 'drive-home'), ledger = cleanupLedgerFile(home);
  await fs.mkdir(home);
  // The root ACL Windows gives a second NTFS drive: no CREATOR OWNER entry, and authenticated users may only modify.
  const icacls = spawnSync('icacls', [home, '/inheritance:r', '/grant:r', '*S-1-5-32-544:(OI)(CI)F', '*S-1-5-18:(OI)(CI)F', '*S-1-5-11:(OI)(CI)M', '*S-1-5-32-545:(OI)(CI)RX'], { encoding: 'utf8', windowsHide: true });
  assert.equal(icacls.status, 0, icacls.stdout + icacls.stderr);
  await recordCleanupOutcome(ledger, f.outcome('a'), { now: f.now });
  assert.deepEqual((await readCleanupLedger(ledger)).items.map(item => path.basename(item.path)), ['a']);
  // Only .NET calls: Windows PowerShell started from PowerShell 7 (as on CI runners) cannot load Get-Acl's module.
  const read = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$a=[System.IO.DirectoryInfo]::new('${path.dirname(ledger).replaceAll("'", "''")}').GetAccessControl(); $id=[System.Security.Principal.SecurityIdentifier];
[System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value; $a.GetOwner($id).Value; $a.AreAccessRulesProtected; foreach($r in $a.GetAccessRules($true,$true,$id)){$r.IdentityReference.Value}`], { encoding: 'utf8', windowsHide: true });
  assert.equal(read.status, 0, read.stderr);
  const [me, owner, isProtected, ...rules] = read.stdout.trim().split(/\r?\n/);
  assert.equal(owner, me);
  assert.equal(isProtected, 'True', 'nothing is inherited from the drive root');
  assert.deepEqual(rules, [me]);
});

test('a writer racing the first creation of the ledger folder never sees it before it is restricted', async t => {
  const f = await fixture(t), ledger = cleanupLedgerFile(path.join(f.base, 'race-home')), parent = path.dirname(path.dirname(ledger));
  // Restriction of a new folder is held until both writers are under way; verifying an existing folder passes only
  // once some creator's restriction finished, as for a real ACL.
  let restricted = 0, release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
  const restrict = async (_file: string, { create = false } = {}) => {
    if (create) { await gate; restricted++; return; }
    if (!restricted) throw new Error('Private storage must be owned by and accessible only to the current user');
  };
  const first = recordCleanupOutcome(ledger, f.outcome('a'), { now: f.now, restrict });
  while (!(await fs.readdir(parent).catch(() => [])).length) await new Promise(resolve => setTimeout(resolve, 5));
  const second = recordCleanupOutcome(ledger, f.outcome('b'), { now: f.now, restrict });
  setTimeout(release, 200);
  await Promise.all([first, second]);
  assert.deepEqual((await readCleanupLedger(ledger)).items.map(item => path.basename(item.path)).sort(), ['a', 'b']);
  assert.deepEqual(await fs.readdir(parent), ['maintenance'], 'no staging folder is left behind');
});

// An older `pnpm panel:dev:clean` made `.xrb/maintenance` with a plain mkdir. Below a second NTFS drive's root it then
// inherits modify access for every signed-in user, so its ledger, which names paths to delete, is not this user's own.
async function openLedgerFolder(f: Awaited<ReturnType<typeof fixture>>, name: string) {
  const ledger = cleanupLedgerFile(path.join(f.base, name)), folder = path.dirname(ledger);
  await fs.mkdir(folder, { recursive: true });
  if (process.platform === 'win32') {
    const icacls = spawnSync('icacls', [folder, '/grant', '*S-1-5-11:(OI)(CI)M'], { encoding: 'utf8', windowsHide: true });
    assert.equal(icacls.status, 0, icacls.stdout + icacls.stderr);
  } else await fs.chmod(folder, 0o777);
  const planted = JSON.stringify({ version: 1, items: [{ id: 'planted00001', owner: 'test-run', boundary: f.boundary, path: path.join(f.boundary, 'victim'), identity: 'planted',
    state: 'failed', reason: 'planted', error: 'planted', bytes: 1, partial: false, protectedCurrent: false, unique: false, firstSeen: '2026-11-01T00:00:00.000Z', lastAttempt: '2026-11-01T00:00:00.000Z', attempts: 9 }] });
  await fs.writeFile(ledger, planted);
  return { ledger, folder, planted, identity: (await fs.lstat(folder, { bigint: true })).ino };
}

test('a ledger folder others could write to is set aside unread and replaced by a private one', async t => {
  const f = await fixture(t), open = await openLedgerFolder(f, 'open-home'), victim = path.join(f.boundary, 'victim');
  await fs.writeFile(victim, 'not ours to delete');
  // A retry runs executors on the rows it reads before any write: it reads none from the open folder.
  const ran: string[] = [];
  const report = await retryPendingCleanup(open.ledger, { 'test-run': async record => { ran.push(record.path); return { result: 'removed', reason: 'removed', bytes: 0 }; } }, { now: f.now });
  assert.deepEqual(ran, []);
  assert.deepEqual(report.records, []);
  await recordCleanupOutcome(open.ledger, f.outcome('a'), { now: f.now });
  assert.deepEqual((await readCleanupLedger(open.ledger)).items.map(item => path.basename(item.path)), ['a'], 'nothing is carried over from the open ledger');
  const names = (await fs.readdir(path.dirname(open.folder))).sort();
  assert.equal(names.length, 2, names.join(', '));
  assert.equal(names[0], 'maintenance');
  assert.match(names[1], /^maintenance\.not-private-\d{8}T\d{6}Z-[0-9a-f]{8}$/);
  const aside = path.join(path.dirname(open.folder), names[1]);
  assert.equal((await fs.lstat(aside, { bigint: true })).ino, open.identity, 'the open folder itself was moved');
  assert.equal(await fs.readFile(path.join(aside, 'cleanup-pending-v1.json'), 'utf8'), open.planted, 'it is kept as it was, for review');
  assert.notEqual((await fs.lstat(open.folder, { bigint: true })).ino, open.identity);
  await privateRestriction(open.folder);
  assert.equal(await fs.readFile(victim, 'utf8'), 'not ours to delete');
});

test('a ledger folder check that cannot run, or a link, never sets the folder aside', async t => {
  const f = await fixture(t), open = await openLedgerFolder(f, 'unchecked-home');
  const unverified = async () => { throw new Error('Private storage must be owned by and accessible only to the current user'); };
  await assert.rejects(recordCleanupOutcome(open.ledger, f.outcome('a'), { now: f.now, restrict: unverified }), (e: unknown) => e instanceof CleanupLedgerError && /not private local state/.test(e.message));
  await assert.rejects(retryPendingCleanup(open.ledger, {}, { now: f.now, restrict: unverified }), CleanupLedgerError);
  assert.deepEqual(await fs.readdir(path.dirname(open.folder)), ['maintenance']);
  assert.equal(await fs.readFile(open.ledger, 'utf8'), open.planted);
  const target = path.join(f.base, 'link-target'), linked = cleanupLedgerFile(path.join(f.base, 'link-home'));
  await fs.mkdir(target); await fs.mkdir(path.dirname(path.dirname(linked)), { recursive: true });
  await fs.symlink(target, path.dirname(linked), 'junction');
  await assert.rejects(recordCleanupOutcome(linked, f.outcome('a'), { now: f.now, restrict: async () => { throw new NotPrivateError(); } }), /plain directory parents/);
  assert.deepEqual(await fs.readdir(path.dirname(path.dirname(linked))), ['maintenance']);
  await fs.unlink(path.dirname(linked));
});

test('writers that both find one open ledger folder set it aside once and both updates persist', async t => {
  const f = await fixture(t), ledger = cleanupLedgerFile(path.join(f.base, 'race-open-home')), folder = path.dirname(ledger);
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(ledger, '{"version":1,"items":[]}');
  // As for a real access list: a folder some creator restricted is private, any other folder is found open.
  const restricted = new Set<bigint>();
  const restrict = async (file: string, { create = false } = {}) => {
    const { ino } = await fs.lstat(file, { bigint: true });
    if (create) restricted.add(ino); else if (!restricted.has(ino)) throw new NotPrivateError();
  };
  await Promise.all(['a', 'b', 'c'].map(name => recordCleanupOutcome(ledger, f.outcome(name), { now: f.now, restrict })));
  assert.deepEqual((await readCleanupLedger(ledger)).items.map(item => path.basename(item.path)).sort(), ['a', 'b', 'c']);
  const names = await fs.readdir(path.dirname(folder));
  assert.equal(names.filter(name => name.startsWith('maintenance.not-private-')).length, 1, names.join(', '));
  assert.deepEqual(names.filter(name => !name.startsWith('maintenance.not-private-')), ['maintenance'], 'no staging folder is left behind');
});

test('a new ledger folder that held entries when it was restricted never becomes the ledger folder', async t => {
  const f = await fixture(t), ledger = cleanupLedgerFile(path.join(f.base, 'planted-home')), parent = path.dirname(path.dirname(ledger));
  // Another user adds a ledger to the staging folder before its access list is replaced.
  const restrict = async (file: string, { create = false } = {}) => { if (create) await fs.writeFile(path.join(file, 'cleanup-pending-v1.json'), '{"version":1,"items":[]}'); };
  await assert.rejects(recordCleanupOutcome(ledger, f.outcome('a'), { now: f.now, restrict }), (e: unknown) => e instanceof CleanupLedgerError && /held entries/.test(e.message));
  const names = await fs.readdir(parent);
  assert.equal(names.includes('maintenance'), false);
  assert.equal(names.length, 1, 'the staging folder and what was added to it are left in place');
});

test('many writers taking and releasing one lock never fail on a lock that is being released', async t => {
  const f = await fixture(t), dir = path.join(f.base, 'contended');
  await fs.mkdir(dir);
  for (let round = 0; round < 20; round++) {
    const file = path.join(dir, `round-${round}.lock`);
    await Promise.all(Array.from({ length: 24 }, async () => {
      const lock = await takeExclusiveLock(file, { waitMs: 5000 });
      try { await new Promise(resolve => setTimeout(resolve, 1)); } finally { await lock.release(); }
    }));
  }
  assert.deepEqual(await fs.readdir(dir), [], 'every lock and temporary is gone');
});

test('a lock that refuses to be read is contention on Windows: retried within the deadline, then a named refusal', { skip: process.platform !== 'win32' && 'delete-pending refusals are Windows behaviour' }, async t => {
  const f = await fixture(t), dir = path.join(f.base, 'refusing'), file = path.join(dir, 'state.lock');
  await fs.mkdir(dir);
  const held = await takeExclusiveLock(file);
  const readFile = fs.readFile.bind(fs);
  let refusals = 0, refuseFor = 3;
  t.mock.method(fs, 'readFile', async (...args: Parameters<typeof fs.readFile>) => {
    if (String(args[0]) === file && refusals < refuseFor) { refusals++; throw Object.assign(new Error('EPERM: operation not permitted, open'), { code: 'EPERM' }); }
    return readFile(...args);
  });
  // A brief refusal while the holder releases: the waiter re-observes and takes the lock.
  setTimeout(() => { void held.release(); }, 100);
  const taken = await takeExclusiveLock(file, { waitMs: 2000 });
  assert.ok(refusals >= 1);
  // A refusal that persists past the deadline fails closed with a named error, bounded, and the lock is kept.
  refusals = 0; refuseFor = Infinity;
  const start = Date.now();
  await assert.rejects(takeExclusiveLock(file, { waitMs: 150, describe: 'Refusal regression' }), /Refusal regression is being locked by another writer \(EPERM\)/);
  assert.ok(Date.now() - start < 2000, 'the refusal is bounded by the deadline');
  refuseFor = 0;
  assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).pid, process.pid);
  await taken.release();
  t.mock.restoreAll();
});
