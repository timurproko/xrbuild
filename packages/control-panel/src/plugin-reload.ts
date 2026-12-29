// In-place reload of plugin services (plugin-services-hot-reload). A Rebuild that prepared a new application component
// generation loads its packagers and publishers from new module paths, so Node's ESM cache never returns the old
// modules. What the previous generation's service instances hold (a loopback server, for example) must be released
// first: only packages that declare `xrBuild.reload: "in-place"` promise that `close()` releases everything.

import path from 'node:path';
import type { ResolvedPlugin } from './extension-catalog.ts';

/** The `package.json` value a plugin package declares to be swapped without a panel restart. */
export const IN_PLACE_RELOAD = 'in-place';

/** Whether an `xrBuild` declaration object opts its services into in-place reload. */
export function declaresInPlaceReload(xrBuild: unknown): boolean {
  return !!xrBuild && typeof xrBuild === 'object' && (xrBuild as { reload?: unknown }).reload === IN_PLACE_RELOAD;
}

/** Where a found service's code was loaded from, and whether its package may be swapped in place. */
export interface LoadedFrom {
  /** the application component generation it came from; null when loaded from its source folder */
  runtimeRoot: string | null;
  /** its package folder inside that generation; null when loaded from source */
  dir: string | null;
  inPlace: boolean;
}
export function loadedFrom(plugin: Pick<ResolvedPlugin, 'workspaceRoot'>, dir: string, runtimeRoot: string | null, xrBuild: unknown): LoadedFrom {
  return { runtimeRoot, dir: runtimeRoot ? path.join(runtimeRoot, path.relative(plugin.workspaceRoot, dir)) : null, inPlace: declaresInPlaceReload(xrBuild) };
}

/** `XRB_PLUGIN_RELOAD=restart` restores the restart after every plugin services reload. */
export function pluginReloadMode(env: NodeJS.ProcessEnv = process.env): 'in-place' | 'restart' {
  return env.XRB_PLUGIN_RELOAD?.trim().toLowerCase() === 'restart' ? 'restart' : 'in-place';
}

/** What a loader made of one declaration: loaded, left out on purpose by a setting, or failed to load. A declaration that is gone has no outcome. */
export interface DeclarationOutcome { key: string; outcome: 'loaded' | 'disabled' | 'failed' }
/** The declaration a service came from: plugin, package folder inside the plugin and, for a publisher, its module; '*' stands for the whole folder. */
export const declarationKey = (plugin: { key: string; workspaceRoot: string }, dir: string, module = '*'): string => `${plugin.key}\0${path.relative(plugin.workspaceRoot, dir).split(path.sep).join('/')}\0${module}`;
/** A retiring service is lost, not removed, when the new generation's loader reports its declaration (or its whole folder's) failed. */
export function declarationFailed(declaration: string, outcomes: readonly DeclarationOutcome[]): boolean {
  const folder = `${declaration.slice(0, declaration.lastIndexOf('\0'))}\0*`;
  return outcomes.some(item => item.outcome === 'failed' && (item.key === declaration || item.key === folder));
}

/** One loaded service instance, as the swap needs to know it. */
export interface LoadedService {
  kind: 'packager' | 'publisher';
  name: string;
  /** plugin title or key, for log lines */
  owner: string;
  /** the plugin's stable key: titles may change or repeat, so identity is never judged by `owner` */
  ownerKey?: string;
  /** the declaration it was loaded from (declarationKey) */
  declaration?: string;
  /** the generation it was loaded from; null when loaded from source */
  runtimeRoot: string | null;
  inPlace: boolean;
  service: { close?: () => unknown };
}

/** Rejects when `work` neither settles nor resolves within `ms`. */
export function within(work: unknown, ms: number, what: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what} did not finish within ${ms >= 1000 ? `${Math.round(ms / 1000)} s` : `${ms} ms`}`)), ms);
    Promise.resolve(work).then(() => { clearTimeout(timer); resolve(); }, error => { clearTimeout(timer); reject(error); });
  });
}

export const STATUS_DRAIN_MS = 10_000;
export const CLOSE_MS = 5_000;

/**
 * Closes the given services of a previous generation, in parallel, each bounded. Returns the reason the swap must
 * fall back to a restart, or null when every one closed. An instance shared by two entries is closed once.
 */
export async function closeServices(services: LoadedService[], closeMs = CLOSE_MS): Promise<string | null> {
  const seen = new Set<object>(), failures: string[] = [];
  await Promise.all(services.map(async entry => {
    if (seen.has(entry.service)) return;
    seen.add(entry.service);
    if (typeof entry.service.close !== 'function') return;
    try { await within(Promise.resolve().then(() => entry.service.close!()), closeMs, `${entry.kind} ${entry.name} close`); }
    catch (error) { failures.push(`${entry.kind} ${entry.name} (${entry.owner}) did not close: ${(error as Error).message}`); }
  }));
  return failures.length ? failures.sort().join('; ') : null;
}
