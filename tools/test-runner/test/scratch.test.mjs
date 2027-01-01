import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { assertScratchPathBudget, fallbackScratchParent, readRunMarker, recordRunProcess, repository, RUN_MARKER, RUN_PURPOSE, scratchParent, validateScratchParent, withScratchRun } from '../scratch.mjs';
import { temporaryDirectory } from '../temp.mjs';

// Fixture parents come from the one temp helper itself, below the run that executes these tests.
const scope = t => t;
test('scratch defaults explicit workflow then one fallback', async t => {
  assert.deepEqual(scratchParent({ env: { XRB_TEST_ROOT: 'C:\\e', DELIVERY_SCRATCH: 'C:\\w' } }), { parent: 'C:\\e', source: 'explicit' });
  assert.deepEqual(scratchParent({ env: { DELIVERY_SCRATCH: 'C:\\w' } }), { parent: 'C:\\w', source: 'workflow' });
  assert.equal(fallbackScratchParent({ env: { ProgramData: 'C:\\ProgramData' }, platform: 'win32' }), 'C:\\ProgramData\\XRBuild\\s');
  assert.equal(fallbackScratchParent({ env: {}, platform: 'win32' }).length, 24);
  assert.equal(fallbackScratchParent({ env: { XDG_CACHE_HOME: '/c' }, platform: 'linux' }), '/c/xrbuild/s');
  // 48 + "/r-<6>" + "/" + 196 = 254: the workflow contract, and one more character refuses with guidance.
  assert.equal(assertScratchPathBudget('C:/' + 'a'.repeat(45)), 254);
  assert.throws(() => assertScratchPathBudget('C:/' + 'a'.repeat(46)), /at most 48 characters/);
  const base = await temporaryDirectory(scope(t), { prefix: 'scr' }), tail = 0;
  await assert.rejects(validateScratchParent({ parent: 'relative', source: 'explicit' }), /absolute/);
  await assert.rejects(validateScratchParent({ parent: path.parse(base).root, source: 'explicit' }), /volume root/);
  await assert.rejects(validateScratchParent({ parent: path.join(repository, 'packages'), source: 'explicit' }, { tail }), /overlap/);
  await assert.rejects(validateScratchParent({ parent: path.join(base, 'missing'), source: 'workflow' }, { tail }), /DELIVERY_SCRATCH is not accessible/);
  await assert.rejects(fs.access(path.join(base, 'missing')), 'workflow scratch is never created here');
  await fs.mkdir(path.join(base, 'target'));
  await fs.symlink(path.join(base, 'target'), path.join(base, 'alias'), 'junction');
  await assert.rejects(validateScratchParent({ parent: path.join(base, 'alias'), source: 'explicit' }, { tail }), /plain folder|alias/);
  assert.equal(await validateScratchParent({ parent: path.join(base, 'made'), source: 'explicit' }, { tail }), path.join(base, 'made'));
  // Nested invocations reuse the checked run; they never add another level.
  await withScratchRun(async outer => {
    assert.match(path.basename(outer.run), /^r-[a-z0-9]{6}$/);
    assert.equal(outer.env.APP_TEST_ROOT, outer.run); assert.equal(outer.env.TEMP, outer.run); assert.equal(outer.env.TMPDIR, outer.run);
    assert.equal((await readRunMarker(outer.run)).token, outer.token);
    await withScratchRun(inner => { assert.equal(inner.nested, true); assert.equal(inner.run, outer.run); }, { env: outer.env, tail });
  }, { env: { XRB_TEST_ROOT: base }, tail, log: () => {} });
  assert.equal(process.env.TEMP === base, false, 'the parent process temp settings are unchanged');
});

test('a run records its test process while another process reads its marker', async t => {
  // Intent: Windows refuses to replace an open file, and parallel package runs read each other's markers while sweeping.
  const run = await temporaryDirectory(t, { prefix: 'marker' }), marker = path.join(run, RUN_MARKER);
  await fs.writeFile(marker, JSON.stringify({ purpose: RUN_PURPOSE, version: 1, token: 'own', pid: process.pid }));
  const reader = await fs.open(marker, 'r');
  const released = new Promise(resolve => setTimeout(resolve, 300)).then(() => reader.close());
  await recordRunProcess(run, 'own', 4242);
  await released;
  assert.deepEqual((await readRunMarker(run)).children, [4242]);
});
