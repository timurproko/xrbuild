import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { cleanupLedgerFile, recordCleanupOutcomes, type PendingCleanupSummary } from '../src/cleanup-pending.ts';
import { OWNER_SUFFIX, recordSnapshotMember } from '../src/dev-snapshot-layout.ts';

const cli = createRequire(import.meta.url).resolve('@xr-build/dev-panel/cleanup-pending');
async function fixture(t: TestContext) {
  const base = await temporaryDirectory(t, { prefix: 'pending-cli' });
  const home = path.join(base, 'home'), boundary = path.join(base, 'owned');
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, `--home=${home}`, ...args], { encoding: 'utf8', env: { ...process.env, XRB_HOME: path.join(base, 'not-this-home') } });
  return { base, home, boundary, run };
}

test('cleanup:pending prints rows and the version 1 JSON projection read-only', async t => {
  const f = await fixture(t);
  let result = f.run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), 'No cleanup is pending.');
  const [kept, failed] = await recordCleanupOutcomes(cleanupLedgerFile(f.home), [
    { owner: 'unregistered-owner', boundary: f.boundary, path: path.join(f.boundary, 'xrbuild-0123abcd'), identity: 'a', result: 'kept', reason: 'live-owner', bytes: null },
    { owner: 'dev-sandbox', boundary: path.join(f.base, '.xrbuild-dev'), path: path.join(f.base, '.xrbuild-dev', 'xrbuild-89abcdef'), identity: 'b', result: 'failed', reason: 'held-file', error: 'EBUSY: busy', bytes: 2048 },
  ]);
  const before = await fs.readFile(cleanupLedgerFile(f.home), 'utf8');
  result = f.run();
  assert.equal(result.status, 1, 'a failed item is a nonzero result');
  assert.match(result.stdout, /2 cleanup item\(s\) pending: .*1 of unknown size/);
  assert.match(result.stdout, /kept  live-owner  size unknown/);
  assert.match(result.stdout, /failed  held-file \(EBUSY: busy\)  0\.0 MiB/);
  result = f.run('--json', `--item=${kept.id}`);
  const summary = JSON.parse(result.stdout) as PendingCleanupSummary;
  assert.equal(summary.version, 1);
  assert.deepEqual(summary.items.map(item => [item.id, item.bytes]), [[kept.id, null]]);
  assert.equal(await fs.readFile(cleanupLedgerFile(f.home), 'utf8'), before, 'listing never writes');
  // Retry without a registered executor is a named failure, not a silent success.
  result = f.run('--retry', `--item=${kept.id}`, '--json');
  assert.equal(JSON.parse(result.stdout).items[0].reason, 'no-retry-executor');
  // A development sandbox item is re-decided from fresh facts: a group that is gone resolves as verified absent.
  result = f.run('--retry', `--item=${failed.id}`, '--json');
  assert.deepEqual([JSON.parse(result.stdout).resolved.state, JSON.parse(result.stdout).resolved.reason], ['removed', 'verified-absent']);
  for (const bad of [['--item'], ['--json', '--json'], ['--force']]) {
    result = f.run(...bad);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /Invalid or duplicate|Duplicate/);
  }
  result = f.run('--item=ffffffffffff');
  assert.match(result.stderr, /Unknown cleanup item/);
});

test('generation cleanup remains pending until its retained owner record is gone', async t => {
  const f = await fixture(t), group = path.join(f.base, '.xrbuild-dev', 'snapshot-0123abcd');
  const candidate = group + '.g-00000000-0000-4000-8000-000000000001';
  await fs.mkdir(candidate, { recursive: true });
  await recordSnapshotMember(group, path.basename(candidate));
  await fs.rmdir(candidate); // The tree is gone, but unlinking the sidecar may have failed.
  const [backup] = await recordCleanupOutcomes(cleanupLedgerFile(f.home), [{ owner: 'dev-sandbox', boundary: path.dirname(group), path: candidate,
    identity: `backup:${path.basename(candidate)}`, result: 'failed', reason: 'member-cleanup-failed', error: 'EPERM: owner record is held', bytes: null }]);
  const retry = () => JSON.parse(f.run('--retry', `--item=${backup.id}`, '--json').stdout);
  assert.equal(retry().items[0].reason, 'awaiting-successful-start');
  await fs.unlink(candidate + OWNER_SUFFIX);
  assert.equal(retry().resolved.reason, 'verified-absent');
});

test('a successful single-item retry reports the resolution; unknown IDs and filtered totals are exact', async t => {
  const f = await fixture(t);
  const { cleanupPending } = await import('@xr-build/dev-panel/cleanup-pending');
  const [a] = await recordCleanupOutcomes(cleanupLedgerFile(f.home), [
    { owner: 'test-run', boundary: f.boundary, path: path.join(f.boundary, 'a'), identity: 'a', result: 'kept', reason: 'live-owner', bytes: 10 },
    { owner: 'test-run', boundary: f.boundary, path: path.join(f.boundary, 'b'), identity: 'b', result: 'kept', reason: 'live-owner', bytes: 1024 ** 3 },
  ]);
  const lines: string[] = [], out = (line: string) => { lines.push(line); };
  // Selecting one item: totals and warnings describe that item only.
  assert.equal(await cleanupPending([`--home=${f.home}`, `--item=${a.id}`, '--json'], { out }), 0);
  const selected = JSON.parse(lines.pop()!) as PendingCleanupSummary;
  assert.deepEqual([selected.pending, selected.actionableBytes, selected.warnings], [1, 10, []]);
  const executors = { 'test-run': async () => ({ result: 'removed' as const, reason: 'verified-absent', bytes: 0 }) };
  assert.equal(await cleanupPending([`--home=${f.home}`, `--item=${a.id}`, '--retry'], { out, executors }), 0);
  assert.equal(lines.pop(), `Cleanup item ${a.id} is resolved: removed (verified-absent). ${path.join(f.boundary, 'a')}`);
  assert.equal(await cleanupPending([`--home=${f.home}`, `--item=${a.id}`, '--json'], { out }), 0);
  assert.deepEqual(JSON.parse(lines.pop()!).resolved, { id: a.id, state: 'removed', reason: 'verified-absent', path: path.join(f.boundary, 'a') });
  await assert.rejects(cleanupPending([`--home=${f.home}`, '--item=ffffffffffff', '--retry'], { out, executors }), /Unknown cleanup item ffffffffffff/);
});
