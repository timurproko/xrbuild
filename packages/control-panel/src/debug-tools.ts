import fs from 'node:fs/promises';
import path from 'node:path';
import type { DebugOverlayConfig, DebugOverlaySharedOptions } from '@app/runtime/core';
import { composeDebugLayouts } from './debug-layouts.ts';
import type { DebugLayout, DebugOperationState, DebugOverlayOptions } from './debug-layouts.ts';
import { readUserPluginConfigState, writeUserPluginConfigAtCommit } from './plugin-config.ts';
import { validShortcut } from '../ui/shared/models/shortcut.ts';
import { PANEL_DIR } from './env.ts';
import { pathToFileURL } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolvePluginCatalog } from './extension-catalog.ts';
import { resolvePluginModule } from './component-resolver.ts';
import { pluginServiceContext } from './plugin-service.ts';
import { readJson, sendJson, HttpError } from './http.ts';

export const DEBUG_EXPORT = 'debug-module';
interface Instance { resolveLayouts?(ids?: readonly string[]): Promise<{ revision: string; layouts: DebugLayout[]; overlay: DebugOverlayOptions; missingIds: string[] }>; listPresets?(): Promise<{id:string;name:string}[]>; overlayDirectory?(): string; resolvePreset?(choice?: string): Promise<DebugOverlayConfig['preset'] | null>; handle(req: IncomingMessage, res: ServerResponse): boolean | Promise<boolean>; status?(): unknown; close?(): unknown }

/**
 * The Debug module: the core owns the /debug/ page, its route and menu entry; the enabled plugin that exports
 * `debug-module` owns the card library, the board and the preset store. Resolved like the other plugin exports;
 * with the plugin absent or disabled the page, menu entry and app page card are unavailable.
 */
export class DebugTools {
  private identity = '';
  private instance: Instance | null = null;
  private pending: Promise<Instance> | null = null;
  private closed = false;
  private readonly core: string;
  private readonly workspace: string;
  private shared: { at: number; read: Promise<DebugOverlaySharedOptions | null> } | null = null;
  constructor(core: string, workspace: string) { this.core = core; this.workspace = workspace; }
  private async get(): Promise<Instance> {
    if (this.closed) throw new Error('Debug is closed.');
    const catalog = await resolvePluginCatalog(this.workspace, this.core);
    const owners = catalog.selected.filter(plugin => plugin.meta.exports?.[DEBUG_EXPORT]);
    if (owners.length !== 1) throw Object.assign(new Error(owners.length ? 'Debug plugin owners conflict; select one in Plugins.' : 'The Debug plugin is not installed or is disabled; enable it in Plugins.'), { code: 'plugin-unavailable' });
    // Debug is a self-contained source component, not an installed application service. UI assets must
    // remain available even when another component's immutable build generation needs preparation.
    const owner = owners[0], resolved = await resolvePluginModule(owner, owner.sourceRoot, owner.meta.exports![DEBUG_EXPORT], this.workspace, this.core, catalog, { runtime: 'source' });
    const stat = await fs.stat(resolved.file), identity = JSON.stringify([owner.key, resolved.file, stat.mtimeMs, stat.size]);
    if (this.identity && this.identity !== identity) { await this.instance?.close?.(); this.instance = null; this.identity = ''; }
    if (this.instance) return this.instance;
    if (!this.pending) this.pending = (async () => {
      const context = await pluginServiceContext(owner, this.workspace, this.core, resolved.runtimeRoot);
      const module = await import(`${pathToFileURL(resolved.file).href}?debug=${stat.mtimeMs}-${stat.size}`);
      if (typeof module.createDebugTools !== 'function') throw new Error('The Debug plugin has no compatible mount.');
      const instance = await module.createDebugTools({ ...context, core: this.core, workspace: this.workspace, controlsFile: path.join(PANEL_DIR,'ui/design-system/enhancers/dom-controls.js') }) as Instance;
      if (!instance || typeof instance.handle !== 'function') throw new Error('The Debug plugin is incompatible.');
      if (this.closed) { await instance.close?.(); throw new Error('Debug is closed.'); }
      this.identity = identity; this.instance = instance; return instance;
    })().finally(() => { this.pending = null; });
    return this.pending;
  }
  async shortcutState() {
    const catalog = await resolvePluginCatalog(this.workspace, this.core);
    const owners = catalog.selected.filter(plugin => plugin.meta.exports?.[DEBUG_EXPORT]);
    if (owners.length !== 1) throw new HttpError(404, 'Debug is unavailable');
    const owner = owners[0], state = await readUserPluginConfigState(this.workspace, owner.id, owner.meta.config ?? []);
    return { owner, state };
  }
  async shortcut(): Promise<string> {
    const catalog = await resolvePluginCatalog(this.workspace, this.core);
    const owners = catalog.selected.filter(plugin => plugin.meta.exports?.[DEBUG_EXPORT]);
    if (owners.length !== 1) return 'Ctrl+KeyD';
    const state = await readUserPluginConfigState(this.workspace, owners[0].id, owners[0].meta.config ?? []);
    const value = state.values.shortcut ?? 'Ctrl+KeyD';
    if (!validShortcut(value)) throw new Error('Invalid Debug overlay shortcut.');
    return value as string;
  }
  async resolve(choice: string | undefined, panelUrl: string): Promise<DebugOverlayConfig | undefined> {
    if (choice === 'none') return undefined;
    let instance: Instance;
    try { instance = await this.get(); } catch (error) { if ((error as { code?: string }).code === 'plugin-unavailable') return undefined; throw error; }
    const preset = await instance.resolvePreset?.(choice);
    if (!preset) return undefined;
    return { shortcut: await this.shortcut(), module: new URL('/debug/tools/cards.mjs', panelUrl).href, charts: new URL('/charts/index.js', panelUrl).href, preset: structuredClone(preset) };
  }
  /** What an app operation may use of Debug, read once: every stored layout and the shortcut. Null without a usable owner. */
  async operationState(): Promise<DebugOperationState | null> {
    let instance: Instance;
    try { instance = await this.get(); } catch (error) { if ((error as { code?: string }).code === 'plugin-unavailable') return null; throw error; }
    if (!instance.resolveLayouts) return null;
    const { owner, state } = await this.shortcutState(), shortcut = state.values.shortcut ?? 'Ctrl+KeyD';
    if (!validShortcut(shortcut)) throw new HttpError(409, 'The Debug overlay shortcut is invalid; choose another one in Debug');
    const { revision, layouts, overlay } = await instance.resolveLayouts();
    return { owner: owner.key, libraryRevision: revision, shortcutRevision: state.revision, shortcut: shortcut as string, layouts, overlay };
  }
  /**
   * The overlay options and shortcut every running app follows. Running apps ask several times a second, so one read
   * serves them until a panel write clears it, or for two seconds when the files change some other way.
   */
  sharedOptions(): Promise<DebugOverlaySharedOptions | null> {
    if (this.shared && Date.now() - this.shared.at < 2000) return this.shared.read;
    const read = this.operationState().then(state => state && { overlay: { ...state.overlay }, shortcut: state.shortcut });
    this.shared = { at: Date.now(), read };
    read.catch(() => { if (this.shared?.read === read) this.shared = null; });
    return read;
  }
  sharedOptionsChanged(): void { this.shared = null; }
  /** The overlay a panel-owned run shows; without a preset only the shortcut is registered, so a layout can be chosen mid-run. */
  managedConfig(state: Pick<DebugOperationState, 'shortcut'>, preset: DebugOverlayConfig['preset'] | null, panelUrl: string): DebugOverlayConfig {
    return { ...(preset ? {} : { available: false }), shortcut: state.shortcut, module: new URL('/debug/tools/cards.mjs', panelUrl).href, charts: new URL('/charts/index.js', panelUrl).href, preset: structuredClone(preset ?? { cards: [] }) };
  }
  /** Several layouts as one overlay for a running app; null when none of them exists. */
  async composed(layoutIds: readonly string[], panelUrl: string): Promise<DebugOverlayConfig | null> {
    const state = await this.operationState();
    const preset = state && composeDebugLayouts(state.layouts.filter(layout => layoutIds.includes(layout.id)), state.overlay);
    return state && preset ? this.managedConfig(state, preset, panelUrl) : null;
  }
  /** The same overlay for delivery, with the files it needs offline. */
  async portableConfig(state: Pick<DebugOperationState, 'shortcut'>, preset: DebugOverlayConfig['preset']) {
    const cardsDir = (await this.get()).overlayDirectory?.();
    if (!cardsDir) throw new Error('The Debug plugin cannot provide portable overlay files.');
    return { config: { ...this.managedConfig(state, preset, 'http://127.0.0.1/'), module: './xrb-debug/cards.mjs', charts: './xrb-debug/charts/index.js' }, cardsDir, chartsDir: path.join(this.core, 'packages/charts/src') };
  }
  async listPresets() { return (await this.get()).listPresets?.() ?? []; }
  async available(): Promise<boolean> { try { await this.get(); return true; } catch { return false; } }
  async status() {
    try {
      await this.get();
      return { available: true, shortcut: await this.shortcut(), board: '/debug/tools/board.mjs', cards: '/debug/tools/cards.mjs', client: '/debug/tools/client.mjs', presets: '/debug/tools/presets.mjs', style: '/debug/tools/debug.css', charts: '/charts/index.js' };
    } catch (error) {
      const failure = error as Error & { code?: string };
      return { available: false, code: failure.code ?? 'plugin-load-failed', reason: failure.message };
    }
  }
  async handle(req: IncomingMessage, res: ServerResponse, withWrite: <T>(work: (check?: () => void) => Promise<T>) => Promise<T> = work => work()) {
    const pathname=new URL(req.url ?? '/', 'http://localhost').pathname;
    if(pathname==='/debug/tools/dom-controls.mjs'){
      await this.get();
      if(req.method!=='GET'&&req.method!=='HEAD')throw new HttpError(405,'method not allowed');
      const source=await fs.readFile(path.join(PANEL_DIR,'ui/design-system/enhancers/dom-controls.js'));
      res.writeHead(200,{'content-type':'text/javascript; charset=utf-8','cache-control':'no-store'});res.end(req.method==='HEAD'?undefined:source);return true;
    }
    if (pathname === '/api/debug/shortcut') {
      await this.get();
      const { owner, state } = await this.shortcutState();
      if (req.method === 'GET') { sendJson(res, 200, { shortcut: await this.shortcut(), revision: state.revision }); return true; }
      if (req.method === 'PUT') {
        const body = await readJson<{ shortcut: string; revision: string }>(req);
        if (!body || !validShortcut(body.shortcut)) throw new HttpError(400, 'Invalid Debug shortcut');
        const next = await withWrite(check => writeUserPluginConfigAtCommit(this.workspace, owner.id, owner.meta.config ?? [], { shortcut: body.shortcut }, body.revision, check));
        sendJson(res, 200, { shortcut: next.values.shortcut, revision: next.revision }); return true;
      }
      throw new HttpError(405, 'method not allowed');
    }
    return (await this.get()).handle(req, res);
  }
  async close() { this.closed = true; await this.pending?.catch(() => {}); await this.instance?.close?.(); this.instance = null; }
}
