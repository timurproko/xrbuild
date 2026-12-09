// Each explicit build loads the current dependency closure in a disposable process.
import { pathToFileURL } from 'node:url';
import { containedModule, resolvePluginCatalog } from './extension-catalog.ts';
import { pluginServiceContext } from './plugin-service.ts';
import { workerJobContext, throwIfJobCancelled } from './jobs.ts';

// `--check` asks the contribution's passive `nativeCurrent(context)` and prints `{ current, reason }` as JSON instead.
const check = process.argv[2] === '--check';
const [core, workspace, key, cmake, generator, includeDisabled, origin] = process.argv.slice(check ? 3 : 2);
const { ctx: job, dispose } = workerJobContext();
try {
  if (origin !== undefined && origin !== 'bundled' && origin !== 'workspace') throw new Error('Invalid native rebuild origin');
  const catalog = await resolvePluginCatalog(workspace, core, includeDisabled === 'true', undefined, origin ? [origin] : undefined);
  if (catalog.problems.length) throw new Error(catalog.problems.join('; '));
  const plugin = catalog.selected.find(candidate => candidate.key === key);
  const declaration = plugin?.meta.exports?.['native-rebuild'];
  if (!plugin || !declaration) throw new Error('Selected native rebuild contribution changed; retry Rebuild.');
  const file = await containedModule(plugin.sourceRoot, plugin.sourceRoot, declaration);
  const module = await import(pathToFileURL(file).href);
  if (typeof module.rebuildNative !== 'function') throw new Error(`${key}: native rebuild contribution is incompatible`);
  if (check) {
    // A contribution without a passive check is never assumed current: plain Rebuild runs it, as every Rebuild did.
    const state = typeof module.nativeCurrent === 'function' ? await module.nativeCurrent(await pluginServiceContext(plugin, workspace, core)) : { current: false, reason: 'it has no current check' };
    process.stdout.write(JSON.stringify({ current: state?.current === true, reason: typeof state?.reason === 'string' ? state.reason : undefined }));
  } else {
    throwIfJobCancelled(job);
    await module.rebuildNative(await pluginServiceContext(plugin, workspace, core), job, { cmake, generator });
  }
} catch (error) { console.error((error as Error).message); process.exitCode = 1; }
finally { dispose(); }
