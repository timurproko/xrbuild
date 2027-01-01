import { randomBytes } from 'node:crypto';
import { createServer, request, type IncomingMessage, type RequestListener } from 'node:http';
import type { Duplex } from 'node:stream';
import { createGzip } from 'node:zlib';
import type { HeadsetReport } from './headset-startup.ts';
import type { HeadsetGatewayActivity } from './headset-runtime-progress.ts';

// The device-side port is fixed; a panel owns a fresh ephemeral loopback listener on the PC.
export const HEADSET_RUNTIME_PORT = 8444;
export const HEADSET_RUNTIME_ORIGIN = `http://localhost:${HEADSET_RUNTIME_PORT}`;
export const HEADSET_RUNTIME_ID = 'dev.xrbuild.devlauncher';
export interface HeadsetRuntimeIdentity { packageId: typeof HEADSET_RUNTIME_ID; fingerprint: string; version?: number }
const cookie = 'xrb-headset-run';
const SESSION_ROUTE = '/__xrb-headset/reload';
const FRAME_ROUTE = '/api/headset/frame';
/** Largest body either receiver takes for a frame report; the histogram grows with every new 0.5 ms bin, up to about 3 KB. */
export const HEADSET_FRAME_REPORT_LIMIT = 4096;
const capHeaders = new Set(['content-type', 'content-length', 'content-encoding', 'cache-control', 'etag', 'last-modified', 'content-range', 'accept-ranges', 'location', 'vary', 'cross-origin-resource-policy']);
const assetHeaders = new Set(['accept', 'accept-encoding', 'range', 'if-none-match', 'if-modified-since', 'if-range']);
const hasGzip = (header: string | undefined) => header?.split(',').some(entry => {
  const [name, ...params] = entry.trim().toLowerCase().split(';');
  const quality = params.map(param => param.trim()).find(param => param.startsWith('q='));
  return name.trim() === 'gzip' && (quality === undefined || Number(quality.slice(2)) > 0);
}) === true;

export function headsetRuntimeIdentity(value: unknown): value is HeadsetRuntimeIdentity {
  const id = value as Partial<HeadsetRuntimeIdentity> | null;
  return id?.packageId === HEADSET_RUNTIME_ID && typeof id.fingerprint === 'string' && /^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(id.fingerprint);
}

interface GatewayOptions {
  identity: HeadsetRuntimeIdentity;
  /** App URL before changing its origin. Built URLs are a single preview route; Dev URLs use a dedicated Vite listener. */
  upstream: URL;
  dev: boolean;
  matchLaunch(address: URL): boolean;
  frame(input: HeadsetReport | null): number;
  /** A frame report over the limit was dropped without an answer. */
  oversized?(bytes: number, limit: number): void;
  reload(): void;
  progress?: HeadsetGatewayActivity;
  /** Fixed, redacted measurements for the current attempt only. */
  documentHeaders?(): void;
  transfer?(bytes: number, compressed: boolean, notModified: boolean): void;
  /** Test comparison only. Normal gateway launches compress eligible static JS/CSS. */
  compressAssets?: boolean;
  /** Local browser fixture only: use the real device origin without a USB reverse. Production uses an ephemeral host port. */
  listenPort?: number;
}

/** A dormant, loopback-only listener. It cannot serve even DAL until a Run supplies a verified identity and upstream. */
export async function reserveHeadsetRuntimeGateway(listenPort = 0) {
  const server = createServer();
  const sockets = new Set<Duplex>();
  let handler: RequestListener | undefined, closed = false;
  server.on('request', (req, res) => {
    if (handler) handler(req, res);
    else res.writeHead(404, { 'cache-control': 'no-store', connection: 'close' }).end();
  });
  server.on('connection', socket => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); });
  server.requestTimeout = 12_000; server.headersTimeout = 4_000;
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject); server.listen(listenPort, '127.0.0.1', () => { server.off('error', reject); resolve(); });
  });
  const listener = server.address();
  if (!listener || typeof listener === 'string') throw new Error('XR Build Dev gateway failed to listen');
  let ending: Promise<void> | undefined;
  return { port: listener.port, get closed() { return closed; },
    use(request: RequestListener, upgrade: (req: IncomingMessage, downstream: Duplex, head: Buffer) => void) {
      if (closed || handler) throw new Error('XR Build Dev listener is not available');
      for (const socket of sockets) socket.destroy();
      handler = request; server.on('upgrade', upgrade);
    },
    async close() {
      if (ending) return ending;
      closed = true;
      ending = new Promise<void>(resolve => { server.close(() => resolve()); });
      for (const socket of sockets) socket.destroy();
      return ending;
    },
  };
}
export type HeadsetGatewayListener = Awaited<ReturnType<typeof reserveHeadsetRuntimeGateway>>;

/** A narrow reverse-only gateway. It never proxies control-panel APIs, receives a user cookie or chooses arbitrary targets. */
export async function openHeadsetRuntimeGateway(options: GatewayOptions, prepared?: HeadsetGatewayListener): Promise<{ port: number; close(): Promise<void> }> {
  const { upstream, dev, identity } = options;
  if (!headsetRuntimeIdentity(identity) || upstream.protocol !== 'http:' || upstream.hostname !== '127.0.0.1' || !upstream.port || upstream.username || upstream.password
    || !dev && (!upstream.pathname.startsWith('/preview/') || !upstream.pathname.endsWith('/'))) throw new Error('Invalid XR Build Dev gateway inputs');
  const listener = prepared ?? await reserveHeadsetRuntimeGateway(options.listenPort);
  const auth = randomBytes(24).toString('base64url'), host = new URL(HEADSET_RUNTIME_ORIGIN).host;
  const dal = JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: identity.packageId, sha256_cert_fingerprints: [identity.fingerprint] } }]);
  const same = (req: IncomingMessage) => !listener.closed && req.headers.host === host;
  function urlOf(req: IncomingMessage): URL | null {
    const raw = req.url;
    if (!raw?.startsWith('/') || raw.startsWith('//') || /[\\\u0000-\u0020]/.test(raw)) return null;
    const url = new URL(raw, HEADSET_RUNTIME_ORIGIN);
    // Reject traversal independently of what an upstream web server decodes.
    let decoded: string;
    try { decoded = decodeURIComponent(raw.split('?', 1)[0]!); } catch { return null; }
    if (/[\\\u0000-\u001f]/.test(decoded) || /(?:^|\/)\.{1,2}(?:\/|$)/.test(decoded)) return null;
    return url;
  }
  const admitted = (req: IncomingMessage) => req.headers.cookie?.split(';').some(value => value.trim() === `${cookie}=${auth}`) === true;
  const allowed = (url: URL) => dev ? !url.pathname.startsWith('/api/') && url.pathname !== '/api' && !url.pathname.startsWith('/__xrb-headset/') : url.pathname.startsWith(upstream.pathname);
  listener.use(async (req, res) => {
    const finish = (code: number) => res.writeHead(code, { 'cache-control': 'no-store' }).end();
    const url = urlOf(req);
    if (!same(req) || !url) return finish(404);
    if (req.method === 'GET' && url.pathname === '/.well-known/assetlinks.json' && !url.search) {
      options.progress?.('dal');
      return res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(dal);
    }
    if (req.method === 'POST' && req.headers.origin === HEADSET_RUNTIME_ORIGIN && !url.search) {
      if (!admitted(req)) {
        if (url.pathname === FRAME_ROUTE) options.progress?.('frame-auth');
        return finish(404);
      }
      if (url.pathname === FRAME_ROUTE) {
        let bytes = 0;
        let data = '';
        try {
          // Count past the limit, up to a cap, so a drop says how large the report was.
          for await (const chunk of req) { bytes += chunk.length; if (bytes > 16 * HEADSET_FRAME_REPORT_LIMIT) break; if (bytes <= HEADSET_FRAME_REPORT_LIMIT) data += chunk; }
          if (bytes > HEADSET_FRAME_REPORT_LIMIT) { options.oversized?.(bytes, HEADSET_FRAME_REPORT_LIMIT); req.socket.destroy(); return; }
          return finish(options.frame(JSON.parse(data)));
        } catch { return finish(400); }
      }
      if (dev && url.pathname === SESSION_ROUTE) { req.resume(); options.reload(); return finish(204); }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return finish(404);
    const launch = req.method === 'GET' && options.matchLaunch(url);
    const script = dev && req.headers['sec-fetch-dest'] === 'script';
    if (!allowed(url) || (!launch && !admitted(req)) || (!launch && ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'] as string))
      || (url.searchParams.has('app-immersive-run') && !launch)) {
      if (script) options.progress?.('module-error');
      return finish(404);
    }
    if (launch) {
      options.progress?.('document');
      res.setHeader('set-cookie', `${cookie}=${auth}; Path=/; HttpOnly; SameSite=Strict`);
    }
    const failed = () => { if (launch || script) options.progress?.(launch ? 'document-error' : 'module-error'); };
    const headers = Object.fromEntries(Object.entries(req.headers).filter(([key]) => assetHeaders.has(key)));
    const proxy = request(new URL(url.pathname + url.search, upstream), { method: req.method, headers, timeout: 12_000 }, reply => {
      if (reply.headers.location) {
        let target: URL;
        try { target = new URL(reply.headers.location, new URL(url.pathname + url.search, upstream)); } catch { reply.destroy(); return finish(502); }
        if (target.origin !== upstream.origin || !allowed(target) || launch && target.pathname !== url.pathname) { failed(); reply.destroy(); return finish(502); }
        reply.headers.location = target.pathname + target.search;
      }
      for (const [key, val] of Object.entries(reply.headers)) if (val !== undefined && capHeaders.has(key)) res.setHeader(key, val);
      const code = reply.statusCode ?? 502;
      if (launch) options.documentHeaders?.();
      const mime = String(reply.headers['content-type'] ?? '');
      const asset = options.compressAssets !== false && !launch && req.method === 'GET' && code === 200
        && ['script', 'style'].includes(String(req.headers['sec-fetch-dest'])) && /^(?:application|text)\/(?:java|ecma)script\b|^text\/css\b/i.test(mime)
        && !req.headers.range && !reply.headers['content-range'] && !reply.headers['content-encoding']
        && !/\bno-transform\b/i.test(String(reply.headers['cache-control'] ?? ''))
        && (!reply.headers['content-length'] || Number(reply.headers['content-length']) >= 1024);
      // Do not compress documents or status/DAL responses that contain run-specific data. Keep range and upstream encoding intact.
      if (asset) {
        const vary = String(reply.headers.vary ?? '');
        if (!vary.split(',').some(value => ['*', 'accept-encoding'].includes(value.trim().toLowerCase())))
          res.setHeader('vary', vary ? `${vary}, Accept-Encoding` : 'Accept-Encoding');
      }
      const gzip = asset && hasGzip(req.headers['accept-encoding']) ? createGzip({ level: 1 }) : undefined;
      if (gzip) {
        res.removeHeader('content-length'); res.removeHeader('etag');
        res.setHeader('content-encoding', 'gzip');
        gzip.on('error', () => { failed(); res.destroy(); });
        res.once('close', () => gzip.destroy());
      }
      const body = gzip ?? reply;
      if (options.transfer && (code === 200 || code === 206 || code === 304)) {
        let bytes = 0;
        body.on('data', chunk => { bytes += chunk.length; });
        res.once('finish', () => options.transfer?.(bytes, !!gzip || !!reply.headers['content-encoding'], code === 304));
      }
      if (code >= 400) failed();
      if (code === 200 || code === 304) {
        const module = dev && (script || /(?:java|ecma)script/i.test(String(reply.headers['content-type'] ?? '')));
        if (launch || module) res.once('finish', () => options.progress?.(launch ? 'html' : 'module', url.pathname));
      }
      res.writeHead(code);
      reply.on('error', () => { failed(); res.destroy(); });
      if (gzip) reply.pipe(gzip);
      body.pipe(res);
    });
    proxy.on('timeout', () => proxy.destroy());
    proxy.on('error', () => { failed(); if (!res.headersSent) finish(502); else res.destroy(); });
    res.on('close', () => proxy.destroy()); proxy.end();
  }, (req, downstream, head) => {
    const url = urlOf(req);
    if (!dev || !same(req) || !url || !allowed(url) || !admitted(req) || req.headers.origin !== HEADSET_RUNTIME_ORIGIN
      || req.headers.upgrade?.toLowerCase() !== 'websocket' || req.headers['sec-websocket-protocol'] !== 'vite-hmr') { downstream.destroy(); return; }
    const headers = Object.fromEntries(Object.entries(req.headers).filter(([key]) => key.startsWith('sec-websocket-') || ['upgrade','connection','origin'].includes(key)));
    const proxy = request(new URL(url.pathname + url.search, upstream), { headers, timeout: 3_000 });
    proxy.on('upgrade', (reply, socket, extra) => {
      if (listener.closed) { socket.destroy(); downstream.destroy(); return; }
      const pairs = reply.rawHeaders.flatMap((name, i, all) => i % 2 === 0 && (name.toLowerCase().startsWith('sec-websocket-') || /^(upgrade|connection)$/i.test(name)) ? [`${name}: ${all[i + 1]}`] : []);
      downstream.write(['HTTP/1.1 101 Switching Protocols', ...pairs, '', ''].join('\r\n'));
      if (extra.length) downstream.write(extra);
      if (head.length) socket.write(head);
      socket.once('close', () => downstream.destroy());
      socket.on('error', () => downstream.destroy());
      downstream.once('close', () => socket.destroy());
      downstream.pipe(socket).pipe(downstream);
    });
    proxy.on('timeout', () => proxy.destroy()); proxy.on('error', () => downstream.destroy());
    proxy.on('response', reply => { reply.destroy(); downstream.destroy(); });
    downstream.once('close', () => proxy.destroy()); proxy.end();
  });
  return { port: listener.port, close: listener.close };
}