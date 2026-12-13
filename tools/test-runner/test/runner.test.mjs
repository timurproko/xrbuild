import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execCommand, parseFocusArgs, runFocusedTests, runInScratch } from '../run.mjs';
import { pathToFileURL } from 'node:url';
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
  assert.deepEqual(parseFocusArgs(['--keep', '--path-tail=80', '--', '--keep', 'a.test.mjs']), { keep: true, tail: 80, help: false, exec: false, passthrough: true, forwarded: ['--keep', 'a.test.mjs'] });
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

test('wrapped entry points share one run', async t => {
  const base = await temporaryDirectory(t, { prefix: 'exec' }), report = path.join(base, 'report.json');
  // A wrapped script (outer --exec) starts another wrapped entry point: the inner one reuses the outer run.
  const scratch = pathToFileURL(path.resolve(import.meta.dirname, '../scratch.mjs')).href;
  const inner = `import(${JSON.stringify(scratch)}).then(m=>m.withScratchRun(async c=>require('node:fs').writeFileSync(${JSON.stringify(report)},JSON.stringify({outer:process.env.XRB_TEST_ROOT,inner:c.run,nested:c.nested,temp:process.env.TEMP}))))`;
  const status = await runFocusedTests(['--exec', '--path-tail=0', '--', 'node', '-e', inner], { env: { ...process.env, XRB_TEST_ROOT: base, XRB_TEST_RUN: '' }, log: () => {} });
  assert.equal(status, 0);
  const seen = JSON.parse(await fs.readFile(report, 'utf8'));
  assert.equal(seen.inner, seen.outer); assert.equal(seen.nested, true); assert.equal(seen.temp, seen.outer);
  assert.equal(path.dirname(seen.outer), base);
  await assert.rejects(fs.access(seen.outer), 'the shared run is removed once, by its owner');
  assert.deepEqual(execCommand('node', ['a']), [process.execPath, ['a']]);
  assert.deepEqual(execCommand('tsx', ['--test', 'test/*.test.ts'], 'linux'), ['tsx', ['--test', 'test/*.test.ts']]);
  const [shell, args, options] = execCommand('tsx', ['--test', 'a b.ts'], 'win32');
  assert.match(shell, /cmd/i); assert.deepEqual(args, ['/d', '/s', '/c', '"tsx --test "a b.ts""']); assert.equal(options.windowsVerbatimArguments, true);
  assert.deepEqual(parseFocusArgs(['--']).passthrough, true, 'package scripts may use node --test discovery');
  // Without `--` (PowerShell can drop it) the command still starts at its first argument and keeps its own flags.
  assert.deepEqual(parseFocusArgs(['--exec', 'pnpm', 'test', '--keep']).forwarded, ['pnpm', 'test', '--keep']);
  assert.deepEqual(parseFocusArgs(['--test-concurrency=1', 'a.test.ts']).forwarded, ['--test-concurrency=1', 'a.test.ts']);
});

test('runner records its test command in the run marker', async t => {
  const base = await temporaryDirectory(t, { prefix: 'run' }), env = { XRB_TEST_ROOT: base };
  // The child waits until its own process id appears in the marker, then reports what it found.
  const script = `const fs=require('node:fs'),p=require('node:path');const m=p.join(process.env.XRB_TEST_ROOT,'.xrb-run.json');const end=Date.now()+5000;
(function poll(){const v=JSON.parse(fs.readFileSync(m,'utf8'));if((v.children||[]).includes(process.pid)||Date.now()>end){fs.writeFileSync(p.join(process.env.XRB_TEST_ROOT,'..','marker.json'),JSON.stringify({pid:process.pid,marker:v}));process.exit(0)}setTimeout(poll,20)})()`;
  assert.equal(await runInScratch(process.execPath, ['-e', script], { env, tail: 0, log: () => {} }), 0);
  const { pid, marker } = JSON.parse(await fs.readFile(path.join(base, 'marker.json'), 'utf8'));
  assert.deepEqual(marker.children, [pid]);
  assert.equal(marker.pid, process.pid, 'the runner stays recorded too');
});
