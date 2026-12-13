import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  acknowledgeCleanupEscalation, cleanupActionCommand, cleanupLedgerFile, CleanupLedgerError, formatPendingCleanup, pendingCleanupSummary,
  readCleanupLedger, recordCleanupOutcome, recordCleanupOutcomes, retryPendingCleanup, shellQuote, TOMBSTONE_LIMIT, type CleanupOutcome,
} from '../src/cleanup-pending.ts';
import { REPO } from '../src/env.ts';

const DAY = 86_400_000, GIB = 1024 ** 3;
// The ledger lives in an injected sibling state root, never inside the candidate boundary and never the real home.
async function fixture(t: TestContext) {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const base = await fs.mkdtemp(path.join(scratch, 'pending-'));
  t.after(() => fs.rm(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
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
  await fs.mkdir(path.dirname(f.ledger), { recursive: true });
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
