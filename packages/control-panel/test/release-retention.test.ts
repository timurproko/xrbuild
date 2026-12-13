import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { readCleanupLedger } from '../src/cleanup-pending.ts';
import { LOCAL_RELEASE_OWNER, recordReleaseRetention, releaseRetentionOutcomes } from '../src/release-retention.ts';

test('local release retention results reach the cleanup ledger', async t => {
  const state = await temporaryDirectory(t, { prefix: 'retention' }), root = path.join(state, 'local'), ledger = path.join(state, 'home', '.xrb', 'maintenance', 'cleanup-pending-v1.json');
  const row = (release: string, result: string, reason: string, extra = {}) => ({ item: `publisher-webxr:local-release:pub/${release}`, boundary: root, path: path.join(root, 'releases', 'pub', release), result, reason, ...extra });
  const report = { retention: { keep: 3, outcomes: [
    row('r1', 'kept', 'live'), row('r2', 'kept', 'newest-three'), row('r3', 'removed', 'outside-newest-three'),
    row('r4', 'kept', 'active-reader', { pending: true }), row('r5', 'failed', 'digest-mismatch', { error: 'Retained release bytes do not match' }),
    row('r6', 'kept', 'uncatalogued-preserved'), { item: 'malformed', result: 'failed' },
  ] } };
  const outcomes = releaseRetentionOutcomes(report);
  // The bounded retained set itself is policy, not pending cleanup; malformed rows are dropped.
  assert.deepEqual(outcomes.map(o => [path.basename(o.path), o.result, o.reason]), [['r3', 'removed', 'outside-newest-three'], ['r4', 'kept', 'active-reader'], ['r5', 'failed', 'digest-mismatch'], ['r6', 'kept', 'uncatalogued-preserved']]);
  assert.ok(outcomes.every(o => o.owner === LOCAL_RELEASE_OWNER && o.bytes === null), 'release sizes are unknown, never 0');
  assert.equal(outcomes.find(o => o.reason === 'digest-mismatch')!.unique, true, 'tampered bytes are never aged away');
  assert.equal(outcomes.find(o => o.reason === 'uncatalogued-preserved')!.unique, true);
  assert.deepEqual(releaseRetentionOutcomes({ url: 'x' }), [], 'a provider without retention reports nothing');

  const lines: string[] = [];
  await recordReleaseRetention(ledger, report, line => lines.push(line));
  const items = (await readCleanupLedger(ledger)).items;
  assert.deepEqual(items.filter(i => i.state !== 'removed').map(i => [path.basename(i.path), i.state]).sort(), [['r4', 'kept'], ['r5', 'failed'], ['r6', 'kept']]);
  assert.equal(lines.length, 3, 'each kept or failed release is named in the job log');

  // A ledger that cannot be written is logged, never thrown into the committed publish.
  const blocked = path.join(state, 'file');
  await (await import('node:fs/promises')).writeFile(blocked, 'not a folder');
  const warned: string[] = [];
  await recordReleaseRetention(path.join(blocked, 'ledger.json'), report, line => warned.push(line));
  assert.ok(warned.some(line => /WARNING: could not record release retention results/.test(line)));
});

test('a pending local release retry confirms absence and never deletes', async t => {
  const { localReleaseRetry } = await import('../src/release-retention.ts');
  const fs = await import('node:fs/promises');
  const root = await temporaryDirectory(t, { prefix: 'retry' }), present = path.join(root, 'releases', 'pub', 'r5');
  await fs.mkdir(present, { recursive: true }); await fs.writeFile(path.join(present, 'index.html'), 'x');
  const record = (file: string, unique = false) => ({ id: 'i', owner: LOCAL_RELEASE_OWNER, boundary: root, path: file, identity: 'x', state: 'failed' as const, reason: 'digest-mismatch', bytes: null, partial: false, protectedCurrent: false, unique, firstSeen: '', lastAttempt: '', attempts: 1 });
  const retry = localReleaseRetry();
  assert.deepEqual(await retry(record(present, true), { thresholdReached: true }), { result: 'kept', reason: 'digest-mismatch', bytes: null, unique: true });
  assert.equal((await retry(record(present), { thresholdReached: false })).reason, 'awaiting-local-publisher-retention');
  assert.ok(await fs.stat(path.join(present, 'index.html')), 'the retry never deletes release bytes');
  assert.deepEqual(await retry(record(path.join(root, 'releases', 'pub', 'gone')), { thresholdReached: false }), { result: 'removed', reason: 'verified-absent', bytes: 0 });
});
