import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { cleanupLedgerFile, recordCleanupOutcomes, type PendingCleanupSummary } from '../src/cleanup-pending.ts';
import { REPO } from '../src/env.ts';

const cli = createRequire(import.meta.url).resolve('@xr-build/dev-panel/cleanup-pending');
async function fixture(t: TestContext) {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const base = await fs.mkdtemp(path.join(scratch, 'pending-cli-'));
  t.after(() => fs.rm(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const home = path.join(base, 'home'), boundary = path.join(base, 'owned');
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, `--home=${home}`, ...args], { encoding: 'utf8', env: { ...process.env, XRB_HOME: path.join(base, 'not-this-home') } });
  return { base, home, boundary, run };
}

test('cleanup:pending prints rows and the version 1 JSON projection read-only', async t => {
  const f = await fixture(t);
  let result = f.run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), 'No cleanup is pending.');
  const [kept] = await recordCleanupOutcomes(cleanupLedgerFile(f.home), [
    { owner: 'dev-sandbox', boundary: f.boundary, path: path.join(f.boundary, 'xrbuild-0123abcd'), identity: 'a', result: 'kept', reason: 'live-owner', bytes: null },
    { owner: 'dev-sandbox', boundary: f.boundary, path: path.join(f.boundary, 'xrbuild-89abcdef'), identity: 'b', result: 'failed', reason: 'held-file', error: 'EBUSY: busy', bytes: 2048 },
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
  for (const bad of [['--item'], ['--json', '--json'], ['--force']]) {
    result = f.run(...bad);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /Invalid or duplicate|Duplicate/);
  }
  result = f.run('--item=ffffffffffff');
  assert.match(result.stderr, /No pending cleanup item/);
});
