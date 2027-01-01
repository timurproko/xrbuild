import assert from 'node:assert/strict';
import path from 'node:path';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { once } from 'node:events';
import { createServer } from '../src/server.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { clientPortOf } from '../src/client-port.ts';
import { requestingProgram } from '../src/preview-browser.ts';
import { createPanelFront } from '../src/panel-front.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('approved warm handoff holds requests across the serving-panel switch', async t => {
  const root = await temporaryDirectory(t, { prefix: 'panel-front' });
  const port = await freePort();
  const options = { repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port };
  const old = createServer(options), next = createServer(options);
  const listen = async (server: typeof old) => {
    await new Promise<void>(resolve => server.server.listen(0, '127.0.0.1', resolve));
    const address = server.server.address();
    if (!address || typeof address === 'string') throw new Error('Missing loopback listener');
    return address.port;
  };
  const oldPort = await listen(old), nextPort = await listen(next);
  const front = createPanelFront(port);
  onTeardown(t, async () => { await front.close(); await Promise.all([old.close(), next.close()]); });
  await front.listen();
  front.select(oldPort);
  const url = `http://127.0.0.1:${port}/api/ping`;
  assert.equal((await fetch(url).then(r => r.json())).instanceId, old.panel.instanceId);
  front.select(null);
  const queued = once(front.events, 'queued');
  const pending = fetch(url).then(async r => ({ status: r.status, body: await r.json() }));
  await queued;
  front.select(nextPort);
  const result = await pending;
  assert.equal(result.status, 200);
  assert.equal(result.body.instanceId, next.panel.instanceId);
  const wrongOrigin = await fetch(`http://127.0.0.1:${port}/api/restart`, { method: 'POST', headers: { origin: 'http://example.test', 'content-type': 'application/json' }, body: '{}' });
  assert.equal(wrongOrigin.status, 403);
});

test('approved warm handoff drains requests admitted before routing pauses', async t => {
  let release!: () => void;
  const received = new Promise<void>(resolve => {
    release = () => resolve();
  });
  let admitted!: () => void;
  const waiting = new Promise<void>(resolve => { admitted = resolve; });
  const backend = http.createServer((request, response) => {
    if (request.url === '/fast') { response.end('available'); return; }
    admitted(); void received.then(() => response.end('complete'));
  });
  await new Promise<void>(resolve => backend.listen(0, '127.0.0.1', resolve));
  const address = backend.address();
  if (!address || typeof address === 'string') throw new Error('Missing backend listener');
  const port = await freePort(), front = createPanelFront(port);
  onTeardown(t, async () => { release(); await front.close(); await new Promise<void>((resolve, reject) => backend.close(error => error ? reject(error) : resolve())); });
  await front.listen();
  front.select(address.port);
  const response = fetch(`http://127.0.0.1:${port}/`).then(result => result.text());
  void response.catch(() => {});
  await waiting;
  front.select(null);
  const bounded = await Promise.race([front.drain(50), new Promise(resolve => setTimeout(() => resolve('unbounded'), 250))]);
  assert.equal(bounded, false);
  front.select(address.port);
  assert.equal(await fetch(`http://127.0.0.1:${port}/fast`).then(result => result.text()), 'available');
  front.select(null);
  let drained = false;
  const drain = front.drain().then(() => { drained = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(drained, false);
  release();
  assert.equal(await response, 'complete');
  await drain;
  assert.equal(drained, true);
});

test('approved warm handoff forwards a WebSocket upgrade and messages through the public port', { timeout: 10000 }, async t => {
  const backend = http.createServer();
  const backendSockets = new Set<import('node:net').Socket>();
  backend.on('connection', socket => { backendSockets.add(socket); socket.once('close', () => backendSockets.delete(socket)); });
  backend.on('upgrade', (request, socket) => {
    const accept = createHash('sha1').update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    let input = Buffer.alloc(0);
    const onData = (chunk: Buffer) => {
      input = Buffer.concat([input, chunk]);
      if (input.length < 6 || input.length < 6 + (input[1]! & 0x7f)) return;
      socket.off('data', onData);
      const length = input[1]! & 0x7f, mask = input.subarray(2, 6), payload = Buffer.alloc(length);
      for (let i = 0; i < length; i++) payload[i] = input[6 + i]! ^ mask[i % 4]!;
      if (payload.toString() !== 'hello') return socket.destroy();
      socket.write(Buffer.from([0x81, 0x02, 0x6f, 0x6b]));
    };
    socket.on('data', onData);
  });
  await new Promise<void>(resolve => backend.listen(0, '127.0.0.1', resolve));
  const address = backend.address();
  if (!address || typeof address === 'string') throw new Error('Missing backend listener');
  const port = await freePort(), front = createPanelFront(port);
  onTeardown(t, async () => { for (const socket of backendSockets) socket.destroy(); await front.close(); await new Promise<void>((resolve, reject) => backend.close(error => error ? reject(error) : resolve())); });
  await front.listen();
  front.select(address.port);
  const socket = new WebSocket(`ws://127.0.0.1:${port}/events`);
  const failed = once(socket, 'error').then(() => { throw new Error('WebSocket connection failed'); });
  const opened = Promise.race([once(socket, 'open'), failed]);
  const message = Promise.race([once(socket, 'message'), failed]);
  await opened;
  socket.send('hello');
  const [event] = await message;
  assert.equal(event.data, 'ok');
  socket.close();
});

// Source: a reported run of Debug Tests > App launch on Browser where every launch was refused with "node.exe asked for the
// Browser preview, but it is not a browser". The panel's front is a Node.js process between the browser and the worker, so
// the worker read the front as the requester, for a Debug test's start and for Play on the Apps page alike.
test('a request that came through the front names the program that made it, not the front', async t => {
  const port = await freePort();
  const front = createPanelFront(port);
  let seen: Promise<string | null> | undefined;
  const backend = http.createServer((req, res) => {
    seen = requestingProgram(clientPortOf(req)!);
    void seen.finally(() => res.end());
  });
  await new Promise<void>(resolve => backend.listen(0, '127.0.0.1', resolve));
  onTeardown(t, async () => { await front.close(); await new Promise(resolve => backend.close(resolve)); });
  await front.listen();
  front.select((backend.address() as { port: number }).port);
  // curl is a program that is neither the front (this process) nor a browser.
  const curl = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'curl.exe');
  await promisify(execFile)(curl, ['-s', '-H', 'x-xrb-client-port: 1', `http://127.0.0.1:${port}/`], { windowsHide: true });
  assert.equal(path.basename((await seen) ?? '').toLowerCase(), 'curl.exe');
});
