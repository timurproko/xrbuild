import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fixture} from './fixture.mjs';

test('package runner serializes complete test files so cold native probes do not compete', t => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const command = manifest.scripts.test.match(/"[^"]*"|\S+/g);
  assert.deepEqual(command, ['node', '../test-runner/run.mjs', '--', '--test-concurrency=1', '"test/*.test.mjs"'],
    'Keep every test enrolled in one managed run, but do not overlap independent PowerShell owner probes');
  const f = fixture(t);
  const source = `import test from 'node:test';
import fs from 'node:fs';
test('exclusive fixture', async () => {
  const fd = fs.openSync('exclusive.lock', 'wx');
  try { fs.appendFileSync('events', 'enter\\n'); await new Promise(resolve => setTimeout(resolve, 100)); }
  finally { fs.closeSync(fd); fs.unlinkSync('exclusive.lock'); fs.appendFileSync('events', 'exit\\n'); }
});\n`;
  for (const name of ['a', 'b']) f.put(`test/${name}.test.mjs`, source);
  // The managed runner forwards everything after `--` to node --test unchanged.
  const args = ['--test', ...command.slice(command.indexOf('--') + 1)].map(arg => arg.startsWith('"') ? arg.slice(1, -1) : arg);
  // Start a real nested runner, not another worker on this runner's private protocol.
  const env = {...process.env}; delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, args, {cwd:f.root, env, encoding:'utf8', windowsHide:true, timeout:10000});
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.deepEqual(fs.readFileSync(path.join(f.root, 'events'), 'utf8').trim().split('\n'), ['enter', 'exit', 'enter', 'exit']);
});
