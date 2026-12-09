// Neutral opt-in rebuild contributions run in fresh workers, never from stale service/module caches.
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { containedModule, resolvePluginCatalog } from './extension-catalog.ts';
import type { JobContext } from './jobs.ts';

const WORKER = fileURLToPath(new URL('./plugin-native-rebuild-worker.ts', import.meta.url));

/**
 * The selected contributions that are not current, as `key: reason`. Each is asked in a fresh worker, like the
 * rebuild itself, without tools: a passive check that never builds. A contribution that cannot answer is not current.
 */
export async function staleContributions(core: string, workspace: string, signal?: AbortSignal, includeDisabled = false, origin?: 'bundled' | 'workspace'): Promise<string[]> {
  const catalog = await resolvePluginCatalog(workspace, core, includeDisabled, undefined, origin ? [origin] : undefined);
  if (catalog.problems.length) throw new Error(catalog.problems.join('; '));
  const stale: string[] = [];
  for (const plugin of catalog.selected) {
    const declaration = plugin.meta.exports?.['native-rebuild'];
    if (!declaration) continue;
    await containedModule(plugin.sourceRoot, plugin.sourceRoot, declaration);
    const answer = await new Promise<{ current?: boolean; reason?: string }>(resolve => execFile(process.execPath,
      [WORKER, '--check', core, workspace, plugin.key, '', '', String(includeDisabled), ...(origin ? [origin] : [])],
      { cwd: core, signal, windowsHide: true, maxBuffer: 1 << 20 },
      (error, stdout, stderr) => {
        if (error) return resolve({ current: false, reason: String(stderr).trim() || error.message });
        try { resolve(JSON.parse(String(stdout))); } catch { resolve({ current: false, reason: 'its current check gave no answer' }); }
      }));
    signal?.throwIfAborted();
    if (answer.current !== true) stale.push(`${plugin.key}: ${answer.reason ?? 'not current'}`);
  }
  return stale;
}

export async function rebuildPluginContributions(core: string, workspace: string, job: JobContext, tools: { cmake: string; generator: string }, includeDisabled = false, origin?: 'bundled' | 'workspace') {
  const catalog = await resolvePluginCatalog(workspace, core, includeDisabled, undefined, origin ? [origin] : undefined);
  if (catalog.problems.length) throw new Error(catalog.problems.join('; '));
  for (const plugin of catalog.selected) {
    const declaration = plugin.meta.exports?.['native-rebuild'];
    if (!declaration) continue;
    await containedModule(plugin.sourceRoot, plugin.sourceRoot, declaration);
    job.line(`Rebuild: ${plugin.key}`);
    await job.run(process.execPath, [WORKER, core, workspace, plugin.key, tools.cmake, tools.generator, String(includeDisabled), ...(origin ? [origin] : [])], { cwd: core, cancellation: 'ipc' });
  }
}
