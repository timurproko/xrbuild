import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type AddressInfo, type Socket } from 'node:net';
import path from 'node:path';
import { test } from 'node:test';
import { BrowserShutdowns } from './browser-shutdown.ts';

test('browser teardown releases an inherited diagnostic pipe at its limit', { timeout: 10000 }, async t => {
  // Intent: an ended Chrome's helper must not keep the browser test worker alive after its teardown failure (XR2-739).
  const server = createServer();
  let connection: Socket | undefined;
  server.on('connection', socket => { connection = socket; });
  t.after(() => { connection?.destroy(); return new Promise<void>(resolve => server.close(() => resolve())); });
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const barrier = once(server, 'connection', { signal: AbortSignal.timeout(6000) });
  const helper = `require('node:net').connect(${(server.address() as AddressInfo).port}, '127.0.0.1').resume()`;
  // Unref lets the parent exit, but Windows still kills a non-detached child when the parent's job closes.
  const child = spawn(process.execPath, ['-e', `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(helper)}], { stdio: ['ignore', 'ignore', 'inherit'], detached: true, windowsHide: true }).unref()`],
    { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  const closed = once(child, 'close').then(() => {});
  t.after(() => { child.stderr.destroy(); if (child.exitCode === null && child.signalCode === null) child.kill(); });
  const [[code]] = await Promise.all([once(child, 'exit', { signal: AbortSignal.timeout(6000) }), barrier]);
  assert.equal(code, 0);
  assert.equal(child.stderr.destroyed, false, 'the helper still holds the ended browser’s pipe');
  const shutdowns = new BrowserShutdowns();
  const end = shutdowns.launched(child, closed, {
    profile: path.join(import.meta.dirname, 'no-such-profile'),
    release() {},
    removeProfile: async () => { assert.fail('the helper has not released the profile'); },
  });
  end();
  await assert.rejects(shutdowns.drain(30), /1 ended browser\(s\) still held their profile/);
  assert.equal(child.stderr.destroyed, true, 'the deadline releases the worker’s diagnostic pipe');
  await closed;
});
