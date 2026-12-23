import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { LEGACY_PREFIXES, LEGACY_RECEIPT, RECEIPT, legacyPrefix, legacyTempCandidates, migrateLegacyTestTemps } from '../legacy-temp.mjs';
import { onTeardown, temporaryDirectory } from '../temp.mjs';

const exists = file => fs.lstat(file).then(() => true, () => false);
const old = new Date(Date.now() - 2 * 3600_000);
/** Sets every entry below (and including) `dir` to an old time, deepest first, so it reads as quiescent. */
async function age(dir) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) if (entry.isDirectory()) await age(path.join(dir, entry.name)); else if (entry.isFile()) await fs.utimes(path.join(dir, entry.name), old, old);
  await fs.utimes(dir, old, old);
}
async function fixture(root, name, files = { 'out.bin': 'x'.repeat(64) }, { quiet = true } = {}) {
  const dir = path.join(root, name);
  for (const [file, text] of Object.entries(files)) { await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true }); await fs.writeFile(path.join(dir, file), text); }
  await fs.mkdir(dir, { recursive: true });
  if (quiet) await age(dir);
  return dir;
}

test('legacy temp migration removes only exact source-proven fixtures once', async t => {
  const outside = await temporaryDirectory(t, { prefix: 'outside' }), temp = await temporaryDirectory(t, { prefix: 'systemp' }), home = await temporaryDirectory(t, { prefix: 'home' });
  await fs.writeFile(path.join(outside, 'sentinel'), 'outside');
  const host = await fixture(temp, 'panel-host-abc123');
  const finalize = await fixture(temp, 'finalize-Ab12cd', { 'openspec/config.yaml': 'schema: spec-driven\n', 'openspec/specs/demo/spec.md': '# demo\n\nA demo capability that the finalization test archives a change into.\n', '.git/HEAD': 'ref: refs/heads/main\n' });
  const near = [await fixture(temp, 'panel-host-abc12'), await fixture(temp, 'panel-hostxabc123'), await fixture(temp, 'xrb-unknown-abc123'), await fixture(temp, 'panel-host-abc1234'), await fixture(temp, 'my-panel-host-abc123')];
  const git = await fixture(temp, 'worktree-git123', { '.git/HEAD': 'ref', 'file.txt': 'user work?' });
  const fakeFinalize = await fixture(temp, 'finalize-zz9999', { '.git/HEAD': 'ref', 'notes.txt': 'not the fixture' });
  const keep = await fixture(temp, 'panel-layout-keep01', { 'KEEP': '', 'a.txt': 'a' });
  const secret = await fixture(temp, 'panel-store-priv01', { 'signing/android.keystore': 'k' });
  const linked = await fixture(temp, 'panel-out-link01');
  await fs.symlink(outside, path.join(linked, 'escape'), 'junction');
  onTeardown(t, () => fs.unlink(path.join(linked, 'escape')).catch(() => {}));
  await age(linked);
  const recent = await fixture(temp, 'panel-empty-recnt1', { 'a.txt': 'fresh' }, { quiet: false });

  assert.equal(legacyPrefix('panel-hostbuild-ws-Ab3dE9'), 'panel-hostbuild-ws-', 'the longest literal prefix wins');
  assert.equal(legacyPrefix('panel-host-abc12'), null); assert.equal(legacyPrefix('xrb-abc123'), null, 'no broad xrb star');
  assert.ok(LEGACY_PREFIXES.every(prefix => prefix.endsWith('-') && !/[*?]/.test(prefix)));

  const listed = await legacyTempCandidates(temp);
  assert.deepEqual(listed.candidates.map(c => c.name).sort(), ['finalize-Ab12cd', 'panel-host-abc123']);
  const reasons = Object.fromEntries(listed.refused.map(r => [r.name, r.reason]));
  assert.match(reasons['worktree-git123'], /Git repository/); assert.match(reasons['finalize-zz9999'], /finalize fixture signature/);
  assert.match(reasons['panel-layout-keep01'], /KEEP/); assert.match(reasons['panel-store-priv01'], /private/);
  assert.match(reasons['panel-out-link01'], /link/); assert.match(reasons['panel-empty-recnt1'], /recently/);
  for (const name of near.map(dir => path.basename(dir))) assert.ok(!(name in reasons) && !listed.candidates.some(c => c.name === name), `${name} is not ours and is not even listed`);

  // While a repository test runs nothing is touched.
  assert.equal((await migrateLegacyTestTemps({ tempRoot: temp, home, testsActive: async () => true })).status, 'refused');
  assert.ok(await exists(host));

  // A recently written candidate keeps the pass partial: removed rows go, no receipt is written.
  const first = await migrateLegacyTestTemps({ tempRoot: temp, home });
  assert.equal(first.status, 'partial');
  assert.deepEqual(first.removed.map(r => r.name).sort(), ['finalize-Ab12cd', 'panel-host-abc123']);
  assert.ok(first.removedBytes >= 64, 'only bytes actually removed are counted');
  assert.equal(await exists(path.join(home, RECEIPT)), false);
  for (const kept of [...near, git, fakeFinalize, keep, secret, linked, recent, path.join(outside, 'sentinel')]) assert.ok(await exists(kept), kept);
  assert.equal(await exists(host), false); assert.equal(await exists(finalize), false);

  // Once it is quiet, the retry completes and records a checked receipt; later calls are no-ops.
  await age(recent);
  const second = await migrateLegacyTestTemps({ tempRoot: temp, home });
  assert.equal(second.status, 'complete'); assert.deepEqual(second.removed.map(r => r.name), ['panel-empty-recnt1']);
  const receipt = JSON.parse(await fs.readFile(path.join(home, RECEIPT), 'utf8'));
  assert.equal(receipt.status, 'complete'); assert.ok(receipt.left.some(r => r.name === 'worktree-git123'), 'what was left, and why, is recorded');
  assert.deepEqual(await fs.readdir(path.join(home, '.xrb')), ['state'], 'the private cleanup ledger folder is left for the ledger to create');
  const replanted = await fixture(temp, 'panel-host-zzz999');
  assert.equal((await migrateLegacyTestTemps({ tempRoot: temp, home })).status, 'already-complete');
  assert.ok(await exists(replanted), 'the one-time migration is not a recurring sweep');
  await assert.rejects(migrateLegacyTestTemps({ tempRoot: temp }), /selected XR Build home/);
});

test('a pass recorded where earlier versions kept the receipt is not repeated', async t => {
  const temp = await temporaryDirectory(t, { prefix: 'systemp' }), home = await temporaryDirectory(t, { prefix: 'home' });
  await fs.mkdir(path.dirname(path.join(home, LEGACY_RECEIPT)), { recursive: true });
  await fs.writeFile(path.join(home, LEGACY_RECEIPT), JSON.stringify({ purpose: 'xr-build-test-temp-migration', version: 1, status: 'complete', completed: '2026-12-01T00:00:00.000Z' }));
  const fixtureLeft = await fixture(temp, 'panel-host-abc123');
  const result = await migrateLegacyTestTemps({ tempRoot: temp, home });
  assert.equal(result.status, 'already-complete');
  assert.equal(result.receipt, path.join(home, LEGACY_RECEIPT));
  assert.ok(await exists(fixtureLeft));
  assert.equal(await exists(path.join(home, RECEIPT)), false);
});
