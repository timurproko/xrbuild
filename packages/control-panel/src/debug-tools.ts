import fs from 'node:fs/promises';
import path from 'node:path';
import type { DebugOverlayConfig } from '../../runtime/src/debug-overlay.ts';
import { readUserPluginConfigState } from './plugin-config.ts';
import { validShortcut } from '../ui/shortcut.js';
import { pathToFileURL } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolvePluginCatalog } from './extension-catalog.ts';
import { resolvePluginModule } from './component-resolver.ts';
import { pluginServiceContext } from './plugin-service.ts';

export const DEBUG_EXPORT = 'debug-module';
interface Instance { overlayDirectory?(): string; resolvePreset?(choice?: string): Promise<DebugOverlayConfig['preset'] | null>; handle(req: IncomingMessage, res: ServerResponse): boolean | Promise<boolean>; status?(): unknown; close?(): unknown }

/**
 * The Debug module: the core owns the /debug/ page, its route and menu entry; the enabled plugin that exports
 * `debug-module` owns the card library, the board and the preset store. Resolved like the calibration export;
 * with the plugin absent or disabled the page, menu entry and app page card are unavailable.
 */
export class DebugTools {
  private identity = '';
  private instance: Instance | null = null;
  private pending: Promise<Instance> | null = null;
  private closed = false;
  private readonly core: string;
  private readonly workspace: string;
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
      const instance = await module.createDebugTools({ ...context, core: this.core, workspace: this.workspace }) as Instance;
      if (!instance || typeof instance.handle !== 'function') throw new Error('The Debug plugin is incompatible.');
      if (this.closed) { await instance.close?.(); throw new Error('Debug is closed.'); }
      this.identity = identity; this.instance = instance; return instance;
    })().finally(() => { this.pending = null; });
    return this.pending;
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
  async packageSnapshot(choice?: string) {
    const config = await this.resolve(choice, 'http://127.0.0.1/');
    if (!config) return undefined;
    const cardsDir = (await this.get()).overlayDirectory?.();
    if (!cardsDir) throw new Error('The Debug plugin cannot provide portable overlay files.');
    return { config: { ...config, module: './xrb-debug/cards.mjs', charts: './xrb-debug/charts/index.js' }, cardsDir, chartsDir: path.join(this.core, 'packages/charts/src') };
  }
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
  async handle(req: IncomingMessage, res: ServerResponse) { return (await this.get()).handle(req, res); }
  async close() { this.closed = true; await this.pending?.catch(() => {}); await this.instance?.close?.(); this.instance = null; }
}
