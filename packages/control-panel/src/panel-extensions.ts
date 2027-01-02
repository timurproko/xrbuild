// Selected-owner, source-only panel extensions. This is hosting, not a feature registry.
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { containedPath, resolvePluginCatalog, type PluginCatalog } from './extension-catalog.ts';
import { resolvePluginModule } from './component-resolver.ts';
import { pluginServiceContext, type PluginServiceContext } from './plugin-service.ts';
import { HttpError, readJson, sendJson } from './http.ts';
import type { InputCaptureTargetsV1 } from './capture-targets.ts';
import type { RawHandPublicationsV1 } from './raw-hand-publications.ts';
import type { WebXrHandPublicationsV1 } from './webxr-hand-publications.ts';
import type { DeliveredAppInputV1 } from './delivered-app-input.ts';
import type { RecordedInputV1 } from '@app/runtime/recorded-input';
import type { InputActivityV1 } from './recorded-input.ts';
import type { PanelActivityV1 } from './activity-log.ts';
import { AGENTS_PLUGIN_ID, type AgentsServiceV1, type AppAiStorage } from './agents-contract.ts';
export interface PanelExtensionCapabilityScope { readonly owner: string; readonly workspace: string; readonly signal: AbortSignal }
export type PanelExtensionCapabilities = Readonly<Record<string, unknown> & { deliveredAppInputV1?: DeliveredAppInputV1; inputCaptureTargetsV1?: InputCaptureTargetsV1; rawHandPublicationsV1?: RawHandPublicationsV1; webxrHandPublicationsV1?: WebXrHandPublicationsV1; recordedInputV1?: RecordedInputV1; inputActivityV1?: InputActivityV1; panelActivityV1?: PanelActivityV1; appAiStorageV1?(appId: string): Promise<AppAiStorage | undefined> }>;

export const PANEL_EXTENSION_VERSION = 1;
export class PanelExtensionError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) { super(message); this.status = [400, 403, 404, 409, 413, 503].includes(status) ? status : 400; }
}
export interface PanelExtensionContext extends PluginServiceContext {
  version: 1;
  signal: AbortSignal;
  /** Optional, version-negotiated server capabilities. No device is started by discovery. */
  capabilities: PanelExtensionCapabilities;
  /** The user's XR Build folder that new recordings go to, given only when the panel was started with its own; absent means `%USERPROFILE%\.xrbuild`. */
  userHome?: string;
}
export interface PanelExtensionInstance {
  version: 1;
  browser: { entry: string; files: string[]; styles?: string[] };
  request(action: string, method: string, body: unknown): unknown | Promise<unknown>;
  busy?(): boolean;
  close?(): unknown;
  /** The agents contract's in-process service, offered by the Agents plugin only. */
  agents?: AgentsServiceV1;
}
const validAgents = (value: unknown): value is AgentsServiceV1 => !!value && typeof value === 'object' && (value as AgentsServiceV1).version === 1
  && ['availability', 'chat', 'image'].every(name => typeof (value as Record<string, unknown>)[name] === 'function');
interface Loaded { identity: string; key: string; root: string; instance: PanelExtensionInstance; abort: AbortController; activity: object; descriptor: { key: string; entry: string; styles: string[]; api: string; version: number } }
const EXPORT = 'panel-extension';
const ACTIVATION_TIMEOUT = 'Panel extension activation timed out';
const deadline = async (work: unknown, ms: number) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try { await Promise.race([Promise.resolve(work), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Panel extension cleanup timed out')), ms); })]); }
  finally { clearTimeout(timer); }
};

// Cancellation also covers module evaluation/factories that ignore their signal.
async function activation<T>(work: Promise<T>, abort: AbortController): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel = () => {};
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => {
      cancel = () => reject(new Error('Panel extension activation cancelled'));
      abort.signal.addEventListener('abort', cancel, { once: true });
      if (abort.signal.aborted) cancel();
      timer = setTimeout(() => { reject(new Error(ACTIVATION_TIMEOUT)); abort.abort(); }, 5000);
    })]);
  } finally { clearTimeout(timer); abort.signal.removeEventListener('abort', cancel); }
}

export class PanelExtensions {
  private loaded = new Map<string, Loaded>();
  private pending = new Set<AbortController>();
  private cleanups = new WeakMap<object, Promise<void>>();
  private closed = false;
  private refreshing: Promise<void> | null = null;
  private problems: string[] = [];
  private executed = new Map<string, string>();
  private failed = new Map<string, string>();
  private blocked = false;
  private reconciled = false;
  private restartOwners = new Set<string>();
  private wanted = new Set<string>();
  private core: string;
  private workspace: string;
  private capabilities: (scope: PanelExtensionCapabilityScope) => PanelExtensionCapabilities;
  private userHome: () => string | undefined;
  constructor(core: string, workspace: string, capabilities: (scope: PanelExtensionCapabilityScope) => PanelExtensionCapabilities = () => ({}), userHome: () => string | undefined = () => undefined) { this.core = core; this.workspace = workspace; this.capabilities = capabilities; this.userHome = userHome; }
  /** The browser files of every loaded extension, as paths on disk: part of what a page runs, though they are not in ui/. */
  browserFiles(): string[] { return [...this.loaded.values()].flatMap(e => e.instance.browser.files.map(file => path.join(e.root, file))); }
  /** The agents service of the loaded Agents plugin, or null while it is disabled, unavailable or offers none. */
  agents(): AgentsServiceV1 | null {
    for (const entry of this.loaded.values()) if (entry.key.slice(entry.key.indexOf(':') + 1) === AGENTS_PLUGIN_ID && validAgents(entry.instance.agents)) return entry.instance.agents;
    return null;
  }
  /** Whether a first reconcile has completed; until then an empty status is not an answer. */
  get hasReconciled() { return this.reconciled; }
  has(key: string) { return this.loaded.has(key); }
  needsRestart(key?: string): boolean {
    return key ? this.failed.has(key) || this.restartOwners.has(key) || this.blocked && this.executed.has(key)
      : [...this.wanted].some(owner => this.needsRestart(owner));
  }
  private unavailable(key: string, status = 404) {
    return new HttpError(status, 'Plugin panel extension is unavailable', { code: 'panel-extension-unavailable', recovery: this.needsRestart(key) ? 'restart' : null });
  }
  /** Calls a loaded extension's own operation from inside the panel, as its browser route would. */
  async invoke(key: string, action: string, method: string, body?: unknown): Promise<unknown> {
    const entry = this.loaded.get(key);
    if (!entry) return undefined;
    return entry.instance.request(action, method, body);
  }
  get busy() { return this.pending.size > 0 || [...this.loaded.values()].some(e => e.instance.busy?.()); }
  activities(): object[] { return [...this.pending, ...[...this.loaded.values()].filter(e => e.instance.busy?.()).map(e => e.activity)]; }
  private cleanup(instance?: PanelExtensionInstance): Promise<void> {
    if (!instance || !['object', 'function'].includes(typeof instance)) return Promise.resolve();
    let work = this.cleanups.get(instance);
    if (!work) { work = deadline(Promise.resolve().then(() => instance.close?.()), 5000); this.cleanups.set(instance, work); }
    return work;
  }
  private async retire(entry: Loaded) {
    if (this.loaded.get(entry.key) === entry) this.loaded.delete(entry.key);
    entry.abort.abort(); await this.cleanup(entry.instance);
  }
  async refresh(prepared?: PluginCatalog): Promise<void> {
    if (this.closed || this.blocked) return;
    if (this.refreshing) return this.refreshing;
    this.refreshing = this.reconcile(prepared).finally(() => { this.refreshing = null; });
    return this.refreshing;
  }
  private async reconcile(prepared?: PluginCatalog) {
    const catalog = prepared ?? await resolvePluginCatalog(this.workspace, this.core);
    const owners = catalog.selected.filter(p => p.meta.exports?.[EXPORT]);
    this.problems = [...catalog.problems];
    const wanted = this.wanted = new Set(owners.map(p => p.key));
    for (const key of this.restartOwners) if (!wanted.has(key)) this.restartOwners.delete(key);
    for (const entry of [...this.loaded.values()]) if (!wanted.has(entry.key)) await this.retire(entry);
    for (const owner of owners) {
      if (this.closed || this.blocked) break;
      try {
        const resolved = await resolvePluginModule(owner, owner.sourceRoot, owner.meta.exports![EXPORT], this.workspace, this.core, catalog, { runtime: 'source' });
        const context = await pluginServiceContext(owner, this.workspace, this.core, resolved.runtimeRoot);
        const bytes = await fs.readFile(resolved.file);
        const identity = createHash('sha256').update(bytes).update(JSON.stringify([owner.key, resolved.file])).digest('hex');
        const current = this.loaded.get(owner.key);
        if (current?.identity === identity) continue;
        if (current) await this.retire(current);
        // Never re-evaluate changed executed modules as if their dependency graph could be unloaded.
        if (this.executed.has(owner.key) && this.executed.get(owner.key) !== identity) {
          this.restartOwners.add(owner.key);
          throw new PanelExtensionError('Panel extension code changed; restart the panel', 409);
        }
        this.restartOwners.delete(owner.key);
        if (this.failed.has(owner.key)) throw new Error(this.failed.get(owner.key));
        if (this.closed || this.blocked) break;
        const abort = new AbortController(); this.pending.add(abort);
        let instance: PanelExtensionInstance | undefined;
        let work: Promise<PanelExtensionInstance> | undefined;
        try {
          work = (async () => {
            this.executed.set(owner.key, identity);
            const module = await import(pathToFileURL(resolved.file).href);
            if (abort.signal.aborted) throw new Error('Panel extension activation cancelled');
            if (typeof module.createPanelExtension !== 'function') throw new Error('Missing createPanelExtension factory');
            const userHome = this.userHome();
            const created = await module.createPanelExtension({ ...context, ...(userHome ? { userHome } : {}), version: 1, signal: abort.signal, capabilities: Object.freeze({ ...this.capabilities(Object.freeze({ owner: owner.key, workspace: this.workspace, signal: abort.signal })) }) }) as PanelExtensionInstance;
            instance = created;
            // A cancelled race can finish much later. It must clean up, never publish an instance.
            if (abort.signal.aborted) { await this.cleanup(created); throw new Error('Panel extension activation cancelled'); }
            if (created?.version !== 1 || typeof created.request !== 'function' || !created.browser || !Array.isArray(created.browser.files) || created.browser.files.length > 32) throw new Error('Unsupported panel extension contract');
            for (const file of created.browser.files) {
              if (typeof file !== 'string' || !/^[\w./-]+\.(?:m?js|css|json)$/.test(file)) throw new Error('Invalid extension asset');
              await containedPath(owner.sourceRoot, file);
            }
            if (!created.browser.files.includes(created.browser.entry) || !/\.m?js$/.test(created.browser.entry) || (created.browser.styles ?? []).some(f => !created.browser.files.includes(f) || !f.endsWith('.css'))) throw new Error('Undeclared browser entry/style');
            if (abort.signal.aborted) { await this.cleanup(created); throw new Error('Panel extension activation cancelled'); }
            return created;
          })();
          const ready = await activation(work, abort);
          if (this.closed || this.blocked || abort.signal.aborted) throw new Error('Panel extension activation cancelled');
          const prefix = `/panel-extensions/${encodeURIComponent(owner.key)}/`;
          this.loaded.set(owner.key, { identity, key: owner.key, root: owner.sourceRoot, instance: ready, abort, activity: abort, descriptor: { key: owner.key, version: 1, entry: prefix + ready.browser.entry, styles: (ready.browser.styles ?? []).map(f => prefix + f), api: `/api/panel-extensions/${encodeURIComponent(owner.key)}/` } });
        } catch (error) {
          const message = `${(error as Error).message}; restart the panel`;
          this.failed.set(owner.key, message);
          // A timeout is transient: once the late attempt has settled, the next read activates again. While it
          // runs the entry stays, so polls never stack a second attempt on a factory that ignores its signal.
          if ((error as Error).message === ACTIVATION_TIMEOUT && work) {
            const forgive = () => { if (this.failed.get(owner.key) === message) this.failed.delete(owner.key); };
            work.then(forgive, forgive);
          }
          abort.abort(); await this.cleanup(instance); throw error;
        }
        finally { this.pending.delete(abort); }
      } catch (error) { this.problems.push(`${owner.key}: ${(error as Error).message}`); }
    }
    this.reconciled = true;
  }
  async status({ reconcile = true } = {}) {
    if (reconcile) await this.refresh();
    return { version: 1, extensions: [...this.loaded.values()].map(e => e.descriptor), problems: this.problems };
  }
  /** Without reconcile, the request is answered from the extensions already loaded, without reading their declarations. */
  async handle(req: IncomingMessage, res: ServerResponse, { reconcile = true, updateRestartPending = false } = {}): Promise<boolean> {
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (pathname === '/api/panel-extensions' && req.method === 'GET') { sendJson(res, 200, { ...await this.status({ reconcile }), updateRestartPending }); return true; }
    const asset = pathname.startsWith('/panel-extensions/'), api = pathname.startsWith('/api/panel-extensions/');
    if (!asset && !api) return false;
    if (reconcile) await this.refresh();
    if (this.closed) throw new HttpError(503, 'Panel extensions are closed');
    const prefix = asset ? '/panel-extensions/' : '/api/panel-extensions/';
    const at = pathname.indexOf('/', prefix.length);
    if (at < 0) throw new HttpError(404, 'Extension route not found');
    let key: string;
    try { key = decodeURIComponent(pathname.slice(prefix.length, at)); } catch { throw new HttpError(400, 'Invalid extension owner'); }
    const entry = this.loaded.get(key), relative = pathname.slice(at + 1);
    if (!relative || relative.includes('%')) throw new HttpError(404, 'Extension route not found');
    if (!entry) throw this.unavailable(key);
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
      if (entry.abort.signal.aborted) throw this.unavailable(key, 409);
      const wasBusy = entry.instance.busy?.() ?? false;
      const value = await entry.instance.request(relative, req.method!, body);
      if (req.method !== 'GET' || !wasBusy && entry.instance.busy?.()) entry.activity = {};
      if (entry.abort.signal.aborted) throw this.unavailable(key, 409);
      sendJson(res, 200, value); return true;
    } catch (error) { if (error instanceof PanelExtensionError) throw new HttpError(error.status, error.message, { code: 'panel-extension-operation' }); throw error; }
  }
  async invalidate() {
    this.blocked = true;
    this.problems = ['Panel extension code changed; restart the panel'];
    await this.drain();
  }
  private async drain() {
    // Do not await refresh before delivering cancellation to a factory still inside it.
    for (const abort of this.pending) abort.abort();
    const work = [...this.loaded.values()].map(e => this.retire(e));
    if (this.refreshing) work.push(deadline(this.refreshing, 5000));
    await Promise.all(work);
  }
  async close() {
    this.closed = true; await this.drain();
  }
}
