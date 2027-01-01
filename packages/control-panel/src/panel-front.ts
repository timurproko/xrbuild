import http from 'node:http';
import net from 'node:net';
import { EventEmitter } from 'node:events';
import type { Duplex } from 'node:stream';
import { CLIENT_PORT_HEADER } from './client-port.ts';

export function createPanelFront(port: number) {
  let backend: number | null = null, closing = false;
  const waiting = new Set<(port: number) => void>();
  const upgrades = new Set<Duplex>();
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
  function dispatch(run: (port: number) => void, closed: (remove: () => void) => void) {
    if (closing) return;
    if (backend !== null) return run(backend);
    waiting.add(run);
    closed(() => waiting.delete(run));
    events.emit('queued');
  }
  const server = http.createServer((req, res) => {
    dispatch(target => {
      if (res.destroyed) return;
      const done = track();
      const eventsStream = /^\/api\/events(?:\?|$)/.test(req.url ?? '');
      res.once('close', done);
      const upstream = http.request({ host: '127.0.0.1', port: target, method: req.method, path: req.url, headers: { ...req.headers, [CLIENT_PORT_HEADER]: String(req.socket.remotePort ?? '') }, agent: false }, response => {
        if (eventsStream) done();
        res.writeHead(response.statusCode ?? 502, response.headers);
        response.on('error', () => res.destroy());
        response.pipe(res);
      });
      upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
      res.on('close', () => upstream.destroy());
      req.pipe(upstream);
    }, remove => res.once('close', remove));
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
    drain: (timeoutMs = 0) => inFlight === 0 ? Promise.resolve(true) : new Promise<boolean>(resolve => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (complete: boolean) => { clearTimeout(timer); drained.delete(finish); resolve(complete); };
      drained.add(finish);
      if (timeoutMs) timer = setTimeout(() => finish(false), timeoutMs);
    }),
    listen: () => new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', () => { server.off('error', reject); resolve(); }); }),
    select(target: number | null) {
      backend = target;
      if (target !== null) for (const run of [...waiting]) { waiting.delete(run); run(target); }
    },
    close: () => new Promise<void>((resolve, reject) => {
      closing = true;
      waiting.clear();
      for (const socket of upgrades) socket.destroy();
      server.close(error => error && (error as NodeJS.ErrnoException).code !== 'ERR_SERVER_NOT_RUNNING' ? reject(error) : resolve());
      server.closeAllConnections();
    }),
  };
}
