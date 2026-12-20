import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { fixture, until } from './fixture.mjs';
import { coreInUse } from '../runtime.mjs';

test('warm handoff worker keeps its core marked in use', { skip: process.platform !== 'win32', timeout: 30000 }, async t => {
  const f = fixture(t), file = 'packages/control-panel/src/panel-worker.ts';
  f.put(file, `console.log('ready');setInterval(()=>{},1000);`);
  const worker = spawn(process.execPath, [path.join(f.root, file)], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  let output = ''; worker.stdout.on('data', value => { output += value; });
  const exited = new Promise(resolve => worker.once('exit', resolve));
  f.cleanup(async () => { if (worker.exitCode === null && worker.signalCode === null) worker.kill(); await exited; });
  await until(() => output.includes('ready'), Boolean, 5000);
  assert.equal(await coreInUse(f.root), true);
});
