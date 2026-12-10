// Selected-owner, source-only panel extensions. This is hosting, not a feature registry.
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { containedPath, resolvePluginCatalog } from './extension-catalog.ts';
import { resolvePluginModule } from './component-resolver.ts';
import { pluginServiceContext, type PluginServiceContext } from './plugin-service.ts';
import { HttpError, readJson, sendJson } from './http.ts';

export const PANEL_EXTENSION_VERSION = 1;
export class PanelExtensionError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) { super(message); this.status = [400, 403, 404, 409, 413, 503].includes(status) ? status : 400; }
}
export interface PanelExtensionContext extends PluginServiceContext {
  version: 1;
  signal: AbortSignal;
  /** Optional, version-negotiated server capabilities. No device is started by discovery. */
  capabilities: Readonly<Record<string, unknown>>;
}
export interface PanelExtensionInstance {
  version: 1;
  browser: { entry: string; files: string[]; styles?: string[] };
  request(action: string, method: string, body: unknown): unknown | Promise<unknown>;
  busy?(): boolean;
  close?(): unknown;
}
interface Loaded { identity: string; key: string; root: string; instance: PanelExtensionInstance; abort: AbortController; descriptor: { key: string; entry: string; styles: string[]; api: string; version: number } }
const EXPORT = 'panel-extension';
const deadline = async (work: unknown, ms: number) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { await Promise.race([Promise.resolve(work), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Panel extension cleanup timed out')), ms); })]); }
  finally { clearTimeout(timer); }
};

export class PanelExtensions {
  private loaded = new Map<string, Loaded>();
  private closed = false;
  private refreshing: Promise<void> | null = null;
  private problems: string[] = [];
  private executed = new Map<string, string>();
  private blocked = false;
  private core: string;
  private workspace: string;
  private capabilities: () => Readonly<Record<string, unknown>>;
  constructor(core: string, workspace: string, capabilities: () => Readonly<Record<string, unknown>> = () => ({})) { this.core = core; this.workspace = workspace; this.capabilities = capabilities; }
  get busy() { return [...this.loaded.values()].some(e => e.instance.busy?.()); }
  private async retire(entry: Loaded) {
    this.loaded.delete(entry.key); entry.abort.abort();
    await deadline(Promise.resolve().then(() => entry.instance.close?.()), 5000);
  }
  async refresh(): Promise<void> {
    if (this.closed || this.blocked) return;
    if (this.refreshing) return this.refreshing;
    this.refreshing = this.reconcile().finally(() => { this.refreshing = null; });
    return this.refreshing;
  }
  private async reconcile() {
    const catalog = await resolvePluginCatalog(this.workspace, this.core);
    const owners = catalog.selected.filter(p => p.meta.exports?.[EXPORT]);
    this.problems = [...catalog.problems];
    const wanted = new Set(owners.map(p => p.key));
    for (const entry of [...this.loaded.values()]) if (!wanted.has(entry.key)) await this.retire(entry);
    for (const owner of owners) {
      try {
        const resolved = await resolvePluginModule(owner, owner.sourceRoot, owner.meta.exports![EXPORT], this.workspace, this.core, catalog, { runtime: 'source' });
        const context = await pluginServiceContext(owner, this.workspace, this.core, resolved.runtimeRoot);
        const bytes = await fs.readFile(resolved.file);
        const identity = createHash('sha256').update(bytes).update(JSON.stringify([owner.key, resolved.file])).digest('hex');
        const current = this.loaded.get(owner.key);
        if (current?.identity === identity) continue;
        if (current) await this.retire(current);
        // Never re-evaluate changed executed modules as if their dependency graph could be unloaded.
        if (this.executed.has(owner.key) && this.executed.get(owner.key) !== identity) throw new PanelExtensionError('Panel extension code changed; restart the panel', 409);
        const abort = new AbortController();
        const module = await import(pathToFileURL(resolved.file).href);
        this.executed.set(owner.key, identity);
        if (typeof module.createPanelExtension !== 'function') throw new Error('Missing createPanelExtension factory');
        let instance: PanelExtensionInstance | undefined;
        try {
          instance = await module.createPanelExtension({ ...context, version: 1, signal: abort.signal, capabilities: Object.freeze({ ...this.capabilities() }) }) as PanelExtensionInstance;
          if (instance?.version !== 1 || typeof instance.request !== 'function' || !instance.browser || !Array.isArray(instance.browser.files) || instance.browser.files.length > 32) throw new Error('Unsupported panel extension contract');
          for (const file of instance.browser.files) {
            if (typeof file !== 'string' || !/^[\w./-]+\.(?:m?js|css|json)$/.test(file)) throw new Error('Invalid extension asset');
            await containedPath(owner.sourceRoot, file);
          }
          if (!instance.browser.files.includes(instance.browser.entry) || !/\.m?js$/.test(instance.browser.entry) || (instance.browser.styles ?? []).some(f => !instance!.browser.files.includes(f) || !f.endsWith('.css'))) throw new Error('Undeclared browser entry/style');
          if (this.closed) throw new Error('Panel extensions are closed');
          const prefix = `/panel-extensions/${encodeURIComponent(owner.key)}/`;
          this.loaded.set(owner.key, { identity, key: owner.key, root: owner.sourceRoot, instance, abort, descriptor: { key: owner.key, version: 1, entry: prefix + instance.browser.entry, styles: (instance.browser.styles ?? []).map(f => prefix + f), api: `/api/panel-extensions/${encodeURIComponent(owner.key)}/` } });
        } catch (error) { abort.abort(); await deadline(Promise.resolve().then(() => instance?.close?.()), 5000); throw error; }
      } catch (error) { this.problems.push(`${owner.key}: ${(error as Error).message}`); }
    }
  }
  async status() {
    await this.refresh();
    return { version: 1, extensions: [...this.loaded.values()].map(e => e.descriptor), problems: this.problems };
  }
  async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (pathname === '/api/panel-extensions' && req.method === 'GET') { sendJson(res, 200, await this.status()); return true; }
    const asset = pathname.startsWith('/panel-extensions/'), api = pathname.startsWith('/api/panel-extensions/');
    if (!asset && !api) return false;
    await this.refresh();
    if (this.closed) throw new HttpError(503, 'Panel extensions are closed');
    const prefix = asset ? '/panel-extensions/' : '/api/panel-extensions/';
    const at = pathname.indexOf('/', prefix.length);
    if (at < 0) throw new HttpError(404, 'Extension route not found');
    let key: string;
    try { key = decodeURIComponent(pathname.slice(prefix.length, at)); } catch { throw new HttpError(400, 'Invalid extension owner'); }
    const entry = this.loaded.get(key), relative = pathname.slice(at + 1);
    if (!entry || !relative || relative.includes('%')) throw new HttpError(404, 'Extension unavailable');
    if (asset) {
      if (!['GET', 'HEAD'].includes(req.method ?? '')) throw new HttpError(405, 'Method not allowed');
      if (!entry.instance.browser.files.includes(relative)) throw new HttpError(404, 'Undeclared extension asset');
      const file = await containedPath(entry.root, relative), stat = await fs.stat(file);
      if (stat.size > 2 * 1024 * 1024) throw new HttpError(413, 'Extension asset too large');
      const data = await fs.readFile(file);
      res.writeHead(200, { 'content-type': relative.endsWith('.css') ? 'text/css; charset=utf-8' : relative.endsWith('.json') ? 'application/json' : 'text/javascript; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(req.method === 'HEAD' ? undefined : data); return true;
    }
    if (!/^[a-z][a-z0-9/-]{0,80}$/.test(relative) || !['GET', 'POST', 'PUT', 'DELETE'].includes(req.method ?? '')) throw new HttpError(400, 'Invalid extension operation');
    try {
      const body = req.method === 'GET' ? null : await readJson(req);
      if (entry.abort.signal.aborted) throw new PanelExtensionError('Extension retired', 409);
      const value = await entry.instance.request(relative, req.method!, body);
      if (entry.abort.signal.aborted) throw new PanelExtensionError('Extension retired', 409);
      sendJson(res, 200, value); return true;
    } catch (error) { if (error instanceof PanelExtensionError) throw new HttpError(error.status, error.message); throw error; }
  }
  async invalidate() {
    this.blocked = true;
    this.problems = ['Panel extension code changed; restart the panel'];
    await this.refreshing;
    await Promise.all([...this.loaded.values()].map(e => this.retire(e)));
  }
  async close() {
    this.closed = true; await this.refreshing;
    await Promise.all([...this.loaded.values()].map(e => this.retire(e)));
  }
}
