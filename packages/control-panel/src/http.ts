// HTTP plumbing: local-only request checks, JSON bodies and replies, static files, and the
// Server-Sent Events stream the UI listens to.
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { isInside } from './projects.ts';
import type { EventBus } from './platform/events.ts';

/**
 * Local-only access (design D11): the Host header must name the panel on a loopback name
 * (blocks DNS rebinding), and every state-changing request must come from the panel's own
 * origin (blocks other sites). Returns the reason for a rejection, or null.
 */
export function checkRequest(method: string, headers: Record<string, string | string[] | undefined>, port: number): string | null {
  const allowed = [`127.0.0.1:${port}`, `localhost:${port}`];
  const host = String(headers.host ?? '').toLowerCase();
  if (!allowed.includes(host)) return `host "${host}" is not the panel`;
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return null;
  const origin = String(headers.origin ?? '').toLowerCase();
  if (!allowed.map((h) => `http://${h}`).includes(origin)) return `origin "${origin}" is not the panel`;
  return null;
}

export class HttpError extends Error {
  readonly status: number;
  readonly details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(data);
}

export async function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > limit) throw new HttpError(413, `request body larger than ${limit} bytes`);
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks);
}

export async function readJson<T>(req: IncomingMessage): Promise<T> {
  const body = await readBody(req, 1_000_000);
  if (!body.length) return {} as T;
  try {
    return JSON.parse(body.toString('utf8')) as T;
  } catch {
    throw new HttpError(400, 'body is not valid JSON');
  }
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wasm': 'application/wasm',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * The nightly CI records which repository files each browser test's page was served, because the test's own process
 * never loads them. When XRB_SERVED_MODULES_FILE names a file, every file the panel sends appends one NDJSON line to it,
 * keyed by the test file that is running (XRB_SERVED_TEST, which a browser test's child servers inherit, else this
 * process's entry script). Lines are short, so concurrent test processes appending to one file stay whole.
 */
function recordServedFile(file: string): void {
  const log = process.env.XRB_SERVED_MODULES_FILE;
  if (!log) return;
  fs.appendFileSync(log, `${JSON.stringify({ test: process.env.XRB_SERVED_TEST || process.argv[1], file })}\n`);
}

/**
 * The file `urlPath` (still percent-encoded) names under `root`: a path that leaves `root`, by name or through a link,
 * is refused, and a folder resolves to its index.html. One guard serves every file the panel sends, transformed or not.
 */
export function resolveServedFile(root: string, urlPath: string): { file: string; rel: string; stat: fs.Stats } {
  let rel: string;
  try {
    rel = decodeURIComponent(urlPath.split(/[?#]/)[0]);
  } catch {
    throw new HttpError(400, 'bad path');
  }
  rel = rel.replace(/^\/+/, '');
  if (rel.includes('\0') || !isInside(root, rel)) throw new HttpError(403, 'path outside the served folder');
  let file = path.resolve(root, rel);
  let stat = fs.statSync(file, { throwIfNoEntry: false });
  if (stat?.isDirectory()) {
    file = path.join(file, 'index.html');
    stat = fs.statSync(file, { throwIfNoEntry: false });
  }
  if (!stat?.isFile()) throw new HttpError(404, `not found: ${rel}`);
  const realRoot = fs.realpathSync.native(root), realFile = fs.realpathSync.native(file);
  if (!isInside(realRoot, realFile)) throw new HttpError(403, 'path outside the served folder');
  recordServedFile(file);
  return { file, rel, stat };
}

/** Serves `urlPath` (already stripped of its prefix, still percent-encoded) from `root`. */
export function serveStatic(res: ServerResponse, root: string, urlPath: string, cacheControl = 'no-store'): void {
  const { file, stat } = resolveServedFile(root, urlPath);
  res.writeHead(200, {
    'content-type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': stat.size,
    'cache-control': cacheControl,
  });
  // Not pipe(): it leaves the file open when the page goes away mid-response, as a replaced prerendered page does, and each
  // such file holds one of the process's file handles until every open fails with EMFILE. pipeline closes the file and ends
  // the response on any failure; with the headers already sent, nothing more can be told to the page.
  pipeline(fs.createReadStream(file), res, () => {});
}

const eventMessage = (type: string, data: unknown) => `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;

/** Server-Sent Events: every connected UI gets every event. */
export class EventHub {
  private readonly clients = new Set<ServerResponse>();
  private readonly pages = new Map<ServerResponse, string>();

  forward(bus: EventBus): () => void {
    return bus.subscribeAll(({ type, payload }) => this.send(type, payload));
  }

  /** `missed`: events for this page alone, about what changed before it connected. */
  attach(res: ServerResponse, missed: Array<{ type: string; data: unknown }> = [], page?: string): void {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    res.write(': connected\n\n');
    for (const { type, data } of missed) res.write(eventMessage(type, data));
    this.clients.add(res);
    if (page) this.pages.set(res, page);
    res.on('close', () => { this.clients.delete(res); this.pages.delete(res); });
  }

  send(type: string, data: unknown): void {
    const msg = eventMessage(type, data);
    for (const c of this.clients) c.write(msg);
  }

  /** One id per open stream; a stream that named none is '' and can never confirm. */
  pageIds(): string[] {
    return [...this.clients].map(c => this.pages.get(c) ?? '');
  }

  get size(): number {
    return this.clients.size;
  }

  closeAll(): void {
    for (const c of this.clients) c.end();
    this.clients.clear();
    this.pages.clear();
  }
}

export interface AssetWatcher { close(): void }

/** Data files a panel page fetches; every other `.json` under ui/ (a fixture, a debug app's configuration) is not loaded. */
const LOADED_DATA = new Set(['features/hands/hands-suzanne.json']);
/** Editor temporary and backup names: JetBrains safe write, vim swap files and backups, emacs autosaves. */
const EDITOR_TEMPORARY = /___jb_(?:tmp|old|bak)___$|~$|\.sw[a-p]x?$|^#.*#$/i;

/**
 * True when `rel` (relative to the panel's ui/ folder, forward slashes) is a file a panel page loads: a stylesheet,
 * page or script, or a fetched data file. Dotfiles, editor temporary names and files no page loads (`.d.ts`,
 * Markdown, fixtures) are not, so saving them neither swaps a stylesheet nor refreshes a page.
 */
export function pageAsset(rel: string): boolean {
  const parts = rel.split('/'), name = parts.at(-1) ?? '';
  if (parts.some(part => part.startsWith('.')) || EDITOR_TEMPORARY.test(name) || name.endsWith('.d.ts')) return false;
  return /\.(?:css|html|m?js|tsx?)$/i.test(name) || LOADED_DATA.has(rel);
}

/**
 * Development reload: watches `root` (the panel's browser assets) and reports the changed page assets (see
 * `pageAsset`), as paths relative to `root` with forward slashes, once a burst of saves has settled. A burst holding
 * nothing a page loads reports nothing. A watcher error is logged once and watching stops; the panel keeps running.
 */
export function watchAssets(root: string, onChange: (paths: string[]) => void, o: { debounceMs?: number; log?: (line: string) => void; watch?: typeof fs.watch } = {}): AssetWatcher {
  const pending = new Set<string>();
  let timer: NodeJS.Timeout | null = null, closed = false;
  const flush = () => {
    timer = null;
    // Only page assets count: a folder entry (Windows reports the parent folder as well) and a temporary name do not.
    const paths = [...pending].sort().filter(pageAsset); pending.clear();
    if (!closed && paths.length) onChange(paths);
  };
  const close = () => { if (closed) return; closed = true; if (timer) clearTimeout(timer); timer = null; watcher.close(); };
  const watcher = (o.watch ?? fs.watch)(root, { recursive: true }, (_event, name) => {
    if (closed || !name) return;
    pending.add(name.toString().split(path.sep).join('/'));
    // Settled means quiet for the whole delay since the latest notification, however long the burst lasts.
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, o.debounceMs ?? 100);
  });
  watcher.on('error', e => { if (closed) return; o.log?.(`[panel] development reload stopped: ${e.message}`); close(); });
  return { close };
}
