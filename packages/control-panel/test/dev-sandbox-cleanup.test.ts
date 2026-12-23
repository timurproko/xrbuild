import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  backupRetentionDecision, cleanupDevSandboxes, wipeDevSandboxes, expireDevSnapshotBackups, inspectDevSandboxGroup, listDevSandboxes, planDevSandboxCleanup, sandboxCleanupOutcomes, type DevSandboxGroup,
} from '../src/dev-sandbox-cleanup.ts';
import { prepareDevSnapshot } from '../src/dev-workspace.ts';
import { acquireDevSnapshotLease } from '../src/dev-snapshot-lock.ts';
import { CURRENT_SUFFIX, OWNER_SUFFIX, readSnapshotSelection, recordSnapshotMember } from '../src/dev-snapshot-layout.ts';
import { developmentIdentityRoot, developmentLineage, readDevelopmentIdentityIndex, type PrivateRestriction } from '../src/dev-identity-store.ts';
import { readCleanupLedger } from '../src/cleanup-pending.ts';
import { REPO } from '../src/env.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { cleanDevelopmentSandboxes } from '@xr-build/dev-panel/clean';
import { scheduleDevelopmentCleanup, waitForDevelopmentReady } from '@xr-build/dev-panel/cli';

const SIGNING = path.join('workspace', 'config', 'plugins', 'platform-headset', 'signing');
const restrict: PrivateRestriction = async () => {};
// Tiny synthetic trees under the task scratch root; never the real home, real keys, devices or panel ports.
async function fixture(t: TestContext) {
  const base = await fs.realpath(await temporaryDirectory(t, { prefix: 'dev-clean' }));
  const managed = path.join(base, '.xrbuild-dev'), home = path.join(base, 'home'), outside = path.join(base, 'outside.txt');
  await fs.mkdir(managed, { recursive: true }); await fs.writeFile(outside, 'outside sentinel');
  const sandbox = async (name: string, receipt: object | null, keys: Record<string, string> = {}) => {
    const root = path.join(managed, name);
    await fs.mkdir(path.join(root, 'workspace', 'projects'), { recursive: true });
    await fs.writeFile(path.join(root, 'workspace', 'projects', 'data.bin'), 'x'.repeat(100));
    if (receipt) await fs.writeFile(path.join(root, 'snapshot.json'), JSON.stringify(receipt));
    for (const [id, key] of Object.entries(keys)) {
      await fs.mkdir(path.join(root, SIGNING, id), { recursive: true });
      await fs.writeFile(path.join(root, SIGNING, id, 'android.keystore'), key);
      await fs.writeFile(path.join(root, SIGNING, id, 'secret.json'), JSON.stringify({ alias: 'mobile', password: `synthetic-${key}` }));
    }
    return root;
  };
  const owner = (worktree: string, extra = {}) => ({ version: 1, signingFileIsolation: 1, created: new Date().toISOString(), worktree, ...extra });
  return { base, managed, home, outside, sandbox, owner, gone: path.join(base, 'removed-checkout'), present: base };
}
const exists = (file: string) => fs.lstat(file).then(() => true, () => false);

test('orphan decision requires recorded missing owner', async t => {
  const f = await fixture(t);
  await f.sandbox('present-0000000a', f.owner(f.present));
  await f.sandbox('orphan-0000000b', f.owner(f.gone));
  await f.sandbox('noowner-0000000c', { version: 1, signingFileIsolation: 1 });
  await f.sandbox('malformed-0000000d', null);
  await fs.writeFile(path.join(f.managed, 'malformed-0000000d', 'snapshot.json'), '{not json');
  await f.sandbox('backuponly-0000000e.backup-1-0000aaaa', f.owner(f.gone));
  await f.sandbox('conflict-0000000f.backup-1-0000aaaa', f.owner(f.gone));
  await f.sandbox('conflict-0000000f.backup-2-0000bbbb', f.owner(f.present));
  await fs.writeFile(path.join(f.managed, 'lockonly-00000010.lock'), '{}');
  await fs.writeFile(path.join(f.managed, 'unrelated.txt'), 'keep');
  await f.sandbox('current-00000011', f.owner(f.gone));
  await f.sandbox('plain-00000012', null); // a <name>-<8 hex> folder without a receipt is not a sandbox
  const inventory = await listDevSandboxes(f.managed);
  assert.deepEqual(inventory.unrelated, ['lockonly-00000010.lock', 'malformed-0000000d', 'plain-00000012', 'unrelated.txt']);
  const owners = new Map([[f.present.toLowerCase(), 'present'], [f.present, 'present'], [f.gone.toLowerCase(), 'missing'], [f.gone, 'missing']] as const);
  const locks = new Map(inventory.groups.map(g => [g.root, 'missing'] as const));
  const decisions = planDevSandboxCleanup(inventory.groups, { current: path.join(f.managed, 'current-00000011'), owners, locks });
  const by = Object.fromEntries(decisions.map(d => [d.group.name, d]));
  assert.equal(by['present-0000000a'].reason, 'owner-present');
  assert.equal(by['orphan-0000000b'].action, 'remove');
  assert.equal(by['backuponly-0000000e'].action, 'remove', 'a consistent recorded owner admits a backup-only group');
  assert.equal(by['current-00000011'].reason, 'current-group', 'the running group is excluded even with a missing owner');
  for (const [name, reason] of [['noowner-0000000c', 'no-recorded-owner'], ['conflict-0000000f', 'conflicting-backup-owners']]) {
    assert.equal(by[name].action, 'keep'); assert.equal(by[name].reason, `unknown-owner:${reason}`);
    assert.equal(by[name].notice?.split('\n').length, 1, 'one named line per unattributable group');
  }
  assert.equal(by['lockonly-00000010'], undefined); assert.equal(by['malformed-0000000d'], undefined);
  // Uncertain inspection and protected leases always keep; no age, source or hash inference exists to override them.
  const uncertain = planDevSandboxCleanup([by['orphan-0000000b'].group], { owners: new Map([[f.gone.toLowerCase(), 'uncertain'], [f.gone, 'uncertain']]), locks });
  assert.equal(uncertain[0].reason, 'owner-uncertain');
  const leased = planDevSandboxCleanup([by['orphan-0000000b'].group], { owners, locks: new Map([[by['orphan-0000000b'].group.root, 'protected']]) });
  assert.equal(leased[0].reason, 'lease-protected');
  const unsafe: DevSandboxGroup = { ...by['orphan-0000000b'].group, unsafe: 'sandbox-not-plain-folder:x' };
  assert.equal(planDevSandboxCleanup([unsafe], { owners, locks }).at(0)!.action, 'refuse');
});

test('orphan cleanup migrates identities before deleting exact sibling group', async t => {
  const f = await fixture(t);
  const orphan = await f.sandbox('orphan-0000000b', f.owner(f.gone), { 'com.example.dev': 'dev-key' });
  await f.sandbox('orphan-0000000b.backup-1-0000aaaa', f.owner(f.gone), { 'com.example.dev': 'older-key' });
  const kept = await f.sandbox('present-0000000a', f.owner(f.present));
  const unproven = await f.sandbox('legacy-0000000c', { version: 1, worktree: f.gone }, { 'com.example.old': 'unproven' });
  const lines: string[] = [];
  const results = await cleanupDevSandboxes({ root: f.managed, identityHome: f.home, store: { restrict }, log: line => lines.push(line) });
  const by = Object.fromEntries(results.map(r => [path.basename(r.root), r]));
  assert.equal(by['orphan-0000000b'].result, 'removed');
  assert.equal(by['orphan-0000000b'].removedBytes > 200, true);
  for (const name of ['orphan-0000000b', 'orphan-0000000b.backup-1-0000aaaa', 'orphan-0000000b.lock']) assert.equal(await exists(path.join(f.managed, name)), false, name);
  // Both distinct identities committed to the store before deletion; the lineage keeps the primary's.
  const index = await readDevelopmentIdentityIndex(developmentIdentityRoot(f.home));
  const keys = await Promise.all(Object.keys(index.entries).map(ref => fs.readFile(path.join(developmentIdentityRoot(f.home), 'entries', ref, 'android.keystore'), 'utf8')));
  assert.deepEqual(keys.sort(), ['dev-key', 'older-key']);
  assert.ok(index.lineages[developmentLineage(orphan)]['com.example.dev']);
  // A failed preservation (unproven origin) keeps the whole group and names why.
  assert.equal(by['legacy-0000000c'].result, 'kept');
  assert.equal(by['legacy-0000000c'].reason, 'unproven-identity-origin');
  assert.equal(await fs.readFile(path.join(unproven, SIGNING, 'com.example.old', 'android.keystore'), 'utf8'), 'unproven');
  assert.equal(by['present-0000000a'].reason, 'owner-present');
  assert.ok(await exists(kept));
  assert.equal(await fs.readFile(f.outside, 'utf8'), 'outside sentinel');
  assert.ok(lines.some(line => line.includes('Removed orphaned development sandbox')));
  // Ledger rows: removed, kept with a reason, never a silent omission.
  const outcomes = sandboxCleanupOutcomes(f.managed, results);
  assert.deepEqual(outcomes.map(o => o.result).sort(), ['kept', 'kept', 'removed']);
  assert.equal(outcomes.find(o => o.reason === 'unproven-identity-origin')?.unique, true);
});

test('cleanup and launch contend on one lease and a live owner keeps its group', async t => {
  const f = await fixture(t);
  const orphan = await f.sandbox('orphan-0000000b', f.owner(f.gone));
  await fs.writeFile(`${orphan}.lock`, JSON.stringify({ purpose: 'xr-build-dev-snapshot', version: 2, token: 't', pid: process.pid, started: '2020-01-01', phase: 'running', childPid: process.pid }));
  const [result] = await cleanupDevSandboxes({ root: f.managed, identityHome: f.home, store: { restrict } });
  assert.deepEqual([result.result, result.reason], ['kept', 'lease-protected']);
  assert.ok(await exists(path.join(orphan, 'workspace', 'projects', 'data.bin')));
  assert.ok(await exists(`${orphan}.lock`), 'another owner\'s lease is never removed');
});

test('managed orphan collection uses a generation receipt but protects a read-only source', async t => {
  const f = await fixture(t), source = path.join(f.base, 'source'), runtimes = path.join(f.base, 'runtimes'), owner = path.join(f.base, 'gone');
  await fs.mkdir(source); await fs.mkdir(runtimes); await fs.mkdir(owner);
  const root = path.join(f.managed, 'orphan-0000000a');
  const snapshot = await prepareDevSnapshot({ core: f.base, source, root, sourceUserRoot: runtimes, worktree: owner });
  await fs.rmdir(owner);
  const options = { root: f.managed, identityHome: f.home, store: { restrict } };
  assert.equal((await cleanupDevSandboxes({ ...options, protect: [snapshot.workspace] }))[0].reason, 'source-in-use');
  assert.ok(await exists(snapshot.workspace));
  assert.equal((await cleanupDevSandboxes(options))[0].result, 'removed');
  for (const file of [snapshot.root, snapshot.root + OWNER_SUFFIX, root + CURRENT_SUFFIX, root + '.lock']) assert.equal(await exists(file), false, file);
});

test('first generation leaves an unowned legacy backup lookalike intact', async t => {
  const f = await fixture(t), name = 'fresh-00000001', root = path.join(f.managed, name);
  const lookalike = await f.sandbox(`${name}.backup-1-0000aaaa`, null);
  const data = path.join(lookalike, 'workspace', 'projects', 'data.bin');
  const source = path.join(f.base, 'source'), runtimes = path.join(f.base, 'runtimes');
  await fs.mkdir(source); await fs.mkdir(runtimes);
  const lease = await acquireDevSnapshotLease(root);
  try {
    await prepareDevSnapshot({ core: f.base, source, root, sourceUserRoot: runtimes, worktree: f.base, invocation: 'first' });
    assert.equal(await exists(root), false, 'there is no legacy primary to pair with');
    const expired = await expireDevSnapshotBackups({ root, invocation: 'first', identityHome: f.home, store: { restrict } });
    assert.deepEqual(expired, []);
    assert.equal(await fs.readFile(data, 'utf8'), 'x'.repeat(100));
  } finally { await lease.release(); }
  const report = await wipeDevSandboxes({ root: f.managed, identityHome: f.home, store: { restrict } });
  assert.equal(report.groups[0].result, 'removed', 'the owned generation is still removable');
  assert.ok(report.unrelated.includes(path.basename(lookalike)));
  assert.equal(await fs.readFile(data, 'utf8'), 'x'.repeat(100));
});

test('legacy refresh carries the exact recorded backup but not a receiptless lookalike', async t => {
  const f = await fixture(t), name = 'migrate-00000002';
  const source = path.join(f.base, 'source'), runtimes = path.join(f.base, 'runtimes');
  await fs.mkdir(source); await fs.mkdir(runtimes);
  const recordedName = `${name}.backup-1-0000aaaa`;
  const root = await f.sandbox(name, f.owner(f.base, { source, sourceUserRoot: runtimes, backup: { name: recordedName, invocation: 'legacy' } }));
  const recorded = await f.sandbox(recordedName, null);
  const lookalike = await f.sandbox(`${name}.backup-2-0000bbbb`, null);
  const lease = await acquireDevSnapshotLease(root);
  try {
    const generation = await prepareDevSnapshot({ core: f.base, source, root, sourceUserRoot: runtimes, worktree: f.base, invocation: 'refresh', refresh: true });
    assert.equal(generation.backup, root);
    assert.ok(await exists(recorded + OWNER_SUFFIX), 'the old receipt pairing survives the selection switch');
    const expired = await expireDevSnapshotBackups({ root, invocation: 'refresh', identityHome: f.home, store: { restrict } });
    assert.deepEqual(expired.map(r => [r.name, r.result]), [[recordedName, 'removed']]);
    assert.equal(await exists(recorded), false);
    assert.ok(await exists(root), 'the previous current is retained');
    assert.equal(await fs.readFile(path.join(lookalike, 'workspace', 'projects', 'data.bin'), 'utf8'), 'x'.repeat(100));
  } finally { await lease.release(); }
});

test('one backup expires at next successful distinct start', async t => {
  const f = await fixture(t), source = path.join(f.base, 'source'), core = path.join(f.base, 'core'), runtimes = path.join(f.base, 'runtimes');
  await fs.mkdir(path.join(source, 'plugins'), { recursive: true }); await fs.mkdir(core); await fs.mkdir(runtimes);
  const custom = path.join(f.base, 'custom', 'my sandbox');
  await fs.mkdir(path.dirname(custom), { recursive: true });
  const options = { core, source, root: custom, sourceUserRoot: runtimes, worktree: core };
  const first = await prepareDevSnapshot({ ...options, invocation: 'first' });
  const receipt = JSON.parse(await fs.readFile(path.join(first.root, 'snapshot.json'), 'utf8'));
  assert.equal(receipt.worktree, await fs.realpath(core)); assert.equal(receipt.group, path.basename(custom));
  const second = await prepareDevSnapshot({ ...options, refresh: true, invocation: 'second', identityHome: f.home });
  assert.equal(second.backup, first.root);
  const third = await prepareDevSnapshot({ ...options, refresh: true, invocation: 'third', identityHome: f.home });
  const group = await inspectDevSandboxGroup(custom);
  assert.deepEqual(new Set(group!.backups.map(b => path.join(path.dirname(custom), b.name))), new Set([first.root, second.root]), 'physical cleanup waits until readiness');
  assert.deepEqual(group!.selection?.backup, { name: path.basename(second.root), invocation: 'third' }, 'only the prior current is the designated recovery copy');
  // The creating invocation keeps its backup and removes older leftovers; a failed or not-yet-ready start keeps it too.
  assert.deepEqual((await expireDevSnapshotBackups({ root: custom, invocation: 'third', identityHome: f.home, store: { restrict } })).map(r => [r.name, r.result]), [[path.basename(first.root), 'removed']]);
  assert.ok(await exists(second.root));
  assert.deepEqual(backupRetentionDecision({ backups: ['b'], invocation: 'fourth', ready: false }).expire, []);
  const expired = await expireDevSnapshotBackups({ root: custom, invocation: 'fourth', identityHome: f.home, store: { restrict } });
  assert.deepEqual(expired.map(r => r.result), ['removed']);
  assert.equal(await exists(third.backup!), false);
  assert.equal(readSnapshotSelection(custom)?.backup, undefined, 'bookkeeping follows removal');
  // Receipted legacy backups normalize at the next ready start; an unrelated sibling is untouched.
  for (const suffix of ['.backup-1-0000aaaa', '.backup-2-0000bbbb']) {
    const dir = custom + suffix;
    await fs.mkdir(dir);
    await fs.writeFile(path.join(dir, 'snapshot.json'), JSON.stringify(f.owner(core)));
  }
  await fs.writeFile(path.join(path.dirname(custom), 'my sandbox-other'), 'unrelated');
  const normalized = await expireDevSnapshotBackups({ root: custom, invocation: 'fifth', identityHome: f.home, store: { restrict } });
  assert.equal(normalized.length, 2);
  assert.deepEqual((await fs.readdir(path.dirname(custom))).sort(), ['my sandbox-other', path.basename(custom + CURRENT_SUFFIX), path.basename(third.root), path.basename(third.root + OWNER_SUFFIX)].sort());
  // A different owning checkout is refused, never adopted.
  await assert.rejects(prepareDevSnapshot({ ...options, worktree: f.base }), /owned by another checkout/);
});

test('locked old generations never block refresh; cleanup reports and retries partial removal', async t => {
  const f = await fixture(t), source = path.join(f.base, 'source'), runtimes = path.join(f.base, 'runtimes');
  await fs.mkdir(source); await fs.mkdir(runtimes);
  const root = path.join(f.managed, 'held-0000000a'), options = { core: f.base, source, root, sourceUserRoot: runtimes, worktree: f.base };
  const first = await prepareDevSnapshot({ ...options, invocation: 'first' });
  const rmdir = fs.rmdir.bind(fs), locked = first.root;
  let held = true, failures = 0;
  t.mock.method(fs, 'rmdir', async (file: string) => {
    if (held && (file === locked || file === path.toNamespacedPath(locked))) {
      failures++;
      throw Object.assign(Error('simulated held directory'), { code: 'EPERM' });
    }
    return rmdir(file);
  });
  const second = await prepareDevSnapshot({ ...options, refresh: true, invocation: 'second' });
  const third = await prepareDevSnapshot({ ...options, refresh: true, invocation: 'third' });
  assert.equal(failures, 0, 'refresh does not try to remove older copies on the startup path');
  const oldLegacy = await f.sandbox('held-0000000a.backup-1-0000aaaa', f.owner(f.present));
  const lines: string[] = [], lease = await acquireDevSnapshotLease(root);
  try {
    const run = (invocation: string) => expireDevSnapshotBackups({ root, invocation, identityHome: f.home, store: { restrict }, log: line => lines.push(line) });
    const expired = await run('third');
    assert.deepEqual(Object.fromEntries(expired.map(r => [r.name, r.result])), { [path.basename(locked)]: 'failed', [path.basename(oldLegacy)]: 'removed' });
    assert.ok(lines.some(line => line.includes(locked) && line.includes('simulated held directory')));
    assert.ok(failures > 0);
    assert.ok(await exists(locked)); assert.ok(await exists(locked + OWNER_SUFFIX));
    assert.equal(await exists(path.join(locked, 'snapshot.json')), false, 'the sidecar preserves recognition through partial removal');
    assert.ok(await exists(second.root), 'the active recovery copy remains');
    assert.equal(readSnapshotSelection(root)?.current, path.basename(third.root));
    held = false;
    assert.deepEqual(new Set((await run('fourth')).map(r => r.name)), new Set([path.basename(locked), path.basename(second.root)]));
    assert.equal(await exists(locked), false); assert.equal(await exists(locked + OWNER_SUFFIX), false);
    assert.equal(readSnapshotSelection(root)?.backup, undefined);
  } finally { await lease.release(); }
});

test('explicit wipe leases mixed layouts and leaves unowned generation lookalikes untouched', async t => {
  const f = await fixture(t), name = 'mixed-00000001';
  const legacy = await f.sandbox(name, f.owner(f.present));
  const old = await f.sandbox(`${name}.backup-1-0000aaaa`, f.owner(f.present));
  const source = path.join(f.base, 'source'), runtimes = path.join(f.base, 'runtimes');
  await fs.mkdir(source); await fs.mkdir(runtimes);
  const options = { core: f.base, source, root: legacy, sourceUserRoot: runtimes, worktree: f.base };
  const receiptFile = path.join(legacy, 'snapshot.json');
  await fs.writeFile(receiptFile, JSON.stringify(f.owner(f.present, { source, sourceUserRoot: runtimes })));
  const generation = await prepareDevSnapshot({ ...options, refresh: true });
  const interrupted = await f.sandbox(`${name}.g-00000000-0000-4000-8000-000000000001`, null);
  await recordSnapshotMember(legacy, path.basename(interrupted), f.present);
  const unrelated = await f.sandbox(`${name}.g-00000000-0000-4000-8000-000000000002`, null);
  const lease = await acquireDevSnapshotLease(legacy);
  const wipe = () => wipeDevSandboxes({ root: f.managed, identityHome: f.home, store: { restrict } });
  try {
    const report = await wipe();
    assert.equal(report.refused, true);
    assert.ok(await exists(old)); assert.ok(await exists(generation.root));
  } finally { await lease.release(); }
  const report = await wipe();
  assert.equal(report.groups[0].result, 'removed');
  assert.ok(report.unrelated.includes(path.basename(unrelated)));
  for (const file of [legacy, old, generation.root, generation.root + OWNER_SUFFIX, legacy + CURRENT_SUFFIX, interrupted, interrupted + OWNER_SUFFIX]) assert.equal(await exists(file), false, file);
  assert.ok(await exists(unrelated));
});

test('clean command lists sizes then refuses or skips locked groups', async t => {
  const f = await fixture(t), out: string[] = [];
  const env = { XRB_HOME: f.home }, run = (...args: string[]) => cleanDevelopmentSandboxes(args, { env, home: f.base, out: line => out.push(line), probe: pid => pid === process.pid ? 'live' : 'absent' });
  assert.equal(await run('--bogus'), 2);
  assert.equal(await run('--skip-locked', '--skip-locked'), 2);
  assert.equal(await run(`--root=${path.join(f.base, 'missing', '.xrbuild-dev')}`), 0);
  assert.match(out.at(-1)!, /Nothing to remove/);
  await assert.rejects(fs.access(path.join(f.base, 'missing')), 'a missing root is not created');
  assert.equal(await run(`--root=${f.base}`), 2, 'a root that is not a managed sandbox root is refused');
  assert.match(out.at(-1)!, /Not a managed development sandbox root.*Nothing was removed/);
  const busy = await f.sandbox('busy-0000000a', f.owner(f.present));
  await fs.writeFile(`${busy}.lock`, JSON.stringify({ purpose: 'xr-build-dev-snapshot', version: 2, token: 't', pid: process.pid, started: '2020-01-01', phase: 'preparing' }));
  const ownerless = await f.sandbox('ownerless-0000000b', { version: 1, signingFileIsolation: 1 });
  await f.sandbox('ownerless-0000000b.backup-1-0000aaaa', null);
  const lookalike = await f.sandbox('myproject-deadbeef', null);
  await fs.writeFile(path.join(lookalike, 'user-data.txt'), 'not a sandbox');
  out.length = 0;
  assert.equal(await run(), 1, 'default mode refuses when any group is in use');
  assert.ok(out.some(line => line.includes('ownerless-0000000b') && /\d+ B/.test(line)), 'sizes are listed before deletion');
  assert.ok(out.some(line => /No sandbox was removed/.test(line)));
  assert.ok(!out.some(line => /Nothing was removed/.test(line)), 'a sandbox refusal does not claim that nothing at all was removed');
  assert.ok(await exists(ownerless) && await exists(busy));
  out.length = 0;
  assert.equal(await run('--skip-locked', '--include-identity'), 1, 'a requested identity reset is not performed while a group is in use');
  assert.equal(await exists(ownerless), false); assert.equal(await exists(`${ownerless}.backup-1-0000aaaa`), false);
  assert.ok(await exists(path.join(busy, 'workspace', 'projects', 'data.bin')));
  assert.equal(await fs.readFile(path.join(lookalike, 'user-data.txt'), 'utf8'), 'not a sandbox', 'a name-shaped folder without a receipt is never wiped');
  assert.ok(out.some(line => line.includes('not a recognized sandbox') && line.includes('myproject-deadbeef')));
  const removed = 200 + JSON.stringify({ version: 1, signingFileIsolation: 1 }).length;
  assert.ok(out.some(line => line.startsWith(`Removed: ${removed} B of logical file data`)), 'only actually removed bytes are reported');
  assert.ok(out.some(line => /identity was NOT removed \(reset-not-performed/.test(line)));
  const ledger = await readCleanupLedger(path.join(f.home, '.xrb', 'maintenance', 'cleanup-pending-v1.json'));
  assert.ok(ledger.items.some(item => item.state === 'removed' && item.path.endsWith('ownerless-0000000b')));
  assert.equal(await fs.readFile(f.outside, 'utf8'), 'outside sentinel');
});

test('launcher cleanup starts only after its own child is ready', async t => {
  const f = await fixture(t), workspace = path.join(f.base, 'ws');
  const answers = [{ app: 'other', pid: 7, workspace }, { app: 'xrb-control-panel', pid: 8, workspace }, { app: 'xrb-control-panel', pid: 7, workspace: f.base }, { app: 'xrb-control-panel', pid: 7, workspace }];
  let calls = 0;
  const fetchImpl = (async () => ({ ok: true, json: async () => answers[Math.min(calls++, answers.length - 1)] })) as unknown as typeof fetch;
  assert.equal(await waitForDevelopmentReady({ port: 1, pid: 7, workspace, fetchImpl, intervalMs: 1 }), true);
  assert.equal(calls, 4, 'wrong app, PID or workspace never signals readiness');
  const gone = new AbortController(); setTimeout(() => gone.abort(), 20);
  const never = (async () => { throw new Error('refused'); }) as unknown as typeof fetch;
  assert.equal(await waitForDevelopmentReady({ port: 1, pid: 7, workspace, fetchImpl: never, intervalMs: 5, signal: gone.signal }), false);
  // The pass records outcomes and never rejects, even when the managed root is unusable.
  const current = await f.sandbox('current-0000000a', f.owner(f.present));
  await f.sandbox('current-0000000a.backup-1-0000aaaa', null);
  await f.sandbox('orphan-0000000b', f.owner(f.gone));
  const ledger = path.join(f.base, 'state', 'cleanup-pending-v1.json'), lines: string[] = [];
  await scheduleDevelopmentCleanup({ root: current, managedRoot: f.managed, invocation: 'now', identityHome: f.home, ledger, log: line => lines.push(line) });
  assert.equal(await exists(`${current}.backup-1-0000aaaa`), false);
  assert.equal(await exists(path.join(f.managed, 'orphan-0000000b')), false);
  assert.ok(await exists(path.join(current, 'workspace')));
  assert.equal((await readCleanupLedger(ledger)).items.filter(item => item.state === 'removed').length, 2);
  const file = path.join(f.base, 'not-a-folder'); await fs.writeFile(file, '');
  await scheduleDevelopmentCleanup({ root: current, managedRoot: file, invocation: 'now', identityHome: f.home, ledger, log: line => lines.push(line) });
  assert.ok(lines.some(line => /sandbox cleanup failed/.test(line)));
  const aborted = new AbortController(); aborted.abort();
  await scheduleDevelopmentCleanup({ root: current, managedRoot: f.managed, invocation: 'now', identityHome: f.home, ledger, signal: aborted.signal });
});

test('wipe reports partial failures exactly and continues independent groups', async t => {
  const f = await fixture(t), out: string[] = [];
  const blocked = await f.sandbox('protected-0000000a', { version: 1 });
  await fs.mkdir(path.join(blocked, 'workspace', '.git'));
  await f.sandbox('idle-0000000b', { version: 1 });
  await fs.writeFile(path.join(f.managed, 'unrelated.txt'), 'keep');
  const code = await cleanDevelopmentSandboxes([`--root=${f.managed}`], { env: { XRB_HOME: f.home }, out: line => out.push(line), probe: () => 'absent' });
  assert.equal(code, 1);
  assert.ok(out.some(line => line.includes('protected-0000000a') && /failed \(owned-removal-failed\)/.test(line)));
  assert.ok(out.some(line => /protected Git\/KEEP data/.test(line)), 'the exact failing path and reason are printed');
  const receipt = JSON.stringify({ version: 1 }).length;
  assert.ok(out.some(line => line.startsWith(`Removed: ${100 + receipt} B`)), 'only the independent group\'s removed bytes count');
  assert.equal(await exists(path.join(f.managed, 'idle-0000000b')), false);
  assert.ok(await exists(path.join(blocked, 'workspace', 'projects', 'data.bin')), 'a failed preflight removes nothing from that group');
  assert.equal(await fs.readFile(path.join(f.managed, 'unrelated.txt'), 'utf8'), 'keep');
});

test('an identity reset that removes no store never skips preservation', async t => {
  const f = await fixture(t);
  await f.sandbox('keys-0000000a', f.owner(f.gone), { 'com.example.dev': 'only-copy' });
  const report = await wipeDevSandboxes({ root: f.managed, identityHome: f.home, includeIdentity: true, store: { restrict }, probe: () => 'absent', log: () => {} });
  assert.deepEqual([report.identity.removed, report.identity.reason], [false, 'no-identity-store']);
  assert.equal(report.groups[0].result, 'removed');
  const index = await readDevelopmentIdentityIndex(developmentIdentityRoot(f.home));
  const [ref] = Object.keys(index.entries);
  assert.equal(await fs.readFile(path.join(developmentIdentityRoot(f.home), 'entries', ref, 'android.keystore'), 'utf8'), 'only-copy', 'the never-migrated key was preserved before deletion');
});

test('clean command also removes idle marked test runs and names what it leaves', async t => {
  const f = await fixture(t), out: string[] = [], scratch = path.join(f.base, 'scratch');
  const marked = async (name: string, extra: object | null) => {
    const dir = path.join(scratch, name); await fs.mkdir(dir, { recursive: true }); await fs.writeFile(path.join(dir, 'out.bin'), 'x'.repeat(50));
    if (extra) await fs.writeFile(path.join(dir, '.xrb-run.json'), JSON.stringify({ purpose: 'xr-build-test-run', version: 1, repo: REPO, user: (await import('node:os')).userInfo().username, pid: 999999, token: name, ...extra }));
    return dir;
  };
  const idle = await marked('r-idle02', {}), unmarked = await marked('r-plain2', null), live = await marked('r-live02', { pid: process.pid });
  await fs.writeFile(path.join(scratch, 'task.json'), 'workflow marker');
  const code = await cleanDevelopmentSandboxes([`--root=${f.managed}`, `--scratch-root=${scratch}`], { env: { XRB_HOME: f.home }, out: line => out.push(line), probe: () => 'absent', scratchOptions: { mayRun: pid => pid === process.pid, recentMs: 0 } });
  assert.equal(code, 0, out.join('\n'));
  assert.equal(await exists(idle), false);
  for (const kept of [unmarked, live, path.join(scratch, 'task.json')]) assert.ok(await exists(kept), kept);
  assert.ok(out.some(line => line.startsWith(`Test runs under ${scratch}`)));
  assert.ok(out.some(line => line.includes(idle) && /\d+ B/.test(line)), 'the run and its size are listed');
  assert.ok(out.some(line => line.includes(unmarked) && /no valid run marker/.test(line)));
  assert.ok(out.some(line => line.includes(live) && /in use/.test(line)));
  assert.ok(out.some(line => /^Removed test runs: \d+ B/.test(line)));
  const bad: string[] = [];
  assert.equal(await cleanDevelopmentSandboxes([`--root=${f.managed}`, '--scratch-root=relative'], { env: { XRB_HOME: f.home }, out: line => bad.push(line) }), 2);
  assert.match(bad.join('\n'), /Nothing was removed/);
});

test('an obsolete lone lease is wiped and a damaged sandbox is named, never guessed away', async t => {
  const f = await fixture(t), logs: string[] = [];
  const lease = (pid: number) => JSON.stringify({ purpose: 'xr-build-dev-snapshot', version: 2, token: `t${pid}`, pid, started: '2020-01-01', phase: 'preparing' });
  await fs.writeFile(path.join(f.managed, 'stale-0000000a.lock'), lease(999999));
  await fs.writeFile(path.join(f.managed, 'live-0000000b.lock'), lease(process.pid));
  await fs.writeFile(path.join(f.managed, 'foreign-0000000c.lock'), 'someone else');
  const damaged = await f.sandbox('damaged-0000000d', null);
  await fs.writeFile(path.join(damaged, 'snapshot.json'), '{broken');
  const probe = (pid: number) => pid === process.pid ? 'live' as const : 'absent' as const;
  // Startup collection keeps all of them; the damaged sandbox gets one named line, lone leases none.
  await cleanupDevSandboxes({ root: f.managed, identityHome: f.home, probe, log: line => logs.push(line) });
  const named = logs.filter(line => line.includes('damaged-0000000d'));
  assert.equal(named.length, 1); assert.match(named[0], /could not be verified \(malformed-receipt\).*kept/);
  assert.ok(await exists(path.join(f.managed, 'stale-0000000a.lock')), 'automatic collection never removes a lone lease');
  // The explicit wipe removes the stale lone lease, keeps the live one (with --skip-locked) and names the rest.
  const out: string[] = [];
  const code = await cleanDevelopmentSandboxes([`--root=${f.managed}`, '--skip-locked'], { env: { XRB_HOME: f.home }, out: line => out.push(line), probe });
  assert.equal(code, 0, out.join('\n'));
  assert.equal(await exists(path.join(f.managed, 'stale-0000000a.lock')), false);
  for (const kept of ['live-0000000b.lock', 'foreign-0000000c.lock', 'damaged-0000000d']) assert.ok(await exists(path.join(f.managed, kept)), kept);
  assert.ok(out.some(line => line.includes('damaged-0000000d') && /malformed-receipt; check it and remove it by hand/.test(line)));
  assert.ok(out.some(line => line.includes('foreign-0000000c.lock') && /not a recognized sandbox/.test(line)));
});

test('clean command migrates legacy system-temp test folders once, from the captured temp folder only', async t => {
  const f = await fixture(t), out: string[] = [], temp = path.join(f.base, 'system-temp');
  const legacy = path.join(temp, 'panel-layout-Ab12cd'), foreign = path.join(temp, 'panel-layout-notes'), git = path.join(temp, 'worktree-Zz9988');
  for (const dir of [legacy, foreign, git]) { await fs.mkdir(dir, { recursive: true }); await fs.writeFile(path.join(dir, 'a.txt'), 'x'.repeat(10)); }
  await fs.mkdir(path.join(git, '.git'));
  const old = new Date(Date.now() - 3600_000);
  for (const dir of [legacy, foreign, git]) { await fs.utimes(path.join(dir, 'a.txt'), old, old); await fs.utimes(dir, old, old); }
  await fs.utimes(path.join(git, '.git'), old, old); await fs.utimes(git, old, old);
  const env = { XRB_HOME: f.home, TEMP: temp, TMPDIR: temp };
  assert.equal(await cleanDevelopmentSandboxes([`--root=${f.managed}`], { env, out: line => out.push(line), probe: () => 'absent' }), 0, out.join('\n'));
  assert.equal(await exists(legacy), false);
  assert.ok(await exists(foreign), 'a name without the exact generated suffix is not ours');
  assert.ok(await exists(git) && out.some(line => line.includes(git) && /Git repository/.test(line)));
  assert.ok(out.some(line => /One-time migration recorded in/.test(line)));
  // With no sandbox result to record, nothing creates the cleanup ledger's private folder; the receipt goes elsewhere.
  assert.deepEqual(await fs.readdir(path.join(f.home, '.xrb')), ['state']);
  // Inside a test run TEMP is the run, so the migration is not attempted at all.
  const inside: string[] = [];
  await cleanDevelopmentSandboxes([`--root=${f.managed}`], { env: { ...env, XRB_HOME: path.join(f.base, 'other-home'), XRB_TEST_RUN: 'token' }, out: line => inside.push(line), probe: () => 'absent' });
  assert.ok(!inside.some(line => /Legacy test folders/.test(line)));
});
