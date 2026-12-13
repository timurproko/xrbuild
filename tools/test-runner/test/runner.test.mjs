import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseFocusArgs, runInScratch } from '../run.mjs';
import { withScratchRun } from '../scratch.mjs';
import { temporaryDirectory } from '../temp.mjs';

const child = code => ['-e', `const fs=require('node:fs'),p=require('node:path');fs.mkdirSync(p.join(process.env.XRB_TEST_ROOT,'deep','.git'),{recursive:true});const f=p.join(process.env.XRB_TEST_ROOT,'deep','.git','object');fs.writeFileSync(f,'x');fs.chmodSync(f,0o444);fs.writeFileSync(p.join(process.env.XRB_TEST_ROOT,'..','seen-'+${code}),process.env.XRB_TEST_ROOT);process.exit(${code})`];
const runs = async base => (await fs.readdir(base)).filter(name => name.startsWith('r-'));

test('runner cleans after success failure cancellation', async t => {
  const base = await temporaryDirectory(t, { prefix: 'run' }), env = { XRB_TEST_ROOT: base }, quiet = { log: () => {} };
  await fs.mkdir(path.join(base, 'r-foreign'));
  for (const code of [0, 3]) {
    assert.equal(await runInScratch(process.execPath, child(code), { env, tail: 0, ...quiet }), code, 'the child status is preserved');
    const used = await fs.readFile(path.join(base, `seen-${code}`), 'utf8');
    assert.equal(path.dirname(used), base);
    await assert.rejects(fs.access(used), 'the owned run is removed, including read-only Git objects');
  }
  // Graceful cancellation: the work throws after the run exists; the run still goes, the error is preserved.
  let seen;
  await assert.rejects(withScratchRun(async run => { seen = run.run; await fs.writeFile(path.join(run.run, 'x'), 'x'); throw new Error('cancelled'); }, { env, tail: 0, ...quiet }), /cancelled/);
  await assert.rejects(fs.access(seen));
  assert.deepEqual(await runs(base), ['r-foreign'], 'another run and the parent survive');
  assert.deepEqual(parseFocusArgs(['--keep', '--path-tail=80', '--', '--keep', 'a.test.mjs']), { keep: true, tail: 80, help: false, forwarded: ['--keep', 'a.test.mjs'] });
  assert.throws(() => parseFocusArgs(['--keep', '--keep']), /Duplicate/);
});

test('keep retains fixture output and names location', async t => {
  const base = await temporaryDirectory(t, { prefix: 'keep' }), lines = [];
  for (const env of [{ XRB_TEST_ROOT: base }, { XRB_TEST_ROOT: base, XRB_TEST_KEEP_OUTPUT: '1' }]) {
    const status = await runInScratch(process.execPath, child(1), { env, keep: !env.XRB_TEST_KEEP_OUTPUT, tail: 0, log: line => lines.push(line) });
    assert.equal(status, 1);
  }
  const kept = await runs(base);
  assert.equal(kept.length, 2);
  for (const name of kept) assert.ok(lines.some(line => line.includes(path.join(base, name))), 'the kept location is printed');
});
