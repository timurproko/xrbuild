import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { acquireOutputLease, holdOutputLease, leaseResolvedOutput, OutputLeaseLost, OUTPUT_LEASE_DIR, readOutputLeases, withOutputLease } from '../src/workspace-output-leases.ts';
import { pruneWorkspaceOutputs, retentionRoots, type RetentionTarget } from '../src/workspace-output-retention.ts';
import { configureOutputRetention, scheduleOutputRetention } from '../src/cache-maintenance.ts';
import { buildInventory } from '../src/embedded-inputs.ts';
import { outputFixture, afterReboot } from './workspace-output.fixture.ts';

const decision = (report: Awaited<ReturnType<typeof pruneWorkspaceOutputs>>, name: string) => {
  const item = report.outcomes.find(outcome => path.basename(outcome.path) === name);
  return item ? `${item.result}:${item.reason}` : 'missing';
};

test('read and prune share lease ownership', async t => {
  const f = await outputFixture(t), root = f.projectRoot();
  const builds = [];
  for (let i = 0; i < 6; i++) builds.push(await f.projectBuild('complete'));
  const [oldest, second, third, fourth] = builds.map(build => build.generation!);
  const targets = async () => (await retentionRoots(f)).filter(target => target.root === root);
  const prune = (options: Partial<Parameters<typeof pruneWorkspaceOutputs>[0]> = {}) => async () => pruneWorkspaceOutputs({ targets: await targets(), ...afterReboot, ...options });

  // Older readers without lease support fence older outputs until a reboot proves them gone.
  let report = await pruneWorkspaceOutputs({ targets: await targets(), bootTime: 0 });
  // Build scratch (w) has no readers and goes; outputs (r) wait.
  assert.ok(report.outcomes.every(item => item.result !== 'removed' || path.basename(item.path).startsWith('w-')));
  assert.equal(decision(report, oldest), 'kept:old-client-fence');

  // An active reader (preview, run, export resolution) and a process-lifetime reader (service/host/dependency) keep
  // their generations beyond N; an EPERM-uncertain reader is never guessed dead.
  const reader = await acquireOutputLease(root, oldest, 'preview');
  await holdOutputLease(root, second, 'service-runtime');
  await leaseResolvedOutput(root, third);
  await f.write(path.join(root, OUTPUT_LEASE_DIR, `${fourth}.424242.export-1.json`), { version: 1, pid: 424242, generation: fourth, purpose: 'export', acquired: new Date().toISOString() });
  report = await prune({ probe: () => 'uncertain' })();
  assert.equal(decision(report, oldest), 'kept:reader-lease');
  assert.equal(decision(report, second), 'kept:reader-lease');
  assert.equal(decision(report, third), 'kept:reader-lease');
  assert.equal(decision(report, fourth), 'kept:reader-uncertain');
  // The same lease from a process that is gone has lapsed: retention withdraws it and the generation goes.
  report = await prune({ probe: () => 'dead' })();
  assert.equal(decision(report, fourth), 'removed:retention-pruned');
  assert.deepEqual((await fs.readdir(path.join(root, OUTPUT_LEASE_DIR))).filter(name => name.includes('424242')), []);

  // Last release announces a retention opportunity: the configured maintenance removes what the reader held.
  configureOutputRetention({ ledger: f.ledger, core: f.core, workspace: f.workspace, projects: f.projects, commitDelayMs: 0, idleDelayMs: 0, ...afterReboot });
  t.after(() => configureOutputRetention(null));
  await reader.release();
  report = (await scheduleOutputRetention({ kind: 'lease-release', root }))!;
  assert.equal(decision(report, oldest), 'removed:retention-pruned');
  await assert.rejects(fs.access(path.join(root, oldest)));
  configureOutputRetention(null);

  // A reader that leased before the rename checked the generation while it was in place: it gets it back.
  const late = builds[4].generation!, current = builds[5].generation!;
  await f.projectBuild('complete'); await f.projectBuild('complete'); // `late` and `current` become prunable
  let raced: Awaited<ReturnType<typeof acquireOutputLease>> | null = null;
  report = await prune({ io: { rename: async (from, to) => {
    if (path.basename(from) === late && !raced) raced = await acquireOutputLease(root, late, 'preview');
    await fs.rename(from, to);
  } } })();
  assert.equal(decision(report, late), 'kept:reader-arrived');
  assert.ok((await buildInventory(path.join(root, late, 'out'))).files.includes('index.html'), 'the reader still finds the whole output');
  assert.equal(decision(report, current), 'removed:retention-pruned');
  await raced!.release();
  // A reader that comes after the rename finds nothing and resolves again; it never reads the quarantine.
  let lost: unknown = null;
  report = await prune({ io: { rename: async (from, to) => {
    await fs.rename(from, to);
    lost = await acquireOutputLease(root, path.basename(from), 'preview').then(() => null, error => error);
  } } })();
  assert.ok(lost instanceof OutputLeaseLost);
  assert.equal(decision(report, late), 'removed:retention-pruned');
  assert.deepEqual((await fs.readdir(path.join(root, OUTPUT_LEASE_DIR))).filter(name => name.startsWith(late)), [], 'the lost reader withdrew its lease');

  // Lock replacement and compare-and-swap: a producer that commits or locks after inspection wins.
  await f.projectBuild('complete'); await f.projectBuild('complete');
  report = await prune({ io: { beforeLock: async () => { await f.projectBuild('complete'); } } })();
  assert.ok(report.outcomes.some(item => item.reason === 'receipt-changed-during-maintenance'));
  assert.ok(report.outcomes.every(item => item.result !== 'removed'));
  report = await prune({ io: { beforeLock: async () => { await f.write(path.join(root, 'build.lock'), JSON.stringify({ pid: process.pid })); } } })();
  assert.ok(report.outcomes.some(item => item.reason === 'producer-lock-held'));
  assert.ok(report.outcomes.every(item => item.result !== 'removed'));
  assert.equal(await fs.readFile(path.join(root, 'build.lock'), 'utf8'), JSON.stringify({ pid: process.pid }), 'a producer lock is never replaced');
  await fs.unlink(path.join(root, 'build.lock'));
  // The current receipt always resolves to a complete output after any pass.
  await prune()();
  const receipt = JSON.parse(await fs.readFile(path.join(root, 'build.json'), 'utf8'));
  assert.equal((await buildInventory(path.join(root, receipt.generation, 'out'))).fingerprint, receipt.output);

  // An unreadable lease blocks pruning of its whole root as a named failure, never an empty success.
  await f.projectBuild('complete'); await f.projectBuild('complete');
  await f.write(path.join(root, OUTPUT_LEASE_DIR, 'garbage.lease'), 'x');
  report = await prune()();
  assert.ok(report.outcomes.length && report.outcomes.every(item => item.result === 'failed' && item.reason === 'reader-lease-unreadable' && item.error));
});

test('leases are scoped, renewable and lapse with their process', async t => {
  const f = await outputFixture(t), root = f.projectRoot();
  const { generation } = await f.projectBuild('complete');
  await assert.rejects(acquireOutputLease(root, '../escape', 'preview'), /Invalid output generation/);
  await assert.rejects(acquireOutputLease(root, 'r-MISSNG', 'preview'), OutputLeaseLost);
  const value = await withOutputLease(root, generation!, 'export', async lease => {
    const state = await readOutputLeases(root);
    assert.equal(state.held.get(generation!), 'reader-lease');
    assert.ok(state.adopted !== null);
    return path.basename(lease.file);
  });
  assert.match(value, new RegExp(`^${generation}\\.${process.pid}\\.export-`));
  assert.equal((await readOutputLeases(root)).held.size, 0, 'released on completion');
  // A resolved output's lease expires; renewals reuse one file.
  await leaseResolvedOutput(root, generation!, 'resolved-output', 1);
  await new Promise(resolve => setTimeout(resolve, 5));
  const lapsed = await readOutputLeases(root);
  assert.equal(lapsed.held.size, 0); assert.equal(lapsed.lapsed.length, 1);
  const target: RetentionTarget = (await retentionRoots(f)).find(item => item.root === root)!;
  assert.equal(target.producer, 'project-output');
});
