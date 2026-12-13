import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { acquireDevSnapshotLease, readDevSnapshotLock, type DevProcessProbe } from '../src/dev-snapshot-lock.ts';
import { REPO } from '../src/env.ts';

async function fixture(t: TestContext) {
  const parent = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const base = await fs.mkdtemp(path.join(parent, 'dev-lease-')), root = path.join(base, 'core-0123abcd');
  t.after(() => fs.rm(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const probe: DevProcessProbe = pid => pid === process.pid ? 'live' : 'absent';
  const seed = async (value: unknown) => fs.writeFile(`${root}.lock`, JSON.stringify(value));
  const owner = (extra = {}) => ({ purpose: 'xr-build-dev-snapshot', version: 2, token: 'historical', pid: 123456, started: '2020-01-01', phase: 'preparing', ...extra });
  return { base, root, probe, seed, owner };
}

test('current and live uncertain leases survive', async t => {
  const f = await fixture(t);
  for (const [extra, expected] of [
    [{ pid: process.pid }, 'live-wrapper'],
    [{ phase: 'starting' }, 'spawn-registration-gap'],
    [{ phase: 'running' }, 'child-liveness-unknown'],
    [{ phase: 'running', childPid: process.pid }, 'live-child'],
  ] as const) {
    await f.seed(f.owner(extra)); const before = await fs.readFile(`${f.root}.lock`);
    assert.equal((await readDevSnapshotLock(f.root, f.probe)).reason, expected);
    await assert.rejects(acquireDevSnapshotLease(f.root, { probe: f.probe }), /in use or uncertain/);
    assert.deepEqual(await fs.readFile(`${f.root}.lock`), before);
  }
  for (const probe of [() => 'uncertain', () => { throw Object.assign(new Error('permission'), { code: 'EPERM' }); }] as DevProcessProbe[]) {
    await f.seed(f.owner());
    assert.equal((await readDevSnapshotLock(f.root, probe)).reason, 'wrapper-liveness-uncertain');
    await assert.rejects(acquireDevSnapshotLease(f.root, { probe }), /uncertain/);
  }
});

test('legacy dead-wrapper leases and malformed locks never prove their unrecorded child absent', async t => {
  const f = await fixture(t);
  for (const value of [{ pid: 123456, started: '2020-01-01' }, {}, { purpose: 'foreign', version: 2 }]) {
    await f.seed(value);
    assert.equal((await readDevSnapshotLock(f.root, f.probe)).reason, 'legacy-or-unreadable-lease-child-unknown');
    await assert.rejects(acquireDevSnapshotLease(f.root, { probe: f.probe }), /uncertain/);
  }
  await fs.writeFile(`${f.root}.lock`, '');
  await assert.rejects(acquireDevSnapshotLease(f.root, { probe: f.probe }), /uncertain/);
});

test('cleanup and launch contend on one identity checked lease', async t => {
  const f = await fixture(t);
  await f.seed(f.owner({ phase: 'running', childPid: 654321 }));
  assert.equal((await readDevSnapshotLock(f.root, f.probe)).disposition, 'stale');
  const launch = await acquireDevSnapshotLease(f.root, { probe: f.probe });
  await assert.rejects(acquireDevSnapshotLease(f.root, { probe: f.probe }), /live-wrapper/);
  assert.equal((await readDevSnapshotLock(f.root)).owner?.phase, 'preparing');
  await launch.setPhase('starting');
  assert.equal((await readDevSnapshotLock(f.root, () => 'absent')).reason, 'spawn-registration-gap');
  await assert.rejects(launch.release(), /not been drained/);
  await launch.setPhase('running', process.pid);
  await assert.rejects(launch.release(), /not been drained/);
  await launch.setPhase('between-children'); // The wrapper calls this only after its child exit event.
  await launch.release(); await launch.release();
  assert.equal((await readDevSnapshotLock(f.root)).disposition, 'missing');
  const cleanup = await acquireDevSnapshotLease(f.root); await cleanup.release();
  assert.deepEqual(await fs.readdir(f.base), []);
});

test('a replacement lock is never updated or removed by the previous lease', async t => {
  const f = await fixture(t), lease = await acquireDevSnapshotLease(f.root);
  await fs.unlink(`${f.root}.lock`); await f.seed(f.owner({ pid: process.pid }));
  const before = await fs.readFile(`${f.root}.lock`);
  await assert.rejects(lease.setPhase('starting'), /ownership changed/);
  await assert.rejects(lease.release(), /ownership changed/);
  assert.deepEqual(await fs.readFile(`${f.root}.lock`), before);
});

test('two stale recovery contenders have only one winner', async t => {
  const f = await fixture(t); await f.seed(f.owner());
  const attempts = await Promise.allSettled([acquireDevSnapshotLease(f.root, { probe: f.probe }), acquireDevSnapshotLease(f.root, { probe: f.probe })]);
  const winners = attempts.filter((result): result is PromiseFulfilledResult<Awaited<ReturnType<typeof acquireDevSnapshotLease>>> => result.status === 'fulfilled');
  assert.equal(winners.length, 1);
  assert.equal(attempts.filter(result => result.status === 'rejected').length, 1);
  await winners[0].value.release(); assert.deepEqual(await fs.readdir(f.base), []);
});

test('unsafe lock aliases are refused without reading their content', async t => {
  const f = await fixture(t), outside = path.join(f.base, 'outside'); await fs.writeFile(outside, 'sentinel');
  await fs.link(outside, `${f.root}.lock`);
  await assert.rejects(acquireDevSnapshotLease(f.root), /Unsafe development snapshot lock/);
  assert.equal(await fs.readFile(outside, 'utf8'), 'sentinel');
});
