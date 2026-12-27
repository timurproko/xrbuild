import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { once } from 'node:events';
import { connect } from 'node:net';
import test from 'node:test';
import { HEADSET_RUNTIME_ID, HEADSET_RUNTIME_ORIGIN, openHeadsetRuntimeGateway } from '../src/headset-runtime-gateway.ts';

const identity = { packageId: HEADSET_RUNTIME_ID, fingerprint: Array(32).fill('A5').join(':') } as const;
const host = new URL(HEADSET_RUNTIME_ORIGIN).host;

async function fixture(t: { after(fn: () => void | Promise<void>): void }, dev = false) {
  const received: string[] = [], reports: unknown[] = [];
  let reloads = 0;
  const server = createServer((req, res) => {
    received.push(req.url + ' ' + (req.headers.cookie ?? ''));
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
    frame(input) { reports.push(input); return 204; }, reload() { reloads++; } });
  t.after(async () => { for (const socket of upgraded) socket.destroy(); await gateway.close(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
  async function get(path: string, headers: Record<string, string> = {}, body?: string) {
    return new Promise<{ status: number; body: string; cookie?: string }>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: gateway.port, path, headers: { Host: host, ...headers }, method: body === undefined ? 'GET' : 'POST' }, res => {
        let text = ''; res.setEncoding('utf8'); res.on('data', chunk => text += chunk);
        res.on('end', () => resolve({ status: res.statusCode!, body: text, cookie: res.headers['set-cookie']?.[0] }));
      });
      req.once('error', reject); req.end(body);
    });
  }
  return { gateway, get, root, reports, received, reloads: () => reloads };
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
