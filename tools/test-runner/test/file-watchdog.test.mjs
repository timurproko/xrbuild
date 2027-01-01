import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { temporaryDirectory } from '../temp.mjs';

const runner = fileURLToPath(new URL('../run.mjs', import.meta.url));

test('a blocked worker and a leaked listener fail by file; a queued file still runs', { timeout: 20000 }, async t => {
  // Intent: stalled control-panel files must fail with a reusable file record without timing out the group (XR2-739).
  const dir = await temporaryDirectory(t, { prefix: 'watchdog' });
  const files = ['01-rebuild.test.mjs', '02-panel.test.mjs', '03-builds.test.mjs'];
  await fs.writeFile(path.join(dir, files[0]), `
    import { test } from 'node:test';
    test('rebuild waits for a service response', () => {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000);
    });`);
  await fs.writeFile(path.join(dir, files[1]), `
    import { test } from 'node:test';
    import assert from 'node:assert/strict';
    import { once } from 'node:events';
    import { createServer } from 'node:net';
    test('panel opened its listener', async () => {
      const server = createServer().listen(0, '127.0.0.1');
      await once(server, 'listening');
      assert.ok(server.address().port > 0);
      setTimeout(() => server.close(), 5000).unref();
    });`);
  await fs.writeFile(path.join(dir, files[2]), `
    import { test } from 'node:test';
    import assert from 'node:assert/strict';
    import { writeFile, readFile } from 'node:fs/promises';
    test('build inventory is readable', async () => {
      await writeFile('inventory.json', JSON.stringify([{ version: '0.2.1', file: 'Demo.zip' }]));
      assert.equal(JSON.parse(await readFile('inventory.json', 'utf8'))[0].version, '0.2.1');
    });`);
  const artifact = path.join(dir, 'records.ndjson');
  const env = { ...process.env, XRB_TEST_ROOT: dir, XRB_TEST_RUN: '', XRB_TEST_FILE_LIMIT_MS: '1800', XRB_FAILED_TESTS_FILE: artifact };
  // Node refuses to start another test coordinator inside an inherited test worker context.
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_TEST_WORKER_ID;
  const result = spawnSync(process.execPath, [runner, '--path-tail=0', '--', '--test-concurrency=1', '--test-reporter=spec', ...files], {
    cwd: dir, env,
    encoding: 'utf8', windowsHide: true, timeout: 15000,
  });
  const log = `${result.stdout}\n${result.stderr}`;
  assert.ifError(result.error);
  assert.equal(result.status, 1, 'a stalled worker fails the run');
  const blocked = 'Test file exceeded 1800 ms: 01-rebuild.test.mjs (active: rebuild waits for a service response)';
  const leaked = 'Test file exceeded 1800 ms: 02-panel.test.mjs (no active test reported)';
  // Printing the nested Node failure block would make the outer CI recorder rerun these disposable fixtures.
  assert.ok(log.includes(blocked), blocked);
  assert.ok(log.includes('✔ panel opened its listener'), 'the listener assertion passes before the worker leaks');
  assert.ok(log.includes(leaked), leaked);
  assert.ok(log.includes('✔ build inventory is readable'), 'the file queued through both deadlines completes');
  const records = (await fs.readFile(artifact, 'utf8')).trimEnd().split('\n').map(line => JSON.parse(line).block);
  assert.deepEqual(records.slice(0, 2), [
    `✖ failing tests:\n\ntest at 01-rebuild.test.mjs:1:1\n✖ ${blocked}\n`,
    `✖ failing tests:\n\ntest at 02-panel.test.mjs:1:1\n✖ ${leaked}\n`,
  ]);
});

test('a file whose process exited while a process it left holds its output fails by file, naming and ending that process', { skip: process.platform !== 'win32' && 'leftover processes are found on Windows only', timeout: 20000 }, async t => {
  // Intent: Node waits for a file's output to close, not only for its process; a detached child holding that output
  // held a control-panel group until its job limit, unseen by a deadline that ended with the file's process.
  let dir;
  // Registered first so it runs before the folder's removal, which the held process would block.
  t.after(async () => { try { process.kill(Number(await fs.readFile(path.join(dir, 'held.pid'), 'utf8'))); } catch {} });
  dir = await temporaryDirectory(t, { prefix: 'watchdog' });
  const files = ['01-done.test.mjs', '02-held.test.mjs', '03-after.test.mjs'];
  await fs.writeFile(path.join(dir, files[0]), `
    import { test } from 'node:test';
    test('ends before the deadline', () => {});`);
  await fs.writeFile(path.join(dir, files[1]), `
    import { test } from 'node:test';
    import { once } from 'node:events';
    import { spawn } from 'node:child_process';
    import { writeFileSync } from 'node:fs';
    test('starts a server that outlives the test', async () => {
      const server = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { detached: true, stdio: ['ignore', 'inherit', 'ignore'], windowsHide: true });
      await once(server, 'spawn');
      writeFileSync('held.pid', String(server.pid));
      server.unref();
    });`);
  await fs.writeFile(path.join(dir, files[2]), `
    import { test } from 'node:test';
    test('the queued file runs', () => {});`);
  const artifact = path.join(dir, 'records.ndjson');
  const env = { ...process.env, XRB_TEST_ROOT: dir, XRB_TEST_RUN: '', XRB_TEST_FILE_LIMIT_MS: '1800', XRB_FAILED_TESTS_FILE: artifact };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_TEST_WORKER_ID;
  const result = spawnSync(process.execPath, [runner, '--path-tail=0', '--', '--test-concurrency=1', '--test-reporter=spec', ...files], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true, timeout: 15000,
  });
  const log = `${result.stdout}\n${result.stderr}`;
  assert.ifError(result.error);
  assert.equal(result.status, 1, 'the held file fails the run');
  const pid = Number(await fs.readFile(path.join(dir, 'held.pid'), 'utf8'));
  const held = `Test file exceeded 1800 ms: 02-held.test.mjs (its process exited; ended node.exe ${pid}, left running with its output open)`;
  assert.ok(log.includes(held), `${held}\n${log}`);
  assert.ok(log.includes('✔ the queued file runs'), 'the file queued behind the held one completes');
  const records = (await fs.readFile(artifact, 'utf8')).trimEnd().split('\n').map(line => JSON.parse(line).block);
  // The file that ended first is finished, not timed out, although the held file outlasts its deadline.
  assert.deepEqual(records, [`✖ failing tests:\n\ntest at 02-held.test.mjs:1:1\n✖ ${held}\n`]);
});
