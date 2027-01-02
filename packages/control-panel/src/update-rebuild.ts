#!/usr/bin/env node
// Update's fresh native build recipe; stdout carries one checked completion result for the parent job.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO, WORKSPACE, workspaceFromArgs } from './env.ts';
import { probeDesktopTools } from './desktop-setup.ts';
import { rebuildHost, resolvedHostFreshness } from './host-build.ts';
import { workerJobContext, throwIfJobCancelled, type JobContext } from './jobs.ts';
import { rebuiltPluginNames } from './update.ts';
import { installMissingNativeLibraries } from './native-dependencies.ts';
import { SharedNativeFailure, type BuildScope } from './update-followup.ts';

/** Fresh-process readiness uses the same canonical core/workspace output ownership and checked native receipts. */
export async function updatedOutputsReady(core: string, workspace: string, scope: BuildScope = 'all'): Promise<boolean> {
  const origin = scope === 'core' ? 'bundled' : scope === 'workspace' ? 'workspace' : undefined;
  const fresh = await resolvedHostFreshness(core, workspace, false, origin);
  return fresh.exists && !fresh.outdated && !fresh.problems?.length
    && fresh.plugins.every(plugin => plugin.built && !plugin.outdated && !plugin.problem);
}

/** The child re-probes after the pull; never rediscover an unvalidated first PATH executable. */
export async function rebuildForUpdate(core: string, workspace: string, ctx: JobContext, scope: BuildScope = 'all', probeTools = probeDesktopTools, refreshLibraries = installMissingNativeLibraries): Promise<string[]> {
  throwIfJobCancelled(ctx);
  const tools = await probeTools();
  if (!tools.cmake || !tools.generator) throw new Error('Desktop build tools are not ready; use Rebuild to complete Desktop setup.');
  // The pull may have moved a library pin; refresh approved libraries here, in the post-pull code, before CMake reads them.
  try { await refreshLibraries(core, workspace, ctx); }
  catch (error) { throw new SharedNativeFailure(`Native libraries: ${(error as Error).message}`); }
  const before = await resolvedHostFreshness(core, workspace, true);
  const pluginsOnly = before.exists && !before.outdated;
  const pluginOrigin = scope === 'core' ? 'bundled' : scope === 'workspace' ? 'workspace' : undefined;
  ctx.line(`Native rebuild: ${pluginsOnly ? 'plugins only (host current)' : 'host and plugins'}; CMake configure/build Release, desktop-validated tools.`);
  const after = await rebuildHost(core, workspace, ctx, { pluginsOnly, cmake: tools.cmake, generator: tools.generator, pluginOrigin });
  if (!after.exists || after.outdated) throw new Error(after.hostProblem ?? 'Native output remains missing or outdated');
  return [...(pluginsOnly ? [] : ['app-host']), ...rebuiltPluginNames(after.plugins)];
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const workspace = workspaceFromArgs(process.argv.slice(2)) ?? WORKSPACE;
  const { ctx, dispose } = workerJobContext();
  try {
    const scope = process.argv.find(arg => arg.startsWith('--scope='))?.slice('--scope='.length) ?? 'all';
    if (!['all', 'core', 'workspace'].includes(scope)) throw new Error('Invalid Update build scope');
    if (process.argv.includes('--check')) console.log(`XRB_UPDATE_READY_RESULT ${JSON.stringify(await updatedOutputsReady(REPO, workspace, scope as BuildScope))}`);
    else console.log(`XRB_UPDATE_REBUILD_RESULT ${JSON.stringify(await rebuildForUpdate(REPO, workspace, ctx, scope as BuildScope))}`);
  } catch (error) {
    if (error instanceof SharedNativeFailure) console.log(`XRB_UPDATE_SHARED_FAILURE ${JSON.stringify(error.message)}`);
    console.error(`Native rebuild failed: ${(error as Error).message}`);
    process.exitCode = 1;
  } finally { dispose(); }
}
