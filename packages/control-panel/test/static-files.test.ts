// XR2-747: after an Update the panel ran out of file handles ("EMFILE: too many open files"). A page that left while the
// panel sent it a file, as a replaced prerendered page does, kept that file open for the life of the panel.
import assert from 'node:assert/strict';
import fs, { type ReadStream } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { once } from 'node:events';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { serveStatic } from '../src/http.ts';

test('a page that leaves while a file is sent does not keep the file open', async t => {
  const root = await temporaryDirectory(t, { prefix: 'static-files' });
  // Larger than the socket buffers, so the page leaves while most of the file is still unsent, as with three.core.js.
  fs.writeFileSync(path.join(root, 'three.core.js'), Buffer.alloc(8 * 1024 * 1024, 'x'));
  const streams: ReadStream[] = [];
  const open = fs.createReadStream;
  t.mock.method(fs, 'createReadStream', (...args: Parameters<typeof open>) => { const stream = open(...args); streams.push(stream); return stream; });
  const server = http.createServer((req, res) => serveStatic(res, root, req.url!.slice(1)));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));

  const request = http.get({ host: '127.0.0.1', port: (server.address() as AddressInfo).port, path: '/three.core.js', agent: false });
  const [response] = await once(request, 'response') as [http.IncomingMessage];
  await once(response, 'data');
  request.destroy();

  assert.equal(streams.length, 1, 'the file was sent from one stream');
  const [stream] = streams;
  // Closing after the page left is an error on the file's stream (a premature close); only the close itself matters here.
  if (!stream.closed) await Promise.race([new Promise(resolve => stream.once('close', resolve)), new Promise(resolve => setTimeout(resolve, 2000))]);
  assert.equal(stream.closed, true, 'the file is closed once the page has gone');
  assert.ok(stream.bytesRead < 8 * 1024 * 1024, 'the page left before the whole file was read');
});
