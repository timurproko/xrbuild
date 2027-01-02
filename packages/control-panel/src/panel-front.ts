import http from 'node:http';
import net from 'node:net';
import { EventEmitter } from 'node:events';
import type { Duplex } from 'node:stream';
import { CLIENT_PORT_HEADER } from './client-port.ts';
import { RESTART_UNDELIVERED_CODE, RESTART_UNDELIVERED_MESSAGE } from '../ui/shared/models/panel-availability.ts';

/** How long a front closing for a full restart waits for its answers to held presses to be sent. */
const ANSWER_ALLOWANCE_MS = 1000;

/** Answers a held press that no panel will serve: it was not started. Resolves once the answer is sent or its connection is gone. */
function answerUndelivered(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  if (res.destroyed || res.headersSent) return Promise.resolve();
  return new Promise(resolve => {
    const timer = setTimeout(resolve, ANSWER_ALLOWANCE_MS);
    res.once('close', () => { clearTimeout(timer); resolve(); });
    req.resume();
    res.writeHead(503, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', connection: 'close' });
    res.end(JSON.stringify({ error: RESTART_UNDELIVERED_MESSAGE, details: { code: RESTART_UNDELIVERED_CODE } }));
  });
}

export function createPanelFront(port: number) {
  let backend: number | null = null, closing = false;
  /** Requests waiting for a panel; `answer` is how a press is told it was not started when none will come. */
  const waiting = new Set<{ run: (port: number) => void; answer?: () => Promise<void> }>();
  const upgrades = new Set<Duplex>();
  const hostReads = new Set<() => void>();
  const events = new EventEmitter();
  let inFlight = 0;
  const drained = new Set<(complete: boolean) => void>();
  function track() {
    inFlight++;
    let complete = false;
    return () => {
      if (complete) return;
      complete = true;
      if (--inFlight === 0) { for (const resolve of drained) resolve(true); drained.clear(); }
    };
  }
  function dispatch(run: (port: number) => void, closed: (remove: () => void) => void, answer?: () => Promise<void>) {
    if (closing) return;
    if (backend !== null) return run(backend);
    const held = { run, answer };
    waiting.add(held);
    closed(() => { if (waiting.delete(held)) events.emit('unqueued'); });
    events.emit('queued');
  }
  const server = http.createServer((req, res) => {
    // A read needs no answer when the front closes: the page reads again from the panel that comes back.
    const answer = ['GET', 'HEAD', 'OPTIONS'].includes(req.method ?? 'GET') ? undefined : () => answerUndelivered(req, res);
    const replayable = req.method === 'GET' && /^\/api\/host(?:\?|$)/.test(req.url ?? '')
      && !req.headers['transfer-encoding'] && (!req.headers['content-length'] || req.headers['content-length'] === '0');
    const run = (target: number) => {
      if (res.destroyed) return;
      const done = track();
      const eventsStream = /^\/api\/events(?:\?|$)/.test(req.url ?? '');
      let held = false;
      res.once('close', done);
      const upstream = http.request({ host: '127.0.0.1', port: target, method: req.method, path: req.url, headers: { ...req.headers, [CLIENT_PORT_HEADER]: String(req.socket.remotePort ?? '') }, agent: false }, response => {
        hostReads.delete(hold);
        if (held) { response.destroy(); return; }
        if (eventsStream) done();
        res.writeHead(response.statusCode ?? 502, response.headers);
        response.on('error', () => res.destroy());
        response.pipe(res);
      });
      const hold = () => {
        if (held || res.headersSent || res.destroyed) return;
        held = true;
        hostReads.delete(hold);
        res.off('close', done);
        res.off('close', onClose);
        done();
        upstream.destroy();
        dispatch(run, remove => res.once('close', remove), answer);
      };
      if (replayable) hostReads.add(hold);
      upstream.on('error', () => { hostReads.delete(hold); if (!held && !res.destroyed) { if (!res.headersSent) res.writeHead(502); res.end(); } });
      const onClose = () => { hostReads.delete(hold); upstream.destroy(); };
      res.once('close', onClose);
      if (replayable) { req.resume(); upstream.end(); }
      else req.pipe(upstream);
    };
    dispatch(run, remove => res.once('close', remove), answer);
  });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    upgrades.add(socket);
    socket.once('close', () => upgrades.delete(socket));
    dispatch(target => {
      if (socket.destroyed) return;
      const done = track();
      socket.once('close', done);
      const upstream = net.connect(target, '127.0.0.1', () => {
        const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
        for (let i = 0; i < req.rawHeaders.length; i += 2) if (req.rawHeaders[i].toLowerCase() !== CLIENT_PORT_HEADER) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
        lines.push(`${CLIENT_PORT_HEADER}: ${req.socket.remotePort ?? ''}`);
        upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
        if (head.length) upstream.write(head);
        socket.pipe(upstream).pipe(socket);
      });
      upstream.once('data', done);
      upstream.once('close', done);
      upstream.on('error', () => socket.destroy());
      socket.on('error', () => upstream.destroy());
      socket.on('close', () => upstream.destroy());
    }, remove => socket.once('close', remove));
  });
  return {
    events,
    holdHostReads: () => { for (const hold of [...hostReads]) hold(); },
    drain: (timeoutMs = 0) => inFlight === 0 ? Promise.resolve(true) : new Promise<boolean>(resolve => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (complete: boolean) => { clearTimeout(timer); drained.delete(finish); resolve(complete); };
      drained.add(finish);
      if (timeoutMs) timer = setTimeout(() => finish(false), timeoutMs);
    }),
    listen: () => new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', () => { server.off('error', reject); resolve(); }); }),
    select(target: number | null) {
      backend = target;
      if (target !== null) for (const held of [...waiting]) { waiting.delete(held); held.run(target); }
    },
    /**
     * Stops serving. For a full restart (`restarting`), the next panel starts in another process once this port is closed,
     * so no panel will serve a press still held here: each is answered that it was not started, never dropped, and the page
     * says so rather than sending it again. Other held requests close with their connections.
     */
    async close({ restarting = false } = {}) {
      closing = true;
      const held = [...waiting];
      waiting.clear();
      for (const socket of upgrades) socket.destroy();
      const stopped = new Promise<void>((resolve, reject) => server.close(error => error && (error as NodeJS.ErrnoException).code !== 'ERR_SERVER_NOT_RUNNING' ? reject(error) : resolve()));
      stopped.catch(() => {});
      if (restarting) await Promise.all(held.map(request => request.answer?.()));
      server.closeAllConnections();
      await stopped;
    },
  };
}
