// Startup uses the same ordered preparation recipe as Rebuild, inside the snapshot's isolated process/home.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Panel } from './panel.ts';
import { EventHub } from './http.ts';
import { workerJobContext, type JobContext } from './jobs.ts';
import { installNativeDependencies, nativeDependencyStatus } from './native-dependencies.ts';

export async function prepareDevelopmentWorkspace(panel: Panel, ctx: JobContext): Promise<void> {
  await panel.loadInitialServices();
  const request = { action: 'startup' as const, native: true };
  const recipe = panel.preparations;
  const pending = await recipe.pending(request, undefined, ctx.signal);
  const refused = recipe.refusal(pending, request);
  if (refused) throw new Error(refused.reason);
  if (!pending.length) { ctx.line('Development application runtime is already ready.'); return; }
  // A fresh checkout has no pinned native libraries yet; the host cannot compile without them.
  if (pending.some(item => item.entry.id === 'native')) await installMissingNativeLibraries(panel.repo, panel.workspace, ctx);
  await recipe.prepare(pending, request, ctx);
  ctx.signal?.throwIfAborted();
  ctx.line('Development application runtime is ready; the serving process will load prepared modules fresh.');
}

/** Installs the pinned core native libraries into the isolated workspace when neither it nor the checkout has them. */
export async function installMissingNativeLibraries(core: string, workspace: string, ctx: JobContext,
  deps = { status: nativeDependencyStatus, install: installNativeDependencies }): Promise<void> {
  const libraries = await deps.status(core, workspace);
  if (libraries.ready) return;
  if (libraries.blocked) throw new Error(libraries.problem ?? 'Native dependency state is blocked');
  ctx.line('Rebuild: install pinned core native libraries…');
  await deps.install(core, workspace, ctx);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const core = process.argv[2], workspace = process.argv[3];
  const worker = workerJobContext();
  let panel: Panel | undefined;
  try {
    if (!core || !workspace || !path.isAbsolute(core) || !path.isAbsolute(workspace)) throw new Error('Invalid development preparation workspace');
    panel = new Panel(core, workspace, new EventHub());
    await prepareDevelopmentWorkspace(panel, worker.ctx);
  } catch (error) { console.error((error as Error).message); process.exitCode = 1; }
  finally { await panel?.dispose(); worker.dispose(); }
}
