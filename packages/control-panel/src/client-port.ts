import type { IncomingMessage } from 'node:http';

/**
 * The panel's front process passes every request on to the worker, so the worker's own connection comes from the front,
 * not from the browser. The front names the browser's port in this header, replacing any the browser sent.
 */
export const CLIENT_PORT_HEADER = 'x-xrb-client-port';

/** The port the request's client connected from: the one the front named when the request came through it, else the connection's own. */
export function clientPortOf(req: Pick<IncomingMessage, 'headers' | 'socket'>): number | undefined {
  const named = Number(req.headers[CLIENT_PORT_HEADER]);
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '');
  return local && Number.isInteger(named) && named >= 1 && named <= 65535 ? named : req.socket.remotePort;
}
