import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { finishRecordedInputFixture, waitForFileRelease } from './recorded-input-fixture-cleanup.ts';

test('streamed command rejection is reported only after later native/server cleanup runs', async () => {
  const server = http.createServer((_req, res) => res.end('fixture'));
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const address = server.address() as { port: number }, original = Error('stream command rejected');
  const trace: string[] = [];
  await assert.rejects(finishRecordedInputFixture([
    async () => { trace.push('stream'); await Promise.reject(original); },
    () => { trace.push('native'); },
    async () => { server.closeAllConnections(); await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); trace.push('server'); },
    () => { trace.push('diagnostics'); },
  ]), error => error instanceof AggregateError && error.errors.length === 1 && error.errors[0] === original);
  assert.deepEqual(trace, ['stream','native','server','diagnostics']); assert.equal(server.listening, false);
  await assert.rejects(fetch(`http://127.0.0.1:${address.port}`), /fetch failed/);
});
test('independent cleanup failures cannot skip remaining resources or hide the first error', async () => {
  const first = Error('stream'), second = Error('native'); let closed = false;
  await assert.rejects(finishRecordedInputFixture([
    () => { throw first; }, () => { throw second; }, () => { closed = true; },
  ]), error => error instanceof AggregateError && error.errors[0] === first && error.errors[1] === second);
  assert.equal(closed, true);
});
// Regression: the real CEF lane's teardown removed its folder while a CEF helper process, outliving the host,
// still held cache\chrome_debug.log, and the removal failed with EBUSY.
test('CEF teardown waits for another process to release the debug log before the folder is removed', { skip: process.platform !== 'win32', timeout: 15_000 }, async t => {
  const log = path.join(await temporaryDirectory(t, { prefix: 'cef-log' }), 'chrome_debug.log'); await fs.writeFile(log, '');
  // A separate process holds the log without delete sharing, as Chromium's logging does, and closes it later.
  const holder = spawn(process.execPath, ['-e', "const fs = require('fs'); const fd = fs.openSync(process.argv[1], fs.constants.O_RDWR | 0x10000000); process.stdout.write('held'); setTimeout(() => fs.closeSync(fd), 500);", log], { stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = once(holder, 'exit');
  onTeardown(t, async () => { if (holder.exitCode === null && holder.signalCode === null) { holder.kill(); await exited; } });
  await once(holder.stdout!, 'data');
  await waitForFileRelease(log);
  await assert.doesNotReject(fs.unlink(log), 'the log can be deleted once the wait resolves');
});
