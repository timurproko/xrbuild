import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { once } from 'node:events';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

async function panelWithOpenSocket(t: Parameters<typeof temporaryDirectory>[0], serviceCloseMs: number) {
  const root = await temporaryDirectory(t, { prefix: 'panel-close-request' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  await fs.mkdir(core); await fs.mkdir(workspace, { recursive: true });
  const port = await freePort(), app = createServer({ repo: core, workspace, port }), panel = app.panel as any;
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  panel.serviceCloseMs = serviceCloseMs;
  const socket = net.connect(port, '127.0.0.1'); await once(socket, 'connect');
  socket.on('error', () => {});
  onTeardown(t, async () => { socket.destroy(); await app.close(); });
  const head = (method: string, url: string, length: number) => `${method} ${url} HTTP/1.1\r\nhost: 127.0.0.1:${port}\r\norigin: http://127.0.0.1:${port}\r\ncontent-type: application/json\r\ncontent-length: ${length}\r\n\r\n`;
  return { app, panel, socket, head };
}

// Intent: XR2-1072: closing the panel ends a connection whose request body was left half-sent instead of waiting on it forever.
test('closing the panel ends a connection whose request body was left half-sent', async t => {
  const { app, socket, head } = await panelWithOpenSocket(t, 200);
  const ended = once(socket, 'close');
  socket.write(head('POST', '/api/hands/presets', 50) + '{"name":"half');
  await new Promise(resolve => setTimeout(resolve, 300));
  let timer: NodeJS.Timeout;
  const outcome = await Promise.race([app.close().then(() => 'closed'), new Promise(resolve => { timer = setTimeout(resolve, 8000, 'still waiting'); })]);
  clearTimeout(timer!);
  assert.equal(outcome, 'closed', 'close() ends with the half-sent request still open');
  await ended;
});

// Intent: XR2-1072: ending half-sent connections never cuts off a request that is still being served.
test('closing the panel lets a fully received request finish being served', async t => {
  const { app, panel, socket, head } = await panelWithOpenSocket(t, 5000);
  const gate = Promise.withResolvers<void>();
  panel.synchronizePluginServices = () => gate.promise;
  let received = '';
  socket.on('data', chunk => { received += chunk; });
  socket.write(head('POST', '/api/hands/postprocessing/setup/cancel', 0));
  await new Promise(resolve => setTimeout(resolve, 300));
  const closing = app.close();
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.equal(socket.destroyed, false, 'the served request keeps its connection while close() waits');
  gate.resolve();
  await closing;
  await Promise.race([once(socket, 'close'), new Promise(resolve => setTimeout(resolve, 2000))]);
  assert.match(received, /^HTTP\/1\.1 409 /, 'the request was answered, not cut off');
});
