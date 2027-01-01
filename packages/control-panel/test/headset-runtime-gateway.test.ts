import assert from 'node:assert/strict';
import { createServer, request, type IncomingHttpHeaders } from 'node:http';
import { once } from 'node:events';
import { connect } from 'node:net';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { HEADSET_FRAME_REPORT_LIMIT, HEADSET_RUNTIME_ID, HEADSET_RUNTIME_ORIGIN, openHeadsetRuntimeGateway } from '../src/headset-runtime-gateway.ts';

const identity = { packageId: HEADSET_RUNTIME_ID, fingerprint: Array(32).fill('A5').join(':') } as const;
const host = new URL(HEADSET_RUNTIME_ORIGIN).host;
const scriptBody = '// compressible app asset\n'.repeat(1024);

async function fixture(t: { after(fn: () => void | Promise<void>): void }, dev = false) {
  const received: string[] = [], reports: unknown[] = [], drops: number[][] = [];
  let reloads = 0;
  const server = createServer((req, res) => {
    received.push(req.url + ' ' + (req.headers.cookie ?? ''));
    if (req.url?.endsWith('/compress.js')) {
      res.writeHead(200, { 'content-type': 'text/javascript', 'content-length': Buffer.byteLength(scriptBody), etag: '"original"' }).end(scriptBody);
      return;
    }
    res.writeHead(200, { 'set-cookie': 'upstream-secret=oops', 'content-type': 'text/plain' }).end('app');
  });
  const upgraded = new Set<import('node:stream').Duplex>();
  server.on('upgrade', (_req, socket, head) => {
    upgraded.add(socket); socket.once('close', () => upgraded.delete(socket));
    socket.on('error', () => {});
    socket.on('data', data => socket.write(data));
    socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Protocol: vite-hmr\r\n\r\n');
    if (head.length) socket.write(head);
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const listening = server.address(); assert.ok(listening && typeof listening !== 'string');
  const root = dev ? '/' : '/preview/my-app/';
  const gateway = await openHeadsetRuntimeGateway({ identity, upstream: new URL(root, `http://127.0.0.1:${listening.port}`), dev,
    matchLaunch: url => url.pathname === root && url.search === '?app-immersive-run=owned',
    frame(input) { reports.push(input); return 204; }, oversized(bytes, limit) { drops.push([bytes, limit]); }, reload() { reloads++; } });
  t.after(async () => { for (const socket of upgraded) socket.destroy(); await gateway.close(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
  async function get(path: string, headers: Record<string, string> = {}, body?: string) {
    return new Promise<{ status: number; body: string; cookie?: string; headers: IncomingHttpHeaders; bytes: number }>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: gateway.port, path, headers: { Host: host, ...headers }, method: body === undefined ? 'GET' : 'POST' }, res => {
        const chunks: Buffer[] = []; res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => {
          const bytes = Buffer.concat(chunks), text = res.headers['content-encoding'] === 'gzip' ? gunzipSync(bytes) : bytes;
          resolve({ status: res.statusCode!, body: text.toString('utf8'), cookie: res.headers['set-cookie']?.[0], headers: res.headers, bytes: bytes.length });
        });
      });
      req.once('error', reject); req.end(body);
    });
  }
  return { gateway, get, root, reports, drops, received, reloads: () => reloads };
}

test('standalone localhost serves only owned app files, narrow status and the exact device association', async t => {
  const f = await fixture(t);
  assert.equal((await f.get('/.well-known/assetlinks.json', { Host: '127.0.0.1:8444' })).status, 404);
  const dal = await f.get('/.well-known/assetlinks.json');
  assert.equal(dal.status, 200);
  assert.deepEqual(JSON.parse(dal.body), [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: identity.packageId, sha256_cert_fingerprints: [identity.fingerprint] } }]);
  assert.equal((await f.get(f.root)).status, 404);
  assert.equal((await f.get(f.root + '?app-immersive-run=foreign')).status, 404);
  const launched = await f.get(f.root + '?app-immersive-run=owned');
  assert.equal(launched.status, 200);
  assert.match(launched.cookie!, /^xrb-headset-run=[\w-]+; Path=\/; HttpOnly; SameSite=Strict$/);
  const Cookie = launched.cookie!.split(';')[0]!;
  assert.equal((await f.get(f.root + 'app.js', { Cookie })).status, 200);
  assert.equal((await f.get(f.root + 'app.js', { Cookie, 'Sec-Fetch-Site': 'same-site' })).status, 404);
  assert.equal((await f.get('/preview/another/app.js', { Cookie })).status, 404);
  assert.equal((await f.get('/api/state', { Cookie })).status, 404);
  assert.equal((await f.get('/api/headset/frame', { Cookie, Origin: 'http://localhost:9000' }, '{}')).status, 404);
  assert.equal((await f.get('/api/headset/frame', { Cookie, Origin: HEADSET_RUNTIME_ORIGIN }, '{"stage":"loaded"}')).status, 204);
  assert.deepEqual(f.reports, [{ stage: 'loaded' }]);
  assert.deepEqual(f.received, [f.root + '?app-immersive-run=owned ', f.root + 'app.js ']);
});

test('only admitted full script or stylesheet responses can negotiate gzip', async t => {
  const f = await fixture(t);
  const accept = { 'Sec-Fetch-Dest': 'script', 'Accept-Encoding': 'br, gzip' };
  const asset = f.root + 'compress.js';
  assert.equal((await f.get(asset, accept)).status,404);
  const page = await f.get(f.root + '?app-immersive-run=owned', accept);
  assert.equal(page.headers['content-encoding'],undefined);
  const headers = { Cookie: page.cookie!.split(';')[0]!, ...accept };
  const compressed = await f.get(asset, headers);
  assert.equal(compressed.body,scriptBody);
  assert.equal(compressed.headers['content-encoding'],'gzip');
  assert.equal(compressed.headers['content-length'],undefined);
  assert.equal(compressed.headers.etag,undefined);
  assert.equal(compressed.headers.vary,'Accept-Encoding');
  assert.ok(compressed.bytes * 5 < scriptBody.length);
  const plain = await f.get(asset,{...headers,'Accept-Encoding':'gzip;q=0'});
  assert.equal(plain.headers.vary,'Accept-Encoding');
  assert.equal(plain.headers['content-encoding'],undefined);
  assert.equal(plain.body,scriptBody);
  assert.equal((await f.get(asset,{...headers,Range:'bytes=0-8'})).headers['content-encoding'],undefined);
});

test('Vite HMR traverses the owned gateway; a scoped reload is not a panel API', { timeout: 5000 }, async t => {
  const f = await fixture(t, true);
  const result = await f.get('/?app-immersive-run=owned');
  const Cookie = result.cookie!.split(';')[0]!;
  assert.equal((await f.get('/__xrb-headset/reload', { Cookie, Origin: HEADSET_RUNTIME_ORIGIN }, '')).status, 204);
  assert.equal(f.reloads(), 1);
  assert.equal((await f.get('/@vite/client', { Cookie })).status, 200);
  assert.equal((await f.get('/api/settings', { Cookie })).status, 404);
  const open = async (sendCookie: boolean) => {
    const socket = connect(f.gateway.port, '127.0.0.1');
    await once(socket, 'connect');
    const response = once(socket, sendCookie ? 'data' : 'close', { signal: AbortSignal.timeout(2000) });
    socket.write(`GET /?token=vite HTTP/1.1\r\nHost: ${host}\r\nOrigin: ${HEADSET_RUNTIME_ORIGIN}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Protocol: vite-hmr\r\n${sendCookie ? `Cookie: ${Cookie}\r\n` : ''}\r\n`);
    return { socket, response };
  };
  const refused = await open(false);
  await refused.response;
  const { socket, response } = await open(true);
  const [handshake] = await response;
  assert.match(String(handshake), /^HTTP\/1.1 101/);
  const echoed = once(socket, 'data', { signal: AbortSignal.timeout(2000) });
  socket.write('hmr');
  const [echo] = await echoed; assert.equal(String(echo), 'hmr');
  const ended = once(socket, 'close', { signal: AbortSignal.timeout(2000) });
  await f.gateway.close(); await ended;
});

// XR2-1347: the frame report grows with every new 0.5 ms bin, so a 264-byte report was dropped and so was every later one.
test('the frame route takes a report past 256 bytes and one at the limit, and drops only a larger one, counting it', async t => {
  const f = await fixture(t, true);
  const Cookie = (await f.get(f.root + '?app-immersive-run=owned')).cookie!.split(';')[0]!, Origin = HEADSET_RUNTIME_ORIGIN;
  const post = (body: string) => f.get('/api/headset/frame', { Cookie, Origin }, body);
  const padded = (size: number) => JSON.stringify({ stage: 'x'.repeat(size - 12) });
  assert.equal((await post(padded(264))).status, 204);
  assert.equal((await post(padded(HEADSET_FRAME_REPORT_LIMIT))).status, 204);
  await assert.rejects(post(padded(HEADSET_FRAME_REPORT_LIMIT + 1)), { code: 'ECONNRESET' });
  assert.deepEqual(f.drops, [[HEADSET_FRAME_REPORT_LIMIT + 1, HEADSET_FRAME_REPORT_LIMIT]]);
  assert.equal((await post(padded(264))).status, 204);
});
