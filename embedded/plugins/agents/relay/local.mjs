// The relay as a local HTTP server over an in-memory store: for tests and for trying the flow without a Cloudflare account.
// It runs the same createRelay code the Worker runs.
import http from 'node:http';
import { createRelay } from './core.mjs';

/** The part of a Durable Object's storage the relay uses, over a Map. */
export function memoryStorage() {
  const map = new Map();
  return {
    async get(key) { const value = map.get(key); return value === undefined ? undefined : structuredClone(value); },
    async put(key, value) { map.set(key, structuredClone(value)); },
    async delete(key) { return map.delete(key); },
    async list({ prefix = '', end, limit } = {}) {
      const keys = [...map.keys()].filter(key => key.startsWith(prefix) && (end === undefined || key < end)).sort();
      return new Map(keys.slice(0, limit ?? keys.length).map(key => [key, structuredClone(map.get(key))]));
    },
  };
}

export async function startLocalRelay({ env, fetch, now, storage = memoryStorage(), port = 0 }) {
  const relay = createRelay({ storage, env, fetch, now });
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const controller = new AbortController();
    res.on('close', () => { if (!res.writableEnded) controller.abort(); });
    const request = new Request(`http://127.0.0.1${req.url}`, { method: req.method, headers: req.headers, signal: controller.signal, ...(chunks.length && !['GET', 'HEAD'].includes(req.method) ? { body: Buffer.concat(chunks) } : {}) });
    const response = await relay.handle(request);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (!response.body) return res.end();
    for await (const chunk of response.body) res.write(chunk);
    res.end();
  });
  await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
  return { address: `http://127.0.0.1:${server.address().port}`, storage, close: () => { server.closeAllConnections?.(); return new Promise(resolve => server.close(resolve)); } };
}
